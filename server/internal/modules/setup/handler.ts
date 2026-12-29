import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Errors } from '../../platform/errors.ts';
import type { SetupService } from './service.ts';

export class SetupHandler {
  private readonly service: SetupService;
  constructor(service: SetupService) {
    this.service = service;
  }

  status = (_req: Request, res: Response): void => {
    res.json({ data: this.service.getStatus() });
  };

  install = (req: Request, res: Response): void => {
    const result = this.service.install(req.body ?? {}, {
      ip: req.ip,
      requestId: req.requestId,
      actorType: 'system',
    });
    res.status(201).json({ data: result });
  };
}

export function requireInstalledMiddleware(service: SetupService): RequestHandler {
  return (_req: Request, _res: Response, next: NextFunction) => {
    if (!service.getStatus().installed) {
      next(Errors.notInstalled());
      return;
    }
    next();
  };
}
