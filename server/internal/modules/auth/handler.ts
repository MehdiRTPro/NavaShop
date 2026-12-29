import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppConfig } from '../../platform/config.ts';
import { Errors } from '../../platform/errors.ts';
import type { AuthService } from './service.ts';

export const STAFF_SESSION_COOKIE = 'nv_staff_session';
export const STAFF_CSRF_COOKIE = 'nv_csrf_token';

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.header('x-forwarded-proto') === 'https';
}

function setAuthCookies(req: Request, res: Response, rawToken: string, csrfToken: string, maxAgeMs: number): void {
  const secure = isHttpsRequest(req);
  const common = {
    maxAge: maxAgeMs,
    path: '/',
    secure,
    sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
  };
  res.cookie(STAFF_SESSION_COOKIE, rawToken, { ...common, httpOnly: true });
  res.cookie(STAFF_CSRF_COOKIE, csrfToken, { ...common, httpOnly: false });
}

function clearAuthCookies(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const opts = {
    path: '/',
    secure,
    sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
  };
  res.clearCookie(STAFF_SESSION_COOKIE, opts);
  res.clearCookie(STAFF_CSRF_COOKIE, opts);
}

export class AuthHandler {
  private readonly service: AuthService;
  private readonly config: AppConfig;

  constructor(service: AuthService, config: AppConfig) {
    this.service = service;
    this.config = config;
  }

  staffLogin = (req: Request, res: Response): void => {
    const oldToken = typeof req.cookies?.[STAFF_SESSION_COOKIE] === 'string' ? req.cookies[STAFF_SESSION_COOKIE] : undefined;
    const result = this.service.staffLogin(req.body ?? {}, {
      ip: req.ip || '',
      userAgent: req.header('user-agent') || '',
      requestId: req.requestId,
      oldSessionToken: oldToken,
    });
    setAuthCookies(req, res, result.rawSessionToken, result.csrfToken, this.config.sessionAbsoluteHours * 3600 * 1000);
    res.json({
      data: {
        user: result.user,
        csrf_token: result.csrfToken,
      },
    });
  };

  staffMe = (req: Request, res: Response): void => {
    const auth = req.staffAuth!;
    res.json({
      data: {
        user: {
          id: auth.userId,
          full_name: auth.fullName,
          email: auth.email,
          roles: auth.roleSlugs,
          permissions: Array.from(auth.permissions),
        },
        csrf_token: auth.csrfToken,
      },
    });
  };

  staffLogout = (req: Request, res: Response): void => {
    const auth = req.staffAuth!;
    this.service.staffLogout(auth.sessionId, {
      userId: auth.userId,
      email: auth.email,
      ip: req.ip || '',
      requestId: req.requestId,
    });
    clearAuthCookies(req, res);
    res.status(204).end();
  };

  staffChangePassword = (req: Request, res: Response): void => {
    const auth = req.staffAuth!;
    this.service.staffChangePassword(req.body ?? {}, {
      userId: auth.userId,
      email: auth.email,
      sessionId: auth.sessionId,
      ip: req.ip || '',
      requestId: req.requestId,
    });
    res.json({ data: { ok: true } });
  };

  staffPasswordResetRequest = async (req: Request, res: Response): Promise<void> => {
    const out = await this.service.requestStaffPasswordReset(req.body?.email || '');
    res.json({ data: out });
  };

  // Customer endpoints
  customerRegister = (req: Request, res: Response): void => {
    const out = this.service.customerRegister(req.body ?? {}, { ip: req.ip || '', requestId: req.requestId });
    res.status(201).json({ data: out });
  };

  customerLogin = (req: Request, res: Response): void => {
    const out = this.service.customerLogin(req.body ?? {}, { ip: req.ip || '', requestId: req.requestId });
    res.json({ data: out });
  };

  customerRefresh = (req: Request, res: Response): void => {
    const out = this.service.customerRefresh(req.body?.refresh_token || '');
    res.json({ data: out });
  };

  customerLogout = (req: Request, res: Response): void => {
    this.service.customerLogout(req.body?.refresh_token || '');
    res.status(204).end();
  };

  customerMe = (req: Request, res: Response): void => {
    res.json({ data: this.service.getCustomerProfile(req.customerAuth!.customerId) });
  };

  customerUpdateMe = (req: Request, res: Response): void => {
    res.json({ data: this.service.updateCustomerProfile(req.customerAuth!.customerId, req.body ?? {}) });
  };
}

export function staffSessionMiddleware(service: AuthService): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const rawToken = req.cookies?.[STAFF_SESSION_COOKIE];
    if (typeof rawToken !== 'string' || !rawToken) {
      next(Errors.unauthorized());
      return;
    }
    const auth = service.validateStaffSession(rawToken);
    if (!auth) {
      next(Errors.unauthorized());
      return;
    }
    req.staffAuth = auth;
    next();
  };
}

export function staffCsrfMiddleware(config: AppConfig): RequestHandler {
  const allowOrigins = new Set(config.corsAllowedOrigins);
  return (req: Request, _res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const auth = req.staffAuth;
    if (!auth) {
      next(Errors.unauthorized());
      return;
    }
    const headerCsrf = req.header('X-CSRF-Token');
    if (!headerCsrf || headerCsrf !== auth.csrfToken) {
      next(Errors.csrfInvalid());
      return;
    }
    const origin = req.header('Origin');
    if (origin) {
      const host = req.header('X-Forwarded-Host') || req.header('Host') || '';
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = '';
      }
      if (originHost !== host && !allowOrigins.has(origin)) {
        next(Errors.csrfInvalid());
        return;
      }
    }
    next();
  };
}

export function customerAuthMiddleware(service: AuthService): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = service.verifyCustomerBearer(req.header('Authorization'));
    if (!auth) {
      next(Errors.unauthorized('برای انجام این عملیات باید وارد حساب کاربری مشتری شوید.'));
      return;
    }
    req.customerAuth = auth;
    next();
  };
}

export function optionalCustomerAuthMiddleware(service: AuthService): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = service.verifyCustomerBearer(req.header('Authorization'));
    if (auth) req.customerAuth = auth;
    next();
  };
}
