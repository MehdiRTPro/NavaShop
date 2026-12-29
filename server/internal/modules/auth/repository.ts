import type { AppDatabase } from '../../platform/db.ts';
import type { StaffUserRow } from '../users/model.ts';
import type { CustomerRefreshTokenRow, CustomerRow, StaffSessionRow } from './model.ts';

export class AuthRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  // Staff methods
  findStaffByEmail(email: string): StaffUserRow | null {
    return this.db.get<StaffUserRow>('SELECT * FROM users WHERE email = ?', email) ?? null;
  }

  findStaffById(id: string): StaffUserRow | null {
    return this.db.get<StaffUserRow>('SELECT * FROM users WHERE id = ?', id) ?? null;
  }

  recordStaffFailedLogin(userId: string, attempts: number, lockedUntil: string | null, nowIso: string): void {
    this.db.run(
      'UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?',
      attempts,
      lockedUntil,
      nowIso,
      userId,
    );
  }

  resetStaffFailedLogin(userId: string, nowIso: string): void {
    this.db.run(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?',
      nowIso,
      userId,
    );
  }

  updateStaffPassword(userId: string, passwordHash: string, nowIso: string): void {
    this.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', passwordHash, nowIso, userId);
  }

  createStaffSession(session: StaffSessionRow): void {
    this.db.run(
      `INSERT INTO staff_sessions (id, token_hash, user_id, csrf_token, ip, user_agent, last_seen_at, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      session.id,
      session.token_hash,
      session.user_id,
      session.csrf_token,
      session.ip,
      session.user_agent,
      session.last_seen_at,
      session.expires_at,
      session.created_at,
    );
  }

  findStaffSessionByTokenHash(tokenHash: string): StaffSessionRow | null {
    return this.db.get<StaffSessionRow>('SELECT * FROM staff_sessions WHERE token_hash = ?', tokenHash) ?? null;
  }

  touchStaffSession(sessionId: string, nowIso: string): void {
    this.db.run('UPDATE staff_sessions SET last_seen_at = ? WHERE id = ?', nowIso, sessionId);
  }

  deleteStaffSession(sessionId: string): void {
    this.db.run('DELETE FROM staff_sessions WHERE id = ?', sessionId);
  }

  deleteAllStaffSessionsForUser(userId: string, exceptSessionId?: string): void {
    if (exceptSessionId) {
      this.db.run('DELETE FROM staff_sessions WHERE user_id = ? AND id != ?', userId, exceptSessionId);
    } else {
      this.db.run('DELETE FROM staff_sessions WHERE user_id = ?', userId);
    }
  }

  // Customer auth methods
  findCustomerByEmail(email: string): CustomerRow | null {
    return this.db.get<CustomerRow>('SELECT * FROM customers WHERE email = ?', email) ?? null;
  }

  findCustomerById(id: string): CustomerRow | null {
    return this.db.get<CustomerRow>('SELECT * FROM customers WHERE id = ?', id) ?? null;
  }

  createCustomer(input: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    passwordHash: string;
    nowIso: string;
  }): void {
    this.db.run(
      `INSERT INTO customers (id, full_name, email, phone, password_hash, is_active, notes, failed_login_attempts, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, '', 0, ?, ?)`,
      input.id,
      input.fullName,
      input.email,
      input.phone,
      input.passwordHash,
      input.nowIso,
      input.nowIso,
    );
  }

  updateCustomerProfile(id: string, fullName: string, phone: string, nowIso: string): void {
    this.db.run('UPDATE customers SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?', fullName, phone, nowIso, id);
  }

  updateCustomerPassword(id: string, passwordHash: string, nowIso: string): void {
    this.db.run('UPDATE customers SET password_hash = ?, updated_at = ? WHERE id = ?', passwordHash, nowIso, id);
  }

  recordCustomerFailedLogin(id: string, attempts: number, lockedUntil: string | null, nowIso: string): void {
    this.db.run(
      'UPDATE customers SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?',
      attempts,
      lockedUntil,
      nowIso,
      id,
    );
  }

  resetCustomerFailedLogin(id: string, nowIso: string): void {
    this.db.run('UPDATE customers SET failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?', nowIso, id);
  }

  createCustomerRefreshToken(row: CustomerRefreshTokenRow): void {
    this.db.run(
      `INSERT INTO customer_refresh_tokens (id, customer_id, token_hash, family_id, revoked_at, expires_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      row.id,
      row.customer_id,
      row.token_hash,
      row.family_id,
      row.expires_at,
      row.created_at,
    );
  }

  findCustomerRefreshByHash(tokenHash: string): CustomerRefreshTokenRow | null {
    return this.db.get<CustomerRefreshTokenRow>('SELECT * FROM customer_refresh_tokens WHERE token_hash = ?', tokenHash) ?? null;
  }

  revokeCustomerRefreshById(id: string, nowIso: string): void {
    this.db.run('UPDATE customer_refresh_tokens SET revoked_at = ? WHERE id = ?', nowIso, id);
  }

  revokeCustomerRefreshFamily(familyId: string, nowIso: string): void {
    this.db.run('UPDATE customer_refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL', nowIso, familyId);
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }
}
