import type { Clock } from '../../platform/clock.ts';
import { newId } from '../../platform/idgen.ts';
import type { LiveLogHub } from '../../platform/live-logs.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import type { AuditLogRow, CreateAuditInput } from './model.ts';
import type { AuditRepository } from './repository.ts';

const SENSITIVE_KEYS = new Set(['password', 'password_hash', 'current_password', 'new_password', 'token', 'refresh_token', 'access_token', 'csrf_token', 'secret']);

function sanitizeDiff(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeDiff(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeDiff(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}…`;
  }
  return value;
}

export interface AuditRecorder {
  record(input: CreateAuditInput): void;
}

export class AuditService implements AuditRecorder {
  private readonly repo: AuditRepository;
  private readonly clock: Clock;
  private readonly liveLogs?: LiveLogHub;

  constructor(repo: AuditRepository, clock: Clock, liveLogs?: LiveLogHub) {
    this.repo = repo;
    this.clock = clock;
    this.liveLogs = liveLogs;
  }

  record(input: CreateAuditInput): void {
    const safeDiff = (input.diff ? sanitizeDiff(input.diff) : {}) as Record<string, unknown>;
    const row: AuditLogRow = {
      id: newId('aud'),
      actor_type: input.actorType,
      actor_id: input.actorId ?? null,
      actor_email: input.actorEmail ?? null,
      action: input.action,
      resource_type: input.resourceType,
      resource_id: input.resourceId ?? null,
      ip: input.ip ?? '',
      request_id: input.requestId ?? '',
      diff_json: JSON.stringify(safeDiff),
      created_at: this.clock.nowIso(),
    };
    this.repo.insert(row);
    this.liveLogs?.publishAuditEvent({
      id: row.id,
      actor_type: row.actor_type,
      actor_id: row.actor_id,
      actor_email: row.actor_email,
      action: row.action,
      resource_type: row.resource_type,
      resource_id: row.resource_id,
      ip: row.ip,
      request_id: row.request_id,
      diff: safeDiff,
      created_at: row.created_at,
    });
  }

  list(filters: { action?: string; resourceType?: string; actorEmail?: string }, pg: PaginationParams) {
    const { rows, total } = this.repo.list(filters, pg);
    return {
      rows: rows.map((r) => ({
        ...r,
        diff: JSON.parse(r.diff_json || '{}'),
      })),
      total,
    };
  }
}
