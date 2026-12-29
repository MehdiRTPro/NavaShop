import type { Request, Response } from 'express';
import { buildPaginatedResponse, parsePagination } from '../../platform/pagination.ts';
import type { FunnelTracker } from '../reports/funnel.ts';
import type { ProductStatus } from './model.ts';
import type { ProductsService } from './service.ts';

export class ProductsHandler {
  private readonly service: ProductsService;
  private readonly funnel?: FunnelTracker;

  constructor(service: ProductsService, funnel?: FunnelTracker) {
    this.service = service;
    this.funnel = funnel;
  }

  listAdmin = (req: Request, res: Response): void => {
    const pg = parsePagination(
      req,
      { created_at: 'created_at', updated_at: 'updated_at', name: 'name', regular_price_rial: 'regular_price_rial', stock_qty: 'stock_qty' },
      'created_at',
    );
    const status = typeof req.query.status === 'string' ? (req.query.status as ProductStatus) : undefined;
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : undefined;
    const { rows, total } = this.service.listAdmin({ status, search, categoryId }, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/products'));
  };

  getAdmin = (req: Request, res: Response): void => {
    res.json({ data: this.service.getAdmin(String(req.params.id)) });
  };

  create = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.create(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: out });
  };

  update = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.update(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  bulkUpdate = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.bulkUpdate(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  delete = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    this.service.delete(String(req.params.id), {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).end();
  };

  generateVariations = (req: Request, res: Response): void => {
    const out = this.service.generateVariations(String(req.params.id), req.body?.groups || []);
    res.status(201).json({ data: out });
  };

  createVariation = (req: Request, res: Response): void => {
    const out = this.service.upsertVariation(String(req.params.id), null, req.body ?? {});
    res.status(201).json({ data: out });
  };

  updateVariation = (req: Request, res: Response): void => {
    const out = this.service.upsertVariation(String(req.params.id), String(req.params.varId), req.body ?? {});
    res.json({ data: out });
  };

  deleteVariation = (req: Request, res: Response): void => {
    this.service.deleteVariation(String(req.params.id), String(req.params.varId));
    res.status(204).end();
  };

  // Public Storefront projections (strip internal cost/meta if any)
  listPublic = (req: Request, res: Response): void => {
    const pg = parsePagination(
      req,
      { created_at: 'created_at', regular_price_rial: 'regular_price_rial', name: 'name' },
      'created_at',
    );
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : undefined;
    const { rows, total } = this.service.listPublic({ search, categoryId }, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/store/products'));
  };

  getPublicBySlug = (req: Request, res: Response): void => {
    const product = this.service.getPublicBySlug(String(req.params.slug));
    if (this.funnel) {
      const sessionKey =
        req.customerAuth?.customerId ||
        req.header('X-Cart-Token') ||
        req.ip ||
        req.requestId ||
        'guest';
      this.funnel.record({
        stage: 'product_view',
        sessionKey,
        customerId: req.customerAuth?.customerId ?? null,
        productId: product.id,
        meta: { slug: product.slug },
      });
    }
    res.json({ data: product });
  };
}
