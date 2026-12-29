import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { normalizePersianText, slugifyPersian } from '../../platform/persian.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export interface ProductCategoryRow {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  description: string;
  image_media_id: string | null;
  sort_order: number;
  created_at: string;
}

export class CategoriesRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  listAll(): (ProductCategoryRow & { image_url: string | null })[] {
    return this.db.all(
      `SELECT c.*,
              CASE WHEN c.image_media_id IS NOT NULL THEN ('/api/v1/media/files/' || c.image_media_id) ELSE NULL END AS image_url
       FROM product_categories c
       ORDER BY c.sort_order ASC, c.name ASC`,
    );
  }

  getById(id: string): ProductCategoryRow | null {
    return this.db.get<ProductCategoryRow>('SELECT * FROM product_categories WHERE id = ?', id) ?? null;
  }

  create(row: ProductCategoryRow): void {
    this.db.run(
      `INSERT INTO product_categories (id, name, slug, parent_id, description, image_media_id, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id, row.name, row.slug, row.parent_id, row.description, row.image_media_id, row.sort_order, row.created_at,
    );
  }

  update(row: ProductCategoryRow): void {
    this.db.run(
      `UPDATE product_categories SET name = ?, slug = ?, parent_id = ?, description = ?, image_media_id = ?, sort_order = ?
       WHERE id = ?`,
      row.name, row.slug, row.parent_id, row.description, row.image_media_id, row.sort_order, row.id,
    );
  }

  delete(id: string): void {
    this.db.run('DELETE FROM product_categories WHERE id = ?', id);
  }
}

export class CategoriesService {
  private readonly repo: CategoriesRepository;
  private readonly clock: Clock;

  constructor(repo: CategoriesRepository, clock: Clock) {
    this.repo = repo;
    this.clock = clock;
  }

  list() {
    return this.repo.listAll();
  }

  private assertNoCycle(categoryId: string, proposedParentId: string | null) {
    let cursor = proposedParentId;
    const seen = new Set<string>([categoryId]);
    while (cursor) {
      if (seen.has(cursor)) {
        throw Errors.validation('انتخاب این والد باعث ایجاد حلقه در ساختار دسته‌بندی می‌شود.');
      }
      seen.add(cursor);
      const parent = this.repo.getById(cursor);
      if (!parent) {
        throw Errors.validation('دسته‌بندی والد یافت نشد.');
      }
      cursor = parent.parent_id;
    }
  }

  create(input: { name: string; slug?: string; parent_id?: string | null; description?: string; image_media_id?: string | null; sort_order?: number }) {
    const name = normalizePersianText(input.name || '');
    if (name.length < 2 || name.length > 100) throw Errors.validation('نام دسته‌بندی باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
    if (input.parent_id) {
      if (!this.repo.getById(input.parent_id)) throw Errors.validation('دسته‌بندی والد یافت نشد.');
    }
    const row: ProductCategoryRow = {
      id: newId('cat'),
      name,
      slug: slugifyPersian(input.slug || name),
      parent_id: input.parent_id || null,
      description: normalizePersianText(input.description || ''),
      image_media_id: input.image_media_id || null,
      sort_order: Number.isFinite(Number(input.sort_order)) ? Number(input.sort_order) : 0,
      created_at: this.clock.nowIso(),
    };
    this.repo.create(row);
    return row;
  }

  update(id: string, input: { name?: string; slug?: string; parent_id?: string | null; description?: string; image_media_id?: string | null; sort_order?: number }) {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('دسته‌بندی یافت نشد.');
    const name = input.name !== undefined ? normalizePersianText(input.name) : existing.name;
    if (name.length < 2 || name.length > 100) throw Errors.validation('نام دسته‌بندی معتبر نیست.');
    const parentId = input.parent_id !== undefined ? (input.parent_id || null) : existing.parent_id;
    if (parentId) {
      this.assertNoCycle(id, parentId);
    }
    const updated: ProductCategoryRow = {
      ...existing,
      name,
      slug: input.slug !== undefined ? slugifyPersian(input.slug || name) : existing.slug,
      parent_id: parentId,
      description: input.description !== undefined ? normalizePersianText(input.description) : existing.description,
      image_media_id: input.image_media_id !== undefined ? (input.image_media_id || null) : existing.image_media_id,
      sort_order: input.sort_order !== undefined ? Number(input.sort_order) : existing.sort_order,
    };
    this.repo.update(updated);
    return updated;
  }

  delete(id: string) {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('دسته‌بندی یافت نشد.');
    this.repo.delete(id);
  }
}

export class CategoriesHandler {
  private readonly service: CategoriesService;
  constructor(service: CategoriesService) {
    this.service = service;
  }
  list = (_req: Request, res: Response): void => {
    res.json({ data: this.service.list() });
  };
  create = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.create(req.body ?? {}) });
  };
  update = (req: Request, res: Response): void => {
    res.json({ data: this.service.update(String(req.params.id), req.body ?? {}) });
  };
  delete = (req: Request, res: Response): void => {
    this.service.delete(String(req.params.id));
    res.status(204).end();
  };
}

export function createCategoriesAdminRouter(handler: CategoriesHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('products.view'), asyncHandler(handler.list));
  router.post('/', requirePerm('categories.manage'), asyncHandler(handler.create));
  router.put('/:id', requirePerm('categories.manage'), asyncHandler(handler.update));
  router.delete('/:id', requirePerm('categories.manage'), asyncHandler(handler.delete));
  return router;
}
