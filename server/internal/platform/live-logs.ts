import { EventEmitter } from 'node:events';
import { newId } from './idgen.ts';

export type LiveLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LiveLogSource = 'audit' | 'http' | 'security' | 'system';

export interface LiveLogEntry {
  id: string;
  ts: string;
  level: LiveLogLevel;
  source: LiveLogSource;
  event: string;
  message: string;
  actor: string | null;
  request_id: string | null;
  method: string | null;
  path: string | null;
  status_code: number | null;
  duration_ms: number | null;
  ip: string | null;
  meta: Record<string, unknown>;
}

export interface LiveAuditPayload {
  id: string;
  actor_type: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip: string;
  request_id: string;
  diff: Record<string, unknown>;
  created_at: string;
}

const SENSITIVE_KEY_PATTERNS = [
  'password',
  'passwd',
  'secret',
  'token',
  'authorization',
  'cookie',
  'session',
  'csrf',
  'api_key',
  'apikey',
  'private_key',
];

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_PATTERNS.some((pat) => lower.includes(pat));
}

export function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 30).map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSensitiveKey(k) ? '[REDACTED]' : sanitizeLogValue(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string') {
    if (value.length > 400) return `${value.slice(0, 400)}…`;
    return value;
  }
  return value;
}

export function sanitizeLogPath(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  return rawPath.replace(/([?&](?:token|secret|password|csrf|auth|code)=)[^&]*/gi, '$1[REDACTED]');
}

export class LiveLogHub {
  private readonly emitter = new EventEmitter();
  private readonly buffer: LiveLogEntry[] = [];
  private readonly maxBuffer: number;

  constructor(maxBuffer = 300) {
    this.maxBuffer = maxBuffer;
    this.emitter.setMaxListeners(100);
  }

  publishSystemLog(input: {
    ts?: string;
    level: LiveLogLevel;
    source: LiveLogSource;
    event: string;
    message: string;
    actor?: string | null;
    request_id?: string | null;
    method?: string | null;
    path?: string | null;
    status_code?: number | null;
    duration_ms?: number | null;
    ip?: string | null;
    meta?: Record<string, unknown>;
  }): LiveLogEntry {
    const sanitizedMeta =
      input.meta && typeof input.meta === 'object'
        ? (sanitizeLogValue(input.meta) as Record<string, unknown>)
        : {};

    const entry: LiveLogEntry = {
      id: newId('log'),
      ts: input.ts || new Date().toISOString(),
      level: input.level,
      source: input.source,
      event: input.event,
      message: input.message,
      actor: input.actor ?? null,
      request_id: input.request_id ?? null,
      method: input.method ?? null,
      path: sanitizeLogPath(input.path),
      status_code: input.status_code ?? null,
      duration_ms: input.duration_ms ?? null,
      ip: input.ip ?? null,
      meta: sanitizedMeta,
    };

    this.buffer.unshift(entry);
    if (this.buffer.length > this.maxBuffer) {
      this.buffer.length = this.maxBuffer;
    }

    this.emitter.emit('system_log', entry);
    return entry;
  }

  publishAuditEvent(audit: LiveAuditPayload): void {
    const sanitizedAudit: LiveAuditPayload = {
      ...audit,
      diff: (sanitizeLogValue(audit.diff) as Record<string, unknown>) || {},
    };
    this.emitter.emit('audit_event', sanitizedAudit);

    const lowerAction = audit.action.toLowerCase();
    const isSecurity =
      lowerAction.startsWith('auth.') ||
      lowerAction.startsWith('rbac.') ||
      lowerAction.startsWith('users.') ||
      lowerAction.startsWith('setup.');
    const isWarn =
      lowerAction.includes('failed') ||
      lowerAction.includes('locked') ||
      lowerAction.includes('denied') ||
      lowerAction.includes('delete') ||
      lowerAction.includes('cancel') ||
      lowerAction.includes('refund') ||
      lowerAction.includes('revoke');

    this.publishSystemLog({
      ts: audit.created_at,
      level: isWarn ? 'warn' : 'info',
      source: isSecurity ? 'security' : 'audit',
      event: audit.action,
      message: `ممیزی ${audit.action} روی ${audit.resource_type}${audit.resource_id ? ` (${audit.resource_id})` : ''}`,
      actor: audit.actor_email || audit.actor_id || audit.actor_type,
      request_id: audit.request_id || null,
      ip: audit.ip || null,
      meta: {
        audit_id: audit.id,
        resource_type: audit.resource_type,
        resource_id: audit.resource_id,
        diff: sanitizedAudit.diff,
      },
    });
  }

  getRecentLogs(limit = 100, filters?: { level?: LiveLogLevel; source?: LiveLogSource }): LiveLogEntry[] {
    let items = this.buffer;
    if (filters?.level) {
      items = items.filter((e) => e.level === filters.level);
    }
    if (filters?.source) {
      items = items.filter((e) => e.source === filters.source);
    }
    return items.slice(0, Math.min(this.maxBuffer, Math.max(1, limit)));
  }

  getStats() {
    let errorCount = 0;
    let warnCount = 0;
    let securityCount = 0;
    for (const item of this.buffer) {
      if (item.level === 'error') errorCount += 1;
      else if (item.level === 'warn') warnCount += 1;
      if (item.source === 'security') securityCount += 1;
    }
    return {
      buffered_total: this.buffer.length,
      error_count: errorCount,
      warn_count: warnCount,
      security_count: securityCount,
      active_subscribers: this.emitter.listenerCount('system_log'),
    };
  }

  subscribe(handlers: {
    onSystemLog: (entry: LiveLogEntry) => void;
    onAuditEvent: (audit: LiveAuditPayload) => void;
  }): () => void {
    this.emitter.on('system_log', handlers.onSystemLog);
    this.emitter.on('audit_event', handlers.onAuditEvent);
    return () => {
      this.emitter.off('system_log', handlers.onSystemLog);
      this.emitter.off('audit_event', handlers.onAuditEvent);
    };
  }
}
