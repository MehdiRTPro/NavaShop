import type { Clock } from '../../platform/clock.ts';
import type { AppConfig } from '../../platform/config.ts';
import {
  hashPassword,
  randomToken,
  sha256Hex,
  signCustomerAccessToken,
  verifyCustomerAccessToken,
  verifyPassword,
} from '../../platform/crypto.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { MemoryRateLimiter } from '../../platform/middleware.ts';
import { isValidPassword, normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { RbacRepository } from '../rbac/repository.ts';
import type { EmailSender } from './model.ts';
import type { AuthRepository } from './repository.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

export class AuthService {
  private readonly repo: AuthRepository;
  private readonly rbacRepo: RbacRepository;
  private readonly config: AppConfig;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;
  private readonly emailSender: EmailSender;
  public readonly staffLoginLimiter = new MemoryRateLimiter(12, 5 * 60 * 1000);
  public readonly customerAuthLimiter = new MemoryRateLimiter(20, 5 * 60 * 1000);

  constructor(
    repo: AuthRepository,
    rbacRepo: RbacRepository,
    config: AppConfig,
    clock: Clock,
    audit: AuditRecorder,
    emailSender: EmailSender,
  ) {
    this.repo = repo;
    this.rbacRepo = rbacRepo;
    this.config = config;
    this.clock = clock;
    this.audit = audit;
    this.emailSender = emailSender;
  }

  staffLogin(input: { email: string; password: string }, meta: { ip: string; userAgent: string; requestId: string; oldSessionToken?: string }) {
    const email = (input.email || '').trim().toLowerCase();
    const password = input.password || '';
    if (!email || !password) {
      throw Errors.validation('ایمیل و رمز عبور الزامی هستند.');
    }

    const rate = this.staffLoginLimiter.check(`staff_login:${meta.ip}:${email}`, this.clock.now().getTime());
    if (!rate.allowed) {
      throw Errors.rateLimited('تعداد تلاش‌های ورود بیش از حد مجاز است. لطفاً چند دقیقه بعد تلاش کنید.');
    }

    const now = this.clock.now();
    const nowIso = now.toISOString();
    const user = this.repo.findStaffByEmail(email);
    if (!user) {
      this.audit.record({
        actorType: 'staff',
        actorEmail: email,
        action: 'auth.staff_login_failed',
        resourceType: 'session',
        ip: meta.ip,
        requestId: meta.requestId,
        diff: { reason: 'unknown_email' },
      });
      throw Errors.unauthorized('ایمیل یا رمز عبور اشتباه است.');
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > now.getTime()) {
      this.audit.record({
        actorType: 'staff',
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.staff_login_blocked_locked',
        resourceType: 'session',
        ip: meta.ip,
        requestId: meta.requestId,
      });
      throw Errors.accountLocked('این حساب به دلیل تلاش‌های ناموفق موقتاً قفل شده است.');
    }

    if (!verifyPassword(password, user.password_hash)) {
      const attempts = user.failed_login_attempts + 1;
      const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + LOCK_DURATION_MS).toISOString() : null;
      this.repo.recordStaffFailedLogin(user.id, attempts, lockedUntil, nowIso);
      this.audit.record({
        actorType: 'staff',
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.staff_login_failed',
        resourceType: 'session',
        ip: meta.ip,
        requestId: meta.requestId,
        diff: { attempts, locked: Boolean(lockedUntil) },
      });
      if (lockedUntil) {
        throw Errors.accountLocked('حساب کاربری به مدت ۱۵ دقیقه قفل شد.');
      }
      throw Errors.unauthorized('ایمیل یا رمز عبور اشتباه است.');
    }

    if (user.is_active !== 1) {
      throw Errors.forbidden('حساب کاربری شما غیرفعال شده است.');
    }

    // Regenerate session on login: delete previous session if any, create brand-new one
    if (meta.oldSessionToken) {
      const oldSess = this.repo.findStaffSessionByTokenHash(sha256Hex(meta.oldSessionToken));
      if (oldSess) this.repo.deleteStaffSession(oldSess.id);
    }

    this.repo.resetStaffFailedLogin(user.id, nowIso);

    const rawSessionToken = randomToken(32);
    const csrfToken = randomToken(24);
    const sessionId = newId('sess');
    const expiresAt = new Date(now.getTime() + this.config.sessionAbsoluteHours * 3600 * 1000).toISOString();

    this.repo.createStaffSession({
      id: sessionId,
      token_hash: sha256Hex(rawSessionToken),
      user_id: user.id,
      csrf_token: csrfToken,
      ip: meta.ip,
      user_agent: meta.userAgent.slice(0, 250),
      last_seen_at: nowIso,
      expires_at: expiresAt,
      created_at: nowIso,
    });

    const authCtx = this.rbacRepo.getUserAuthContext(user.id);

    this.audit.record({
      actorType: 'staff',
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.staff_login_success',
      resourceType: 'session',
      resourceId: sessionId,
      ip: meta.ip,
      requestId: meta.requestId,
    });

    return {
      rawSessionToken,
      csrfToken,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        roles: authCtx.roleSlugs,
        permissions: Array.from(authCtx.permissions),
      },
    };
  }

  validateStaffSession(rawToken: string) {
    const sess = this.repo.findStaffSessionByTokenHash(sha256Hex(rawToken));
    if (!sess) return null;

    const nowMs = this.clock.now().getTime();
    if (nowMs >= new Date(sess.expires_at).getTime()) {
      this.repo.deleteStaffSession(sess.id);
      return null;
    }

    const idleDeadlineMs = new Date(sess.last_seen_at).getTime() + this.config.sessionIdleMinutes * 60 * 1000;
    if (nowMs >= idleDeadlineMs) {
      this.repo.deleteStaffSession(sess.id);
      return null;
    }

    const user = this.repo.findStaffById(sess.user_id);
    if (!user || user.is_active !== 1) {
      this.repo.deleteStaffSession(sess.id);
      return null;
    }

    this.repo.touchStaffSession(sess.id, this.clock.nowIso());
    const authCtx = this.rbacRepo.getUserAuthContext(user.id);
    return {
      sessionId: sess.id,
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      csrfToken: sess.csrf_token,
      permissions: authCtx.permissions,
      roleSlugs: authCtx.roleSlugs,
    };
  }

  staffLogout(sessionId: string, actor: { userId: string; email: string; ip: string; requestId: string }): void {
    this.repo.deleteStaffSession(sessionId);
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'auth.staff_logout',
      resourceType: 'session',
      resourceId: sessionId,
      ip: actor.ip,
      requestId: actor.requestId,
    });
  }

  staffChangePassword(
    input: { current_password: string; new_password: string; new_password_confirmation: string },
    actor: { userId: string; email: string; sessionId: string; ip: string; requestId: string },
  ): void {
    const user = this.repo.findStaffById(actor.userId);
    if (!user) throw Errors.unauthorized();
    if (!verifyPassword(input.current_password || '', user.password_hash)) {
      throw Errors.validation('رمز عبور فعلی اشتباه است.');
    }
    if (input.new_password !== input.new_password_confirmation) {
      throw Errors.validation('رمز عبور جدید و تکرار آن یکسان نیستند.');
    }
    const pw = isValidPassword(input.new_password || '');
    if (!pw.ok) throw Errors.validation(pw.message!);

    this.repo.updateStaffPassword(user.id, hashPassword(input.new_password), this.clock.nowIso());
    this.repo.deleteAllStaffSessionsForUser(user.id, actor.sessionId);

    this.audit.record({
      actorType: 'staff',
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.staff_password_changed',
      resourceType: 'user',
      resourceId: user.id,
      ip: actor.ip,
      requestId: actor.requestId,
    });
  }

  cliResetStaffPassword(emailRaw: string, newPassword: string): void {
    const email = emailRaw.trim().toLowerCase();
    const user = this.repo.findStaffByEmail(email);
    if (!user) {
      throw Errors.notFound(`کاربری با ایمیل ${email} یافت نشد.`);
    }
    const pw = isValidPassword(newPassword);
    if (!pw.ok) throw Errors.validation(pw.message!);

    const nowIso = this.clock.nowIso();
    this.repo.updateStaffPassword(user.id, hashPassword(newPassword), nowIso);
    this.repo.resetStaffFailedLogin(user.id, nowIso);
    this.repo.deleteAllStaffSessionsForUser(user.id);
    this.audit.record({
      actorType: 'cli',
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.cli_password_reset',
      resourceType: 'user',
      resourceId: user.id,
    });
  }

  async requestStaffPasswordReset(emailRaw: string): Promise<{ sent: boolean; message: string }> {
    if (!this.emailSender.isConfigured()) {
      return {
        sent: false,
        message: 'سرویس ایمیل (SMTP) پیکربندی نشده است. برای بازنشانی رمز عبور از دستور CLI استفاده کنید: npm run cli user:reset-password <email>',
      };
    }
    const email = emailRaw.trim().toLowerCase();
    const user = this.repo.findStaffByEmail(email);
    if (user && user.is_active === 1) {
      await this.emailSender.sendPasswordReset(user.email, randomToken(24));
    }
    return {
      sent: true,
      message: 'در صورت وجود حساب معتبر، لینک بازنشانی ارسال شد.',
    };
  }

  // Customer storefront auth
  customerRegister(input: { full_name: string; email: string; phone?: string; password: string }, meta: { ip: string; requestId: string }) {
    const fullName = normalizePersianText(input.full_name || '');
    const email = (input.email || '').trim().toLowerCase();
    const phone = normalizePersianText(input.phone || '');
    const password = input.password || '';

    const rate = this.customerAuthLimiter.check(`cust_reg:${meta.ip}`, this.clock.now().getTime());
    if (!rate.allowed) throw Errors.rateLimited();

    if (fullName.length < 2 || fullName.length > 100) {
      throw Errors.validation('نام و نام خانوادگی باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('نشانی ایمیل معتبر نیست.');
    }
    const pw = isValidPassword(password);
    if (!pw.ok) throw Errors.validation(pw.message!);

    if (this.repo.findCustomerByEmail(email)) {
      throw Errors.conflict('این نشانی ایمیل قبلاً ثبت‌نام شده است.');
    }

    const id = newId('cust');
    const nowIso = this.clock.nowIso();
    this.repo.createCustomer({
      id,
      fullName,
      email,
      phone,
      passwordHash: hashPassword(password),
      nowIso,
    });

    this.audit.record({
      actorType: 'customer',
      actorId: id,
      actorEmail: email,
      action: 'customer.registered',
      resourceType: 'customer',
      resourceId: id,
      ip: meta.ip,
      requestId: meta.requestId,
    });

    return this.issueCustomerTokenPair(id, email);
  }

  customerLogin(input: { email: string; password: string }, meta: { ip: string; requestId: string }) {
    const email = (input.email || '').trim().toLowerCase();
    const password = input.password || '';
    const rate = this.customerAuthLimiter.check(`cust_login:${meta.ip}:${email}`, this.clock.now().getTime());
    if (!rate.allowed) throw Errors.rateLimited();

    const now = this.clock.now();
    const nowIso = now.toISOString();
    const cust = this.repo.findCustomerByEmail(email);
    if (!cust) throw Errors.unauthorized('ایمیل یا رمز عبور اشتباه است.');

    if (cust.locked_until && new Date(cust.locked_until).getTime() > now.getTime()) {
      throw Errors.accountLocked();
    }

    if (!verifyPassword(password, cust.password_hash)) {
      const attempts = cust.failed_login_attempts + 1;
      const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + LOCK_DURATION_MS).toISOString() : null;
      this.repo.recordCustomerFailedLogin(cust.id, attempts, lockedUntil, nowIso);
      if (lockedUntil) throw Errors.accountLocked();
      throw Errors.unauthorized('ایمیل یا رمز عبور اشتباه است.');
    }

    if (cust.is_active !== 1) {
      throw Errors.forbidden('حساب مشتری غیرفعال شده است.');
    }

    this.repo.resetCustomerFailedLogin(cust.id, nowIso);
    this.audit.record({
      actorType: 'customer',
      actorId: cust.id,
      actorEmail: cust.email,
      action: 'customer.login_success',
      resourceType: 'customer',
      resourceId: cust.id,
      ip: meta.ip,
      requestId: meta.requestId,
    });

    return this.issueCustomerTokenPair(cust.id, cust.email);
  }

  private issueCustomerTokenPair(customerId: string, email: string, familyId = newId('fam')) {
    const now = this.clock.now();
    const accessTtl = this.config.customerAccessMinutes * 60;
    const accessToken = signCustomerAccessToken({ sub: customerId, email }, this.config.customerTokenSecret, accessTtl, now.getTime());

    const rawRefresh = randomToken(36);
    const refreshExpires = new Date(now.getTime() + this.config.customerRefreshDays * 86400 * 1000).toISOString();
    this.repo.createCustomerRefreshToken({
      id: newId('rt'),
      customer_id: customerId,
      token_hash: sha256Hex(rawRefresh),
      family_id: familyId,
      revoked_at: null,
      expires_at: refreshExpires,
      created_at: now.toISOString(),
    });

    const cust = this.repo.findCustomerById(customerId)!;
    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: accessTtl,
      refresh_token: rawRefresh,
      customer: {
        id: cust.id,
        full_name: cust.full_name,
        email: cust.email,
        phone: cust.phone,
      },
    };
  }

  customerRefresh(rawRefreshToken: string) {
    if (!rawRefreshToken) throw Errors.unauthorized('توکن بازیابی ارسال نشده است.');
    const row = this.repo.findCustomerRefreshByHash(sha256Hex(rawRefreshToken));
    if (!row) throw Errors.unauthorized('توکن بازیابی نامعتبر است.');

    const now = this.clock.now();
    const nowIso = now.toISOString();

    if (row.revoked_at) {
      // Reuse detection: revoke entire token family
      this.repo.revokeCustomerRefreshFamily(row.family_id, nowIso);
      throw Errors.unauthorized('توکن بازیابی قبلاً مصرف شده است. لطفاً دوباره وارد شوید.');
    }

    if (now.getTime() >= new Date(row.expires_at).getTime()) {
      this.repo.revokeCustomerRefreshById(row.id, nowIso);
      throw Errors.unauthorized('توکن بازیابی منقضی شده است.');
    }

    const cust = this.repo.findCustomerById(row.customer_id);
    if (!cust || cust.is_active !== 1) {
      this.repo.revokeCustomerRefreshFamily(row.family_id, nowIso);
      throw Errors.unauthorized();
    }

    return this.repo.withTx(() => {
      this.repo.revokeCustomerRefreshById(row.id, nowIso);
      return this.issueCustomerTokenPair(cust.id, cust.email, row.family_id);
    });
  }

  customerLogout(rawRefreshToken: string): void {
    if (!rawRefreshToken) return;
    const row = this.repo.findCustomerRefreshByHash(sha256Hex(rawRefreshToken));
    if (row && !row.revoked_at) {
      this.repo.revokeCustomerRefreshById(row.id, this.clock.nowIso());
    }
  }

  verifyCustomerBearer(authHeader?: string) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const claims = verifyCustomerAccessToken(token, this.config.customerTokenSecret, this.clock.now().getTime());
    if (!claims) return null;
    const cust = this.repo.findCustomerById(claims.sub);
    if (!cust || cust.is_active !== 1) return null;
    return { customerId: cust.id, email: cust.email };
  }

  getCustomerProfile(customerId: string) {
    const cust = this.repo.findCustomerById(customerId);
    if (!cust) throw Errors.notFound('مشتری یافت نشد.');
    return {
      id: cust.id,
      full_name: cust.full_name,
      email: cust.email,
      phone: cust.phone,
      created_at: cust.created_at,
    };
  }

  updateCustomerProfile(customerId: string, input: { full_name?: string; phone?: string }) {
    const cust = this.repo.findCustomerById(customerId);
    if (!cust) throw Errors.notFound('مشتری یافت نشد.');
    const fullName = input.full_name !== undefined ? normalizePersianText(input.full_name) : cust.full_name;
    const phone = input.phone !== undefined ? normalizePersianText(input.phone) : cust.phone;
    if (fullName.length < 2) throw Errors.validation('نام مشتری معتبر نیست.');
    this.repo.updateCustomerProfile(customerId, fullName, phone, this.clock.nowIso());
    return this.getCustomerProfile(customerId);
  }
}
