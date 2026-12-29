import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { normalizePersianText, slugifyPersian } from '../../platform/persian.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export interface AttributeRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface AttributeTermRow {
  id: string;
  attribute_id: string;
  name: string;
  slug: string;
}

export interface AttributeWithTerms extends AttributeRow {
  terms: AttributeTermRow[];
}

export class AttributesRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  listAll(): AttributeWithTerms[] {
    const attrs = this.db.all<AttributeRow>('SELECT * FROM attributes ORDER BY name ASC');
    const terms = this.db.all<AttributeTermRow>('SELECT * FROM attribute_terms ORDER BY name ASC');
    const byAttr = new Map<string, AttributeTermRow[]>();
    for (const t of terms) {
      const arr = byAttr.get(t.attribute_id) ?? [];
      arr.push(t);
      byAttr.set(t.attribute_id, arr);
    }
    return attrs.map((a) => ({ ...a, terms: byAttr.get(a.id) ?? [] }));
  }

  getById(id: string): AttributeRow | null {
    return this.db.get<AttributeRow>('SELECT * FROM attributes WHERE id = ?', id) ?? null;
  }

  create(row: AttributeRow): void {
    this.db.run('INSERT INTO attributes (id, name, slug, created_at) VALUES (?, ?, ?, ?)', row.id, row.name, row.slug, row.created_at);
  }

  delete(id: string): void {
    this.db.run('DELETE FROM attributes WHERE id = ?', id);
  }

  createTerm(row: AttributeTermRow): void {
    this.db.run('INSERT INTO attribute_terms (id, attribute_id, name, slug) VALUES (?, ?, ?, ?)', row.id, row.attribute_id, row.name, row.slug);
  }

  deleteTerm(termId: string): void {
    this.db.run('DELETE FROM attribute_terms WHERE id = ?', termId);
  }
}

export class AttributesService {
  private readonly repo: AttributesRepository;
  private readonly clock: Clock;
  constructor(repo: AttributesRepository, clock: Clock) {
    this.repo = repo;
    this.clock = clock;
  }

  list() {
    return this.repo.listAll();
  }

  createAttribute(input: { name: string; slug?: string }) {
    const name = normalizePersianText(input.name || '');
    if (name.length < 1 || name.length > 80) throw Errors.validation('نام ویژگی الزامی است.');
    const row: AttributeRow = {
      id: newId('attr'),
      name,
      slug: slugifyPersian(input.slug || name),
      created_at: this.clock.nowIso(),
    };
    this.repo.create(row);
    return { ...row, terms: [] };
  }

  deleteAttribute(id: string) {
    if (!this.repo.getById(id)) throw Errors.notFound('ویژگی یافت نشد.');
    this.repo.delete(id);
  }

  addTerm(attributeId: string, input: { name: string; slug?: string }) {
    if (!this.repo.getById(attributeId)) throw Errors.notFound('ویژگی یافت نشد.');
    const name = normalizePersianText(input.name || '');
    if (name.length < 1 || name.length > 80) throw Errors.validation('نام مقدار ویژگی الزامی است.');
    const row: AttributeTermRow = {
      id: newId('term'),
      attribute_id: attributeId,
      name,
      slug: slugifyPersian(input.slug || name),
    };
    this.repo.createTerm(row);
    return row;
  }

  deleteTerm(termId: string) {
    this.repo.deleteTerm(termId);
  }
}

export class AttributesHandler {
  private readonly service: AttributesService;
  constructor(service: AttributesService) {
    this.service = service;
  }
  list = (_req: Request, res: Response): void => {
    res.json({ data: this.service.list() });
  };
  create = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.createAttribute(req.body ?? {}) });
  };
  delete = (req: Request, res: Response): void => {
    this.service.deleteAttribute(String(req.params.id));
    res.status(204).end();
  };
  addTerm = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.addTerm(String(req.params.id), req.body ?? {}) });
  };
  deleteTerm = (req: Request, res: Response): void => {
    this.service.deleteTerm(String(req.params.termId));
    res.status(204).end();
  };
}

export function createAttributesAdminRouter(handler: AttributesHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('products.view'), asyncHandler(handler.list));
  router.post('/', requirePerm('attributes.manage'), asyncHandler(handler.create));
  router.delete('/:id', requirePerm('attributes.manage'), asyncHandler(handler.delete));
  router.post('/:id/terms', requirePerm('attributes.manage'), asyncHandler(handler.addTerm));
  router.delete('/terms/:termId', requirePerm('attributes.manage'), asyncHandler(handler.deleteTerm));
  return router;
}
