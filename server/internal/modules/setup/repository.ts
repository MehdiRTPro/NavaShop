import type { AppDatabase } from '../../platform/db.ts';

export interface SetupStateRow {
  id: number;
  is_installed: number;
  installed_at: string | null;
  owner_user_id: string | null;
}

export class SetupRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  getState(): SetupStateRow {
    const row = this.db.get<SetupStateRow>('SELECT * FROM setup_state WHERE id = 1');
    return row ?? { id: 1, is_installed: 0, installed_at: null, owner_user_id: null };
  }

  isInstalled(): boolean {
    return this.getState().is_installed === 1;
  }

  countOwners(): number {
    const row = this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'owner'`,
    );
    return row?.cnt ?? 0;
  }

  insertOwnerUser(input: {
    userId: string;
    fullName: string;
    email: string;
    passwordHash: string;
    nowIso: string;
  }): void {
    this.db.run(
      `INSERT INTO users (id, full_name, email, password_hash, is_active, failed_login_attempts, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 0, ?, ?)`,
      input.userId,
      input.fullName,
      input.email,
      input.passwordHash,
      input.nowIso,
      input.nowIso,
    );
    this.db.run(
      `INSERT INTO user_roles (user_id, role_id) VALUES (?, 'role_owner')`,
      input.userId,
    );
  }

  markInstalled(ownerUserId: string, nowIso: string): void {
    this.db.run(
      `UPDATE setup_state SET is_installed = 1, installed_at = ?, owner_user_id = ? WHERE id = 1`,
      nowIso,
      ownerUserId,
    );
  }

  upsertSetting(key: string, value: string, nowIso: string): void {
    this.db.run(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      key,
      value,
      nowIso,
    );
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }
}
