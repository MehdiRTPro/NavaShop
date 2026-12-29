import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { asyncHandler } from '../../platform/middleware.ts';
import type { MediaHandler } from './handler.ts';

const uploadMem = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

export function createMediaAdminRouter(handler: MediaHandler, requirePerm: (perm: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('media.view'), asyncHandler(handler.list));
  router.post('/', requirePerm('media.upload'), uploadMem.single('file'), asyncHandler(handler.upload));
  router.put('/:id', requirePerm('media.upload'), asyncHandler(handler.updateMetadata));
  router.delete('/:id', requirePerm('media.delete'), asyncHandler(handler.delete));
  return router;
}
