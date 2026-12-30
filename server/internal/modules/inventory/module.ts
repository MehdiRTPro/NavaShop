import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { buildPaginatedResponse, parsePagination, type PaginationParams } from '../../platform/pagination.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export interface InventoryMovementRow {
  id: string;
  product_id: string;
  variation_id: string | null;
  delta: number;
  before_qty: number;
  after_qty: number;
  reason: string;
  order_id: string | null;
  actor_type: string;
  actor_id: string | null;
  created_at: string;
}

export class InventoryRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  insertMovement(row: InventoryMovementRow): void {
    this.db.run(
      `INSERT INTO inventory_movements (id, product_id, variation_id, delta, before_qty, after_qty, reason, order_id, actor_type, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id, row.product_id, row.variation_id, row.delta, row.before_qty, row.after_qty,
      row.reason, row.order_id, row.actor_type, row.actor_id, row.created_at,
    );
  }

  getProductStockInfo(productId: string) {
    return this.db.get<{
      id: string;
      name: string;
      sku: string | null;
      product_type: string;
      manage_stock: number;
      stock_qty: number;
      backorder_policy: string;
      low_stock_threshold: number;
    }>('SELECT id, name, sku, product_type, manage_stock, stock_qty, backorder_policy, low_stock_threshold FROM products WHERE id = ? AND deleted_at IS NULL', productId) ?? null;
  }

  getVariationStockInfo(variationId: string) {
    return this.db.get<{
      id: string;
      product_id: string;
      sku: string | null;
      attributes_json: string;
      manage_stock: number;
      stock_qty: number;
      backorder_policy: string;
    }>('SELECT id, product_id, sku, attributes_json, manage_stock, stock_qty, backorder_policy FROM product_variations WHERE id = ?', variationId) ?? null;
  }

  atomicDecrementProduct(productId: string, qty: number, nowIso: string): boolean {
    const res = this.db.run(
      `UPDATE products
       SET stock_qty = stock_qty - ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL AND (manage_stock = 0 OR backorder_policy = 'yes' OR stock_qty >= ?)`,
      qty, nowIso, productId, qty,
    );
    return Number(res.changes) === 1;
  }

  atomicDecrementVariation(variationId: string, qty: number, nowIso: string): boolean {
    const res = this.db.run(
      `UPDATE product_variations
       SET stock_qty = stock_qty - ?, updated_at = ?
       WHERE id = ? AND (manage_stock = 0 OR backorder_policy = 'yes' OR stock_qty >= ?)`,
      qty, nowIso, variationId, qty,
    );
    return Number(res.changes) === 1;
  }

  incrementProduct(productId: string, qty: number, nowIso: string): void {
    this.db.run('UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ?', qty, nowIso, productId);
  }

  incrementVariation(variationId: string, qty: number, nowIso: string): void {
    this.db.run('UPDATE product_variations SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ?', qty, nowIso, variationId);
  }

  listMovements(
    filters: { productId?: string; search?: string; direction?: 'in' | 'out' },
    pg: PaginationParams,
  ) {
    const whereParts: string[] = ['1=1'];
    const params: (string | number)[] = [];
    if (filters.productId) {
      whereParts.push('m.product_id = ?');
      params.push(filters.productId);
    }
    if (filters.direction === 'in') {
      whereParts.push('m.delta > 0');
    } else if (filters.direction === 'out') {
      whereParts.push('m.delta < 0');
    }
    if (filters.search) {
      whereParts.push('(p.name LIKE ? OR COALESCE(p.sku, \'\') LIKE ? OR COALESCE(v.sku, \'\') LIKE ? OR m.reason LIKE ?)');
      const pat = `%${filters.search}%`;
      params.push(pat, pat, pat, pat);
    }
    const where = whereParts.join(' AND ');
    const total =
      this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt
         FROM inventory_movements m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN product_variations v ON v.id = m.variation_id
         WHERE ${where}`,
        ...params,
      )?.cnt ?? 0;
    const rows = this.db.all<InventoryMovementRow & { product_name: string; variation_sku: string | null }>(
      `SELECT m.*, p.name AS product_name, v.sku AS variation_sku
       FROM inventory_movements m
       JOIN products p ON p.id = m.product_id
       LEFT JOIN product_variations v ON v.id = m.variation_id
       WHERE ${where}
       ORDER BY m.created_at DESC
       LIMIT ? OFFSET ?`,
      ...params,
      pg.limit,
      pg.offset,
    );
    return { rows, total };
  }

  listStockSummary(onlyLowStock: boolean) {
    const cond = onlyLowStock ? 'AND p.manage_stock = 1 AND p.stock_qty <= p.low_stock_threshold' : '';
    const simpleItems = this.db.all<{
      product_id: string;
      variation_id: string | null;
      name: string;
      sku: string | null;
      manage_stock: number;
      stock_qty: number;
      low_stock_threshold: number;
      backorder_policy: string;
    }>(
      `SELECT p.id AS product_id, NULL AS variation_id, p.name, p.sku, p.manage_stock, p.stock_qty, p.low_stock_threshold, p.backorder_policy
       FROM products p
       WHERE p.deleted_at IS NULL AND p.product_type = 'simple' ${cond}
       ORDER BY p.stock_qty ASC`,
    );

    const varCond = onlyLowStock ? 'AND v.manage_stock = 1 AND v.stock_qty <= p.low_stock_threshold' : '';
    const varItems = this.db.all<{
      product_id: string;
      variation_id: string;
      name: string;
      sku: string | null;
      attributes_json: string;
      manage_stock: number;
      stock_qty: number;
      low_stock_threshold: number;
      backorder_policy: string;
    }>(
      `SELECT p.id AS product_id, v.id AS variation_id, p.name, v.sku, v.attributes_json, v.manage_stock, v.stock_qty, p.low_stock_threshold, v.backorder_policy
       FROM product_variations v
       JOIN products p ON p.id = v.product_id
       WHERE p.deleted_at IS NULL ${varCond}
       ORDER BY v.stock_qty ASC`,
    );
    return [...simpleItems, ...varItems];
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }
}

export class InventoryService {
  private readonly repo: InventoryRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: InventoryRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  adjustStock(
    input: { product_id: string; variation_id?: string | null; delta: number; reason: string },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const delta = Number(input.delta);
    if (!Number.isInteger(delta) || delta === 0) {
      throw Errors.validation('مقدار تغییر موجودی باید عدد صحیح غیرصفر باشد.');
    }
    const reason = normalizePersianText(input.reason || '');
    if (reason.length < 3) {
      throw Errors.validation('ذکر دلیل تعدیل موجودی الزامی است (حداقل ۳ کاراکتر).');
    }

    const nowIso = this.clock.nowIso();
    return this.repo.withTx(() => {
      if (input.variation_id) {
        const v = this.repo.getVariationStockInfo(input.variation_id);
        if (!v || v.product_id !== input.product_id) throw Errors.notFound('تنوع محصول یافت نشد.');
        const before = v.stock_qty;
        const after = before + delta;
        if (delta < 0) {
          const ok = this.repo.atomicDecrementVariation(v.id, Math.abs(delta), nowIso);
          if (!ok) throw Errors.insufficientStock('موجودی تنوع محصول برای این کاهش کافی نیست.');
        } else {
          this.repo.incrementVariation(v.id, delta, nowIso);
        }
        const movement: InventoryMovementRow = {
          id: newId('inv'),
          product_id: v.product_id,
          variation_id: v.id,
          delta,
          before_qty: before,
          after_qty: after,
          reason,
          order_id: null,
          actor_type: 'staff',
          actor_id: actor.userId,
          created_at: nowIso,
        };
        this.repo.insertMovement(movement);
        this.audit.record({
          actorType: 'staff',
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'inventory.adjusted',
          resourceType: 'product_variation',
          resourceId: v.id,
          ip: actor.ip,
          requestId: actor.requestId,
          diff: { before_qty: before, after_qty: after, delta, reason },
        });
        return movement;
      }

      const p = this.repo.getProductStockInfo(input.product_id);
      if (!p) throw Errors.notFound('محصول یافت نشد.');
      const before = p.stock_qty;
      const after = before + delta;
      if (delta < 0) {
        const ok = this.repo.atomicDecrementProduct(p.id, Math.abs(delta), nowIso);
        if (!ok) throw Errors.insufficientStock('موجودی محصول برای این کاهش کافی نیست.');
      } else {
        this.repo.incrementProduct(p.id, delta, nowIso);
      }
      const movement: InventoryMovementRow = {
        id: newId('inv'),
        product_id: p.id,
        variation_id: null,
        delta,
        before_qty: before,
        after_qty: after,
        reason,
        order_id: null,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      };
      this.repo.insertMovement(movement);
      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'inventory.adjusted',
        resourceType: 'product',
        resourceId: p.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: { before_qty: before, after_qty: after, delta, reason },
      });
      return movement;
    });
  }

  /**
   * Must be called inside an existing BEGIN IMMEDIATE transaction.
   */
  reserveItemInTx(
    item: { product_id: string; variation_id: string | null; qty: number },
    orderId: string,
    actor: { actorType: string; actorId: string | null },
  ): void {
    const nowIso = this.clock.nowIso();
    if (item.variation_id) {
      const v = this.repo.getVariationStockInfo(item.variation_id);
      if (!v) throw Errors.notFound('تنوع محصول یافت نشد.');
      if (v.manage_stock === 0) return;
      const before = v.stock_qty;
      const ok = this.repo.atomicDecrementVariation(v.id, item.qty, nowIso);
      if (!ok) {
        throw Errors.insufficientStock(`موجودی تنوع محصول (${v.sku || v.id}) کافی نیست.`, { product_id: item.product_id, variation_id: v.id });
      }
      this.repo.insertMovement({
        id: newId('inv'),
        product_id: item.product_id,
        variation_id: item.variation_id,
        delta: -item.qty,
        before_qty: before,
        after_qty: before - item.qty,
        reason: `رزرو برای سفارش`,
        order_id: orderId,
        actor_type: actor.actorType,
        actor_id: actor.actorId,
        created_at: nowIso,
      });
      return;
    }

    const p = this.repo.getProductStockInfo(item.product_id);
    if (!p) throw Errors.notFound('محصول یافت نشد.');
    if (p.manage_stock === 0) return;
    const before = p.stock_qty;
    const ok = this.repo.atomicDecrementProduct(p.id, item.qty, nowIso);
    if (!ok) {
      throw Errors.insufficientStock(`موجودی محصول «${p.name}» کافی نیست.`, { product_id: item.product_id });
    }
    this.repo.insertMovement({
      id: newId('inv'),
      product_id: item.product_id,
      variation_id: null,
      delta: -item.qty,
      before_qty: before,
      after_qty: before - item.qty,
      reason: `رزرو برای سفارش`,
      order_id: orderId,
      actor_type: actor.actorType,
      actor_id: actor.actorId,
      created_at: nowIso,
    });
  }

  /**
   * Must be called inside an existing transaction when releasing cancelled/expired order stock.
   */
  releaseItemInTx(
    item: { product_id: string; variation_id: string | null; qty: number },
    orderId: string,
    reason: string,
    actor: { actorType: string; actorId: string | null },
  ): void {
    const nowIso = this.clock.nowIso();
    if (item.variation_id) {
      const v = this.repo.getVariationStockInfo(item.variation_id);
      if (!v || v.manage_stock === 0) return;
      const before = v.stock_qty;
      this.repo.incrementVariation(v.id, item.qty, nowIso);
      this.repo.insertMovement({
        id: newId('inv'),
        product_id: item.product_id,
        variation_id: item.variation_id,
        delta: item.qty,
        before_qty: before,
        after_qty: before + item.qty,
        reason,
        order_id: orderId,
        actor_type: actor.actorType,
        actor_id: actor.actorId,
        created_at: nowIso,
      });
      return;
    }

    const p = this.repo.getProductStockInfo(item.product_id);
    if (!p || p.manage_stock === 0) return;
    const before = p.stock_qty;
    this.repo.incrementProduct(p.id, item.qty, nowIso);
    this.repo.insertMovement({
      id: newId('inv'),
      product_id: item.product_id,
      variation_id: null,
      delta: item.qty,
      before_qty: before,
      after_qty: before + item.qty,
      reason,
      order_id: orderId,
      actor_type: actor.actorType,
      actor_id: actor.actorId,
      created_at: nowIso,
    });
  }

  listMovements(
    filters: { productId?: string; search?: string; direction?: 'in' | 'out' },
    pg: PaginationParams,
  ) {
    return this.repo.listMovements(
      {
        productId: filters.productId,
        direction: filters.direction,
        search: filters.search ? normalizePersianText(filters.search) : undefined,
      },
      pg,
    );
  }

  listStockSummary(onlyLowStock: boolean) {
    return this.repo.listStockSummary(onlyLowStock);
  }
}

export class InventoryHandler {
  private readonly service: InventoryService;
  constructor(service: InventoryService) {
    this.service = service;
  }

  summary = (req: Request, res: Response): void => {
    const lowOnly = req.query.low_stock === 'true';
    res.json({ data: this.service.listStockSummary(lowOnly) });
  };

  movements = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at' }, 'created_at', 30, 100);
    const productId = typeof req.query.product_id === 'string' && req.query.product_id.trim()
      ? req.query.product_id.trim()
      : undefined;
    const search = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : undefined;
    const rawDir = typeof req.query.direction === 'string' ? req.query.direction : '';
    const direction = rawDir === 'in' || rawDir === 'out' ? rawDir : undefined;
    const { rows, total } = this.service.listMovements({ productId, search, direction }, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/inventory/movements'));
  };

  adjust = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.adjustStock(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: out });
  };
}

export function createInventoryAdminRouter(handler: InventoryHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('inventory.view'), asyncHandler(handler.summary));
  router.get('/movements', requirePerm('inventory.view'), asyncHandler(handler.movements));
  router.post('/adjust', requirePerm('inventory.adjust'), asyncHandler(handler.adjust));
  return router;
}
