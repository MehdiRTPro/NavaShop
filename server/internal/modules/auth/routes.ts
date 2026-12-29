import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { AuthHandler } from './handler.ts';

export function createStaffAuthRouter(
  handler: AuthHandler,
  requireStaff: RequestHandler,
  requireCsrf: RequestHandler,
): Router {
  const router = Router();
  router.post('/login', asyncHandler(handler.staffLogin));
  router.post('/password-reset/request', asyncHandler(handler.staffPasswordResetRequest));
  router.get('/me', requireStaff, asyncHandler(handler.staffMe));
  router.post('/logout', requireStaff, requireCsrf, asyncHandler(handler.staffLogout));
  router.post('/change-password', requireStaff, requireCsrf, asyncHandler(handler.staffChangePassword));
  return router;
}

export function createCustomerAuthRouter(handler: AuthHandler, requireCustomer: RequestHandler): Router {
  const router = Router();
  router.post('/register', asyncHandler(handler.customerRegister));
  router.post('/login', asyncHandler(handler.customerLogin));
  router.post('/refresh', asyncHandler(handler.customerRefresh));
  router.post('/logout', asyncHandler(handler.customerLogout));
  router.get('/me', requireCustomer, asyncHandler(handler.customerMe));
  router.put('/me', requireCustomer, asyncHandler(handler.customerUpdateMe));
  return router;
}
