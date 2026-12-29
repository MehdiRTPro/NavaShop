import type { Request, Response } from 'express';
import type { LiveLogHub, LiveLogLevel, LiveLogSource } from '../../platform/live-logs.ts';
import { buildPaginatedResponse, parsePagination } from '../../platform/pagination.ts';
import type { AuditService } from './service.ts';

function parseLevel(raw: unknown): LiveLogLevel | undefined {
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') return raw;
  return undefined;
}

function parseSource(raw: unknown): LiveLogSource | undefined {
  if (raw === 'audit' || raw === 'http' || raw === 'security' || raw === 'system') return raw;
  return undefined;
}

function writeSseEvent(res: Response, eventName: string, id: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`id: ${id}\nevent: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

export class AuditHandler {
  private readonly service: AuditService;
  private readonly liveLogs?: LiveLogHub;

  constructor(service: AuditService, liveLogs?: LiveLogHub) {
    this.service = service;
    this.liveLogs = liveLogs;
  }

  list = (req: Request, res: Response): void => {
    const pg = parsePagination(
      req,
      { created_at: 'created_at', action: 'action', resource_type: 'resource_type' },
      'created_at',
      25,
      100,
    );
    const { rows, total } = this.service.list(
      {
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        resourceType: typeof req.query.resource_type === 'string' ? req.query.resource_type : undefined,
        actorEmail: typeof req.query.actor_email === 'string' ? req.query.actor_email : undefined,
      },
      pg,
    );
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/audit-logs'));
  };

  liveSnapshot = (req: Request, res: Response): void => {
    const level = parseLevel(req.query.level);
    const source = parseSource(req.query.source);
    const limitRaw = Number(req.query.limit || 100);
    const limit = Number.isFinite(limitRaw) ? Math.min(250, Math.max(1, Math.round(limitRaw))) : 100;
    const logs = this.liveLogs ? this.liveLogs.getRecentLogs(limit, { level, source }) : [];
    const stats = this.liveLogs
      ? this.liveLogs.getStats()
      : { buffered_total: 0, error_count: 0, warn_count: 0, security_count: 0, active_subscribers: 0 };

    res.json({
      data: {
        logs,
        stats,
        connected_at: new Date().toISOString(),
      },
    });
  };

  stream = (req: Request, res: Response): void => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const levelFilter = parseLevel(req.query.level);
    const sourceFilter = parseSource(req.query.source);

    const recentLogs = this.liveLogs
      ? this.liveLogs.getRecentLogs(120, { level: levelFilter, source: sourceFilter })
      : [];
    const recentAudits = this.service.list(
      {},
      { page: 1, limit: 15, offset: 0, sortBy: 'created_at', sortDir: 'DESC' },
    ).rows;
    const stats = this.liveLogs
      ? this.liveLogs.getStats()
      : { buffered_total: 0, error_count: 0, warn_count: 0, security_count: 0, active_subscribers: 0 };

    writeSseEvent(res, 'init', `init-${Date.now()}`, {
      logs: recentLogs,
      recent_audits: recentAudits,
      stats,
      connected_at: new Date().toISOString(),
    });

    const unsubscribe = this.liveLogs
      ? this.liveLogs.subscribe({
          onSystemLog: (entry) => {
            if (levelFilter && entry.level !== levelFilter) return;
            if (sourceFilter && entry.source !== sourceFilter) return;
            writeSseEvent(res, 'system_log', entry.id, entry);
          },
          onAuditEvent: (audit) => {
            writeSseEvent(res, 'audit_event', audit.id, audit);
          },
        })
      : () => {};

    const keepalive = setInterval(() => {
      if (res.writableEnded || res.destroyed) return;
      res.write(': keepalive\n\n');
    }, 20_000);
    keepalive.unref();

    const cleanup = () => {
      clearInterval(keepalive);
      unsubscribe();
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
  };
}
