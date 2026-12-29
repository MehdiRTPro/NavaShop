import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { normalizePersianText, slugifyPersian } from '../../platform/persian.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export interface TaxClassRow {
  id: string;
  name: string;
  slug: string;
  rate_percent: number;
  is_default: number;
  created_at: string;
}

export function roundTaxRial(rawAmount: number, mode: 'half_up' | 'floor' | 'ceil'): number {
  if (rawAmount <= 0) return 0;
  if (mode === 'floor') return Math.floor(rawAmount);
  if (mode === 'ceil') return Math.ceil(rawAmount);
  return Math.round(rawAmount);
}

export function calculateLineTaxRial(
  lineAmountRial: number,
  ratePercent: number,
  pricesIncludeTax: boolean,
  roundingMode: 'half_up' | 'floor' | 'ceil',
): number {
  if (ratePercent <= 0 || lineAmountRial <= 0) return 0;
  if (pricesIncludeTax) {
    const raw = (lineAmountRial * ratePercent) / (100 + ratePercent);
    return roundTaxRial(raw, roundingMode);
  }
  const raw = (lineAmountRial * ratePercent) / 100;
  return roundTaxRial(raw, roundingMode);
}

export class TaxRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  listAll(): TaxClassRow[] {
    return this.db.all<TaxClassRow>('SELECT * FROM tax_classes ORDER BY is_default DESC, name ASC');
  }

  getById(id: string): TaxClassRow | null {
    return this.db.get<TaxClassRow>('SELECT * FROM tax_classes WHERE id = ?', id) ?? null;
  }

  getDefault(): TaxClassRow | null {
    return this.db.get<TaxClassRow>('SELECT * FROM tax_classes WHERE is_default = 1 LIMIT 1') ?? null;
  }

  upsert(row: TaxClassRow): void {
    this.db.withTx(() => {
      if (row.is_default === 1) {
        this.db.run('UPDATE tax_classes SET is_default = 0');
      }
      this.db.run(
        `INSERT INTO tax_classes (id, name, slug, rate_percent, is_default, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, slug = excluded.slug, rate_percent = excluded.rate_percent, is_default = excluded.is_default`,
        row.id, row.name, row.slug, row.rate_percent, row.is_default, row.created_at,
      );
    });
  }

  delete(id: string): void {
    this.db.run('DELETE FROM tax_classes WHERE id = ?', id);
  }
}

export class TaxService {
  private readonly repo: TaxRepository;
  private readonly clock: Clock;
  constructor(repo: TaxRepository, clock: Clock) {
    this.repo = repo;
    this.clock = clock;
  }

  list() {
    return this.repo.listAll();
  }

  getRateForClass(taxClassId: string | null): number {
    if (taxClassId) {
      const c = this.repo.getById(taxClassId);
      if (c) return c.rate_percent;
    }
    return this.repo.getDefault()?.rate_percent ?? 0;
  }

  create(input: { name: string; slug?: string; rate_percent: number; is_default?: boolean }) {
    const name = normalizePersianText(input.name || '');
    const rate = Number(input.rate_percent);
    if (name.length < 2) throw Errors.validation('نام کلاس مالیاتی الزامی است.');
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      throw Errors.validation('نرخ مالیات باید بین ۰ تا ۱۰۰ درصد باشد.');
    }
    const row: TaxClassRow = {
      id: newId('tax'),
      name,
      slug: slugifyPersian(input.slug || name),
      rate_percent: rate,
      is_default: input.is_default ? 1 : 0,
      created_at: this.clock.nowIso(),
    };
    this.repo.upsert(row);
    return row;
  }

  update(id: string, input: { name?: string; rate_percent?: number; is_default?: boolean }) {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('کلاس مالیاتی یافت نشد.');
    const name = input.name !== undefined ? normalizePersianText(input.name) : existing.name;
    const rate = input.rate_percent !== undefined ? Number(input.rate_percent) : existing.rate_percent;
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw Errors.validation('نرخ مالیات نامعتبر است.');
    const row: TaxClassRow = {
      ...existing,
      name,
      rate_percent: rate,
      is_default: input.is_default !== undefined ? (input.is_default ? 1 : 0) : existing.is_default,
    };
    this.repo.upsert(row);
    return row;
  }

  delete(id: string) {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('کلاس مالیاتی یافت نشد.');
    if (existing.is_default === 1) throw Errors.conflict('کلاس مالیاتی پیش‌فرض قابل حذف نیست.');
    this.repo.delete(id);
  }
}

export class TaxHandler {
  private readonly service: TaxService;
  constructor(service: TaxService) {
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

export function createTaxAdminRouter(handler: TaxHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('tax.manage'), asyncHandler(handler.list));
  router.post('/', requirePerm('tax.manage'), asyncHandler(handler.create));
  router.put('/:id', requirePerm('tax.manage'), asyncHandler(handler.update));
  router.delete('/:id', requirePerm('tax.manage'), asyncHandler(handler.delete));
  return router;
}
