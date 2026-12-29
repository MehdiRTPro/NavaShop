import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { UsersHandler } from './handler.ts';

export function createUsersRouter(handler: UsersHandler, requirePerm: (perm: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('users.view'), asyncHandler(handler.list));
  router.get('/:id', requirePerm('users.view'), asyncHandler(handler.get));
  router.post('/', requirePerm('users.create'), asyncHandler(handler.create));
  router.put('/:id', requirePerm('users.update'), asyncHandler(handler.update));
  router.put('/:id/roles', requirePerm('users.assign_roles'), asyncHandler(handler.assignRoles));
  router.delete('/:id', requirePerm('users.delete'), asyncHandler(handler.delete));
  return router;
}
