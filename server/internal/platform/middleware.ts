import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppConfig } from './config.ts';
import { Errors, sendErrorResponse } from './errors.ts';
import { newId } from './idgen.ts';
import type { LiveLogHub } from './live-logs.ts';
import type { Logger } from './logger.ts';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      staffAuth?: {
        sessionId: string;
        userId: string;
        email: string;
        fullName: string;
        csrfToken: string;
        permissions: Set<string>;
        roleSlugs: string[];
      };
      customerAuth?: {
        customerId: string;
        email: string;
      };
    }
  }
}

export function requestIdMiddleware(): RequestHandler {
  return (req, res, next) => {
    const incoming = req.header('X-Request-Id');
    const id = incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming) ? incoming : newId('req');
    req.requestId = id;
    res.setHeader('X-Request-Id', id);
    next();
  };
}

export function accessLogMiddleware(logger: Logger, liveLogs?: LiveLogHub): RequestHandler {
  return (req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      if (!req.path.startsWith('/api') && req.path !== '/healthz' && req.path !== '/readyz') return;
      const durationMs = Number((performance.now() - start).toFixed(2));
      logger.info('http_request', {
        request_id: req.requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        duration_ms: durationMs,
        ip: req.ip,
      });

      if (
        liveLogs &&
        req.path !== '/healthz' &&
        req.path !== '/api/v1/admin/audit-logs/stream' &&
        req.path !== '/api/v1/admin/audit-logs/live-snapshot'
      ) {
        const status = res.statusCode;
        const isSecurityHttp = status === 401 || status === 403 || status === 429;
        const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
        const source = isSecurityHttp ? 'security' : 'http';
        const actor = req.staffAuth?.email || req.customerAuth?.email || null;
        liveLogs.publishSystemLog({
          level,
          source,
          event: isSecurityHttp ? 'http_security_blocked' : 'http_request',
          message: `${req.method} ${req.path} ← ${status} (${durationMs}ms)`,
          actor,
          request_id: req.requestId,
          method: req.method,
          path: req.path,
          status_code: status,
          duration_ms: durationMs,
          ip: req.ip || null,
          meta: isSecurityHttp ? { security_status: status } : {},
        });
      }
    });
    next();
  };
}

export function securityHeadersMiddleware(): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    next();
  };
}

export function corsMiddleware(config: AppConfig): RequestHandler {
  const allowSet = new Set(config.corsAllowedOrigins);
  return (req, res, next) => {
    const origin = req.header('Origin');
    if (origin && allowSet.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, X-Requested-With, Idempotency-Key, X-Cart-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  };
}

export class MemoryRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private readonly max: number;
  private readonly windowMs: number;

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  check(key: string, nowMs = Date.now()): { allowed: boolean; remaining: number; resetAt: number } {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAt) {
      const next = { count: 1, resetAt: nowMs + this.windowMs };
      this.buckets.set(key, next);
      return { allowed: true, remaining: this.max - 1, resetAt: next.resetAt };
    }
    if (existing.count >= this.max) {
      return { allowed: false, remaining: 0, resetAt: existing.resetAt };
    }
    existing.count += 1;
    return { allowed: true, remaining: this.max - existing.count, resetAt: existing.resetAt };
  }

  middleware(keyFn: (req: Request) => string): RequestHandler {
    return (req, res, next) => {
      const result = this.check(keyFn(req));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      if (!result.allowed) {
        next(Errors.rateLimited());
        return;
      }
      next();
    };
  }
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorMiddleware(logger: Logger, liveLogs?: LiveLogHub) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    sendErrorResponse(res, err, req.requestId || 'unknown', (meta) => {
      logger.error('request_error', meta);
      liveLogs?.publishSystemLog({
        level: 'error',
        source: 'system',
        event: 'request_error',
        message: typeof meta.error === 'string' ? meta.error : 'خطای پیش‌بینی‌نشده در پردازش درخواست',
        actor: req.staffAuth?.email || req.customerAuth?.email || null,
        request_id: req.requestId || null,
        method: req.method,
        path: req.path,
        status_code: 500,
        ip: req.ip || null,
        meta,
      });
    });
  };
}
