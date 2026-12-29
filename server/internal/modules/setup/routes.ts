import { Router } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { SetupHandler } from './handler.ts';

export function createSetupRouter(handler: SetupHandler): Router {
  const router = Router();
  router.get('/status', asyncHandler(handler.status));
  router.post('/install', asyncHandler(handler.install));
  return router;
}
