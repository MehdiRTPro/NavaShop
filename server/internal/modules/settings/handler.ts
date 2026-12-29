import type { Request, Response } from 'express';
import type { SettingsService } from './service.ts';

export class SettingsHandler {
  private readonly service: SettingsService;
  constructor(service: SettingsService) {
    this.service = service;
  }

  getAdmin = (_req: Request, res: Response): void => {
    res.json({ data: this.service.getSettings() });
  };

  updateAdmin = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const updated = this.service.updateSettings(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: updated });
  };

  getPublic = (_req: Request, res: Response): void => {
    res.json({ data: this.service.getPublicSettings() });
  };
}
