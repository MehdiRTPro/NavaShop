import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Logger } from './logger.ts';

export class AppDatabase {
  public readonly raw: DatabaseSync;
  public readonly dbPath: string;
  private readonly logSqlTiming: boolean;
  private readonly logger?: Logger;
  private inTx = false;

  constructor(dbPath: string, options: { logSqlTiming?: boolean; logger?: Logger } = {}) {
    this.dbPath = dbPath;
    this.logSqlTiming = options.logSqlTiming ?? false;
    this.logger = options.logger;

    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }

    this.raw = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL;');
    }
    this.raw.exec('PRAGMA foreign_keys = ON;');
    this.raw.exec('PRAGMA busy_timeout = 5000;');
    this.raw.exec('PRAGMA synchronous = NORMAL;');
  }

  private timed<T>(sql: string, fn: () => T): T {
    if (!this.logSqlTiming || !this.logger) return fn();
    const start = performance.now();
    try {
      return fn();
    } finally {
      const ms = Number((performance.now() - start).toFixed(2));
      this.logger.debug('sql_exec', { duration_ms: ms, sql: sql.slice(0, 140).replace(/\s+/g, ' ').trim() });
    }
  }

  exec(sql: string): void {
    this.timed(sql, () => this.raw.exec(sql));
  }

  run(sql: string, ...params: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
    return this.timed(sql, () => this.raw.prepare(sql).run(...params));
  }

  get<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.timed(sql, () => this.raw.prepare(sql).get(...params) as T | undefined);
  }

  all<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.timed(sql, () => this.raw.prepare(sql).all(...params) as T[]);
  }

  withTx<T>(fn: () => T): T {
    if (this.inTx) {
      return fn();
    }
    this.inTx = true;
    this.raw.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.raw.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.raw.exec('ROLLBACK;');
      } catch {
        // ignore rollback error if already rolled back
      }
      throw err;
    } finally {
      this.inTx = false;
    }
  }

  backupTo(destFilePath: string): void {
    if (this.dbPath === ':memory:') {
      throw new Error('Cannot VACUUM INTO from in-memory database without file');
    }
    fs.mkdirSync(path.dirname(destFilePath), { recursive: true });
    const escaped = destFilePath.replace(/'/g, "''");
    this.raw.exec(`VACUUM INTO '${escaped}';`);
  }

  close(): void {
    this.raw.close();
  }
}

export function runMigrationsUp(db: AppDatabase, migrationsDir = path.resolve(process.cwd(), 'migrations')): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort();

  const applied = new Set(
    db.all<{ version: string }>('SELECT version FROM schema_migrations').map((r) => r.version),
  );

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.withTx(() => {
      db.exec(sql);
      db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', file, new Date().toISOString());
    });
    newlyApplied.push(file);
  }
  return newlyApplied;
}

export function runMigrationsDown(db: AppDatabase, migrationsDir = path.resolve(process.cwd(), 'migrations')): string | null {
  const latest = db.get<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1',
  );
  if (!latest) return null;

  const downFile = latest.version.replace(/\.sql$/, '.down.sql');
  const downPath = path.join(migrationsDir, downFile);
  if (!fs.existsSync(downPath)) {
    throw new Error(`Missing down migration: ${downFile}`);
  }
  const sql = fs.readFileSync(downPath, 'utf8');
  db.withTx(() => {
    db.exec(sql);
    db.run('DELETE FROM schema_migrations WHERE version = ?', latest.version);
  });
  return latest.version;
}
