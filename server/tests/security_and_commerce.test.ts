import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { createApp, type AppInstance } from '../app.ts';
import { FixedClock } from '../internal/platform/clock.ts';
import { loadConfig } from '../internal/platform/config.ts';
import { AppDatabase, runMigrationsUp } from '../internal/platform/db.ts';
import { Logger } from '../internal/platform/logger.ts';

interface HttpResp<T = unknown> {
  status: number;
  headers: Headers;
  cookies: Record<string, string>;
  body: T;
}

function parseSetCookies(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() || [];
  for (const c of raw) {
    const first = c.split(';')[0];
    const idx = first.indexOf('=');
    if (idx > 0) {
      out[first.slice(0, idx).trim()] = decodeURIComponent(first.slice(idx + 1).trim());
    }
  }
  return out;
}

async function reqJson<T = Record<string, unknown>>(
  baseUrl: string,
  method: string,
  urlPath: string,
  opts: { body?: unknown; cookies?: Record<string, string>; headers?: Record<string, string> } = {},
): Promise<HttpResp<T>> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.cookies && Object.keys(opts.cookies).length > 0) {
    headers.Cookie = Object.entries(opts.cookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
    if (method !== 'GET' && !headers['X-CSRF-Token'] && opts.cookies.nv_csrf_token) {
      headers['X-CSRF-Token'] = opts.cookies.nv_csrf_token;
    }
  }
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) {
    body = opts.body;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return {
    status: res.status,
    headers: res.headers,
    cookies: parseSetCookies(res.headers),
    body: parsed as T,
  };
}

describe('Security, RBAC, Blog, Media, and Store Commerce Integration Tests', () => {
  let tmpDir: string;
  let db: AppDatabase;
  let clock: FixedClock;
  let appInst: AppInstance;
  let server: http.Server;
  let baseUrl: string;

  let ownerCookies: Record<string, string> = {};
  let authorCookies: Record<string, string> = {};
  let authorUserId = '';
  let ownerUserId = '';
  let ownerEmail = '';
  let prodSimpleId = '';
  let shippingMethodId = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'novashop-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const uploadDir = path.join(tmpDir, 'uploads');
    const backupDir = path.join(tmpDir, 'backups');

    clock = new FixedClock('2026-04-10T10:00:00.000Z');
    const logger = new Logger({ silent: true });
    const config = loadConfig({
      nodeEnv: 'test',
      sqliteDbPath: dbPath,
      uploadDir,
      backupDir,
      sessionSecret: 'test-session-secret-0123456789abcdef',
      customerTokenSecret: 'test-customer-secret-0123456789abcdef',
    });

    db = new AppDatabase(dbPath, { logger });
    runMigrationsUp(db);
    appInst = createApp({ config, db, clock, logger, startBackgroundJobs: false });

    await new Promise<void>((resolve) => {
      server = appInst.app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    appInst.stopJobs();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Blocks normal routes before setup and allows only one concurrent setup install', async () => {
    const preCheck = await reqJson<{ error: { code: string } }>(baseUrl, 'GET', '/api/v1/store/products');
    assert.equal(preCheck.status, 503);
    assert.equal(preCheck.body.error.code, 'NOT_INSTALLED');

    const [r1, r2] = await Promise.all([
      reqJson<{ data?: { owner: { id: string; email: string } }; error?: { code: string } }>(baseUrl, 'POST', '/api/v1/setup/install', {
        body: {
          store_name: 'فروشگاه تست',
          full_name: 'مالک اول',
          email: 'owner@novashop.test',
          password: 'OwnerStrongPassword123',
          password_confirmation: 'OwnerStrongPassword123',
          currency_display: 'toman',
        },
      }),
      reqJson<{ data?: { owner: { id: string; email: string } }; error?: { code: string } }>(baseUrl, 'POST', '/api/v1/setup/install', {
        body: {
          store_name: 'فروشگاه تست دوم',
          full_name: 'مالک دوم',
          email: 'owner2@novashop.test',
          password: 'OwnerStrongPassword123',
          password_confirmation: 'OwnerStrongPassword123',
          currency_display: 'toman',
        },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 410]);
    const winner = r1.status === 201 ? r1 : r2;
    ownerUserId = winner.body.data!.owner.id;
    ownerEmail = winner.body.data!.owner.email;

    const ownerLogin = await reqJson(baseUrl, 'POST', '/api/v1/admin/auth/login', {
      body: { email: ownerEmail, password: 'OwnerStrongPassword123' },
    });
    assert.equal(ownerLogin.status, 200);
    ownerCookies = ownerLogin.cookies;
    assert.ok(ownerCookies.nv_staff_session);
    assert.ok(ownerCookies.nv_csrf_token);

    // Further setup calls remain permanently locked
    const r3 = await reqJson(baseUrl, 'POST', '/api/v1/setup/install', {
      body: {
        store_name: 'فروشگاه سوم',
        full_name: 'x y',
        email: 'x@x.com',
        password: 'OwnerStrongPassword123',
        password_confirmation: 'OwnerStrongPassword123',
        currency_display: 'toman',
      },
    });
    assert.equal(r3.status, 410);
  });

  it('2. Enforces CSRF check, login rate-limiting lockout, and staff session logout', async () => {
    // Missing CSRF header must fail
    const noCsrf = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nv_staff_session=${encodeURIComponent(ownerCookies.nv_staff_session)}`,
      },
      body: JSON.stringify({ store_name: 'تغییر غیرمجاز' }),
    });
    assert.equal(noCsrf.status, 403);

    // 5 wrong login attempts lock the account temporarily
    for (let i = 0; i < 5; i++) {
      const fail = await reqJson(baseUrl, 'POST', '/api/v1/admin/auth/login', {
        body: { email: ownerEmail, password: 'WrongPassword123' },
      });
      assert.ok(fail.status === 401 || fail.status === 429);
    }
    const locked = await reqJson<{ error: { code: string } }>(baseUrl, 'POST', '/api/v1/admin/auth/login', {
      body: { email: ownerEmail, password: 'OwnerStrongPassword123' },
    });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error.code, 'ACCOUNT_LOCKED');

    // Advance clock 16 minutes to clear lockout and verify login succeeds
    clock.advanceMs(16 * 60 * 1000);
    const loginOk = await reqJson(baseUrl, 'POST', '/api/v1/admin/auth/login', {
      body: { email: ownerEmail, password: 'OwnerStrongPassword123' },
    });
    assert.equal(loginOk.status, 200);
    ownerCookies = loginOk.cookies;
  });

  it('3. Enforces RBAC denial, anti-escalation, self-role-change, last-owner protection, and immediate revocation', async () => {
    // Create a blog author and an admin
    const createAuthor = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/users', {
      cookies: ownerCookies,
      body: { full_name: 'نویسنده تست', email: 'author@novashop.test', password: 'AuthorPassword123', role_ids: ['role_blog_author'] },
    });
    assert.equal(createAuthor.status, 201);
    authorUserId = createAuthor.body.data.id;

    const createAdmin = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/users', {
      cookies: ownerCookies,
      body: { full_name: 'مدیر غیراول', email: 'admin@novashop.test', password: 'AdminPassword123', role_ids: ['role_admin'] },
    });
    assert.equal(createAdmin.status, 201);
    const adminId = createAdmin.body.data.id;

    // Login as author & admin
    const authorLogin = await reqJson(baseUrl, 'POST', '/api/v1/admin/auth/login', {
      body: { email: 'author@novashop.test', password: 'AuthorPassword123' },
    });
    assert.equal(authorLogin.status, 200);
    authorCookies = authorLogin.cookies;

    const adminLogin = await reqJson(baseUrl, 'POST', '/api/v1/admin/auth/login', {
      body: { email: 'admin@novashop.test', password: 'AdminPassword123' },
    });
    assert.equal(adminLogin.status, 200);
    const adminCookies = adminLogin.cookies;

    // Author cannot create products (403)
    const deniedProd = await reqJson(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: authorCookies,
      body: { name: 'کالای غیرمجاز', regular_price_rial: 100000 },
    });
    assert.equal(deniedProd.status, 403);

    // Non-owner admin cannot assign role_owner (privilege escalation blocked)
    const escalate = await reqJson(baseUrl, 'PUT', `/api/v1/admin/users/${authorUserId}/roles`, {
      cookies: adminCookies,
      body: { role_ids: ['role_owner'] },
    });
    assert.equal(escalate.status, 403);

    // User cannot change their own roles
    const selfRole = await reqJson(baseUrl, 'PUT', `/api/v1/admin/users/${adminId}/roles`, {
      cookies: adminCookies,
      body: { role_ids: ['role_analyst'] },
    });
    assert.equal(selfRole.status, 403);

    // User cannot delete themselves (403), and another admin cannot delete the last active owner (409)
    const delSelfOwner = await reqJson(baseUrl, 'DELETE', `/api/v1/admin/users/${ownerUserId}`, {
      cookies: ownerCookies,
    });
    assert.equal(delSelfOwner.status, 403);

    const delLastOwner = await reqJson(baseUrl, 'DELETE', `/api/v1/admin/users/${ownerUserId}`, {
      cookies: adminCookies,
    });
    assert.equal(delLastOwner.status, 409);

    // Immediate permission effect without re-login: revoke author's blog.create -> immediate 403
    const createPostOk = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/blog/posts', {
      cookies: authorCookies,
      body: { title: 'پست اول نویسنده', content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'سلام' }] }] } },
    });
    assert.equal(createPostOk.status, 201);

    await reqJson(baseUrl, 'PUT', `/api/v1/admin/users/${authorUserId}/roles`, {
      cookies: ownerCookies,
      body: { role_ids: ['role_analyst'] },
    });
    const createPostNowDenied = await reqJson(baseUrl, 'POST', '/api/v1/admin/blog/posts', {
      cookies: authorCookies,
      body: { title: 'پست دوم', content_json: { type: 'doc', content: [] } },
    });
    assert.equal(createPostNowDenied.status, 403);

    // Restore author role for blog ownership test
    await reqJson(baseUrl, 'PUT', `/api/v1/admin/users/${authorUserId}/roles`, {
      cookies: ownerCookies,
      body: { role_ids: ['role_blog_author'] },
    });
  });

  it('4. Enforces blog ownership, HTML XSS sanitization, and Jalali scheduled publishing', async () => {
    // Owner creates post with XSS payload in Tiptap link/node
    const ownerPost = await reqJson<{ data: { id: string; content_html: string } }>(baseUrl, 'POST', '/api/v1/admin/blog/posts', {
      cookies: ownerCookies,
      body: {
        title: 'مقاله مالک با کد مخرب',
        status: 'published',
        content_json: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'کلیک کنید',
                  marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
                },
                { type: 'text', text: ' <script>alert(1)</script>' },
              ],
            },
          ],
        },
      },
    });
    assert.equal(ownerPost.status, 201);
    assert.ok(!ownerPost.body.data.content_html.includes('javascript:'));
    assert.ok(!ownerPost.body.data.content_html.includes('<script'));

    // Author cannot update owner's post (blog.update_own only)
    const editOther = await reqJson(baseUrl, 'PUT', `/api/v1/admin/blog/posts/${ownerPost.body.data.id}`, {
      cookies: authorCookies,
      body: { title: 'تغییر غیرمجاز' },
    });
    assert.equal(editOther.status, 403);

    // Scheduled post publishes when FixedClock advances past published_at
    const futureIso = new Date(clock.now().getTime() + 60 * 60 * 1000).toISOString();
    const schedPost = await reqJson<{ data: { id: string; slug: string; status: string } }>(baseUrl, 'POST', '/api/v1/admin/blog/posts', {
      cookies: ownerCookies,
      body: {
        title: 'مقاله زمان‌بندی‌شده',
        status: 'scheduled',
        published_at: futureIso,
        content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'محتوای زمان‌بندی' }] }] },
      },
    });
    assert.equal(schedPost.status, 201);

    // Not visible publicly yet
    const beforePub = await reqJson(baseUrl, 'GET', `/api/v1/store/blog/posts/${schedPost.body.data.slug}`);
    assert.equal(beforePub.status, 404);

    // Advance clock + trigger scheduler
    clock.advanceMs(61 * 60 * 1000);
    const publishedCount = appInst.services.blog.publishDueScheduledPosts();
    assert.equal(publishedCount, 1);

    const afterPub = await reqJson<{ data: { post: { status?: string; title: string } } }>(
      baseUrl,
      'GET',
      `/api/v1/store/blog/posts/${schedPost.body.data.slug}`,
    );
    assert.equal(afterPub.status, 200);
    assert.equal(afterPub.body.data.post.title, 'مقاله زمان‌بندی‌شده');
  });

  it('5. Validates upload magic bytes (rejects SVG/PHP/fake JPG, accepts real PNG)', async () => {
    const fakeSvg = new FormData();
    fakeSvg.append('file', new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/svg+xml' }), 'xss.svg');
    const svgRes = await reqJson(baseUrl, 'POST', '/api/v1/admin/media', { cookies: ownerCookies, body: fakeSvg });
    assert.equal(svgRes.status, 415);

    const fakeJpg = new FormData();
    fakeJpg.append('file', new Blob(['<?php system($_GET["c"]); ?>'], { type: 'image/jpeg' }), 'shell.jpg');
    const phpRes = await reqJson(baseUrl, 'POST', '/api/v1/admin/media', { cookies: ownerCookies, body: fakeJpg });
    assert.equal(phpRes.status, 415);

    // Minimal valid 1x1 PNG bytes
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    const realPng = new FormData();
    realPng.append('file', new Blob([pngBytes], { type: 'image/png' }), 'pixel.png');
    const pngRes = await reqJson<{ data: { id: string; url: string } }>(baseUrl, 'POST', '/api/v1/admin/media', {
      cookies: ownerCookies,
      body: realPng,
    });
    assert.equal(pngRes.status, 201);

    const serveRes = await fetch(`${baseUrl}${pngRes.body.data.url}`);
    assert.equal(serveRes.status, 200);
    assert.equal(serveRes.headers.get('x-content-type-options'), 'nosniff');
  });

  it('6. Enforces store commerce invariants: concurrent stock, coupon caps, idempotency, state machine, customer IDOR, and public/private isolation', async () => {
    // Create published product with stock = 5 & a draft product
    const prodRes = await reqJson<{ data: { id: string; slug: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'کالای تست انبار',
        sku: 'TST-STK-1',
        status: 'published',
        regular_price_rial: 2_000_000,
        manage_stock: true,
        stock_qty: 5,
        backorder_policy: 'no',
      },
    });
    assert.equal(prodRes.status, 201);
    prodSimpleId = prodRes.body.data.id;

    const draftProdRes = await reqJson<{ data: { slug: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: { name: 'کالای پیش‌نویس محرمانه', status: 'draft', regular_price_rial: 500_000 },
    });
    assert.equal(draftProdRes.status, 201);

    // Public API must NOT expose draft product or admin audit logs
    const pubDraft = await reqJson(baseUrl, 'GET', `/api/v1/store/products/${draftProdRes.body.data.slug}`);
    assert.equal(pubDraft.status, 404);
    const unauthAudit = await reqJson(baseUrl, 'GET', '/api/v1/admin/audit-logs');
    assert.equal(unauthAudit.status, 401);

    // Create shipping zone & method
    const zoneRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/shipping/zones', {
      cookies: ownerCookies,
      body: { name: 'سراسر ایران', provinces: [], cities: [] },
    });
    assert.equal(zoneRes.status, 201);
    const methRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', `/api/v1/admin/shipping/zones/${zoneRes.body.data.id}/methods`, {
      cookies: ownerCookies,
      body: { title: 'پست پیشتاز', method_type: 'flat_rate', base_cost_rial: 300_000 },
    });
    assert.equal(methRes.status, 201);
    shippingMethodId = methRes.body.data.id;

    // Create coupon with global usage_limit = 1
    const cpnRes = await reqJson(baseUrl, 'POST', '/api/v1/admin/coupons', {
      cookies: ownerCookies,
      body: { code: 'ONCE10', discount_type: 'percent', amount: 10, usage_limit: 1, per_customer_limit: 1 },
    });
    assert.equal(cpnRes.status, 201);

    // Register 2 customers
    const custAReg = await reqJson<{ data: { access_token: string; refresh_token: string } }>(baseUrl, 'POST', '/api/v1/store/auth/register', {
      body: { full_name: 'مشتری الف', email: 'custA@test.ir', password: 'CustomerPassword123' },
    });
    assert.equal(custAReg.status, 201);
    let tokenA = custAReg.body.data.access_token;

    // Refresh token rotation test: refresh once, then old refresh token reuse must fail
    const rot1 = await reqJson<{ data: { access_token: string; refresh_token: string } }>(baseUrl, 'POST', '/api/v1/store/auth/refresh', {
      body: { refresh_token: custAReg.body.data.refresh_token },
    });
    assert.equal(rot1.status, 200);
    tokenA = rot1.body.data.access_token;

    const reuseOld = await reqJson(baseUrl, 'POST', '/api/v1/store/auth/refresh', {
      body: { refresh_token: custAReg.body.data.refresh_token },
    });
    assert.equal(reuseOld.status, 401);

    const custBReg = await reqJson<{ data: { access_token: string } }>(baseUrl, 'POST', '/api/v1/store/auth/register', {
      body: { full_name: 'مشتری ب', email: 'custB@test.ir', password: 'CustomerPassword123' },
    });
    assert.equal(custBReg.status, 201);
    const tokenB = custBReg.body.data.access_token;

    // Create addresses for A and B
    const addrA = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/addresses', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { recipient_name: 'مشتری الف', province: 'تهران', city: 'تهران', address_line: 'خیابان انقلاب پلاک ۱', postal_code: '1234567890', phone: '09120000001' },
    });
    assert.equal(addrA.status, 201);

    const addrB = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/addresses', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { recipient_name: 'مشتری ب', province: 'تهران', city: 'تهران', address_line: 'خیابان ولیعصر پلاک ۲', postal_code: '1234567891', phone: '09120000002' },
    });
    assert.equal(addrB.status, 201);

    // IDOR check: Customer B cannot delete Customer A's address
    const idorDel = await reqJson(baseUrl, 'DELETE', `/api/v1/store/addresses/${addrA.body.data.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(idorDel.status, 403);

    // Both customers put 4 units in cart (total requested = 8 > stock 5)
    await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { product_id: prodSimpleId, qty: 4 },
    });
    await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { product_id: prodSimpleId, qty: 4 },
    });

    // Concurrent checkout: one succeeds, one fails with INSUFFICIENT_STOCK (409)
    const [coA, coB] = await Promise.all([
      reqJson<{ data?: { id: string; order_number: string }; error?: { code: string } }>(baseUrl, 'POST', '/api/v1/store/checkout', {
        headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': 'idem-key-cust-a-001' },
        body: { address_id: addrA.body.data.id, shipping_method_id: shippingMethodId, coupon_code: 'ONCE10' },
      }),
      reqJson<{ data?: { id: string; order_number: string }; error?: { code: string } }>(baseUrl, 'POST', '/api/v1/store/checkout', {
        headers: { Authorization: `Bearer ${tokenB}`, 'Idempotency-Key': 'idem-key-cust-b-001' },
        body: { address_id: addrB.body.data.id, shipping_method_id: shippingMethodId },
      }),
    ]);

    const checkoutStatuses = [coA.status, coB.status].sort((a, b) => a - b);
    assert.deepEqual(checkoutStatuses, [201, 409]);

    const winningCheckout = coA.status === 201 ? coA : coB;
    const winningOrderId = winningCheckout.body.data!.id;

    // Duplicate Idempotency-Key returns same order without creating a second order
    const dupCheckout = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/checkout', {
      headers: { Authorization: coA.status === 201 ? `Bearer ${tokenA}` : `Bearer ${tokenB}`, 'Idempotency-Key': coA.status === 201 ? 'idem-key-cust-a-001' : 'idem-key-cust-b-001' },
      body: { address_id: coA.status === 201 ? addrA.body.data.id : addrB.body.data.id, shipping_method_id: shippingMethodId },
    });
    assert.equal(dupCheckout.status, 201);
    assert.equal(dupCheckout.body.data.id, winningOrderId);

    // Check remaining stock is exact: 5 - 4 = 1
    const prodAfter = await reqJson<{ data: { stock_qty: number } }>(baseUrl, 'GET', `/api/v1/admin/products/${prodSimpleId}`, {
      cookies: ownerCookies,
    });
    assert.equal(prodAfter.body.data.stock_qty, 1);

    // IDOR: other customer cannot read winningOrderId
    const otherCustRead = await reqJson(baseUrl, 'GET', `/api/v1/store/orders/${winningOrderId}`, {
      headers: { Authorization: coA.status === 201 ? `Bearer ${tokenB}` : `Bearer ${tokenA}` },
    });
    assert.equal(otherCustRead.status, 403);

    // Invalid state transition rejected: pending_payment -> completed directly is disallowed (409)
    const badTransition = await reqJson<{ error: { code: string } }>(baseUrl, 'PATCH', `/api/v1/admin/orders/${winningOrderId}/status`, {
      cookies: ownerCookies,
      body: { status: 'completed', note: 'غیرمجاز' },
    });
    assert.equal(badTransition.status, 409);
    assert.equal(badTransition.body.error.code, 'INVALID_STATE_TRANSITION');

    // Cancel order -> stock must be released back to 5
    const cancelRes = await reqJson(baseUrl, 'PATCH', `/api/v1/admin/orders/${winningOrderId}/status`, {
      cookies: ownerCookies,
      body: { status: 'cancelled', note: 'لغو توسط تست' },
    });
    assert.equal(cancelRes.status, 200);

    const prodRestored = await reqJson<{ data: { stock_qty: number } }>(baseUrl, 'GET', `/api/v1/admin/products/${prodSimpleId}`, {
      cookies: ownerCookies,
    });
    assert.equal(prodRestored.body.data.stock_qty, 5);
  });

  it('7. Enforces RBAC, CSRF, atomic transactions, and inventory ledger for bulk product price and stock updates', async () => {
    // Create a simple product and a variable product with 2 variations
    const p1Res = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'کفش ورزشی گروهی',
        sku: 'BLK-SHOE-1',
        status: 'published',
        regular_price_rial: 1_000_000,
        sale_price_rial: 800_000,
        manage_stock: true,
        stock_qty: 10,
      },
    });
    assert.equal(p1Res.status, 201);
    const p1Id = p1Res.body.data.id;

    const p2Res = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'پیراهن متغیر گروهی',
        product_type: 'variable',
        sku: 'BLK-SHIRT-1',
        status: 'published',
        regular_price_rial: 2_000_000,
        manage_stock: true,
        stock_qty: 0,
      },
    });
    assert.equal(p2Res.status, 201);
    const p2Id = p2Res.body.data.id;

    const v1Res = await reqJson<{ data: { variations: { id: string; sku: string }[] } }>(
      baseUrl,
      'POST',
      `/api/v1/admin/products/${p2Id}/variations`,
      {
        cookies: ownerCookies,
        body: { sku: 'BLK-SHIRT-M', regular_price_rial: 2_000_000, manage_stock: true, stock_qty: 4 },
      },
    );
    assert.equal(v1Res.status, 201);
    const v2Res = await reqJson<{ data: { variations: { id: string; sku: string }[] } }>(
      baseUrl,
      'POST',
      `/api/v1/admin/products/${p2Id}/variations`,
      {
        cookies: ownerCookies,
        body: { sku: 'BLK-SHIRT-L', regular_price_rial: 2_200_000, manage_stock: true, stock_qty: 6 },
      },
    );
    assert.equal(v2Res.status, 201);

    // RBAC denial: blog author without products.update gets 403
    const deniedBulk = await reqJson(baseUrl, 'PATCH', '/api/v1/admin/products/bulk', {
      cookies: authorCookies,
      body: { product_ids: [p1Id], stock_update: { mode: 'out_of_stock' } },
    });
    assert.equal(deniedBulk.status, 403);

    // CSRF denial: missing X-CSRF-Token fails with 403
    const noCsrfBulk = await fetch(`${baseUrl}/api/v1/admin/products/bulk`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nv_staff_session=${encodeURIComponent(ownerCookies.nv_staff_session)}`,
      },
      body: JSON.stringify({ product_ids: [p1Id], stock_update: { mode: 'out_of_stock' } }),
    });
    assert.equal(noCsrfBulk.status, 403);

    // Atomic bulk update: +10% price (proportional sale price) + set_qty = 15
    const bulkOk = await reqJson<{ data: { updated_count: number; updated_ids: string[] } }>(
      baseUrl,
      'PATCH',
      '/api/v1/admin/products/bulk',
      {
        cookies: ownerCookies,
        body: {
          product_ids: [p1Id, p2Id],
          price_update: { mode: 'percent_adjust', percent: 10, sale_mode: 'keep', apply_to_variations: true },
          stock_update: { mode: 'set_qty', stock_qty: 15 },
        },
      },
    );
    assert.equal(bulkOk.status, 200);
    assert.equal(bulkOk.body.data.updated_count, 2);

    const p1After = await reqJson<{
      data: { regular_price_rial: number; sale_price_rial: number | null; stock_qty: number; manage_stock: number };
    }>(baseUrl, 'GET', `/api/v1/admin/products/${p1Id}`, { cookies: ownerCookies });
    assert.equal(p1After.body.data.regular_price_rial, 1_100_000);
    assert.equal(p1After.body.data.sale_price_rial, 880_000);
    assert.equal(p1After.body.data.stock_qty, 15);
    assert.equal(p1After.body.data.manage_stock, 1);

    const p2After = await reqJson<{
      data: {
        regular_price_rial: number;
        variations: { id: string; sku: string | null; regular_price_rial: number; stock_qty: number }[];
      };
    }>(baseUrl, 'GET', `/api/v1/admin/products/${p2Id}`, { cookies: ownerCookies });
    assert.equal(p2After.body.data.regular_price_rial, 2_200_000);
    assert.equal(p2After.body.data.variations.length, 2);
    for (const v of p2After.body.data.variations) {
      assert.equal(v.stock_qty, 15);
    }
    const vM = p2After.body.data.variations.find((v) => v.sku === 'BLK-SHIRT-M')!;
    const vL = p2After.body.data.variations.find((v) => v.sku === 'BLK-SHIRT-L')!;
    assert.equal(vM.regular_price_rial, 2_200_000);
    assert.equal(vL.regular_price_rial, 2_420_000);

    // Atomic rollback test: delta -20 causes insufficient stock (15 - 20 < 0), so +50% price MUST also roll back
    const rollbackRes = await reqJson<{ error: { code: string } }>(baseUrl, 'PATCH', '/api/v1/admin/products/bulk', {
      cookies: ownerCookies,
      body: {
        product_ids: [p1Id, p2Id],
        price_update: { mode: 'percent_adjust', percent: 50, sale_mode: 'keep', apply_to_variations: true },
        stock_update: { mode: 'adjust_delta', delta: -20 },
      },
    });
    assert.equal(rollbackRes.status, 409);
    assert.equal(rollbackRes.body.error.code, 'INSUFFICIENT_STOCK');

    const p1Unchanged = await reqJson<{ data: { regular_price_rial: number; stock_qty: number } }>(
      baseUrl,
      'GET',
      `/api/v1/admin/products/${p1Id}`,
      { cookies: ownerCookies },
    );
    assert.equal(p1Unchanged.body.data.regular_price_rial, 1_100_000);
    assert.equal(p1Unchanged.body.data.stock_qty, 15);

    // Mark out_of_stock then unlimited
    const outRes = await reqJson(baseUrl, 'PATCH', '/api/v1/admin/products/bulk', {
      cookies: ownerCookies,
      body: { product_ids: [p1Id], stock_update: { mode: 'out_of_stock' } },
    });
    assert.equal(outRes.status, 200);
    const p1Out = await reqJson<{ data: { stock_qty: number; manage_stock: number } }>(
      baseUrl,
      'GET',
      `/api/v1/admin/products/${p1Id}`,
      { cookies: ownerCookies },
    );
    assert.equal(p1Out.body.data.stock_qty, 0);
    assert.equal(p1Out.body.data.manage_stock, 1);

    const unlimRes = await reqJson(baseUrl, 'PATCH', '/api/v1/admin/products/bulk', {
      cookies: ownerCookies,
      body: { product_ids: [p1Id, p2Id], stock_update: { mode: 'unlimited' } },
    });
    assert.equal(unlimRes.status, 200);
    const p2Unlim = await reqJson<{
      data: { manage_stock: number; variations: { manage_stock: number }[] };
    }>(baseUrl, 'GET', `/api/v1/admin/products/${p2Id}`, { cookies: ownerCookies });
    assert.equal(p2Unlim.body.data.manage_stock, 0);
    assert.ok(p2Unlim.body.data.variations.every((v) => v.manage_stock === 0));

    // Verify audit log recorded bulk updates
    const audits = await reqJson<{ data: { action: string }[] }>(
      baseUrl,
      'GET',
      '/api/v1/admin/audit-logs?action=products.bulk_updated',
      { cookies: ownerCookies },
    );
    assert.equal(audits.status, 200);
    assert.ok(audits.body.data.some((a) => a.action === 'products.bulk_updated'));
  });

  it('8) Bulk Coupon Category & Customer Targeting: RBAC, CSRF, atomic assignment, and strict cart enforcement', async () => {
    // 1) Create two categories & two published products in separate categories
    const catElecRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/categories', {
      cookies: ownerCookies,
      body: { name: 'لوازم الکترونیک تست', slug: 'elec-test-cpn' },
    });
    assert.equal(catElecRes.status, 201);
    const catElecId = catElecRes.body.data.id;

    const catBookRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/categories', {
      cookies: ownerCookies,
      body: { name: 'کتاب تست', slug: 'book-test-cpn' },
    });
    assert.equal(catBookRes.status, 201);
    const catBookId = catBookRes.body.data.id;

    const prodElecRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'هدفون بی‌سیم تست',
        status: 'published',
        regular_price_rial: 2_000_000,
        manage_stock: true,
        stock_qty: 20,
        category_ids: [catElecId],
      },
    });
    assert.equal(prodElecRes.status, 201);
    const prodElecId = prodElecRes.body.data.id;

    const prodBookRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'رمان کلاسیک تست',
        status: 'published',
        regular_price_rial: 1_000_000,
        manage_stock: true,
        stock_qty: 20,
        category_ids: [catBookId],
      },
    });
    assert.equal(prodBookRes.status, 201);
    const prodBookId = prodBookRes.body.data.id;

    // 2) Create two coupons
    const cpn1Res = await reqJson<{ data: { id: string; code: string } }>(baseUrl, 'POST', '/api/v1/admin/coupons', {
      cookies: ownerCookies,
      body: { code: 'BULK15', discount_type: 'percent', amount: 15 },
    });
    assert.equal(cpn1Res.status, 201);

    const cpn2Res = await reqJson<{ data: { id: string; code: string } }>(baseUrl, 'POST', '/api/v1/admin/coupons', {
      cookies: ownerCookies,
      body: { code: 'VIP20', discount_type: 'percent', amount: 20 },
    });
    assert.equal(cpn2Res.status, 201);

    // 3) RBAC check: blog author lacks coupons.manage -> 403
    const deniedTargets = await reqJson(baseUrl, 'GET', '/api/v1/admin/coupons/targets', {
      cookies: authorCookies,
    });
    assert.equal(deniedTargets.status, 403);

    const deniedBulk = await reqJson(baseUrl, 'PATCH', '/api/v1/admin/coupons/bulk-targets', {
      cookies: authorCookies,
      body: {
        coupon_ids: [cpn1Res.body.data.id],
        category_targets: { mode: 'replace', category_ids: [catElecId] },
      },
    });
    assert.equal(deniedBulk.status, 403);

    // 4) CSRF check: missing X-CSRF-Token fails with 403
    const noCsrf = await fetch(`${baseUrl}/api/v1/admin/coupons/bulk-targets`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nv_staff_session=${encodeURIComponent(ownerCookies.nv_staff_session)}`,
      },
      body: JSON.stringify({
        coupon_ids: [cpn1Res.body.data.id],
        category_targets: { mode: 'replace', category_ids: [catElecId] },
      }),
    });
    assert.equal(noCsrf.status, 403);

    // 5) Fetch selectable categories and customers via targets endpoint
    const targetsRes = await reqJson<{
      data: {
        categories: { id: string; name: string }[];
        customers: { id: string; email: string }[];
      };
    }>(baseUrl, 'GET', '/api/v1/admin/coupons/targets', { cookies: ownerCookies });
    assert.equal(targetsRes.status, 200);
    const custA = targetsRes.body.data.customers.find((c) => c.email.toLowerCase() === 'custa@test.ir')!;
    const custB = targetsRes.body.data.customers.find((c) => c.email.toLowerCase() === 'custb@test.ir')!;
    assert.ok(custA && custB);

    // Login both customers to get fresh tokens
    const loginA = await reqJson<{ data: { access_token: string } }>(baseUrl, 'POST', '/api/v1/store/auth/login', {
      body: { email: 'custA@test.ir', password: 'CustomerPassword123' },
    });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.body.data.access_token;

    const loginB = await reqJson<{ data: { access_token: string } }>(baseUrl, 'POST', '/api/v1/store/auth/login', {
      body: { email: 'custB@test.ir', password: 'CustomerPassword123' },
    });
    assert.equal(loginB.status, 200);
    const tokenB = loginB.body.data.access_token;

    // 6) Bulk assign both coupons to catElecId + custA
    const bulkAssign = await reqJson<{
      data: {
        updated_count: number;
        coupons: { id: string; category_ids: string[]; customer_ids: string[] }[];
      };
    }>(baseUrl, 'PATCH', '/api/v1/admin/coupons/bulk-targets', {
      cookies: ownerCookies,
      body: {
        coupon_ids: [cpn1Res.body.data.id, cpn2Res.body.data.id],
        category_targets: { mode: 'replace', category_ids: [catElecId] },
        customer_targets: { mode: 'replace', customer_ids: [custA.id] },
      },
    });
    assert.equal(bulkAssign.status, 200);
    assert.equal(bulkAssign.body.data.updated_count, 2);
    for (const cpn of bulkAssign.body.data.coupons) {
      assert.deepEqual(cpn.category_ids, [catElecId]);
      assert.deepEqual(cpn.customer_ids, [custA.id]);
    }

    // 7) Storefront enforcement checks:
    // 7a) Guest cart with electronics product cannot use customer-restricted coupon
    const guestCart = await reqJson<{ data: { cart_token: string } }>(baseUrl, 'POST', '/api/v1/store/cart/items', {
      body: { product_id: prodElecId, qty: 1 },
    });
    assert.equal(guestCart.status, 201);
    const guestApply = await reqJson<{ error: { code: string } }>(baseUrl, 'POST', '/api/v1/store/cart/coupon', {
      headers: { 'X-Cart-Token': guestCart.body.data.cart_token },
      body: { code: 'BULK15' },
    });
    assert.equal(guestApply.status, 422);
    assert.equal(guestApply.body.error.code, 'COUPON_INVALID');

    // 7b) Unauthorized customer (custB) with matching product cannot use BULK15
    await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { product_id: prodElecId, qty: 1 },
    });
    const custBApply = await reqJson<{ error: { code: string } }>(baseUrl, 'POST', '/api/v1/store/cart/coupon', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { code: 'BULK15' },
    });
    assert.equal(custBApply.status, 422);
    assert.equal(custBApply.body.error.code, 'COUPON_INVALID');

    // 7c) Authorized customer (custA) with NON-matching category product (book) cannot use BULK15
    await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { product_id: prodBookId, qty: 1 },
    });
    const wrongCatApply = await reqJson<{ error: { code: string } }>(baseUrl, 'POST', '/api/v1/store/cart/coupon', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { code: 'BULK15' },
    });
    assert.equal(wrongCatApply.status, 422);
    assert.equal(wrongCatApply.body.error.code, 'COUPON_INVALID');

    // 7d) Authorized customer (custA) adds matching electronics product -> discount applies ONLY to electronics item (15% of 2,000,000 = 300,000)
    await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${tokenA}` },
      body: { product_id: prodElecId, qty: 1 },
    });
    const validApply = await reqJson<{ data: { discount_rial: number; coupon_code: string } }>(
      baseUrl,
      'POST',
      '/api/v1/store/cart/coupon',
      {
        headers: { Authorization: `Bearer ${tokenA}` },
        body: { code: 'BULK15' },
      },
    );
    assert.equal(validApply.status, 200);
    assert.equal(validApply.body.data.coupon_code, 'BULK15');
    assert.equal(validApply.body.data.discount_rial, 300_000);

    // 8) Bulk 'add' merges new category/customer without overwriting existing ones, and 'clear' resets customer restriction
    const bulkAdd = await reqJson<{
      data: { coupons: { category_ids: string[]; customer_ids: string[] }[] };
    }>(baseUrl, 'PATCH', '/api/v1/admin/coupons/bulk-targets', {
      cookies: ownerCookies,
      body: {
        coupon_ids: [cpn1Res.body.data.id],
        category_targets: { mode: 'add', category_ids: [catBookId] },
        customer_targets: { mode: 'clear' },
      },
    });
    assert.equal(bulkAdd.status, 200);
    assert.deepEqual(bulkAdd.body.data.coupons[0].category_ids.sort(), [catBookId, catElecId].sort());
    assert.deepEqual(bulkAdd.body.data.coupons[0].customer_ids, []);

    // Now custB CAN apply BULK15 since customer restriction was cleared
    const custBNowOk = await reqJson<{ data: { discount_rial: number } }>(baseUrl, 'POST', '/api/v1/store/cart/coupon', {
      headers: { Authorization: `Bearer ${tokenB}` },
      body: { code: 'BULK15' },
    });
    assert.equal(custBNowOk.status, 200);
    assert.equal(custBNowOk.body.data.discount_rial, 300_000);

    // 9) Audit log verification
    const couponAudits = await reqJson<{ data: { action: string }[] }>(
      baseUrl,
      'GET',
      '/api/v1/admin/audit-logs?action=coupons.bulk_targets_updated',
      { cookies: ownerCookies },
    );
    assert.equal(couponAudits.status, 200);
    assert.ok(couponAudits.body.data.some((a) => a.action === 'coupons.bulk_targets_updated'));
  });

  it('9. Exports filtered UTF-8 BOM CSV of orders with RBAC check and formula injection neutralization', async () => {
    // 1) Unauthenticated -> 401
    const unauth = await reqJson(baseUrl, 'GET', '/api/v1/admin/orders/export.csv');
    assert.equal(unauth.status, 401);

    // 2) Staff without orders.view permission -> 403
    const denied = await reqJson(baseUrl, 'GET', '/api/v1/admin/orders/export.csv', { cookies: authorCookies });
    assert.equal(denied.status, 403);

    // 3) Invalid status query param -> 422 validation error
    const invalidStatus = await reqJson(baseUrl, 'GET', '/api/v1/admin/orders/export.csv?status=bogus_state', {
      cookies: ownerCookies,
    });
    assert.equal(invalidStatus.status, 422);

    // 4) Seed a formula-injection customer name + two orders with distinct statuses for filtering checks
    const formulaCustomer = await reqJson<{ data: { access_token: string; customer: { id: string } } }>(
      baseUrl,
      'POST',
      '/api/v1/store/auth/register',
      { body: { full_name: '=CMD("calc")', email: 'formula-csv@test.ir', password: 'CustomerPassword123' } },
    );
    assert.equal(formulaCustomer.status, 201);
    const fToken = formulaCustomer.body.data.access_token;

    const fAddr = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/addresses', {
      headers: { Authorization: `Bearer ${fToken}` },
      body: { recipient_name: 'تست CSV', province: 'تهران', city: 'تهران', address_line: 'تست پلاک ۳', postal_code: '1234567892', phone: '09120000003' },
    });
    assert.equal(fAddr.status, 201);

    await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${fToken}` },
      body: { product_id: prodSimpleId, qty: 1 },
    });

    const fOrderRes = await reqJson<{ data: { id: string; order_number: string } }>(
      baseUrl,
      'POST',
      '/api/v1/store/checkout',
      {
        headers: { Authorization: `Bearer ${fToken}`, 'Idempotency-Key': 'idem-csv-order-1' },
        body: { address_id: fAddr.body.data.id, shipping_method_id: shippingMethodId },
      },
    );
    assert.equal(fOrderRes.status, 201);
    const fOrderNumber = fOrderRes.body.data.order_number;

    // Transition this new order to 'processing' so we can test ?status=processing filtering
    const toProcessing = await reqJson(baseUrl, 'PATCH', `/api/v1/admin/orders/${fOrderRes.body.data.id}/status`, {
      cookies: ownerCookies,
      body: { status: 'processing', note: 'آماده ارسال برای تست CSV' },
    });
    assert.equal(toProcessing.status, 200);

    // 5) Export all orders CSV (verify raw UTF-8 BOM bytes EF BB BF over HTTP)
    const fullRawRes = await fetch(`${baseUrl}/api/v1/admin/orders/export.csv`, {
      headers: {
        Cookie: Object.entries(ownerCookies)
          .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
          .join('; '),
      },
    });
    assert.equal(fullRawRes.status, 200);
    assert.match(fullRawRes.headers.get('content-type') || '', /^text\/csv/i);
    assert.match(fullRawRes.headers.get('content-disposition') || '', /filename="orders-list\.csv"/);
    const bomBytes = new Uint8Array(await fullRawRes.arrayBuffer());
    assert.deepEqual(Array.from(bomBytes.slice(0, 3)), [0xef, 0xbb, 0xbf], 'CSV response must start with UTF-8 BOM bytes');
    const fullCsvText = new TextDecoder('utf-8').decode(bomBytes);
    assert.ok(fullCsvText.includes('شماره سفارش'));
    assert.ok(fullCsvText.includes(fOrderNumber));
    assert.ok(fullCsvText.includes(`"'=CMD(""calc"")"`) || fullCsvText.includes("'=CMD"), 'Leading = formula must be neutralized');

    // 6) Export filtered by status=processing & q=fOrderNumber
    const filteredRes = await reqJson<string>(
      baseUrl,
      'GET',
      `/api/v1/admin/orders/export.csv?status=processing&q=${encodeURIComponent(fOrderNumber)}`,
      { cookies: ownerCookies },
    );
    assert.equal(filteredRes.status, 200);
    assert.match(filteredRes.headers.get('content-disposition') || '', /filename="orders-list-processing\.csv"/);
    const filteredLines = filteredRes.body.replace(/^\uFEFF/, '').trim().split('\r\n');
    assert.equal(filteredLines.length, 2, 'Filtered CSV should have 1 header row + 1 matching order row');
    assert.ok(filteredLines[1].includes(fOrderNumber));
    assert.ok(filteredLines[1].includes('در حال پردازش'));
  });

  it('10. Returns continuous Jalali monthly revenue series on dashboard and sales report endpoints with RBAC checks', async () => {
    // 1) Staff with dashboard.view (author) can read /dashboard, but NOT /reports/sales (reports.view -> 403)
    const authorDash = await reqJson<{
      data: { monthly_sales: { key: string; label: string; orders_count: number; revenue_rial: number }[] };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/dashboard?months=6', { cookies: authorCookies });
    assert.equal(authorDash.status, 200);
    assert.equal(authorDash.body.data.monthly_sales.length, 6);

    const authorSales = await reqJson(baseUrl, 'GET', '/api/v1/admin/reports/sales?group_by=month&calendar=jalali&days=365', {
      cookies: authorCookies,
    });
    assert.equal(authorSales.status, 403);

    // 2) Owner requests 12 months on dashboard -> 12 consecutive Jalali months with non-zero revenue in active month
    const ownerDash12 = await reqJson<{
      data: { monthly_sales: { key: string; label: string; short_label: string; orders_count: number; revenue_rial: number }[] };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/dashboard?months=12', { cookies: ownerCookies });
    assert.equal(ownerDash12.status, 200);
    assert.equal(ownerDash12.body.data.monthly_sales.length, 12);
    const activeMonth = ownerDash12.body.data.monthly_sales[11];
    assert.ok(activeMonth.label.length > 0 && activeMonth.short_label.length > 0);
    assert.ok(activeMonth.revenue_rial > 0, 'Current month should reflect revenue from processing order');
    assert.ok(activeMonth.orders_count >= 1);

    // 3) Sales report monthly breakdown fills continuous Jalali months across 365 days & enriches summary + top_products
    const salesMonthly = await reqJson<{
      data: {
        summary: {
          net_revenue_rial: number;
          previous_revenue_rial: number;
          total_orders: number;
          paid_orders: number;
          avg_order_value_rial: number;
          unique_customers: number;
          revenue_growth_percent: number | null;
          orders_growth_percent: number | null;
          aov_growth_percent: number | null;
        };
        timeseries: { key: string; label: string; orders_count: number; revenue_rial: number }[];
        top_products: {
          product_id: string;
          product_name: string;
          qty_sold: number;
          orders_count: number;
          unique_customers: number;
          revenue_rial: number;
          avg_unit_price_rial: number;
          revenue_share_percent: number;
        }[];
      };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/sales?group_by=month&calendar=jalali&days=365', {
      cookies: ownerCookies,
    });
    assert.equal(salesMonthly.status, 200);
    assert.ok(salesMonthly.body.data.summary.net_revenue_rial > 0);
    assert.ok(salesMonthly.body.data.summary.total_orders >= 1);
    assert.ok(salesMonthly.body.data.summary.avg_order_value_rial > 0);
    assert.ok(salesMonthly.body.data.summary.unique_customers >= 1);
    assert.ok(salesMonthly.body.data.timeseries.length >= 12);
    assert.ok(salesMonthly.body.data.timeseries.some((m) => m.revenue_rial > 0));
    assert.ok(salesMonthly.body.data.top_products.length >= 1);
    const topItem = salesMonthly.body.data.top_products[0];
    assert.ok(topItem.qty_sold >= 1);
    assert.ok(topItem.orders_count >= 1);
    assert.ok(topItem.unique_customers >= 1);
    assert.ok(topItem.avg_unit_price_rial > 0);
    assert.ok(topItem.revenue_share_percent > 0 && topItem.revenue_share_percent <= 100);

    // 4) Jalali presets on sales report & dashboard (today=24 hourly buckets, this_week=1..7 daily, this_month, this_year)
    const todayReport = await reqJson<{
      data: { period: { preset: string; group_by: string; label: string }; timeseries: unknown[] };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/sales?group_by=hour&calendar=jalali&preset=today', {
      cookies: ownerCookies,
    });
    assert.equal(todayReport.status, 200);
    assert.equal(todayReport.body.data.period.preset, 'today');
    assert.equal(todayReport.body.data.period.group_by, 'hour');
    assert.equal(todayReport.body.data.timeseries.length, 24);

    const weekDash = await reqJson<{
      data: {
        period_summary: { preset: string; label: string; total_orders: number; new_customers: number };
        monthly_sales: { key: string; short_label: string }[];
      };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/dashboard?preset=this_week', { cookies: ownerCookies });
    assert.equal(weekDash.status, 200);
    assert.equal(weekDash.body.data.period_summary.preset, 'this_week');
    assert.ok(weekDash.body.data.monthly_sales.length >= 1 && weekDash.body.data.monthly_sales.length <= 7);

    const monthReport = await reqJson<{
      data: { period: { preset: string; label: string }; timeseries: unknown[] };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/sales?group_by=day&calendar=jalali&preset=this_month', {
      cookies: ownerCookies,
    });
    assert.equal(monthReport.status, 200);
    assert.equal(monthReport.body.data.period.preset, 'this_month');
    assert.ok(monthReport.body.data.timeseries.length >= 1);

    const yearReport = await reqJson<{
      data: { period: { preset: string; label: string }; timeseries: unknown[] };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/sales?group_by=month&calendar=jalali&preset=this_year', {
      cookies: ownerCookies,
    });
    assert.equal(yearReport.status, 200);
    assert.equal(yearReport.body.data.period.preset, 'this_year');
    assert.ok(yearReport.body.data.timeseries.length >= 1 && yearReport.body.data.timeseries.length <= 12);
  });

  it('11. Exports filtered multi-sheet RTL XLSX report of orders and invoice items with RBAC checks', async () => {
    // 1) Unauthenticated -> 401
    const unauth = await reqJson(baseUrl, 'GET', '/api/v1/admin/orders/export.xlsx');
    assert.equal(unauth.status, 401);

    // 2) Staff without orders.view permission -> 403
    const denied = await reqJson(baseUrl, 'GET', '/api/v1/admin/orders/export.xlsx', { cookies: authorCookies });
    assert.equal(denied.status, 403);

    // 3) Invalid status -> 422
    const invalidStatus = await reqJson(baseUrl, 'GET', '/api/v1/admin/orders/export.xlsx?status=bogus_state', {
      cookies: ownerCookies,
    });
    assert.equal(invalidStatus.status, 422);

    const cookieHeader = Object.entries(ownerCookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');

    // 4) Full XLSX export
    const fullRes = await fetch(`${baseUrl}/api/v1/admin/orders/export.xlsx`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(fullRes.status, 200);
    assert.equal(
      fullRes.headers.get('content-type'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    assert.match(fullRes.headers.get('content-disposition') || '', /filename="orders-report\.xlsx"/);
    assert.equal(fullRes.headers.get('cache-control'), 'no-store');

    const rawBuf = Buffer.from(await fullRes.arrayBuffer());
    assert.deepEqual(
      Array.from(rawBuf.subarray(0, 4)),
      [0x50, 0x4b, 0x03, 0x04],
      'XLSX response must be a valid OOXML ZIP archive',
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(rawBuf as unknown as ArrayBuffer);

    const sheetNames = wb.worksheets.map((ws) => ws.name);
    assert.deepEqual(sheetNames, ['سفارشات', 'اقلام فاکتورها', 'خلاصه مالی']);

    const ordersWs = wb.getWorksheet('سفارشات')!;
    assert.equal(ordersWs.views[0]?.rightToLeft, true);
    assert.equal(ordersWs.getCell('B1').value, 'شماره سفارش');
    assert.ok(ordersWs.rowCount >= 3, 'Orders sheet should contain header, at least one order, and totals row');

    // Formula-injection customer name seeded in test 9 must be prefixed with leading quote
    const customerNames: string[] = [];
    for (let r = 2; r < ordersWs.rowCount; r++) {
      customerNames.push(String(ordersWs.getCell(r, 3).value ?? ''));
    }
    assert.ok(customerNames.some((n) => n.startsWith("'=CMD")), 'Leading = formula must be neutralized in XLSX');

    // Verify numeric total column stores real numbers
    const firstTotalCell = ordersWs.getCell(2, 11).value;
    assert.equal(typeof firstTotalCell, 'number');

    const itemsWs = wb.getWorksheet('اقلام فاکتورها')!;
    assert.equal(itemsWs.views[0]?.rightToLeft, true);
    assert.ok(itemsWs.rowCount >= 3, 'Invoice items sheet should contain header, line items, and totals row');

    const summaryWs = wb.getWorksheet('خلاصه مالی')!;
    assert.equal(summaryWs.views[0]?.rightToLeft, true);
    assert.equal(summaryWs.getCell('A1').value, 'گزارش خلاصه مالی و وضعیت سفارشات فروشگاه');

    // 5) Filtered XLSX export (status=processing)
    const filteredRes = await fetch(`${baseUrl}/api/v1/admin/orders/export.xlsx?status=processing`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(filteredRes.status, 200);
    assert.match(filteredRes.headers.get('content-disposition') || '', /filename="orders-report-processing\.xlsx"/);

    const filteredWb = new ExcelJS.Workbook();
    await filteredWb.xlsx.load(Buffer.from(await filteredRes.arrayBuffer()) as unknown as ArrayBuffer);
    const fOrdersWs = filteredWb.getWorksheet('سفارشات')!;
    for (let r = 2; r < fOrdersWs.rowCount; r++) {
      assert.equal(fOrdersWs.getCell(r, 6).value, 'در حال پردازش');
    }
  });

  it('12. Issues official proforma invoice with validated store digital stamp/signature and logs event + audit', async () => {
    const ordersList = await reqJson<{ data: Array<{ id: string; order_number: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/orders?limit=1',
      { cookies: ownerCookies },
    );
    assert.equal(ordersList.status, 200);
    const targetOrder = ordersList.body.data[0];
    assert.ok(targetOrder);

    // 1) Unauthenticated -> 401, unauthorized staff -> 403
    const unauth = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/proforma/send`, {
      body: { recipient_email: 'buyer@test.ir' },
    });
    assert.equal(unauth.status, 401);

    const denied = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/proforma/send`, {
      cookies: authorCookies,
      body: { recipient_email: 'buyer@test.ir' },
    });
    assert.equal(denied.status, 403);

    // 2) Reject SVG / javascript URLs for digital stamp and signature in settings
    const badStamp = await reqJson(baseUrl, 'PUT', '/api/v1/admin/settings', {
      cookies: ownerCookies,
      body: { store_stamp_url: 'data:image/svg+xml;base64,PHN2Zz4=' },
    });
    assert.equal(badStamp.status, 422);

    const badSig = await reqJson(baseUrl, 'PUT', '/api/v1/admin/settings', {
      cookies: ownerCookies,
      body: { store_signature_url: 'javascript:alert(1)' },
    });
    assert.equal(badSig.status, 422);

    // 3) Save valid seller legal info and PNG stamp data URL
    const validPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const saveSeal = await reqJson<{ data: { store_stamp_url: string; store_legal_name: string } }>(
      baseUrl,
      'PUT',
      '/api/v1/admin/settings',
      {
        cookies: ownerCookies,
        body: {
          store_legal_name: 'شرکت رسمی نواشاپ',
          store_economic_code: '411122223333',
          store_stamp_url: validPng,
          proforma_signer_name: 'مدیر فروش',
        },
      },
    );
    assert.equal(saveSeal.status, 200);
    assert.equal(saveSeal.body.data.store_legal_name, 'شرکت رسمی نواشاپ');
    assert.equal(saveSeal.body.data.store_stamp_url, validPng);

    // 4) Validation checks on proforma send
    const badEmail = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/proforma/send`, {
      cookies: ownerCookies,
      body: { recipient_email: 'not-an-email' },
    });
    assert.equal(badEmail.status, 422);

    const badDays = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/proforma/send`, {
      cookies: ownerCookies,
      body: { recipient_email: 'buyer@test.ir', validity_days: 200 },
    });
    assert.equal(badDays.status, 422);

    // 5) Valid official proforma issuance
    const issued = await reqJson<{
      data: {
        proforma: {
          proforma_number: string;
          recipient_email: string;
          validity_days: number;
          include_stamp: boolean;
          include_signature: boolean;
        };
        order: { events: Array<{ event_type: string; note: string }> };
      };
    }>(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/proforma/send`, {
      cookies: ownerCookies,
      body: {
        recipient_email: 'buyer@test.ir',
        validity_days: 14,
        proforma_number: `PF-${targetOrder.order_number}`,
        include_stamp: true,
        include_signature: true,
        note: 'تسویه ظرف ۱۴ روز کاری',
      },
    });
    assert.equal(issued.status, 201);
    assert.equal(issued.body.data.proforma.proforma_number, `PF-${targetOrder.order_number}`);
    assert.equal(issued.body.data.proforma.validity_days, 14);
    assert.equal(issued.body.data.proforma.include_stamp, true);
    assert.equal(issued.body.data.proforma.include_signature, true);
    assert.ok(
      issued.body.data.order.events.some(
        (ev) => ev.event_type === 'proforma_sent' && ev.note.includes('مهر دیجیتال') && ev.note.includes('امضای دیجیتال'),
      ),
    );

    // 6) Verify audit log recorded
    const audits = await reqJson<{ data: Array<{ action: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/audit-logs?action=orders.proforma_sent',
      { cookies: ownerCookies },
    );
    assert.equal(audits.status, 200);
    assert.ok(audits.body.data.some((a) => a.action === 'orders.proforma_sent'));
  });

  it('13. Creates, validates, approves, rejects, and refunds item-level order returns with atomic inventory restock', async () => {
    // Seed a fresh customer + order with qty 2 of prodSimpleId so we can verify partial return + restock cleanly
    const retCustomer = await reqJson<{ data: { access_token: string } }>(
      baseUrl,
      'POST',
      '/api/v1/store/auth/register',
      { body: { full_name: 'مشتری مرجوعی', email: 'returns-test@test.ir', password: 'CustomerPassword123' } },
    );
    assert.equal(retCustomer.status, 201);
    const rToken = retCustomer.body.data.access_token;

    const rAddr = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/addresses', {
      headers: { Authorization: `Bearer ${rToken}` },
      body: {
        recipient_name: 'مشتری مرجوعی',
        province: 'تهران',
        city: 'تهران',
        address_line: 'خیابان آزادی پلاک ۹',
        postal_code: '1234567899',
        phone: '09120000099',
      },
    });
    assert.equal(rAddr.status, 201);

    const addCart = await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${rToken}` },
      body: { product_id: prodSimpleId, qty: 2 },
    });
    assert.equal(addCart.status, 201);

    const orderRes = await reqJson<{
      data: { id: string; order_number: string; total_rial: number; items: Array<{ id: string; qty: number }> };
    }>(baseUrl, 'POST', '/api/v1/store/checkout', {
      headers: { Authorization: `Bearer ${rToken}`, 'Idempotency-Key': 'idem-return-order-1' },
      body: { address_id: rAddr.body.data.id, shipping_method_id: shippingMethodId },
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.body.data.id;
    const orderItemId = orderRes.body.data.items[0].id;

    // Cannot create return on pending_payment order
    const earlyRet = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      cookies: ownerCookies,
      body: {
        items: [{ order_item_id: orderItemId, qty: 1 }],
        reason: 'درخواست زودهنگام',
      },
    });
    assert.equal(earlyRet.status, 409);

    // Confirm manual payment so order transitions to processing
    const paidRes = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/payments/manual`, {
      cookies: ownerCookies,
      body: { reference_code: 'RET-PAY-1001', note: 'پرداخت جهت تست مرجوعی' },
    });
    assert.equal(paidRes.status, 200);

    // Check stock right before return restock
    const prodBefore = await reqJson<{ data: { stock_qty: number } }>(
      baseUrl,
      'GET',
      `/api/v1/admin/products/${prodSimpleId}`,
      { cookies: ownerCookies },
    );
    assert.equal(prodBefore.status, 200);
    const stockBefore = prodBefore.body.data.stock_qty;

    // 1) RBAC checks: unauthenticated -> 401, author without orders.update -> 403
    const unauth = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      body: { items: [{ order_item_id: orderItemId, qty: 1 }], reason: 'معیوب' },
    });
    assert.equal(unauth.status, 401);

    const denied = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      cookies: authorCookies,
      body: { items: [{ order_item_id: orderItemId, qty: 1 }], reason: 'معیوب' },
    });
    assert.equal(denied.status, 403);

    // 2) Reject over-returning (> ordered qty 2)
    const overRet = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      cookies: ownerCookies,
      body: { items: [{ order_item_id: orderItemId, qty: 3 }], reason: 'تعداد بیش از حد' },
    });
    assert.equal(overRet.status, 422);

    // 3) Create return request for qty 1 (status: requested)
    const createRet = await reqJson<{
      data: {
        return_request: { id: string; status: string; refund_amount_rial: number; return_number: string };
        order: { returns: Array<{ id: string }>; events: Array<{ event_type: string }> };
      };
    }>(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      cookies: ownerCookies,
      body: {
        items: [{ order_item_id: orderItemId, qty: 1 }],
        reason: 'آسیب ظاهری بسته‌بندی',
        resolution: 'refund',
        refund_method: 'bank_transfer',
        restock_items: true,
      },
    });
    assert.equal(createRet.status, 201);
    const ret1Id = createRet.body.data.return_request.id;
    const ret1Refund = createRet.body.data.return_request.refund_amount_rial;
    assert.equal(createRet.body.data.return_request.status, 'requested');
    assert.ok(ret1Refund > 0);
    assert.ok(createRet.body.data.order.events.some((e) => e.event_type === 'return_requested'));

    // 4) Over-return check across active non-rejected returns (already 1 requested -> asking 2 must fail)
    const overSecond = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      cookies: ownerCookies,
      body: { items: [{ order_item_id: orderItemId, qty: 2 }], reason: 'تست سقف تجمعی' },
    });
    assert.equal(overSecond.status, 422);

    // 5) Create a second return request for qty 1 and reject it -> verify rejected cannot transition further
    const createRet2 = await reqJson<{
      data: { return_request: { id: string; status: string } };
    }>(baseUrl, 'POST', `/api/v1/admin/orders/${orderId}/returns`, {
      cookies: ownerCookies,
      body: { items: [{ order_item_id: orderItemId, qty: 1 }], reason: 'انصراف از خرید' },
    });
    assert.equal(createRet2.status, 201);
    const ret2Id = createRet2.body.data.return_request.id;

    const rejectRet2 = await reqJson<{ data: { return_request: { status: string; staff_note: string } } }>(
      baseUrl,
      'PATCH',
      `/api/v1/admin/orders/${orderId}/returns/${ret2Id}`,
      { cookies: ownerCookies, body: { status: 'rejected', staff_note: 'کالا استفاده شده بود' } },
    );
    assert.equal(rejectRet2.status, 200);
    assert.equal(rejectRet2.body.data.return_request.status, 'rejected');

    const badTransition = await reqJson(baseUrl, 'PATCH', `/api/v1/admin/orders/${orderId}/returns/${ret2Id}`, {
      cookies: ownerCookies,
      body: { status: 'approved' },
    });
    assert.equal(badTransition.status, 409);

    // 6) Approve then complete/refund ret1 -> verify order refunded_rial, payment status, restocked inventory, events & audit
    const approveRet1 = await reqJson<{ data: { return_request: { status: string } } }>(
      baseUrl,
      'PATCH',
      `/api/v1/admin/orders/${orderId}/returns/${ret1Id}`,
      { cookies: ownerCookies, body: { status: 'approved', staff_note: 'ارسال به انبار تایید شد' } },
    );
    assert.equal(approveRet1.status, 200);
    assert.equal(approveRet1.body.data.return_request.status, 'approved');

    const refundRet1 = await reqJson<{
      data: {
        return_request: { status: string; refund_reference: string };
        order: {
          refunded_rial: number;
          payments: Array<{ status: string; refunded_rial: number }>;
          events: Array<{ event_type: string }>;
        };
      };
    }>(baseUrl, 'PATCH', `/api/v1/admin/orders/${orderId}/returns/${ret1Id}`, {
      cookies: ownerCookies,
      body: {
        status: 'refunded',
        refund_amount_rial: ret1Refund,
        refund_method: 'card_to_card',
        refund_reference: 'REF-RET-9001',
        restock_items: true,
      },
    });
    assert.equal(refundRet1.status, 200);
    assert.equal(refundRet1.body.data.return_request.status, 'refunded');
    assert.equal(refundRet1.body.data.return_request.refund_reference, 'REF-RET-9001');
    assert.equal(refundRet1.body.data.order.refunded_rial, ret1Refund);
    assert.equal(refundRet1.body.data.order.payments[0].status, 'partially_refunded');
    assert.ok(refundRet1.body.data.order.events.some((e) => e.event_type === 'return_refunded'));

    // Stock should have incremented by 1
    const prodAfter = await reqJson<{ data: { stock_qty: number } }>(
      baseUrl,
      'GET',
      `/api/v1/admin/products/${prodSimpleId}`,
      { cookies: ownerCookies },
    );
    assert.equal(prodAfter.status, 200);
    assert.equal(prodAfter.body.data.stock_qty, stockBefore + 1);

    // Audit logs recorded
    const retAudits = await reqJson<{ data: Array<{ action: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/audit-logs?action=orders.return_refunded',
      { cookies: ownerCookies },
    );
    assert.equal(retAudits.status, 200);
    assert.ok(retAudits.body.data.some((a) => a.action === 'orders.return_refunded'));
  });

  it('14. Fetches bulk order details and issues/sends proforma invoices in bulk with RBAC, validation, and audit logs', async () => {
    const ordersList = await reqJson<{ data: Array<{ id: string; order_number: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/orders?limit=5',
      { cookies: ownerCookies },
    );
    assert.equal(ordersList.status, 200);
    assert.ok(ordersList.body.data.length >= 2, 'Expected at least 2 seeded orders');
    const selectedIds = ordersList.body.data.slice(0, 2).map((o) => o.id);

    // 1) RBAC checks
    const unauthDetails = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-details', {
      body: { order_ids: selectedIds },
    });
    assert.equal(unauthDetails.status, 401);

    const deniedDetails = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-details', {
      cookies: authorCookies,
      body: { order_ids: selectedIds },
    });
    assert.equal(deniedDetails.status, 403);

    const unauthSend = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-send', {
      body: { order_ids: selectedIds },
    });
    assert.equal(unauthSend.status, 401);

    const deniedSend = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-send', {
      cookies: authorCookies,
      body: { order_ids: selectedIds },
    });
    assert.equal(deniedSend.status, 403);

    // 2) Validation checks
    const emptyDetails = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-details', {
      cookies: ownerCookies,
      body: { order_ids: [] },
    });
    assert.equal(emptyDetails.status, 422);

    const tooMany = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-send', {
      cookies: ownerCookies,
      body: { order_ids: Array.from({ length: 51 }, (_, i) => `ord_${i}`) },
    });
    assert.equal(tooMany.status, 422);

    const badValidity = await reqJson(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-send', {
      cookies: ownerCookies,
      body: { order_ids: selectedIds, validity_days: 120 },
    });
    assert.equal(badValidity.status, 422);

    // 3) Bulk details returns hydrated orders
    const bulkDetails = await reqJson<{
      data: Array<{ id: string; items: unknown[]; customer: { email: string } | null }>;
    }>(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-details', {
      cookies: ownerCookies,
      body: { order_ids: selectedIds },
    });
    assert.equal(bulkDetails.status, 200);
    assert.equal(bulkDetails.body.data.length, 2);
    assert.ok(Array.isArray(bulkDetails.body.data[0].items));

    // 4) Bulk send issues valid orders and reports missing ID cleanly in failed[]
    const bulkSend = await reqJson<{
      data: {
        issued_count: number;
        failed_count: number;
        issued: Array<{ order_id: string; proforma_number: string }>;
        failed: Array<{ order_id: string; reason: string }>;
      };
    }>(baseUrl, 'POST', '/api/v1/admin/orders/proforma/bulk-send', {
      cookies: ownerCookies,
      body: {
        order_ids: [...selectedIds, 'ord_does_not_exist'],
        validity_days: 14,
        include_stamp: true,
        include_signature: true,
        note: 'ارسال دسته‌جمعی جهت تست',
      },
    });
    assert.equal(bulkSend.status, 201);
    assert.equal(bulkSend.body.data.issued_count, 2);
    assert.equal(bulkSend.body.data.failed_count, 1);
    assert.equal(bulkSend.body.data.failed[0].order_id, 'ord_does_not_exist');

    // 5) Verify bulk event recorded on order detail & audit log written
    const detailAfter = await reqJson<{ data: { events: Array<{ event_type: string; note: string }> } }>(
      baseUrl,
      'GET',
      `/api/v1/admin/orders/${selectedIds[0]}`,
      { cookies: ownerCookies },
    );
    assert.equal(detailAfter.status, 200);
    assert.ok(
      detailAfter.body.data.events.some(
        (ev) => ev.event_type === 'proforma_sent' && ev.note.includes('به‌صورت دسته‌جمعی'),
      ),
    );

    const bulkAudits = await reqJson<{ data: Array<{ action: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/audit-logs?action=orders.proforma_bulk_sent',
      { cookies: ownerCookies },
    );
    assert.equal(bulkAudits.status, 200);
    assert.ok(bulkAudits.body.data.some((a) => a.action === 'orders.proforma_bulk_sent'));
  });

  it('15. Issues, persists, validates, and deletes printable gift cards and custom notes on orders with RBAC and audit logs', async () => {
    const ordersList = await reqJson<{ data: Array<{ id: string; order_number: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/orders?limit=1',
      { cookies: ownerCookies },
    );
    assert.equal(ordersList.status, 200);
    const targetOrder = ordersList.body.data[0];
    assert.ok(targetOrder);

    // 1) RBAC checks
    const unauth = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/gift-cards`, {
      body: { recipient_name: 'سارا', message: 'تولدت مبارک' },
    });
    assert.equal(unauth.status, 401);

    const denied = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/gift-cards`, {
      cookies: authorCookies,
      body: { recipient_name: 'سارا', message: 'تولدت مبارک' },
    });
    assert.equal(denied.status, 403);

    // 2) Validation checks
    const badTheme = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/gift-cards`, {
      cookies: ownerCookies,
      body: { recipient_name: 'سارا', message: 'تولدت مبارک', theme: 'neon' },
    });
    assert.equal(badTheme.status, 422);

    const shortMsg = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/gift-cards`, {
      cookies: ownerCookies,
      body: { recipient_name: 'سارا', message: 'ا' },
    });
    assert.equal(shortMsg.status, 422);

    // 3) Create gift card
    const created = await reqJson<{
      data: {
        gift_card: { id: string; card_code: string; theme: string; recipient_name: string; show_amount: number };
        order: { gift_cards: Array<{ id: string }>; events: Array<{ event_type: string }> };
      };
    }>(baseUrl, 'POST', `/api/v1/admin/orders/${targetOrder.id}/gift-cards`, {
      cookies: ownerCookies,
      body: {
        recipient_name: 'سارا محمدی',
        sender_name: 'علی رضایی',
        message: 'تولدت مبارک! با بهترین آرزوها.',
        theme: 'gold',
        amount_rial: 5_000_000,
        show_amount: true,
        show_order_number: true,
      },
    });
    assert.equal(created.status, 201);
    const card = created.body.data.gift_card;
    assert.equal(card.recipient_name, 'سارا محمدی');
    assert.equal(card.theme, 'gold');
    assert.equal(card.show_amount, 1);
    assert.ok(card.card_code.startsWith(`GC-${targetOrder.order_number}-`));
    assert.ok(created.body.data.order.gift_cards.some((c) => c.id === card.id));
    assert.ok(created.body.data.order.events.some((e) => e.event_type === 'gift_card_issued'));

    // 4) Delete gift card + verify audit logs
    const deleted = await reqJson<{ data: { gift_cards: Array<{ id: string }> } }>(
      baseUrl,
      'DELETE',
      `/api/v1/admin/orders/${targetOrder.id}/gift-cards/${card.id}`,
      { cookies: ownerCookies },
    );
    assert.equal(deleted.status, 200);
    assert.ok(!deleted.body.data.gift_cards.some((c) => c.id === card.id));

    const gcAudits = await reqJson<{ data: Array<{ action: string }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/audit-logs?action=orders.gift_card_issued',
      { cookies: ownerCookies },
    );
    assert.equal(gcAudits.status, 200);
    assert.ok(gcAudits.body.data.some((a) => a.action === 'orders.gift_card_issued'));
  });

  it('16. Streams live system & audit logs over SSE with RBAC protection and secret redaction', async () => {
    // 1) Unauthenticated and unauthorized staff without audit.view must be rejected
    const unauthSnap = await reqJson(baseUrl, 'GET', '/api/v1/admin/audit-logs/live-snapshot');
    assert.equal(unauthSnap.status, 401);
    const deniedSnap = await reqJson(baseUrl, 'GET', '/api/v1/admin/audit-logs/live-snapshot', {
      cookies: authorCookies,
    });
    assert.equal(deniedSnap.status, 403);

    const unauthStream = await fetch(`${baseUrl}/api/v1/admin/audit-logs/stream`);
    assert.equal(unauthStream.status, 401);
    const deniedStream = await fetch(`${baseUrl}/api/v1/admin/audit-logs/stream`, {
      headers: {
        Cookie: Object.entries(authorCookies)
          .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
          .join('; '),
      },
    });
    assert.equal(deniedStream.status, 403);

    // 2) Trigger a request containing a sensitive query param + a structured log with sensitive keys -> must be redacted
    await reqJson(baseUrl, 'GET', '/api/v1/store/products?token=TopSecretValue999');
    appInst.liveLogs.publishSystemLog({
      level: 'info',
      source: 'security',
      event: 'test.redaction_check',
      message: 'بررسی پالایش کلیدهای محرمانه',
      path: '/api/v1/callback?token=SecretQuery123',
      meta: { password: 'SecretPassword456', api_key: 'Key789', safe_note: 'visible' },
    });

    const snapRes = await reqJson<{
      data: {
        logs: Array<{ id: string; event: string; path: string | null; source: string; meta: Record<string, unknown> }>;
        stats: { buffered_total: number };
      };
    }>(baseUrl, 'GET', '/api/v1/admin/audit-logs/live-snapshot?limit=50', { cookies: ownerCookies });
    assert.equal(snapRes.status, 200);
    assert.ok(snapRes.body.data.stats.buffered_total >= 1);
    const serializedLogs = JSON.stringify(snapRes.body.data.logs);
    assert.ok(!serializedLogs.includes('TopSecretValue999'), 'Sensitive query param must not leak in HTTP logs');
    assert.ok(!serializedLogs.includes('SecretQuery123'), 'Sensitive query param in path must be redacted');
    assert.ok(!serializedLogs.includes('SecretPassword456'), 'Sensitive password meta must be redacted');
    assert.ok(!serializedLogs.includes('Key789'), 'Sensitive api_key meta must be redacted');
    const redactedEntry = snapRes.body.data.logs.find((l) => l.event === 'test.redaction_check');
    assert.ok(redactedEntry);
    assert.equal(redactedEntry.path, '/api/v1/callback?token=[REDACTED]');
    assert.equal(redactedEntry.meta.password, '[REDACTED]');
    assert.equal(redactedEntry.meta.api_key, '[REDACTED]');
    assert.equal(redactedEntry.meta.safe_note, 'visible');

    // 3) Connect real SSE stream and verify init + real-time audit_event & system_log frames arrive over the wire
    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs/stream`, {
      headers: {
        Cookie: Object.entries(ownerCookies)
          .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
          .join('; '),
      },
      signal: controller.signal,
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
    assert.ok(sseRes.body);

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    async function waitForSseMatch(predicate: (text: string) => boolean): Promise<void> {
      const deadline = Date.now() + 4000;
      while (!predicate(sseBuffer)) {
        if (Date.now() > deadline) {
          throw new Error(`Timed out waiting for SSE chunk. Buffer:\n${sseBuffer}`);
        }
        const chunkPromise = reader.read();
        const timeoutPromise = new Promise<{ done: true; value: undefined }>((resolve) =>
          setTimeout(() => resolve({ done: true, value: undefined }), 500),
        );
        const { done, value } = await Promise.race([chunkPromise, timeoutPromise]);
        if (value) {
          sseBuffer += decoder.decode(value, { stream: true });
        } else if (done && predicate(sseBuffer)) {
          break;
        }
      }
    }

    try {
      await waitForSseMatch((txt) => txt.includes('event: init'));

      // Perform a real admin mutation that writes an audit record + HTTP log while SSE stream is open
      const ordersList = await reqJson<{ data: Array<{ id: string }> }>(
        baseUrl,
        'GET',
        '/api/v1/admin/orders?limit=1',
        { cookies: ownerCookies },
      );
      assert.equal(ordersList.status, 200);
      const ordId = ordersList.body.data[0].id;

      const gcRes = await reqJson<{ data: { gift_card: { id: string } } }>(
        baseUrl,
        'POST',
        `/api/v1/admin/orders/${ordId}/gift-cards`,
        {
          cookies: ownerCookies,
          body: {
            recipient_name: 'مانیتورینگ زنده',
            message: 'تست رویداد زنده ممیزی در استریم SSE',
            theme: 'navy',
          },
        },
      );
      assert.equal(gcRes.status, 201);

      await waitForSseMatch(
        (txt) => txt.includes('event: audit_event') && txt.includes('orders.gift_card_issued'),
      );
      await waitForSseMatch((txt) => txt.includes('event: system_log'));

      // Clean up test gift card
      await reqJson(baseUrl, 'DELETE', `/api/v1/admin/orders/${ordId}/gift-cards/${gcRes.body.data.gift_card.id}`, {
        cookies: ownerCookies,
      });
    } finally {
      controller.abort();
      await reader.cancel().catch(() => undefined);
    }
  });

  it('17. Tracks storefront funnel stages (product_view -> add_to_cart -> checkout -> payment) and computes conversion percentages', async () => {
    // 1) Create a fresh published product & customer for isolated funnel measurement
    const prodRes = await reqJson<{ data: { id: string; slug: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'کالای تست قیف تبدیل',
        sku: 'FUNNEL-PRD-1',
        status: 'published',
        regular_price_rial: 1_500_000,
        manage_stock: true,
        stock_qty: 20,
      },
    });
    assert.equal(prodRes.status, 201);
    const prodId = prodRes.body.data.id;
    const prodSlug = prodRes.body.data.slug;

    const custReg = await reqJson<{ data: { access_token: string } }>(baseUrl, 'POST', '/api/v1/store/auth/register', {
      body: { full_name: 'مشتری قیف', email: 'funnel-cust@test.ir', password: 'CustomerPassword123' },
    });
    assert.equal(custReg.status, 201);
    const token = custReg.body.data.access_token;

    const addrRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/addresses', {
      headers: { Authorization: `Bearer ${token}` },
      body: {
        recipient_name: 'مشتری قیف',
        province: 'تهران',
        city: 'تهران',
        address_line: 'خیابان آزادی پلاک ۱۰',
        postal_code: '1234567895',
        phone: '09120000099',
      },
    });
    assert.equal(addrRes.status, 201);

    // 2) Record 4 product views (3 via GET product slug + 1 via public analytics beacon)
    for (let i = 0; i < 3; i++) {
      const viewRes = await reqJson(baseUrl, 'GET', `/api/v1/store/products/${prodSlug}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(viewRes.status, 200);
    }
    const beaconRes = await reqJson(baseUrl, 'POST', '/api/v1/store/analytics/funnel-event', {
      headers: { Authorization: `Bearer ${token}` },
      body: { stage: 'product_view', product_id: prodId },
    });
    assert.equal(beaconRes.status, 201);

    // Reject invalid stage names on public funnel endpoint
    const badBeacon = await reqJson(baseUrl, 'POST', '/api/v1/store/analytics/funnel-event', {
      body: { stage: 'payment_completed' },
    });
    assert.equal(badBeacon.status, 422);

    // 3) Add to cart, checkout, and complete manual payment
    const addCartRes = await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
      headers: { Authorization: `Bearer ${token}` },
      body: { product_id: prodId, qty: 1 },
    });
    assert.equal(addCartRes.status, 201);

    const coRes = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/checkout', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'idem-funnel-order-001' },
      body: { address_id: addrRes.body.data.id, shipping_method_id: shippingMethodId },
    });
    assert.equal(coRes.status, 201);

    const paidRes = await reqJson(baseUrl, 'POST', `/api/v1/admin/orders/${coRes.body.data.id}/payments/manual`, {
      cookies: ownerCookies,
      body: { reference_code: 'FNL-PAY-01', note: 'پرداخت تست قیف' },
    });
    assert.equal(paidRes.status, 200);

    // 4) Fetch dashboard & sales reports with preset=today and verify funnel percentages
    type FunnelResp = {
      stages: Array<{
        key: string;
        count: number;
        percent_of_top: number;
        conversion_from_prev_percent: number;
        dropoff_percent: number;
        dropoff_count: number;
      }>;
      overall_conversion_percent: number;
      view_to_cart_percent: number;
      cart_to_checkout_percent: number;
      checkout_to_payment_percent: number;
      cart_abandonment_percent: number;
    };

    const dashRes = await reqJson<{ data: { conversion_funnel: FunnelResp } }>(
      baseUrl,
      'GET',
      '/api/v1/admin/reports/dashboard?preset=today',
      { cookies: ownerCookies },
    );
    assert.equal(dashRes.status, 200);

    const salesRes = await reqJson<{ data: { conversion_funnel: FunnelResp } }>(
      baseUrl,
      'GET',
      '/api/v1/admin/reports/sales?group_by=hour&calendar=jalali&preset=today',
      { cookies: ownerCookies },
    );
    assert.equal(salesRes.status, 200);

    for (const funnel of [dashRes.body.data.conversion_funnel, salesRes.body.data.conversion_funnel]) {
      assert.equal(funnel.stages.length, 4);
      assert.deepEqual(
        funnel.stages.map((s) => s.key),
        ['product_view', 'add_to_cart', 'checkout_started', 'payment_completed'],
      );
      const [sView, sCart, sCheckout, sPaid] = funnel.stages;
      assert.ok(sView.count >= 4, `Expected >=4 product_view events, got ${sView.count}`);
      assert.ok(sCart.count >= 1, `Expected >=1 add_to_cart event, got ${sCart.count}`);
      assert.ok(sCheckout.count >= 1, `Expected >=1 checkout_started event, got ${sCheckout.count}`);
      assert.ok(sPaid.count >= 1, `Expected >=1 payment_completed event, got ${sPaid.count}`);
      assert.equal(sView.percent_of_top, 100);
      assert.ok(funnel.overall_conversion_percent > 0 && funnel.overall_conversion_percent <= 100);
      assert.ok(funnel.checkout_to_payment_percent > 0 && funnel.checkout_to_payment_percent <= 100);
      assert.equal(sCheckout.dropoff_percent + sCheckout.conversion_from_prev_percent <= 100.1, true);
    }
  });

  it('18. Returns Jalali monthly and quarterly revenue analysis breakdowns and supports group_by=quarter', async () => {
    interface RevRow {
      key: string;
      label: string;
      short_label: string;
      period_months_label?: string;
      orders_count: number;
      paid_orders_count: number;
      gross_revenue_rial: number;
      refunded_rial: number;
      revenue_rial: number;
      avg_order_value_rial: number;
      share_percent: number;
      growth_percent: number | null;
    }
    interface RevAnalysis {
      monthly: RevRow[];
      quarterly: RevRow[];
    }

    const dashRes = await reqJson<{ data: { revenue_analysis: RevAnalysis } }>(
      baseUrl,
      'GET',
      '/api/v1/admin/reports/dashboard?months=6',
      { cookies: ownerCookies },
    );
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.body.data.revenue_analysis.monthly.length, 6);
    assert.equal(dashRes.body.data.revenue_analysis.quarterly.length, 4);

    const salesQuarterRes = await reqJson<{
      data: {
        timeseries: { key: string; label: string; orders_count: number; revenue_rial: number }[];
        revenue_analysis: RevAnalysis;
      };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/sales?group_by=quarter&calendar=jalali&preset=this_year', {
      cookies: ownerCookies,
    });
    assert.equal(salesQuarterRes.status, 200);
    assert.ok(salesQuarterRes.body.data.timeseries.length >= 1 && salesQuarterRes.body.data.timeseries.length <= 4);
    assert.match(salesQuarterRes.body.data.timeseries[0].key, /^\d{4}-Q[1-4]$/);
    assert.equal(salesQuarterRes.body.data.revenue_analysis.monthly.length, 12);
    assert.equal(salesQuarterRes.body.data.revenue_analysis.quarterly.length, 4);

    for (const qRow of salesQuarterRes.body.data.revenue_analysis.quarterly) {
      assert.match(qRow.key, /^\d{4}-Q[1-4]$/);
      assert.ok(qRow.period_months_label && qRow.period_months_label.length > 0);
      assert.equal(qRow.gross_revenue_rial - qRow.refunded_rial, qRow.revenue_rial);
    }

    const latestQuarter = salesQuarterRes.body.data.revenue_analysis.quarterly[3];
    assert.ok(latestQuarter.revenue_rial > 0, 'Active quarter should aggregate revenue from orders');
    assert.equal(salesQuarterRes.body.data.revenue_analysis.quarterly[0].growth_percent, null);
    const totalShare = salesQuarterRes.body.data.revenue_analysis.quarterly.reduce((s, r) => s + r.share_percent, 0);
    assert.ok(totalShare >= 99.5 && totalShare <= 100.5, `Expected quarter shares sum ~100%, got ${totalShare}`);
  });

  it('19. Filters conversion funnel independently by today, this_month, and last_3_months with RBAC checks', async () => {
    const authorDashFunnel = await reqJson<{
      data: { range: string; label: string; funnel: { stages: { key: string; count: number }[] } };
    }>(baseUrl, 'GET', '/api/v1/admin/reports/dashboard/funnel?range=today', { cookies: authorCookies });
    assert.equal(authorDashFunnel.status, 200);
    assert.equal(authorDashFunnel.body.data.range, 'today');
    assert.equal(authorDashFunnel.body.data.funnel.stages.length, 4);

    const authorSalesFunnel = await reqJson(baseUrl, 'GET', '/api/v1/admin/reports/sales/funnel?range=today', {
      cookies: authorCookies,
    });
    assert.equal(authorSalesFunnel.status, 403);

    for (const r of ['today', 'this_month', 'last_3_months'] as const) {
      const res = await reqJson<{
        data: { range: string; label: string; from_iso: string; to_iso: string; funnel: { stages: unknown[] } };
      }>(baseUrl, 'GET', `/api/v1/admin/reports/sales/funnel?range=${r}`, { cookies: ownerCookies });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.range, r);
      assert.ok(res.body.data.label.length > 0);
      assert.ok(new Date(res.body.data.from_iso) < new Date(res.body.data.to_iso));
      assert.equal(res.body.data.funnel.stages.length, 4);
    }
  });

  it('20. Streams real-time SSE notifications for new orders and non-spam blog comments with auth and spam filtering', async () => {
    // 1) Unauthenticated SSE & recent endpoints must return 401
    const unauthStream = await fetch(`${baseUrl}/api/v1/admin/notifications/stream`);
    assert.equal(unauthStream.status, 401);
    const unauthRecent = await reqJson(baseUrl, 'GET', '/api/v1/admin/notifications/recent');
    assert.equal(unauthRecent.status, 401);

    // 2) Ensure we have a published blog post to comment on
    const postRes = await reqJson<{ data: { id: string; slug: string; title: string } }>(
      baseUrl,
      'POST',
      '/api/v1/admin/blog/posts',
      {
        cookies: ownerCookies,
        body: {
          title: 'مقاله تست اعلان زنده',
          status: 'published',
          content_json: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'محتوای آزمایشی برای بررسی اعلان دیدگاه.' }] }],
          },
        },
      },
    );
    assert.equal(postRes.status, 201);
    const postSlug = postRes.body.data.slug;

    // 3) Connect real SSE stream as owner
    const cookieHeader = Object.entries(ownerCookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
    const abortCtrl = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/v1/admin/notifications/stream`, {
      headers: { Cookie: cookieHeader },
      signal: abortCtrl.signal,
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /^text\/event-stream/i);

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const receivedEvents: Array<{ event: string; data: Record<string, unknown> }> = [];

    const readUntil = async (predicate: () => boolean, timeoutMs = 4000) => {
      const deadline = Date.now() + timeoutMs;
      while (!predicate()) {
        if (Date.now() > deadline) {
          throw new Error(`Timed out waiting for SSE event. Received: ${JSON.stringify(receivedEvents)}`);
        }
        const chunk = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('SSE read timeout')), Math.max(100, deadline - Date.now())),
          ),
        ]);
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let sepIdx: number;
        while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          let eventName = 'message';
          let dataRaw = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
          }
          if (dataRaw) {
            receivedEvents.push({ event: eventName, data: JSON.parse(dataRaw) as Record<string, unknown> });
          }
        }
      }
    };

    try {
      await readUntil(() => receivedEvents.some((e) => e.event === 'init'));

      // 4) Trigger real checkout -> expects order_created SSE event
      const ntfCust = await reqJson<{ data: { access_token: string } }>(
        baseUrl,
        'POST',
        '/api/v1/store/auth/register',
        { body: { full_name: 'سارا اعلان‌تست', email: 'notif-order@test.ir', password: 'CustomerPassword123' } },
      );
      assert.equal(ntfCust.status, 201);
      const nToken = ntfCust.body.data.access_token;

      const nAddr = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/store/addresses', {
        headers: { Authorization: `Bearer ${nToken}` },
        body: {
          recipient_name: 'سارا اعلان‌تست',
          province: 'تهران',
          city: 'تهران',
          address_line: 'خیابان ولیعصر پلاک ۱۲',
          postal_code: '1234567812',
          phone: '09120000112',
        },
      });
      assert.equal(nAddr.status, 201);

      await reqJson(baseUrl, 'POST', '/api/v1/store/cart/items', {
        headers: { Authorization: `Bearer ${nToken}` },
        body: { product_id: prodSimpleId, qty: 1 },
      });

      const orderRes = await reqJson<{ data: { id: string; order_number: string } }>(
        baseUrl,
        'POST',
        '/api/v1/store/checkout',
        {
          headers: { Authorization: `Bearer ${nToken}`, 'Idempotency-Key': 'idem-notif-order-1' },
          body: { address_id: nAddr.body.data.id, shipping_method_id: shippingMethodId },
        },
      );
      assert.equal(orderRes.status, 201);

      await readUntil(() =>
        receivedEvents.some(
          (e) => e.event === 'notification' && e.data.type === 'order_created' && e.data.order_id === orderRes.body.data.id,
        ),
      );
      const orderNotif = receivedEvents.find(
        (e) => e.event === 'notification' && e.data.type === 'order_created' && e.data.order_id === orderRes.body.data.id,
      )!.data;
      assert.equal(orderNotif.order_number, orderRes.body.data.order_number);
      assert.equal(orderNotif.customer_name, 'سارا اعلان‌تست');
      assert.equal('email' in orderNotif, false);
      assert.equal('phone' in orderNotif, false);

      // 5) Submit honeypot spam comment -> must NOT emit any notification
      const spamRes = await reqJson(baseUrl, 'POST', `/api/v1/store/blog/posts/${postSlug}/comments`, {
        body: {
          author_name: 'ربات هرزنامه',
          author_email: 'bot@spam.example',
          body: 'این یک دیدگاه هرزنامه تستی است.',
          website: 'http://spam.example',
        },
      });
      assert.equal(spamRes.status, 201);

      // 6) Submit legitimate public comment -> expects comment_created SSE event
      const validComment = await reqJson<{ data: { id: string } }>(
        baseUrl,
        'POST',
        `/api/v1/store/blog/posts/${postSlug}/comments`,
        {
          body: {
            author_name: 'رضا خواننده',
            author_email: 'reza-reader@test.ir',
            body: 'مطلب بسیار مفید و کاملی بود، سپاس از شما.',
          },
        },
      );
      assert.equal(validComment.status, 201);

      await readUntil(() =>
        receivedEvents.some(
          (e) =>
            e.event === 'notification' &&
            e.data.type === 'comment_created' &&
            e.data.comment_id === validComment.body.data.id,
        ),
      );
      const commentNotifs = receivedEvents.filter((e) => e.event === 'notification' && e.data.type === 'comment_created');
      assert.equal(commentNotifs.length, 1, 'Honeypot spam comment must not emit a live notification');
      assert.equal(commentNotifs[0].data.author_name, 'رضا خواننده');
      assert.equal('author_email' in commentNotifs[0].data, false);
      assert.equal('ip' in commentNotifs[0].data, false);

      // 7) Snapshot endpoint returns both recent notifications
      const recentRes = await reqJson<{ data: { notifications: Array<{ type: string }> } }>(
        baseUrl,
        'GET',
        '/api/v1/admin/notifications/recent',
        { cookies: ownerCookies },
      );
      assert.equal(recentRes.status, 200);
      assert.ok(recentRes.body.data.notifications.some((n) => n.type === 'order_created'));
      assert.ok(recentRes.body.data.notifications.some((n) => n.type === 'comment_created'));
    } finally {
      abortCtrl.abort();
      await reader.cancel().catch(() => {});
    }
  });

  it('21. Updates blog categories, blog tags, and store categories with RBAC, 404, and cycle checks', async () => {
    // 1) Blog category create & update
    const bCat = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/blog/categories', {
      cookies: ownerCookies,
      body: { name: 'دسته قدیمی', slug: 'old-bcat', description: 'توضیح اولیه' },
    });
    assert.equal(bCat.status, 201);

    const bCatDenied = await reqJson(baseUrl, 'PUT', `/api/v1/admin/blog/categories/${bCat.body.data.id}`, {
      cookies: authorCookies,
      body: { name: 'تغییر غیرمجاز' },
    });
    assert.equal(bCatDenied.status, 403);

    const bCatUpdated = await reqJson<{ data: { id: string; name: string; slug: string; description: string } }>(
      baseUrl,
      'PUT',
      `/api/v1/admin/blog/categories/${bCat.body.data.id}`,
      {
        cookies: ownerCookies,
        body: { name: 'دسته جدید', slug: 'new-bcat', description: 'توضیح ویرایش‌شده' },
      },
    );
    assert.equal(bCatUpdated.status, 200);
    assert.equal(bCatUpdated.body.data.name, 'دسته جدید');
    assert.equal(bCatUpdated.body.data.slug, 'new-bcat');
    assert.equal(bCatUpdated.body.data.description, 'توضیح ویرایش‌شده');

    const bCatMissing = await reqJson(baseUrl, 'PUT', '/api/v1/admin/blog/categories/bcat_missing', {
      cookies: ownerCookies,
      body: { name: 'تست ناموجود' },
    });
    assert.equal(bCatMissing.status, 404);

    // 2) Blog tag create & update
    const bTag = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/blog/tags', {
      cookies: ownerCookies,
      body: { name: 'برچسب قدیم' },
    });
    assert.equal(bTag.status, 201);

    const bTagDenied = await reqJson(baseUrl, 'PUT', `/api/v1/admin/blog/tags/${bTag.body.data.id}`, {
      cookies: authorCookies,
      body: { name: 'تغییر غیرمجاز' },
    });
    assert.equal(bTagDenied.status, 403);

    const bTagUpdated = await reqJson<{ data: { id: string; name: string; slug: string } }>(
      baseUrl,
      'PUT',
      `/api/v1/admin/blog/tags/${bTag.body.data.id}`,
      {
        cookies: ownerCookies,
        body: { name: 'برچسب ویرایش‌شده', slug: 'edited-tag' },
      },
    );
    assert.equal(bTagUpdated.status, 200);
    assert.equal(bTagUpdated.body.data.name, 'برچسب ویرایش‌شده');
    assert.equal(bTagUpdated.body.data.slug, 'edited-tag');

    const bTagMissing = await reqJson(baseUrl, 'PUT', '/api/v1/admin/blog/tags/btag_missing', {
      cookies: ownerCookies,
      body: { name: 'تست ناموجود' },
    });
    assert.equal(bTagMissing.status, 404);

    // 3) Store category update & cycle protection
    const parentCat = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/categories', {
      cookies: ownerCookies,
      body: { name: 'دسته والد تست', sort_order: 1 },
    });
    assert.equal(parentCat.status, 201);
    const childCat = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/categories', {
      cookies: ownerCookies,
      body: { name: 'دسته فرزند تست', parent_id: parentCat.body.data.id, sort_order: 2 },
    });
    assert.equal(childCat.status, 201);

    const cycleRes = await reqJson(baseUrl, 'PUT', `/api/v1/admin/categories/${parentCat.body.data.id}`, {
      cookies: ownerCookies,
      body: { parent_id: childCat.body.data.id },
    });
    assert.equal(cycleRes.status, 422);

    const storeCatUpdated = await reqJson<{ data: { id: string; name: string; slug: string; sort_order: number; description: string } }>(
      baseUrl,
      'PUT',
      `/api/v1/admin/categories/${parentCat.body.data.id}`,
      {
        cookies: ownerCookies,
        body: { name: 'دسته والد بروزشده', slug: 'updated-parent-cat', sort_order: 5, description: 'شرح جدید' },
      },
    );
    assert.equal(storeCatUpdated.status, 200);
    assert.equal(storeCatUpdated.body.data.name, 'دسته والد بروزشده');
    assert.equal(storeCatUpdated.body.data.slug, 'updated-parent-cat');
    assert.equal(storeCatUpdated.body.data.sort_order, 5);
    assert.equal(storeCatUpdated.body.data.description, 'شرح جدید');
  });

  it('22. Filters inventory ledger movements by direction (in/out), search query (name/SKU/reason), and product_id', async () => {
    const prodA = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'کوزه لعابی فیلترتست',
        sku: 'INV-FILT-A',
        product_type: 'simple',
        status: 'published',
        regular_price_rial: 500_000,
        manage_stock: true,
        stock_qty: 20,
        low_stock_threshold: 5,
      },
    });
    assert.equal(prodA.status, 201);

    const prodB = await reqJson<{ data: { id: string } }>(baseUrl, 'POST', '/api/v1/admin/products', {
      cookies: ownerCookies,
      body: {
        name: 'سینی مسی فیلترتست',
        sku: 'INV-FILT-B',
        product_type: 'simple',
        status: 'published',
        regular_price_rial: 800_000,
        manage_stock: true,
        stock_qty: 10,
        low_stock_threshold: 3,
      },
    });
    assert.equal(prodB.status, 201);

    const adjIn = await reqJson(baseUrl, 'POST', '/api/v1/admin/inventory/adjust', {
      cookies: ownerCookies,
      body: { product_id: prodA.body.data.id, delta: 7, reason: 'شارژ ویژه انبار پاییز' },
    });
    assert.equal(adjIn.status, 201);

    const adjOut = await reqJson(baseUrl, 'POST', '/api/v1/admin/inventory/adjust', {
      cookies: ownerCookies,
      body: { product_id: prodA.body.data.id, delta: -4, reason: 'آسیب‌دیدگی حمل‌ونقل' },
    });
    assert.equal(adjOut.status, 201);

    const adjB = await reqJson(baseUrl, 'POST', '/api/v1/admin/inventory/adjust', {
      cookies: ownerCookies,
      body: { product_id: prodB.body.data.id, delta: 3, reason: 'ورود کارگاه مسی' },
    });
    assert.equal(adjB.status, 201);

    const inOnly = await reqJson<{ data: Array<{ product_id: string; delta: number; reason: string }> }>(
      baseUrl,
      'GET',
      `/api/v1/admin/inventory/movements?product_id=${prodA.body.data.id}&direction=in`,
      { cookies: ownerCookies },
    );
    assert.equal(inOnly.status, 200);
    assert.ok(inOnly.body.data.length >= 1);
    assert.ok(inOnly.body.data.every((m) => m.product_id === prodA.body.data.id && m.delta > 0));
    assert.ok(inOnly.body.data.some((m) => m.reason === 'شارژ ویژه انبار پاییز'));

    const outOnly = await reqJson<{ data: Array<{ product_id: string; delta: number; reason: string }> }>(
      baseUrl,
      'GET',
      `/api/v1/admin/inventory/movements?product_id=${prodA.body.data.id}&direction=out`,
      { cookies: ownerCookies },
    );
    assert.equal(outOnly.status, 200);
    assert.ok(outOnly.body.data.length >= 1);
    assert.ok(outOnly.body.data.every((m) => m.product_id === prodA.body.data.id && m.delta < 0));
    assert.ok(outOnly.body.data.some((m) => m.reason === 'آسیب‌دیدگی حمل‌ونقل'));

    const bySku = await reqJson<{ data: Array<{ product_id: string; delta: number }> }>(
      baseUrl,
      'GET',
      '/api/v1/admin/inventory/movements?q=INV-FILT-B',
      { cookies: ownerCookies },
    );
    assert.equal(bySku.status, 200);
    assert.equal(bySku.body.data.length, 1);
    assert.equal(bySku.body.data[0].product_id, prodB.body.data.id);
    assert.equal(bySku.body.data[0].delta, 3);

    const byReason = await reqJson<{ data: Array<{ product_id: string; reason: string }> }>(
      baseUrl,
      'GET',
      `/api/v1/admin/inventory/movements?q=${encodeURIComponent('آسیب‌دیدگی حمل‌ونقل')}`,
      { cookies: ownerCookies },
    );
    assert.equal(byReason.status, 200);
    assert.equal(byReason.body.data.length, 1);
    assert.equal(byReason.body.data[0].product_id, prodA.body.data.id);
  });
});




