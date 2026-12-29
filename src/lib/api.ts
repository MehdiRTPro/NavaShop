export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
  request_id?: string;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly requestId?: string;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message || 'خطا در ارتباط با سرور');
    this.status = status;
    this.code = payload.code || 'INTERNAL_ERROR';
    this.details = payload.details;
    this.requestId = payload.request_id;
  }
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
  links: {
    self: string;
    next: string | null;
    prev: string | null;
  };
}

let inMemoryCsrfToken = '';

export function setCsrfToken(token: string): void {
  inMemoryCsrfToken = token;
}

function getCookieValue(name: string): string {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrf = inMemoryCsrfToken || getCookieValue('nv_csrf_token');
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const errObj = (parsed as { error?: ApiErrorPayload } | null)?.error;
    throw new ApiClientError(
      res.status,
      errObj || { code: 'HTTP_ERROR', message: `خطای سرور (${res.status})` },
    );
  }

  return parsed as T;
}

function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;
  const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1].replace(/["']/g, ''));
    } catch {
      return utfMatch[1];
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(header);
  return plainMatch?.[1] || null;
}

export async function apiDownloadBlob(url: string, fallbackFilename: string): Promise<string> {
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
  });

  if (!res.ok) {
    const text = await res.text();
    let parsed: { error?: ApiErrorPayload } | null = null;
    try {
      parsed = text ? (JSON.parse(text) as { error?: ApiErrorPayload }) : null;
    } catch {
      parsed = null;
    }
    throw new ApiClientError(
      res.status,
      parsed?.error || { code: 'HTTP_ERROR', message: `خطا در دانلود گزارش (${res.status})` },
    );
  }

  const blob = await res.blob();
  const filename = parseContentDispositionFilename(res.headers.get('Content-Disposition')) || fallbackFilename;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return filename;
}

