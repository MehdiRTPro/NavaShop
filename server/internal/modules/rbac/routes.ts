import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { RbacHandler } from './handler.ts';

export function createRbacRouter(handler: RbacHandler, requirePerm: (perm: string) => RequestHandler): Router {
  const router = Router();
  router.get('/permissions', requirePerm('roles.manage'), asyncHandler(handler.listPermissions));
  router.get('/roles', requirePerm('roles.manage'), asyncHandler(handler.listRoles));
  router.post('/roles', requirePerm('roles.manage'), asyncHandler(handler.createRole));
  router.put('/roles/:id', requirePerm('roles.manage'), asyncHandler(handler.updateRole));
  router.delete('/roles/:id', requirePerm('roles.manage'), asyncHandler(handler.deleteRole));
  return router;
}
