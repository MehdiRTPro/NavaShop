import type { Request, Response } from 'express';
import { buildPaginatedResponse, parsePagination } from '../../platform/pagination.ts';
import type { UsersService } from './service.ts';

export class UsersHandler {
  private readonly service: UsersService;
  constructor(service: UsersService) {
    this.service = service;
  }

  list = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', full_name: 'full_name', email: 'email' }, 'created_at');
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const { rows, total } = this.service.list(search, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/users'));
  };

  get = (req: Request, res: Response): void => {
    res.json({ data: this.service.getById(String(req.params.id)) });
  };

  create = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const created = this.service.create(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      roleSlugs: actor.roleSlugs,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: created });
  };

  update = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const updated = this.service.update(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: updated });
  };

  assignRoles = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const updated = this.service.assignRoles(String(req.params.id), req.body?.role_ids ?? [], {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      roleSlugs: actor.roleSlugs,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: updated });
  };

  delete = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    this.service.delete(String(req.params.id), {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).end();
  };
}
