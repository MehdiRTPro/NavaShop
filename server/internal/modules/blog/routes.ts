import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import type { BlogHandler } from './handler.ts';

export function createBlogAdminRouter(handler: BlogHandler, requirePerm: (perm: string) => RequestHandler): Router {
  const router = Router();
  router.get('/posts', requirePerm('blog.view'), asyncHandler(handler.listAdminPosts));
  router.get('/posts/:id', requirePerm('blog.view'), asyncHandler(handler.getAdminPost));
  router.post('/posts', requirePerm('blog.create'), asyncHandler(handler.createPost));
  router.put('/posts/:id', asyncHandler(handler.updatePost)); // resource-level perm checked in handler/service
  router.delete('/posts/:id', requirePerm('blog.delete'), asyncHandler(handler.deletePost));
  router.get('/posts/:id/revisions', requirePerm('blog.view'), asyncHandler(handler.listRevisions));
  router.post('/posts/:id/revisions/:revId/restore', asyncHandler(handler.restoreRevision));

  router.get('/categories', requirePerm('blog.view'), asyncHandler(handler.listCategories));
  router.post('/categories', requirePerm('blog.taxonomy_manage'), asyncHandler(handler.createCategory));
  router.put('/categories/:id', requirePerm('blog.taxonomy_manage'), asyncHandler(handler.updateCategory));
  router.delete('/categories/:id', requirePerm('blog.taxonomy_manage'), asyncHandler(handler.deleteCategory));

  router.get('/tags', requirePerm('blog.view'), asyncHandler(handler.listTags));
  router.post('/tags', requirePerm('blog.taxonomy_manage'), asyncHandler(handler.createTag));
  router.put('/tags/:id', requirePerm('blog.taxonomy_manage'), asyncHandler(handler.updateTag));
  router.delete('/tags/:id', requirePerm('blog.taxonomy_manage'), asyncHandler(handler.deleteTag));

  router.get('/comments', requirePerm('blog.comments_moderate'), asyncHandler(handler.listAdminComments));
  router.patch('/comments/:id/status', requirePerm('blog.comments_moderate'), asyncHandler(handler.moderateComment));
  router.post('/comments/:id/reply', requirePerm('blog.comments_moderate'), asyncHandler(handler.replyComment));
  return router;
}

export function createBlogPublicRouter(handler: BlogHandler, optionalCustomer: RequestHandler): Router {
  const router = Router();
  router.get('/posts', asyncHandler(handler.listPublicPosts));
  router.get('/posts/:slug', asyncHandler(handler.getPublicPost));
  router.get('/categories', asyncHandler(handler.listCategories));
  router.get('/tags', asyncHandler(handler.listTags));
  router.post('/posts/:slug/comments', optionalCustomer, asyncHandler(handler.submitPublicComment));
  return router;
}
