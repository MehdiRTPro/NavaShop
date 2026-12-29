import type { AppDatabase } from '../../platform/db.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import type { StaffUserPublic, StaffUserRow } from './model.ts';

export class UsersRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  private hydratePublic(rows: StaffUserRow[]): StaffUserPublic[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    const roleLinks = this.db.all<{ user_id: string; id: string; slug: string; name: string }>(
      `SELECT ur.user_id, r.id, r.slug, r.name
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id IN (${placeholders})`,
      ...ids,
    );
    const byUser = new Map<string, { id: string; slug: string; name: string }[]>();
    for (const l of roleLinks) {
      const list = byUser.get(l.user_id) ?? [];
      list.push({ id: l.id, slug: l.slug, name: l.name });
      byUser.set(l.user_id, list);
    }
    return rows.map((u) => ({
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      is_active: u.is_active === 1,
      roles: byUser.get(u.id) ?? [],
      created_at: u.created_at,
      updated_at: u.updated_at,
    }));
  }

  list(search: string | undefined, pg: PaginationParams): { rows: StaffUserPublic[]; total: number } {
    const where = search ? '(full_name LIKE ? OR email LIKE ?)' : '1=1';
    const params = search ? [`%${search}%`, `%${search}%`] : [];
    const cnt = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM users WHERE ${where}`, ...params)?.cnt ?? 0;
    const rows = this.db.all<StaffUserRow>(
      `SELECT * FROM users WHERE ${where} ORDER BY ${pg.sortBy} ${pg.sortDir} LIMIT ? OFFSET ?`,
      ...params,
      pg.limit,
      pg.offset,
    );
    return { rows: this.hydratePublic(rows), total: cnt };
  }

  getById(id: string): StaffUserPublic | null {
    const row = this.db.get<StaffUserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!row) return null;
    return this.hydratePublic([row])[0];
  }

  getRawByEmail(email: string): StaffUserRow | null {
    return this.db.get<StaffUserRow>('SELECT * FROM users WHERE email = ?', email) ?? null;
  }

  getRawById(id: string): StaffUserRow | null {
    return this.db.get<StaffUserRow>('SELECT * FROM users WHERE id = ?', id) ?? null;
  }

  countActiveOwnersExcluding(excludeUserId: string): number {
    const row = this.db.get<{ cnt: number }>(
      `SELECT COUNT(DISTINCT u.id) AS cnt
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'owner' AND u.is_active = 1 AND u.id != ?`,
      excludeUserId,
    );
    return row?.cnt ?? 0;
  }

  create(user: {
    id: string;
    fullName: string;
    email: string;
    passwordHash: string;
    isActive: boolean;
    roleIds: string[];
    nowIso: string;
  }): void {
    this.db.withTx(() => {
      this.db.run(
        `INSERT INTO users (id, full_name, email, password_hash, is_active, failed_login_attempts, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        user.id,
        user.fullName,
        user.email,
        user.passwordHash,
        user.isActive ? 1 : 0,
        user.nowIso,
        user.nowIso,
      );
      for (const roleId of user.roleIds) {
        this.db.run('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)', user.id, roleId);
      }
    });
  }

  update(id: string, fullName: string, isActive: boolean, nowIso: string): void {
    this.db.run('UPDATE users SET full_name = ?, is_active = ?, updated_at = ? WHERE id = ?', fullName, isActive ? 1 : 0, nowIso, id);
  }

  setRoles(userId: string, roleIds: string[], nowIso: string): void {
    this.db.withTx(() => {
      this.db.run('DELETE FROM user_roles WHERE user_id = ?', userId);
      for (const roleId of roleIds) {
        this.db.run('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)', userId, roleId);
      }
      this.db.run('UPDATE users SET updated_at = ? WHERE id = ?', nowIso, userId);
    });
  }

  delete(id: string): void {
    this.db.run('DELETE FROM users WHERE id = ?', id);
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }
}
