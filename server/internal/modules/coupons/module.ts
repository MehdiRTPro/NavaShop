import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { asyncHandler } from '../../platform/middleware.ts';
import { buildPaginatedResponse, parsePagination, type PaginationParams } from '../../platform/pagination.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';

export type DiscountType = 'percent' | 'fixed_rial';
export type TargetAssignMode = 'replace' | 'add' | 'clear';

export interface CouponRow {
  id: string;
  code: string;
  discount_type: DiscountType;
  amount: number;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit: number | null;
  usage_count: number;
  per_customer_limit: number | null;
  min_cart_total_rial: number | null;
  max_cart_total_rial: number | null;
  product_ids_json: string;
  category_ids_json: string;
  customer_ids_json: string;
  exclude_sale_items: number;
  free_shipping: number;
  is_active: number;
  created_at: string;
}

export interface TargetCategorySummary {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
}

export interface TargetCustomerSummary {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_active: number;
}

export interface CouponAdminView extends CouponRow {
  product_ids: string[];
  category_ids: string[];
  customer_ids: string[];
  target_categories: { id: string; name: string }[];
  target_customers: { id: string; full_name: string; email: string }[];
}

export interface CouponEvalItem {
  product_id: string;
  category_ids: string[];
  is_on_sale: boolean;
  line_total_rial: number;
}

export interface CouponActor {
  userId: string;
  email: string;
  ip?: string;
  requestId?: string;
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const val = typeof item === 'string' ? item.trim() : String(item ?? '').trim();
      if (val && !seen.has(val)) {
        seen.add(val);
        out.push(val);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function normalizeIdList(raw: unknown, label: string, maxItems = 200): string[] {
  if (!Array.isArray(raw)) {
    throw Errors.validation(`${label} باید به صورت لیست ارسال شود.`);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw Errors.validation(`شناسه نامعتبر در ${label}.`);
    }
    const val = item.trim();
    if (!val || val.length > 64) {
      throw Errors.validation(`شناسه نامعتبر در ${label}.`);
    }
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  if (out.length > maxItems) {
    throw Errors.validation(`تعداد موارد انتخاب‌شده در ${label} نمی‌تواند بیش از ${maxItems} باشد.`);
  }
  return out;
}

export class CouponsRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }

  list(pg: PaginationParams) {
    const total = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM coupons')?.cnt ?? 0;
    const rows = this.db.all<CouponRow>(
      `SELECT * FROM coupons ORDER BY ${pg.sortBy} ${pg.sortDir} LIMIT ? OFFSET ?`,
      pg.limit,
      pg.offset,
    );
    return { rows, total };
  }

  getById(id: string): CouponRow | null {
    return this.db.get<CouponRow>('SELECT * FROM coupons WHERE id = ?', id) ?? null;
  }

  getByIds(ids: string[]): CouponRow[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    return this.db.all<CouponRow>(`SELECT * FROM coupons WHERE id IN (${placeholders})`, ...ids);
  }

  getByCode(code: string): CouponRow | null {
    return this.db.get<CouponRow>('SELECT * FROM coupons WHERE code = ?', code) ?? null;
  }

  countCustomerRedemptions(couponId: string, customerId: string): number {
    return (
      this.db.get<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE coupon_id = ? AND customer_id = ?',
        couponId,
        customerId,
      )?.cnt ?? 0
    );
  }

  atomicIncrementUsage(couponId: string): boolean {
    const res = this.db.run(
      `UPDATE coupons
       SET usage_count = usage_count + 1
       WHERE id = ? AND is_active = 1 AND (usage_limit IS NULL OR usage_count < usage_limit)`,
      couponId,
    );
    return Number(res.changes) === 1;
  }

  recordRedemption(id: string, couponId: string, customerId: string, orderId: string, nowIso: string): void {
    this.db.run(
      'INSERT INTO coupon_redemptions (id, coupon_id, customer_id, order_id, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      couponId,
      customerId,
      orderId,
      nowIso,
    );
  }

  create(row: CouponRow): void {
    this.db.run(
      `INSERT INTO coupons (
        id, code, discount_type, amount, starts_at, expires_at, usage_limit, usage_count, per_customer_limit,
        min_cart_total_rial, max_cart_total_rial, product_ids_json, category_ids_json, customer_ids_json,
        exclude_sale_items, free_shipping, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.code,
      row.discount_type,
      row.amount,
      row.starts_at,
      row.expires_at,
      row.usage_limit,
      row.usage_count,
      row.per_customer_limit,
      row.min_cart_total_rial,
      row.max_cart_total_rial,
      row.product_ids_json,
      row.category_ids_json,
      row.customer_ids_json,
      row.exclude_sale_items,
      row.free_shipping,
      row.is_active,
      row.created_at,
    );
  }

  update(row: CouponRow): void {
    this.db.run(
      `UPDATE coupons SET
        code = ?, discount_type = ?, amount = ?, starts_at = ?, expires_at = ?, usage_limit = ?, per_customer_limit = ?,
        min_cart_total_rial = ?, max_cart_total_rial = ?, product_ids_json = ?, category_ids_json = ?, customer_ids_json = ?,
        exclude_sale_items = ?, free_shipping = ?, is_active = ?
       WHERE id = ?`,
      row.code,
      row.discount_type,
      row.amount,
      row.starts_at,
      row.expires_at,
      row.usage_limit,
      row.per_customer_limit,
      row.min_cart_total_rial,
      row.max_cart_total_rial,
      row.product_ids_json,
      row.category_ids_json,
      row.customer_ids_json,
      row.exclude_sale_items,
      row.free_shipping,
      row.is_active,
      row.id,
    );
  }

  updateTargets(id: string, categoryIdsJson: string, customerIdsJson: string): void {
    this.db.run(
      'UPDATE coupons SET category_ids_json = ?, customer_ids_json = ? WHERE id = ?',
      categoryIdsJson,
      customerIdsJson,
      id,
    );
  }

  delete(id: string): void {
    this.db.run('DELETE FROM coupons WHERE id = ?', id);
  }

  listTargetCategories(): TargetCategorySummary[] {
    return this.db.all<TargetCategorySummary>(
      'SELECT id, name, slug, parent_id FROM product_categories ORDER BY sort_order ASC, name ASC',
    );
  }

  listTargetCustomers(search?: string): TargetCustomerSummary[] {
    const clean = search ? normalizePersianText(search).trim() : '';
    if (clean) {
      const like = `%${clean}%`;
      return this.db.all<TargetCustomerSummary>(
        `SELECT id, full_name, email, phone, is_active
         FROM customers
         WHERE full_name LIKE ? OR email LIKE ? OR phone LIKE ?
         ORDER BY full_name ASC
         LIMIT 200`,
        like,
        like,
        like,
      );
    }
    return this.db.all<TargetCustomerSummary>(
      'SELECT id, full_name, email, phone, is_active FROM customers ORDER BY full_name ASC LIMIT 200',
    );
  }

  findCategoriesByIds(ids: string[]): { id: string; name: string }[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    return this.db.all<{ id: string; name: string }>(
      `SELECT id, name FROM product_categories WHERE id IN (${placeholders})`,
      ...ids,
    );
  }

  findCustomersByIds(ids: string[]): { id: string; full_name: string; email: string }[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    return this.db.all<{ id: string; full_name: string; email: string }>(
      `SELECT id, full_name, email FROM customers WHERE id IN (${placeholders})`,
      ...ids,
    );
  }

  findExistingProductIds(ids: string[]): Set<string> {
    if (ids.length === 0) return new Set();
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.db.all<{ id: string }>(
      `SELECT id FROM products WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
      ...ids,
    );
    return new Set(rows.map((r) => r.id));
  }
}

export class CouponsService {
  private readonly repo: CouponsRepository;
  private readonly clock: Clock;
  private readonly audit?: AuditRecorder;

  constructor(repo: CouponsRepository, clock: Clock, audit?: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  private hydrateRows(rows: CouponRow[]): CouponAdminView[] {
    const allCategoryIds = new Set<string>();
    const allCustomerIds = new Set<string>();

    const parsed = rows.map((row) => {
      const product_ids = parseJsonStringArray(row.product_ids_json);
      const category_ids = parseJsonStringArray(row.category_ids_json);
      const customer_ids = parseJsonStringArray(row.customer_ids_json);
      for (const cid of category_ids) allCategoryIds.add(cid);
      for (const cuid of customer_ids) allCustomerIds.add(cuid);
      return { row, product_ids, category_ids, customer_ids };
    });

    const catMap = new Map(
      this.repo.findCategoriesByIds(Array.from(allCategoryIds)).map((c) => [c.id, c] as const),
    );
    const custMap = new Map(
      this.repo.findCustomersByIds(Array.from(allCustomerIds)).map((c) => [c.id, c] as const),
    );

    return parsed.map(({ row, product_ids, category_ids, customer_ids }) => ({
      ...row,
      product_ids,
      category_ids,
      customer_ids,
      target_categories: category_ids
        .map((id) => catMap.get(id))
        .filter((v): v is { id: string; name: string } => Boolean(v)),
      target_customers: customer_ids
        .map((id) => custMap.get(id))
        .filter((v): v is { id: string; full_name: string; email: string } => Boolean(v)),
    }));
  }

  private assertValidTargetsExist(ids: {
    productIds?: string[];
    categoryIds?: string[];
    customerIds?: string[];
  }): void {
    if (ids.productIds && ids.productIds.length > 0) {
      const existing = this.repo.findExistingProductIds(ids.productIds);
      if (existing.size !== ids.productIds.length) {
        throw Errors.validation('برخی از محصولات انتخاب‌شده یافت نشدند.');
      }
    }
    if (ids.categoryIds && ids.categoryIds.length > 0) {
      const existing = new Set(this.repo.findCategoriesByIds(ids.categoryIds).map((c) => c.id));
      if (existing.size !== ids.categoryIds.length) {
        throw Errors.validation('برخی از دسته‌بندی‌های انتخاب‌شده یافت نشدند.');
      }
    }
    if (ids.customerIds && ids.customerIds.length > 0) {
      const existing = new Set(this.repo.findCustomersByIds(ids.customerIds).map((c) => c.id));
      if (existing.size !== ids.customerIds.length) {
        throw Errors.validation('برخی از مشتریان انتخاب‌شده یافت نشدند.');
      }
    }
  }

  list(pg: PaginationParams) {
    const { rows, total } = this.repo.list(pg);
    return { rows: this.hydrateRows(rows), total };
  }

  listTargets(search?: string) {
    return {
      categories: this.repo.listTargetCategories(),
      customers: this.repo.listTargetCustomers(search),
    };
  }

  create(input: Record<string, unknown>, actor?: CouponActor): CouponAdminView {
    const code = normalizePersianText(String(input.code || ''))
      .toUpperCase()
      .replace(/\s+/g, '');
    if (code.length < 2 || code.length > 40) {
      throw Errors.validation('کد تخفیف باید بین ۲ تا ۴۰ کاراکتر باشد.');
    }
    if (this.repo.getByCode(code)) {
      throw Errors.conflict('این کد تخفیف قبلاً ثبت شده است.');
    }

    const discountType: DiscountType = input.discount_type === 'fixed_rial' ? 'fixed_rial' : 'percent';
    const amount = Math.round(Number(input.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw Errors.validation('مقدار تخفیف باید بزرگتر از صفر باشد.');
    }
    if (discountType === 'percent' && amount > 100) {
      throw Errors.validation('تخفیف درصدی نمی‌تواند بیشتر از ۱۰۰ باشد.');
    }

    const productIds =
      input.product_ids !== undefined ? normalizeIdList(input.product_ids, 'محصولات هدف') : [];
    const categoryIds =
      input.category_ids !== undefined ? normalizeIdList(input.category_ids, 'دسته‌بندی‌های هدف') : [];
    const customerIds =
      input.customer_ids !== undefined ? normalizeIdList(input.customer_ids, 'مشتریان هدف') : [];

    this.assertValidTargetsExist({ productIds, categoryIds, customerIds });

    const row: CouponRow = {
      id: newId('cpn'),
      code,
      discount_type: discountType,
      amount,
      starts_at: input.starts_at ? String(input.starts_at) : null,
      expires_at: input.expires_at ? String(input.expires_at) : null,
      usage_limit: input.usage_limit ? Math.max(1, Math.round(Number(input.usage_limit))) : null,
      usage_count: 0,
      per_customer_limit: input.per_customer_limit
        ? Math.max(1, Math.round(Number(input.per_customer_limit)))
        : null,
      min_cart_total_rial:
        input.min_cart_total_rial !== undefined &&
        input.min_cart_total_rial !== null &&
        input.min_cart_total_rial !== ''
          ? Math.max(0, Math.round(Number(input.min_cart_total_rial)))
          : null,
      max_cart_total_rial:
        input.max_cart_total_rial !== undefined &&
        input.max_cart_total_rial !== null &&
        input.max_cart_total_rial !== ''
          ? Math.max(0, Math.round(Number(input.max_cart_total_rial)))
          : null,
      product_ids_json: JSON.stringify(productIds),
      category_ids_json: JSON.stringify(categoryIds),
      customer_ids_json: JSON.stringify(customerIds),
      exclude_sale_items: input.exclude_sale_items ? 1 : 0,
      free_shipping: input.free_shipping ? 1 : 0,
      is_active: input.is_active === false ? 0 : 1,
      created_at: this.clock.nowIso(),
    };
    this.repo.create(row);

    if (actor && this.audit) {
      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'coupons.created',
        resourceType: 'coupon',
        resourceId: row.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          code: row.code,
          category_ids: categoryIds,
          customer_ids: customerIds,
        },
      });
    }

    return this.hydrateRows([row])[0];
  }

  update(id: string, input: Record<string, unknown>, actor?: CouponActor): CouponAdminView {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('کد تخفیف یافت نشد.');

    const code =
      input.code !== undefined
        ? normalizePersianText(String(input.code))
            .toUpperCase()
            .replace(/\s+/g, '')
        : existing.code;
    if (code.length < 2 || code.length > 40) {
      throw Errors.validation('کد تخفیف باید بین ۲ تا ۴۰ کاراکتر باشد.');
    }
    const existingByCode = this.repo.getByCode(code);
    if (existingByCode && existingByCode.id !== id) {
      throw Errors.conflict('این کد تخفیف قبلاً ثبت شده است.');
    }

    const discountType: DiscountType =
      input.discount_type === 'fixed_rial'
        ? 'fixed_rial'
        : input.discount_type === 'percent'
          ? 'percent'
          : existing.discount_type;
    const amount = input.amount !== undefined ? Math.round(Number(input.amount)) : existing.amount;
    if (!Number.isFinite(amount) || amount <= 0 || (discountType === 'percent' && amount > 100)) {
      throw Errors.validation('مقدار تخفیف نامعتبر است.');
    }

    const productIds =
      input.product_ids !== undefined
        ? normalizeIdList(input.product_ids, 'محصولات هدف')
        : parseJsonStringArray(existing.product_ids_json);
    const categoryIds =
      input.category_ids !== undefined
        ? normalizeIdList(input.category_ids, 'دسته‌بندی‌های هدف')
        : parseJsonStringArray(existing.category_ids_json);
    const customerIds =
      input.customer_ids !== undefined
        ? normalizeIdList(input.customer_ids, 'مشتریان هدف')
        : parseJsonStringArray(existing.customer_ids_json);

    this.assertValidTargetsExist({
      productIds: input.product_ids !== undefined ? productIds : undefined,
      categoryIds: input.category_ids !== undefined ? categoryIds : undefined,
      customerIds: input.customer_ids !== undefined ? customerIds : undefined,
    });

    const updated: CouponRow = {
      ...existing,
      code,
      discount_type: discountType,
      amount,
      starts_at: input.starts_at !== undefined ? (input.starts_at ? String(input.starts_at) : null) : existing.starts_at,
      expires_at: input.expires_at !== undefined ? (input.expires_at ? String(input.expires_at) : null) : existing.expires_at,
      usage_limit:
        input.usage_limit !== undefined
          ? input.usage_limit
            ? Math.max(1, Math.round(Number(input.usage_limit)))
            : null
          : existing.usage_limit,
      per_customer_limit:
        input.per_customer_limit !== undefined
          ? input.per_customer_limit
            ? Math.max(1, Math.round(Number(input.per_customer_limit)))
            : null
          : existing.per_customer_limit,
      min_cart_total_rial:
        input.min_cart_total_rial !== undefined
          ? input.min_cart_total_rial !== null && input.min_cart_total_rial !== ''
            ? Math.max(0, Math.round(Number(input.min_cart_total_rial)))
            : null
          : existing.min_cart_total_rial,
      max_cart_total_rial:
        input.max_cart_total_rial !== undefined
          ? input.max_cart_total_rial !== null && input.max_cart_total_rial !== ''
            ? Math.max(0, Math.round(Number(input.max_cart_total_rial)))
            : null
          : existing.max_cart_total_rial,
      product_ids_json: JSON.stringify(productIds),
      category_ids_json: JSON.stringify(categoryIds),
      customer_ids_json: JSON.stringify(customerIds),
      exclude_sale_items:
        input.exclude_sale_items !== undefined ? (input.exclude_sale_items ? 1 : 0) : existing.exclude_sale_items,
      free_shipping: input.free_shipping !== undefined ? (input.free_shipping ? 1 : 0) : existing.free_shipping,
      is_active: input.is_active !== undefined ? (input.is_active ? 1 : 0) : existing.is_active,
    };
    this.repo.update(updated);

    if (actor && this.audit) {
      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'coupons.updated',
        resourceType: 'coupon',
        resourceId: id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          code: updated.code,
          category_ids: categoryIds,
          customer_ids: customerIds,
        },
      });
    }

    return this.hydrateRows([updated])[0];
  }

  bulkAssignTargets(input: Record<string, unknown>, actor: CouponActor) {
    const couponIds = normalizeIdList(input.coupon_ids, 'کدهای تخفیف', 100);
    if (couponIds.length === 0) {
      throw Errors.validation('حداقل یک کد تخفیف را برای تخصیص گروهی انتخاب کنید.');
    }

    const rawCat =
      input.category_targets && typeof input.category_targets === 'object'
        ? (input.category_targets as Record<string, unknown>)
        : undefined;
    const rawCust =
      input.customer_targets && typeof input.customer_targets === 'object'
        ? (input.customer_targets as Record<string, unknown>)
        : undefined;

    if (!rawCat && !rawCust) {
      throw Errors.validation('حداقل یکی از بخش‌های دسته‌بندی محصولات یا مشتریان خاص را مشخص کنید.');
    }

    const parseTargetSpec = (
      raw: Record<string, unknown>,
      idsKey: 'category_ids' | 'customer_ids',
      label: string,
    ): { mode: TargetAssignMode; ids: string[] } => {
      const mode = raw.mode;
      if (mode !== 'replace' && mode !== 'add' && mode !== 'clear') {
        throw Errors.validation(`حالت تخصیص برای ${label} نامعتبر است.`);
      }
      if (mode === 'clear') {
        return { mode, ids: [] };
      }
      const ids = normalizeIdList(raw[idsKey], label, 200);
      if (ids.length === 0) {
        throw Errors.validation(`لطفاً حداقل یک مورد در ${label} انتخاب کنید یا حالت پاک‌سازی محدودیت را برگزینید.`);
      }
      return { mode, ids };
    };

    const categorySpec = rawCat ? parseTargetSpec(rawCat, 'category_ids', 'دسته‌بندی‌های هدف') : null;
    const customerSpec = rawCust ? parseTargetSpec(rawCust, 'customer_ids', 'مشتریان هدف') : null;

    this.assertValidTargetsExist({
      categoryIds: categorySpec && categorySpec.ids.length > 0 ? categorySpec.ids : undefined,
      customerIds: customerSpec && customerSpec.ids.length > 0 ? customerSpec.ids : undefined,
    });

    const updatedRows = this.repo.withTx(() => {
      const existingCoupons = this.repo.getByIds(couponIds);
      if (existingCoupons.length !== couponIds.length) {
        throw Errors.notFound('برخی از کدهای تخفیف انتخاب‌شده یافت نشدند.');
      }

      const byId = new Map(existingCoupons.map((c) => [c.id, c] as const));
      const updatedList: CouponRow[] = [];

      for (const cid of couponIds) {
        const current = byId.get(cid)!;
        let nextCategories = parseJsonStringArray(current.category_ids_json);
        let nextCustomers = parseJsonStringArray(current.customer_ids_json);

        if (categorySpec) {
          if (categorySpec.mode === 'clear') {
            nextCategories = [];
          } else if (categorySpec.mode === 'replace') {
            nextCategories = [...categorySpec.ids];
          } else {
            const merged = Array.from(new Set([...nextCategories, ...categorySpec.ids]));
            if (merged.length > 200) {
              throw Errors.validation('مجموع دسته‌بندی‌های یک کد تخفیف نمی‌تواند بیش از ۲۰۰ مورد باشد.');
            }
            nextCategories = merged;
          }
        }

        if (customerSpec) {
          if (customerSpec.mode === 'clear') {
            nextCustomers = [];
          } else if (customerSpec.mode === 'replace') {
            nextCustomers = [...customerSpec.ids];
          } else {
            const merged = Array.from(new Set([...nextCustomers, ...customerSpec.ids]));
            if (merged.length > 200) {
              throw Errors.validation('مجموع مشتریان مجاز یک کد تخفیف نمی‌تواند بیش از ۲۰۰ مورد باشد.');
            }
            nextCustomers = merged;
          }
        }

        const nextCatJson = JSON.stringify(nextCategories);
        const nextCustJson = JSON.stringify(nextCustomers);
        this.repo.updateTargets(current.id, nextCatJson, nextCustJson);
        updatedList.push({
          ...current,
          category_ids_json: nextCatJson,
          customer_ids_json: nextCustJson,
        });
      }

      this.audit?.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'coupons.bulk_targets_updated',
        resourceType: 'coupon',
        resourceId: couponIds[0],
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          coupon_ids: couponIds,
          category_targets: categorySpec ? { mode: categorySpec.mode, count: categorySpec.ids.length } : null,
          customer_targets: customerSpec ? { mode: customerSpec.mode, count: customerSpec.ids.length } : null,
        },
      });

      return updatedList;
    });

    return {
      updated_count: updatedRows.length,
      updated_ids: couponIds,
      coupons: this.hydrateRows(updatedRows),
    };
  }

  delete(id: string) {
    if (!this.repo.getById(id)) throw Errors.notFound('کد تخفیف یافت نشد.');
    this.repo.delete(id);
  }

  evaluateCoupon(codeRaw: string, items: CouponEvalItem[], subtotalRial: number, customerId?: string) {
    const code = normalizePersianText(codeRaw || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const coupon = this.repo.getByCode(code);
    if (!coupon || coupon.is_active !== 1) {
      throw Errors.couponInvalid('کد تخفیف معتبر یا فعال نیست.');
    }

    const allowedCustomers = parseJsonStringArray(coupon.customer_ids_json);
    if (allowedCustomers.length > 0) {
      const allowedCustomerSet = new Set(allowedCustomers);
      if (!customerId || !allowedCustomerSet.has(customerId)) {
        throw Errors.couponInvalid('این کد تخفیف تنها برای مشتریان منتخب قابل استفاده است.');
      }
    }

    const nowMs = this.clock.now().getTime();
    if (coupon.starts_at && nowMs < new Date(coupon.starts_at).getTime()) {
      throw Errors.couponInvalid('زمان شروع استفاده از این کد تخفیف هنوز فرا نرسیده است.');
    }
    if (coupon.expires_at && nowMs > new Date(coupon.expires_at).getTime()) {
      throw Errors.couponInvalid('مهلت استفاده از این کد تخفیف به پایان رسیده است.');
    }
    if (coupon.usage_limit !== null && coupon.usage_count >= coupon.usage_limit) {
      throw Errors.couponInvalid('سقف تعداد استفاده از این کد تخفیف تکمیل شده است.');
    }
    if (customerId && coupon.per_customer_limit !== null) {
      const usedByCust = this.repo.countCustomerRedemptions(coupon.id, customerId);
      if (usedByCust >= coupon.per_customer_limit) {
        throw Errors.couponInvalid('شما به حداکثر دفعات مجاز از این کد تخفیف استفاده کرده‌اید.');
      }
    }
    if (coupon.min_cart_total_rial !== null && subtotalRial < coupon.min_cart_total_rial) {
      throw Errors.couponInvalid('مبلغ سبد خرید کمتر از حداقل مجاز برای این کد تخفیف است.');
    }
    if (coupon.max_cart_total_rial !== null && subtotalRial > coupon.max_cart_total_rial) {
      throw Errors.couponInvalid('مبلغ سبد خرید بیشتر از حداکثر مجاز برای این کد تخفیف است.');
    }

    const allowedProducts = new Set<string>(parseJsonStringArray(coupon.product_ids_json));
    const allowedCategories = new Set<string>(parseJsonStringArray(coupon.category_ids_json));

    let eligibleSubtotal = 0;
    let eligibleItemCount = 0;
    for (const item of items) {
      if (coupon.exclude_sale_items === 1 && item.is_on_sale) continue;
      if (allowedProducts.size > 0 && !allowedProducts.has(item.product_id)) continue;
      if (allowedCategories.size > 0 && !item.category_ids.some((c) => allowedCategories.has(c))) continue;
      eligibleSubtotal += item.line_total_rial;
      eligibleItemCount += 1;
    }

    if ((allowedProducts.size > 0 || allowedCategories.size > 0) && eligibleItemCount === 0) {
      throw Errors.couponInvalid('هیچ یک از کالاهای سبد خرید مشمول این کد تخفیف نیستند.');
    }
    if (eligibleSubtotal <= 0 && coupon.free_shipping !== 1) {
      throw Errors.couponInvalid('هیچ یک از کالاهای سبد خرید مشمول این کد تخفیف نیستند.');
    }

    let discountRial = 0;
    if (coupon.discount_type === 'percent') {
      discountRial = Math.round((eligibleSubtotal * coupon.amount) / 100);
    } else {
      discountRial = Math.min(eligibleSubtotal, coupon.amount);
    }

    return {
      coupon,
      discount_rial: Math.max(0, Math.min(subtotalRial, discountRial)),
      free_shipping: coupon.free_shipping === 1,
    };
  }

  redeemInTx(couponId: string, customerId: string, orderId: string, perCustomerLimit: number | null) {
    if (perCustomerLimit !== null) {
      const used = this.repo.countCustomerRedemptions(couponId, customerId);
      if (used >= perCustomerLimit) {
        throw Errors.couponInvalid('سقف استفاده هر مشتری از این کد تخفیف تکمیل شده است.');
      }
    }
    const ok = this.repo.atomicIncrementUsage(couponId);
    if (!ok) {
      throw Errors.couponInvalid('سقف استفاده از کد تخفیف تکمیل شده است.');
    }
    this.repo.recordRedemption(newId('red'), couponId, customerId, orderId, this.clock.nowIso());
  }
}

export class CouponsHandler {
  private readonly service: CouponsService;
  constructor(service: CouponsService) {
    this.service = service;
  }

  list = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', code: 'code' }, 'created_at');
    const { rows, total } = this.service.list(pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/coupons'));
  };

  listTargets = (req: Request, res: Response): void => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json({ data: this.service.listTargets(q) });
  };

  create = (req: Request, res: Response): void => {
    const actor = req.staffAuth;
    res.status(201).json({
      data: this.service.create(
        req.body ?? {},
        actor ? { userId: actor.userId, email: actor.email, ip: req.ip, requestId: req.requestId } : undefined,
      ),
    });
  };

  update = (req: Request, res: Response): void => {
    const actor = req.staffAuth;
    res.json({
      data: this.service.update(
        String(req.params.id),
        req.body ?? {},
        actor ? { userId: actor.userId, email: actor.email, ip: req.ip, requestId: req.requestId } : undefined,
      ),
    });
  };

  bulkAssignTargets = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.bulkAssignTargets(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  delete = (req: Request, res: Response): void => {
    this.service.delete(String(req.params.id));
    res.status(204).end();
  };
}

export function createCouponsAdminRouter(handler: CouponsHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('coupons.manage'), asyncHandler(handler.list));
  router.get('/targets', requirePerm('coupons.manage'), asyncHandler(handler.listTargets));
  router.patch('/bulk-targets', requirePerm('coupons.manage'), asyncHandler(handler.bulkAssignTargets));
  router.post('/', requirePerm('coupons.manage'), asyncHandler(handler.create));
  router.put('/:id', requirePerm('coupons.manage'), asyncHandler(handler.update));
  router.delete('/:id', requirePerm('coupons.manage'), asyncHandler(handler.delete));
  return router;
}
