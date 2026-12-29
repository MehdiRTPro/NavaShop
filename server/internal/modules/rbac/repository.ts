import type { AppDatabase } from '../../platform/db.ts';
import type { PermissionRow, RoleRow, RoleWithPermissions } from './model.ts';

export class RbacRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  listPermissions(): PermissionRow[] {
    return this.db.all<PermissionRow>('SELECT * FROM permissions ORDER BY module ASC, code ASC');
  }

  listRoles(): RoleWithPermissions[] {
    const roles = this.db.all<RoleRow>('SELECT * FROM roles ORDER BY is_system DESC, created_at ASC');
    const links = this.db.all<{ role_id: string; permission_code: string }>('SELECT role_id, permission_code FROM role_permissions');
    const byRole = new Map<string, string[]>();
    for (const link of links) {
      const arr = byRole.get(link.role_id) ?? [];
      arr.push(link.permission_code);
      byRole.set(link.role_id, arr);
    }
    return roles.map((r) => ({ ...r, permissions: byRole.get(r.id) ?? [] }));
  }

  getRoleById(id: string): RoleWithPermissions | null {
    const role = this.db.get<RoleRow>('SELECT * FROM roles WHERE id = ?', id);
    if (!role) return null;
    const perms = this.db.all<{ permission_code: string }>('SELECT permission_code FROM role_permissions WHERE role_id = ?', id);
    return { ...role, permissions: perms.map((p) => p.permission_code) };
  }

  getRolesByIds(ids: string[]): RoleWithPermissions[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    const roles = this.db.all<RoleRow>(`SELECT * FROM roles WHERE id IN (${placeholders})`, ...ids);
    const links = this.db.all<{ role_id: string; permission_code: string }>(
      `SELECT role_id, permission_code FROM role_permissions WHERE role_id IN (${placeholders})`,
      ...ids,
    );
    const byRole = new Map<string, string[]>();
    for (const l of links) {
      const arr = byRole.get(l.role_id) ?? [];
      arr.push(l.permission_code);
      byRole.set(l.role_id, arr);
    }
    return roles.map((r) => ({ ...r, permissions: byRole.get(r.id) ?? [] }));
  }

  getUserAuthContext(userId: string): { roleSlugs: string[]; permissions: Set<string> } {
    const roles = this.db.all<{ slug: string }>(
      `SELECT r.slug FROM roles r
       JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`,
      userId,
    );
    const perms = this.db.all<{ permission_code: string }>(
      `SELECT DISTINCT rp.permission_code FROM role_permissions rp
       JOIN user_roles ur ON ur.role_id = rp.role_id
       WHERE ur.user_id = ?`,
      userId,
    );
    return {
      roleSlugs: roles.map((r) => r.slug),
      permissions: new Set(perms.map((p) => p.permission_code)),
    };
  }

  createRole(role: RoleRow, permissionCodes: string[]): void {
    this.db.withTx(() => {
      this.db.run(
        'INSERT INTO roles (id, slug, name, description, is_system, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        role.id,
        role.slug,
        role.name,
        role.description,
        role.is_system,
        role.created_at,
      );
      for (const code of permissionCodes) {
        this.db.run('INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)', role.id, code);
      }
    });
  }

  updateRole(id: string, name: string, description: string, permissionCodes: string[]): void {
    this.db.withTx(() => {
      this.db.run('UPDATE roles SET name = ?, description = ? WHERE id = ?', name, description, id);
      this.db.run('DELETE FROM role_permissions WHERE role_id = ?', id);
      for (const code of permissionCodes) {
        this.db.run('INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)', id, code);
      }
    });
  }

  deleteRole(id: string): void {
    this.db.run('DELETE FROM roles WHERE id = ?', id);
  }

  countUsersWithRole(roleId: string): number {
    const row = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM user_roles WHERE role_id = ?', roleId);
    return row?.cnt ?? 0;
  }
}
