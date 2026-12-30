import type { Request, Response } from 'express';
import { Errors } from '../../platform/errors.ts';
import { buildPaginatedResponse, parsePagination } from '../../platform/pagination.ts';
import type { CommentStatus, PostStatus } from './model.ts';
import type { BlogService } from './service.ts';

export class BlogHandler {
  private readonly service: BlogService;
  constructor(service: BlogService) {
    this.service = service;
  }

  listAdminPosts = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', updated_at: 'updated_at', published_at: 'published_at', title: 'title' }, 'updated_at');
    const status = typeof req.query.status === 'string' ? (req.query.status as PostStatus) : undefined;
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : undefined;
    const { rows, total } = this.service.listAdminPosts({ status, search, categoryId }, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/blog/posts'));
  };

  getAdminPost = (req: Request, res: Response): void => {
    res.json({ data: this.service.getAdminPost(String(req.params.id)) });
  };

  createPost = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const created = this.service.createPost(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: created });
  };

  updatePost = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    if (!actor.permissions.has('blog.update_any') && !actor.permissions.has('blog.update_own')) {
      throw Errors.forbidden();
    }
    const updated = this.service.updatePost(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: updated });
  };

  deletePost = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    this.service.deletePost(String(req.params.id), {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).end();
  };

  listRevisions = (req: Request, res: Response): void => {
    res.json({ data: this.service.listRevisions(String(req.params.id)) });
  };

  restoreRevision = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    if (!actor.permissions.has('blog.update_any') && !actor.permissions.has('blog.update_own')) {
      throw Errors.forbidden();
    }
    const restored = this.service.restoreRevision(String(req.params.id), String(req.params.revId), {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: restored });
  };

  listCategories = (_req: Request, res: Response): void => {
    res.json({ data: this.service.listCategories() });
  };
  createCategory = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.createCategory(req.body ?? {}) });
  };
  updateCategory = (req: Request, res: Response): void => {
    res.json({ data: this.service.updateCategory(String(req.params.id), req.body ?? {}) });
  };
  deleteCategory = (req: Request, res: Response): void => {
    this.service.deleteCategory(String(req.params.id));
    res.status(204).end();
  };

  listTags = (_req: Request, res: Response): void => {
    res.json({ data: this.service.listTags() });
  };
  createTag = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.createTag(req.body ?? {}) });
  };
  updateTag = (req: Request, res: Response): void => {
    res.json({ data: this.service.updateTag(String(req.params.id), req.body ?? {}) });
  };
  deleteTag = (req: Request, res: Response): void => {
    this.service.deleteTag(String(req.params.id));
    res.status(204).end();
  };

  listAdminComments = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', status: 'status' }, 'created_at');
    const status = typeof req.query.status === 'string' ? (req.query.status as CommentStatus) : undefined;
    const { rows, total } = this.service.listAdminComments(status, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/blog/comments'));
  };

  moderateComment = (req: Request, res: Response): void => {
    const out = this.service.moderateComment(String(req.params.id), req.body?.status);
    res.json({ data: out });
  };

  replyComment = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.replyToComment(String(req.params.id), req.body?.body || '', {
      userId: actor.userId,
      fullName: actor.fullName,
      email: actor.email,
      ip: req.ip || '',
    });
    res.status(201).json({ data: out });
  };

  // Public Storefront handlers
  listPublicPosts = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { published_at: 'published_at', created_at: 'created_at' }, 'published_at');
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : undefined;
    const { rows, total } = this.service.listPublicPosts({ search, categoryId }, pg);
    // Strip internal fields on public projection
    const safe = rows.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      excerpt: p.excerpt,
      cover_url: p.cover_url,
      content_html: p.content_html,
      published_at: p.published_at,
      author_name: p.author_name,
      reading_time_minutes: p.reading_time_minutes,
      word_count: p.word_count,
      categories: p.categories,
      tags: p.tags,
      meta_title: p.meta_title,
      meta_description: p.meta_description,
      canonical_url: p.canonical_url,
    }));
    res.json(buildPaginatedResponse(safe, total, pg.page, pg.limit, '/api/v1/store/blog/posts'));
  };

  getPublicPost = (req: Request, res: Response): void => {
    const { post, comments } = this.service.getPublicPostBySlug(String(req.params.slug));
    res.json({
      data: {
        post: {
          id: post.id,
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt,
          cover_url: post.cover_url,
          content_html: post.content_html,
          published_at: post.published_at,
          author_name: post.author_name,
          reading_time_minutes: post.reading_time_minutes,
          word_count: post.word_count,
          categories: post.categories,
          tags: post.tags,
          meta_title: post.meta_title,
          meta_description: post.meta_description,
          canonical_url: post.canonical_url,
        },
        comments,
      },
    });
  };

  submitPublicComment = (req: Request, res: Response): void => {
    const out = this.service.submitPublicComment(String(req.params.slug), req.body ?? {}, {
      customerId: req.customerAuth?.customerId,
      customerEmail: req.customerAuth?.email,
      ip: req.ip || '',
    });
    res.status(201).json({ data: out });
  };
}
