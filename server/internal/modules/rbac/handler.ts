import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Errors } from '../../platform/errors.ts';
import type { RbacService } from './service.ts';

export class RbacHandler {
  private readonly service: RbacService;
  constructor(service: RbacService) {
    this.service = service;
  }

  listPermissions = (_req: Request, res: Response): void => {
    res.json({ data: this.service.listPermissions() });
  };

  listRoles = (_req: Request, res: Response): void => {
    res.json({ data: this.service.listRoles() });
  };

  createRole = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const created = this.service.createRole(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      roleSlugs: actor.roleSlugs,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: created });
  };

  updateRole = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const updated = this.service.updateRole(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      roleSlugs: actor.roleSlugs,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: updated });
  };

  deleteRole = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    this.service.deleteRole(String(req.params.id), {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).end();
  };
}

export function requirePermission(permission: string): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.staffAuth) {
      next(Errors.unauthorized());
      return;
    }
    if (!req.staffAuth.permissions.has(permission)) {
      next(Errors.forbidden());
      return;
    }
    next();
  };
}
