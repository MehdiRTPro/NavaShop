import type { AppDatabase } from '../../platform/db.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import type { AuditLogRow } from './model.ts';

export class AuditRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  insert(row: AuditLogRow): void {
    this.db.run(
      `INSERT INTO audit_logs (id, actor_type, actor_id, actor_email, action, resource_type, resource_id, ip, request_id, diff_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.actor_type,
      row.actor_id,
      row.actor_email,
      row.action,
      row.resource_type,
      row.resource_id,
      row.ip,
      row.request_id,
      row.diff_json,
      row.created_at,
    );
  }

  list(filters: { action?: string; resourceType?: string; actorEmail?: string }, pg: PaginationParams): { rows: AuditLogRow[]; total: number } {
    const where: string[] = ['1=1'];
    const params: (string | number)[] = [];

    if (filters.action) {
      where.push('action LIKE ?');
      params.push(`%${filters.action}%`);
    }
    if (filters.resourceType) {
      where.push('resource_type = ?');
      params.push(filters.resourceType);
    }
    if (filters.actorEmail) {
      where.push('actor_email LIKE ?');
      params.push(`%${filters.actorEmail}%`);
    }

    const whereSql = where.join(' AND ');
    const countRow = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM audit_logs WHERE ${whereSql}`, ...params);
    const rows = this.db.all<AuditLogRow>(
      `SELECT * FROM audit_logs WHERE ${whereSql} ORDER BY ${pg.sortBy} ${pg.sortDir} LIMIT ? OFFSET ?`,
      ...params,
      pg.limit,
      pg.offset,
    );

    return { rows, total: countRow?.cnt ?? 0 };
  }
}
