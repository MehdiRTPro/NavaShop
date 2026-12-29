import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { SettingsHandler } from './handler.ts';

export function createSettingsRouter(handler: SettingsHandler, requirePerm: (perm: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('settings.view'), asyncHandler(handler.getAdmin));
  router.put('/', requirePerm('settings.update'), asyncHandler(handler.updateAdmin));
  return router;
}
