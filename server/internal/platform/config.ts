import crypto from 'node:crypto';
import path from 'node:path';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  appUrl: string;
  sqliteDbPath: string;
  uploadDir: string;
  backupDir: string;
  sessionSecret: string;
  customerTokenSecret: string;
  corsAllowedOrigins: string[];
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  customerAccessMinutes: number;
  customerRefreshDays: number;
  logSqlTiming: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const port = overrides.port ?? Number(process.env.PORT || 3000);
  const appUrl = overrides.appUrl ?? process.env.APP_URL ?? `http://localhost:${port}`;
  const corsRaw = process.env.CORS_ALLOWED_ORIGINS || `${appUrl},http://localhost:3000,http://localhost:5173`;

  return {
    nodeEnv,
    port,
    appUrl,
    sqliteDbPath: overrides.sqliteDbPath ?? process.env.SQLITE_DB_PATH ?? path.resolve(process.cwd(), 'storage/data/app.db'),
    uploadDir: overrides.uploadDir ?? process.env.UPLOAD_DIR ?? path.resolve(process.cwd(), 'storage/uploads'),
    backupDir: overrides.backupDir ?? process.env.BACKUP_DIR ?? path.resolve(process.cwd(), 'storage/backups'),
    sessionSecret: overrides.sessionSecret ?? (process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex')),
    customerTokenSecret: overrides.customerTokenSecret ?? (process.env.CUSTOMER_TOKEN_SECRET || crypto.randomBytes(32).toString('hex')),
    corsAllowedOrigins: overrides.corsAllowedOrigins ?? corsRaw.split(',').map((s) => s.trim()).filter(Boolean),
    sessionIdleMinutes: overrides.sessionIdleMinutes ?? Number(process.env.SESSION_IDLE_MINUTES || 120),
    sessionAbsoluteHours: overrides.sessionAbsoluteHours ?? Number(process.env.SESSION_ABSOLUTE_HOURS || 24),
    customerAccessMinutes: overrides.customerAccessMinutes ?? Number(process.env.CUSTOMER_ACCESS_MINUTES || 15),
    customerRefreshDays: overrides.customerRefreshDays ?? Number(process.env.CUSTOMER_REFRESH_DAYS || 30),
    logSqlTiming: overrides.logSqlTiming ?? (process.env.LOG_SQL_TIMING === 'true' && nodeEnv !== 'production'),
    smtpHost: overrides.smtpHost ?? (process.env.SMTP_HOST || ''),
    smtpPort: overrides.smtpPort ?? Number(process.env.SMTP_PORT || 587),
    smtpUser: overrides.smtpUser ?? (process.env.SMTP_USER || ''),
    smtpPass: overrides.smtpPass ?? (process.env.SMTP_PASS || ''),
    smtpFrom: overrides.smtpFrom ?? (process.env.SMTP_FROM || ''),
  };
}

export function redactConfigForLog(cfg: AppConfig): Record<string, unknown> {
  return {
    nodeEnv: cfg.nodeEnv,
    port: cfg.port,
    appUrl: cfg.appUrl,
    sqliteDbPath: cfg.sqliteDbPath,
    uploadDir: cfg.uploadDir,
    backupDir: cfg.backupDir,
    sessionSecret: cfg.sessionSecret ? '[REDACTED]' : '[EMPTY]',
    customerTokenSecret: cfg.customerTokenSecret ? '[REDACTED]' : '[EMPTY]',
    corsAllowedOrigins: cfg.corsAllowedOrigins,
    sessionIdleMinutes: cfg.sessionIdleMinutes,
    sessionAbsoluteHours: cfg.sessionAbsoluteHours,
    customerAccessMinutes: cfg.customerAccessMinutes,
    customerRefreshDays: cfg.customerRefreshDays,
    logSqlTiming: cfg.logSqlTiming,
    smtpConfigured: Boolean(cfg.smtpHost),
  };
}
