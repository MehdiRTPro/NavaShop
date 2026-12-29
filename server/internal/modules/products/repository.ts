import type { AppDatabase } from '../../platform/db.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import { computeEffectivePrice, type ProductRow, type ProductStatus, type ProductVariationRow } from './model.ts';

export interface HydratedProduct extends ProductRow {
  featured_url: string | null;
  effective_price_rial: number;
  is_on_sale: boolean;
  tags: string[];
  custom_attributes: { name: string; options: string[] }[];
  category_ids: string[];
  categories: { id: string; name: string; slug: string }[];
  gallery: { media_id: string; url: string; sort_order: number }[];
  variations: (ProductVariationRow & {
    attributes: Record<string, string>;
    image_url: string | null;
    effective_price_rial: number;
    is_on_sale: boolean;
  })[];
}

export class ProductsRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  private hydrate(rows: ProductRow[], nowMs: number): HydratedProduct[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');

    const catLinks = this.db.all<{ product_id: string; id: string; name: string; slug: string }>(
      `SELECT pcl.product_id, c.id, c.name, c.slug
       FROM product_category_links pcl
       JOIN product_categories c ON c.id = pcl.category_id
       WHERE pcl.product_id IN (${ph})`,
      ...ids,
    );
    const galleryRows = this.db.all<{ product_id: string; media_id: string; sort_order: number }>(
      `SELECT product_id, media_id, sort_order FROM product_images WHERE product_id IN (${ph}) ORDER BY sort_order ASC`,
      ...ids,
    );
    const varRows = this.db.all<ProductVariationRow>(
      `SELECT * FROM product_variations WHERE product_id IN (${ph}) ORDER BY created_at ASC`,
      ...ids,
    );

    const catMap = new Map<string, { id: string; name: string; slug: string }[]>();
    for (const c of catLinks) {
      const arr = catMap.get(c.product_id) ?? [];
      arr.push({ id: c.id, name: c.name, slug: c.slug });
      catMap.set(c.product_id, arr);
    }

    const galMap = new Map<string, { media_id: string; url: string; sort_order: number }[]>();
    for (const g of galleryRows) {
      const arr = galMap.get(g.product_id) ?? [];
      arr.push({ media_id: g.media_id, url: `/api/v1/media/files/${g.media_id}`, sort_order: g.sort_order });
      galMap.set(g.product_id, arr);
    }

    const varMap = new Map<string, HydratedProduct['variations']>();
    for (const v of varRows) {
      const arr = varMap.get(v.product_id) ?? [];
      const eff = computeEffectivePrice(v.regular_price_rial, v.sale_price_rial, v.sale_starts_at, v.sale_ends_at, nowMs);
      arr.push({
        ...v,
        attributes: JSON.parse(v.attributes_json || '{}'),
        image_url: v.image_media_id ? `/api/v1/media/files/${v.image_media_id}` : null,
        effective_price_rial: eff.effective_price_rial,
        is_on_sale: eff.is_on_sale,
      });
      varMap.set(v.product_id, arr);
    }

    return rows.map((p) => {
      const eff = computeEffectivePrice(p.regular_price_rial, p.sale_price_rial, p.sale_starts_at, p.sale_ends_at, nowMs);
      const cats = catMap.get(p.id) ?? [];
      return {
        ...p,
        featured_url: p.featured_media_id ? `/api/v1/media/files/${p.featured_media_id}` : null,
        effective_price_rial: eff.effective_price_rial,
        is_on_sale: eff.is_on_sale,
        tags: JSON.parse(p.tags_json || '[]'),
        custom_attributes: JSON.parse(p.custom_attributes_json || '[]'),
        category_ids: cats.map((c) => c.id),
        categories: cats,
        gallery: galMap.get(p.id) ?? [],
        variations: varMap.get(p.id) ?? [],
      };
    });
  }

  list(
    filters: { status?: ProductStatus; search?: string; categoryId?: string; onlyPublished?: boolean },
    pg: PaginationParams,
    nowMs: number,
  ): { rows: HydratedProduct[]; total: number } {
    const where: string[] = ['p.deleted_at IS NULL'];
    const params: (string | number)[] = [];
    if (filters.onlyPublished) {
      where.push(`p.status = 'published'`);
    } else if (filters.status) {
      where.push('p.status = ?');
      params.push(filters.status);
    }
    if (filters.search) {
      where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.slug LIKE ?)');
      params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`);
    }
    if (filters.categoryId) {
      where.push('EXISTS (SELECT 1 FROM product_category_links pcl WHERE pcl.product_id = p.id AND pcl.category_id = ?)');
      params.push(filters.categoryId);
    }
    const whereSql = where.join(' AND ');
    const total = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM products p WHERE ${whereSql}`, ...params)?.cnt ?? 0;
    const rows = this.db.all<ProductRow>(
      `SELECT p.* FROM products p WHERE ${whereSql} ORDER BY p.${pg.sortBy} ${pg.sortDir} LIMIT ? OFFSET ?`,
      ...params, pg.limit, pg.offset,
    );
    return { rows: this.hydrate(rows, nowMs), total };
  }

  getById(id: string, nowMs: number): HydratedProduct | null {
    const row = this.db.get<ProductRow>('SELECT * FROM products WHERE id = ? AND deleted_at IS NULL', id);
    return row ? this.hydrate([row], nowMs)[0] : null;
  }

  getBySlug(slug: string, onlyPublished: boolean, nowMs: number): HydratedProduct | null {
    const cond = onlyPublished ? `AND status = 'published'` : '';
    const row = this.db.get<ProductRow>(`SELECT * FROM products WHERE slug = ? AND deleted_at IS NULL ${cond}`, slug);
    return row ? this.hydrate([row], nowMs)[0] : null;
  }

  slugExists(slug: string, excludeId?: string): boolean {
    const row = excludeId
      ? this.db.get<{ id: string }>('SELECT id FROM products WHERE slug = ? AND id != ?', slug, excludeId)
      : this.db.get<{ id: string }>('SELECT id FROM products WHERE slug = ?', slug);
    return Boolean(row);
  }

  create(row: ProductRow, categoryIds: string[], galleryMediaIds: string[]): void {
    this.db.withTx(() => {
      this.db.run(
        `INSERT INTO products (
          id, product_type, name, slug, sku, short_description, description, status,
          regular_price_rial, sale_price_rial, sale_starts_at, sale_ends_at, featured_media_id,
          manage_stock, stock_qty, backorder_policy, low_stock_threshold,
          weight_grams, length_cm, width_cm, height_cm, tax_class_id, shipping_class_id,
          tags_json, custom_attributes_json, meta_title, meta_description, deleted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        row.id, row.product_type, row.name, row.slug, row.sku, row.short_description, row.description, row.status,
        row.regular_price_rial, row.sale_price_rial, row.sale_starts_at, row.sale_ends_at, row.featured_media_id,
        row.manage_stock, row.stock_qty, row.backorder_policy, row.low_stock_threshold,
        row.weight_grams, row.length_cm, row.width_cm, row.height_cm, row.tax_class_id, row.shipping_class_id,
        row.tags_json, row.custom_attributes_json, row.meta_title, row.meta_description, row.created_at, row.updated_at,
      );
      for (const cid of categoryIds) {
        this.db.run('INSERT OR IGNORE INTO product_category_links (product_id, category_id) VALUES (?, ?)', row.id, cid);
      }
      galleryMediaIds.forEach((mid, idx) => {
        this.db.run('INSERT OR IGNORE INTO product_images (product_id, media_id, sort_order) VALUES (?, ?, ?)', row.id, mid, idx);
      });
    });
  }

  update(row: ProductRow, categoryIds: string[], galleryMediaIds: string[]): void {
    this.db.withTx(() => {
      this.db.run(
        `UPDATE products SET
          product_type = ?, name = ?, slug = ?, sku = ?, short_description = ?, description = ?, status = ?,
          regular_price_rial = ?, sale_price_rial = ?, sale_starts_at = ?, sale_ends_at = ?, featured_media_id = ?,
          manage_stock = ?, stock_qty = ?, backorder_policy = ?, low_stock_threshold = ?,
          weight_grams = ?, length_cm = ?, width_cm = ?, height_cm = ?, tax_class_id = ?, shipping_class_id = ?,
          tags_json = ?, custom_attributes_json = ?, meta_title = ?, meta_description = ?, updated_at = ?
         WHERE id = ?`,
        row.product_type, row.name, row.slug, row.sku, row.short_description, row.description, row.status,
        row.regular_price_rial, row.sale_price_rial, row.sale_starts_at, row.sale_ends_at, row.featured_media_id,
        row.manage_stock, row.stock_qty, row.backorder_policy, row.low_stock_threshold,
        row.weight_grams, row.length_cm, row.width_cm, row.height_cm, row.tax_class_id, row.shipping_class_id,
        row.tags_json, row.custom_attributes_json, row.meta_title, row.meta_description, row.updated_at, row.id,
      );
      this.db.run('DELETE FROM product_category_links WHERE product_id = ?', row.id);
      for (const cid of categoryIds) {
        this.db.run('INSERT OR IGNORE INTO product_category_links (product_id, category_id) VALUES (?, ?)', row.id, cid);
      }
      this.db.run('DELETE FROM product_images WHERE product_id = ?', row.id);
      galleryMediaIds.forEach((mid, idx) => {
        this.db.run('INSERT OR IGNORE INTO product_images (product_id, media_id, sort_order) VALUES (?, ?, ?)', row.id, mid, idx);
      });
    });
  }

  softDelete(id: string, nowIso: string): void {
    this.db.run('UPDATE products SET deleted_at = ?, status = ?, updated_at = ? WHERE id = ?', nowIso, 'archived', nowIso, id);
  }

  hasOrderReferences(productId: string): boolean {
    const row = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM order_items WHERE product_id = ?', productId);
    return (row?.cnt ?? 0) > 0;
  }

  // Variations
  upsertVariation(v: ProductVariationRow): void {
    this.db.run(
      `INSERT INTO product_variations (
        id, product_id, sku, attributes_json, regular_price_rial, sale_price_rial, sale_starts_at, sale_ends_at,
        manage_stock, stock_qty, backorder_policy, weight_grams, length_cm, width_cm, height_cm,
        image_media_id, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        sku = excluded.sku,
        attributes_json = excluded.attributes_json,
        regular_price_rial = excluded.regular_price_rial,
        sale_price_rial = excluded.sale_price_rial,
        sale_starts_at = excluded.sale_starts_at,
        sale_ends_at = excluded.sale_ends_at,
        manage_stock = excluded.manage_stock,
        stock_qty = excluded.stock_qty,
        backorder_policy = excluded.backorder_policy,
        weight_grams = excluded.weight_grams,
        length_cm = excluded.length_cm,
        width_cm = excluded.width_cm,
        height_cm = excluded.height_cm,
        image_media_id = excluded.image_media_id,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at`,
      v.id, v.product_id, v.sku, v.attributes_json, v.regular_price_rial, v.sale_price_rial, v.sale_starts_at, v.sale_ends_at,
      v.manage_stock, v.stock_qty, v.backorder_policy, v.weight_grams, v.length_cm, v.width_cm, v.height_cm,
      v.image_media_id, v.is_active, v.created_at, v.updated_at,
    );
  }

  getVariationById(variationId: string): ProductVariationRow | null {
    return this.db.get<ProductVariationRow>('SELECT * FROM product_variations WHERE id = ?', variationId) ?? null;
  }

  deleteVariation(variationId: string): void {
    this.db.run('DELETE FROM product_variations WHERE id = ?', variationId);
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }

  getBulkTargets(ids: string[]): ProductRow[] {
    if (ids.length === 0) return [];
    const ph = ids.map(() => '?').join(',');
    return this.db.all<ProductRow>(`SELECT * FROM products WHERE deleted_at IS NULL AND id IN (${ph})`, ...ids);
  }

  getVariationsForProducts(productIds: string[]): ProductVariationRow[] {
    if (productIds.length === 0) return [];
    const ph = productIds.map(() => '?').join(',');
    return this.db.all<ProductVariationRow>(`SELECT * FROM product_variations WHERE product_id IN (${ph})`, ...productIds);
  }

  updateBulkProductFields(
    id: string,
    fields: {
      regular_price_rial: number;
      sale_price_rial: number | null;
      manage_stock: number;
      stock_qty: number;
      backorder_policy: string;
    },
    nowIso: string,
  ): void {
    this.db.run(
      `UPDATE products
       SET regular_price_rial = ?, sale_price_rial = ?, manage_stock = ?, stock_qty = ?, backorder_policy = ?, updated_at = ?
       WHERE id = ?`,
      fields.regular_price_rial,
      fields.sale_price_rial,
      fields.manage_stock,
      fields.stock_qty,
      fields.backorder_policy,
      nowIso,
      id,
    );
  }

  updateBulkVariationFields(
    id: string,
    fields: {
      regular_price_rial: number;
      sale_price_rial: number | null;
      manage_stock: number;
      stock_qty: number;
      backorder_policy: string;
    },
    nowIso: string,
  ): void {
    this.db.run(
      `UPDATE product_variations
       SET regular_price_rial = ?, sale_price_rial = ?, manage_stock = ?, stock_qty = ?, backorder_policy = ?, updated_at = ?
       WHERE id = ?`,
      fields.regular_price_rial,
      fields.sale_price_rial,
      fields.manage_stock,
      fields.stock_qty,
      fields.backorder_policy,
      nowIso,
      id,
    );
  }

  insertInventoryMovement(row: {
    id: string;
    product_id: string;
    variation_id: string | null;
    delta: number;
    before_qty: number;
    after_qty: number;
    reason: string;
    actor_type: string;
    actor_id: string | null;
    created_at: string;
  }): void {
    this.db.run(
      `INSERT INTO inventory_movements (id, product_id, variation_id, delta, before_qty, after_qty, reason, order_id, actor_type, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      row.id,
      row.product_id,
      row.variation_id,
      row.delta,
      row.before_qty,
      row.after_qty,
      row.reason,
      row.actor_type,
      row.actor_id,
      row.created_at,
    );
  }
}
