import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { ProductsHandler } from './handler.ts';

export function createProductsAdminRouter(handler: ProductsHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('products.view'), asyncHandler(handler.listAdmin));
  router.patch('/bulk', requirePerm('products.update'), asyncHandler(handler.bulkUpdate));
  router.get('/:id', requirePerm('products.view'), asyncHandler(handler.getAdmin));
  router.post('/', requirePerm('products.create'), asyncHandler(handler.create));
  router.put('/:id', requirePerm('products.update'), asyncHandler(handler.update));
  router.delete('/:id', requirePerm('products.delete'), asyncHandler(handler.delete));
  router.post('/:id/variations/generate', requirePerm('products.update'), asyncHandler(handler.generateVariations));
  router.post('/:id/variations', requirePerm('products.update'), asyncHandler(handler.createVariation));
  router.put('/:id/variations/:varId', requirePerm('products.update'), asyncHandler(handler.updateVariation));
  router.delete('/:id/variations/:varId', requirePerm('products.update'), asyncHandler(handler.deleteVariation));
  return router;
}

export function createProductsPublicRouter(handler: ProductsHandler, optionalCustomer?: RequestHandler): Router {
  const router = Router();
  router.get('/', asyncHandler(handler.listPublic));
  if (optionalCustomer) {
    router.get('/:slug', optionalCustomer, asyncHandler(handler.getPublicBySlug));
  } else {
    router.get('/:slug', asyncHandler(handler.getPublicBySlug));
  }
  return router;
}
