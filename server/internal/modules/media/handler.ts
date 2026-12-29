import type { Request, Response } from 'express';
import { buildPaginatedResponse, parsePagination } from '../../platform/pagination.ts';
import type { MediaService } from './service.ts';

export class MediaHandler {
  private readonly service: MediaService;
  constructor(service: MediaService) {
    this.service = service;
  }

  list = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', size_bytes: 'size_bytes' }, 'created_at', 24, 100);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const { rows, total } = this.service.list(q, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/media'));
  };

  upload = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const file = req.file;
    const item = this.service.upload(
      file ? { originalname: file.originalname, buffer: file.buffer } : (undefined as never),
      { alt_text: req.body?.alt_text, caption: req.body?.caption },
      { userId: actor.userId, email: actor.email, ip: req.ip, requestId: req.requestId },
    );
    res.status(201).json({ data: item });
  };

  updateMetadata = (req: Request, res: Response): void => {
    const updated = this.service.updateMetadata(String(req.params.id), req.body ?? {});
    res.json({ data: updated });
  };

  delete = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const force = req.query.force === 'true';
    this.service.delete(String(req.params.id), force, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).end();
  };

  serveFile = (req: Request, res: Response): void => {
    const { row, filePath } = this.service.getFileForServing(String(req.params.id));
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  };
}
