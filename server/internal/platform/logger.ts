export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogListener = (entry: {
  ts: string;
  level: LogLevel;
  msg: string;
  fields: Record<string, unknown>;
}) => void;

export class Logger {
  private readonly silent: boolean;
  private readonly listeners = new Set<LogListener>();

  constructor(options: { silent?: boolean } = {}) {
    this.silent = options.silent ?? (process.env.NODE_ENV === 'test');
  }

  subscribe(listener: LogListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  log(level: LogLevel, msg: string, fields: Record<string, unknown> = {}): void {
    const ts = new Date().toISOString();
    for (const listener of this.listeners) {
      try {
        listener({ ts, level, msg, fields });
      } catch {
        // Never allow stream listeners to break request logging
      }
    }
    if (this.silent && level !== 'error') return;
    const entry = {
      ts,
      level,
      msg,
      ...fields,
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else {
      console.log(line);
    }
  }

  info(msg: string, fields?: Record<string, unknown>): void {
    this.log('info', msg, fields);
  }
  warn(msg: string, fields?: Record<string, unknown>): void {
    this.log('warn', msg, fields);
  }
  error(msg: string, fields?: Record<string, unknown>): void {
    this.log('error', msg, fields);
  }
  debug(msg: string, fields?: Record<string, unknown>): void {
    this.log('debug', msg, fields);
  }
}
