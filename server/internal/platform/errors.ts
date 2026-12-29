import type { Response } from 'express';

export type ErrorCode =
  | 'NOT_INSTALLED'
  | 'SETUP_ALREADY_COMPLETED'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'CSRF_INVALID'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'ACCOUNT_LOCKED'
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_STATE_TRANSITION'
  | 'COUPON_INVALID'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  notInstalled: () => new AppError(503, 'NOT_INSTALLED', 'سامانه هنوز راه‌اندازی نشده است. لطفاً ابتدا مراحل نصب را تکمیل کنید.'),
  setupCompleted: () => new AppError(410, 'SETUP_ALREADY_COMPLETED', 'نصب اولیه قبلاً انجام شده است و این مسیر دیگر در دسترس نیست.'),
  validation: (message: string, details?: unknown) => new AppError(422, 'VALIDATION_ERROR', message, details),
  unauthorized: (message = 'احراز هویت انجام نشده است یا نشست شما منقضی شده است.') => new AppError(401, 'UNAUTHORIZED', message),
  csrfInvalid: () => new AppError(403, 'CSRF_INVALID', 'توکن امنیتی درخواست نامعتبر است.'),
  forbidden: (message = 'شما مجوز دسترسی به این بخش یا انجام این عملیات را ندارید.') => new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'مورد درخواستی یافت نشد.') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message: string, details?: unknown) => new AppError(409, 'CONFLICT', message, details),
  rateLimited: (message = 'تعداد درخواست‌های شما بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.') => new AppError(429, 'RATE_LIMITED', message),
  accountLocked: (message = 'حساب کاربری به دلیل تلاش‌های ناموفق موقتاً قفل شده است.') => new AppError(429, 'ACCOUNT_LOCKED', message),
  insufficientStock: (message: string, details?: unknown) => new AppError(409, 'INSUFFICIENT_STOCK', message, details),
  invalidTransition: (message: string) => new AppError(409, 'INVALID_STATE_TRANSITION', message),
  couponInvalid: (message: string) => new AppError(422, 'COUPON_INVALID', message),
  unsupportedMedia: (message: string) => new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', message),
  internal: (message = 'خطای غیرمنتظره در سرور رخ داد.') => new AppError(500, 'INTERNAL_ERROR', message),
};

export function sendErrorResponse(res: Response, err: unknown, requestId: string, logFn?: (meta: Record<string, unknown>) => void): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
        request_id: requestId,
      },
    });
    return;
  }

  // Handle SQLite constraint errors cleanly without leaking SQL internals
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('UNIQUE constraint failed')) {
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'این مقدار قبلاً ثبت شده است و تکراری است.',
        details: null,
        request_id: requestId,
      },
    });
    return;
  }
  if (msg.includes('FOREIGN KEY constraint failed')) {
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'به دلیل وجود وابستگی به رکوردهای دیگر، انجام این عملیات ممکن نیست.',
        details: null,
        request_id: requestId,
      },
    });
    return;
  }
  if (msg.includes('CHECK constraint failed')) {
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'مقادیر ارسالی با محدودیت‌های یکپارچگی داده سازگار نیستند.',
        details: null,
        request_id: requestId,
      },
    });
    return;
  }

  if (logFn) {
    logFn({
      level: 'error',
      request_id: requestId,
      msg: 'unhandled_error',
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'خطای داخلی سرور رخ داد. در صورت تکرار با شناسه پیگیری بررسی کنید.',
      details: null,
      request_id: requestId,
    },
  });
}
