import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { AuditHandler } from './handler.ts';

export function createAuditRouter(handler: AuditHandler, requirePerm: (perm: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('audit.view'), asyncHandler(handler.list));
  router.get('/live-snapshot', requirePerm('audit.view'), asyncHandler(handler.liveSnapshot));
  router.get('/stream', requirePerm('audit.view'), handler.stream);
  return router;
}
