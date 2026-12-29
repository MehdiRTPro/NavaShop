import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export type ShippingMethodType = 'flat_rate' | 'free_above_threshold' | 'weight_based' | 'local_pickup';

export interface ShippingZoneRow {
  id: string;
  name: string;
  provinces_json: string;
  cities_json: string;
  sort_order: number;
  is_active: number;
  created_at: string;
}

export interface ShippingMethodRow {
  id: string;
  zone_id: string;
  title: string;
  method_type: ShippingMethodType;
  base_cost_rial: number;
  free_threshold_rial: number | null;
  per_kg_cost_rial: number;
  class_surcharges_json: string;
  is_active: number;
  created_at: string;
}

export class ShippingRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  listZonesWithMethods() {
    const zones = this.db.all<ShippingZoneRow>('SELECT * FROM shipping_zones ORDER BY sort_order ASC, created_at ASC');
    const methods = this.db.all<ShippingMethodRow>('SELECT * FROM shipping_methods ORDER BY created_at ASC');
    const byZone = new Map<string, (ShippingMethodRow & { class_surcharges: Record<string, number> })[]>();
    for (const m of methods) {
      const arr = byZone.get(m.zone_id) ?? [];
      arr.push({ ...m, class_surcharges: JSON.parse(m.class_surcharges_json || '{}') });
      byZone.set(m.zone_id, arr);
    }
    return zones.map((z) => ({
      ...z,
      provinces: JSON.parse(z.provinces_json || '[]') as string[],
      cities: JSON.parse(z.cities_json || '[]') as string[],
      methods: byZone.get(z.id) ?? [],
    }));
  }

  listClasses() {
    return this.db.all<{ id: string; name: string; slug: string; created_at: string }>('SELECT * FROM shipping_classes ORDER BY name ASC');
  }

  createZone(z: ShippingZoneRow) {
    this.db.run(
      'INSERT INTO shipping_zones (id, name, provinces_json, cities_json, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      z.id, z.name, z.provinces_json, z.cities_json, z.sort_order, z.is_active, z.created_at,
    );
  }

  updateZone(z: ShippingZoneRow) {
    this.db.run(
      'UPDATE shipping_zones SET name = ?, provinces_json = ?, cities_json = ?, sort_order = ?, is_active = ? WHERE id = ?',
      z.name, z.provinces_json, z.cities_json, z.sort_order, z.is_active, z.id,
    );
  }

  deleteZone(id: string) {
    this.db.run('DELETE FROM shipping_zones WHERE id = ?', id);
  }

  getZone(id: string): ShippingZoneRow | null {
    return this.db.get<ShippingZoneRow>('SELECT * FROM shipping_zones WHERE id = ?', id) ?? null;
  }

  createMethod(m: ShippingMethodRow) {
    this.db.run(
      `INSERT INTO shipping_methods (id, zone_id, title, method_type, base_cost_rial, free_threshold_rial, per_kg_cost_rial, class_surcharges_json, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      m.id, m.zone_id, m.title, m.method_type, m.base_cost_rial, m.free_threshold_rial,
      m.per_kg_cost_rial, m.class_surcharges_json, m.is_active, m.created_at,
    );
  }

  getMethod(id: string): ShippingMethodRow | null {
    return this.db.get<ShippingMethodRow>('SELECT * FROM shipping_methods WHERE id = ?', id) ?? null;
  }

  deleteMethod(id: string) {
    this.db.run('DELETE FROM shipping_methods WHERE id = ?', id);
  }
}

export class ShippingService {
  private readonly repo: ShippingRepository;
  private readonly clock: Clock;
  constructor(repo: ShippingRepository, clock: Clock) {
    this.repo = repo;
    this.clock = clock;
  }

  listZones() {
    return this.repo.listZonesWithMethods();
  }

  listClasses() {
    return this.repo.listClasses();
  }

  createZone(input: { name: string; provinces?: string[]; cities?: string[]; sort_order?: number; is_active?: boolean }) {
    const name = normalizePersianText(input.name || '');
    if (name.length < 2) throw Errors.validation('نام منطقه ارسال الزامی است.');
    const z: ShippingZoneRow = {
      id: newId('szone'),
      name,
      provinces_json: JSON.stringify((input.provinces || []).map((p) => normalizePersianText(p)).filter(Boolean)),
      cities_json: JSON.stringify((input.cities || []).map((c) => normalizePersianText(c)).filter(Boolean)),
      sort_order: Number(input.sort_order ?? 0),
      is_active: input.is_active === false ? 0 : 1,
      created_at: this.clock.nowIso(),
    };
    this.repo.createZone(z);
    return z;
  }

  updateZone(id: string, input: { name?: string; provinces?: string[]; cities?: string[]; sort_order?: number; is_active?: boolean }) {
    const existing = this.repo.getZone(id);
    if (!existing) throw Errors.notFound('منطقه ارسال یافت نشد.');
    const updated: ShippingZoneRow = {
      ...existing,
      name: input.name !== undefined ? normalizePersianText(input.name) : existing.name,
      provinces_json: input.provinces !== undefined ? JSON.stringify(input.provinces.map(normalizePersianText).filter(Boolean)) : existing.provinces_json,
      cities_json: input.cities !== undefined ? JSON.stringify(input.cities.map(normalizePersianText).filter(Boolean)) : existing.cities_json,
      sort_order: input.sort_order !== undefined ? Number(input.sort_order) : existing.sort_order,
      is_active: input.is_active !== undefined ? (input.is_active ? 1 : 0) : existing.is_active,
    };
    this.repo.updateZone(updated);
    return updated;
  }

  deleteZone(id: string) {
    if (!this.repo.getZone(id)) throw Errors.notFound('منطقه ارسال یافت نشد.');
    this.repo.deleteZone(id);
  }

  createMethod(
    zoneId: string,
    input: {
      title: string;
      method_type: ShippingMethodType;
      base_cost_rial?: number;
      free_threshold_rial?: number | null;
      per_kg_cost_rial?: number;
      class_surcharges?: Record<string, number>;
      is_active?: boolean;
    },
  ) {
    if (!this.repo.getZone(zoneId)) throw Errors.notFound('منطقه ارسال یافت نشد.');
    const title = normalizePersianText(input.title || '');
    if (title.length < 2) throw Errors.validation('عنوان روش ارسال الزامی است.');
    if (!['flat_rate', 'free_above_threshold', 'weight_based', 'local_pickup'].includes(input.method_type)) {
      throw Errors.validation('نوع روش ارسال نامعتبر است.');
    }
    const baseCost = Math.max(0, Math.round(Number(input.base_cost_rial ?? 0)));
    const freeThresh = input.free_threshold_rial !== undefined && input.free_threshold_rial !== null
      ? Math.max(0, Math.round(Number(input.free_threshold_rial)))
      : null;
    const perKg = Math.max(0, Math.round(Number(input.per_kg_cost_rial ?? 0)));

    const row: ShippingMethodRow = {
      id: newId('smeth'),
      zone_id: zoneId,
      title,
      method_type: input.method_type,
      base_cost_rial: baseCost,
      free_threshold_rial: freeThresh,
      per_kg_cost_rial: perKg,
      class_surcharges_json: JSON.stringify(input.class_surcharges || {}),
      is_active: input.is_active === false ? 0 : 1,
      created_at: this.clock.nowIso(),
    };
    this.repo.createMethod(row);
    return row;
  }

  deleteMethod(methodId: string) {
    if (!this.repo.getMethod(methodId)) throw Errors.notFound('روش ارسال یافت نشد.');
    this.repo.deleteMethod(methodId);
  }

  calculateMethodCost(
    method: ShippingMethodRow,
    params: { subtotalRial: number; totalWeightGrams: number; shippingClassIds: string[]; freeShippingByCoupon?: boolean },
  ): number {
    if (params.freeShippingByCoupon) return 0;

    let cost = 0;
    switch (method.method_type) {
      case 'local_pickup':
        cost = 0;
        break;
      case 'flat_rate':
        cost = method.base_cost_rial;
        break;
      case 'free_above_threshold':
        cost = method.free_threshold_rial !== null && params.subtotalRial >= method.free_threshold_rial
          ? 0
          : method.base_cost_rial;
        break;
      case 'weight_based': {
        const kg = Math.ceil(Math.max(0, params.totalWeightGrams) / 1000);
        cost = method.base_cost_rial + kg * method.per_kg_cost_rial;
        break;
      }
    }

    const surcharges = JSON.parse(method.class_surcharges_json || '{}') as Record<string, number>;
    const uniqueClasses = Array.from(new Set(params.shippingClassIds.filter(Boolean)));
    for (const cid of uniqueClasses) {
      if (surcharges[cid] && surcharges[cid] > 0) {
        cost += Math.round(surcharges[cid]);
      }
    }
    return cost;
  }

  quoteAvailableMethods(input: {
    province: string;
    city: string;
    subtotalRial: number;
    totalWeightGrams: number;
    shippingClassIds: string[];
    freeShippingByCoupon?: boolean;
  }) {
    const prov = normalizePersianText(input.province || '');
    const city = normalizePersianText(input.city || '');
    const zones = this.repo.listZonesWithMethods().filter((z) => z.is_active === 1);

    // Match most specific zone: city match -> province match -> catch-all (empty provinces & cities)
    const matchedZone =
      zones.find((z) => z.cities.includes(city)) ||
      zones.find((z) => z.provinces.includes(prov) && z.cities.length === 0) ||
      zones.find((z) => z.provinces.length === 0 && z.cities.length === 0);

    if (!matchedZone) return [];
    return matchedZone.methods
      .filter((m) => m.is_active === 1)
      .map((m) => ({
        id: m.id,
        zone_id: m.zone_id,
        zone_name: matchedZone.name,
        title: m.title,
        method_type: m.method_type,
        cost_rial: this.calculateMethodCost(m, input),
      }));
  }

  getMethodById(methodId: string): ShippingMethodRow | null {
    return this.repo.getMethod(methodId);
  }
}

export class ShippingHandler {
  private readonly service: ShippingService;
  constructor(service: ShippingService) {
    this.service = service;
  }

  listZones = (_req: Request, res: Response): void => {
    res.json({ data: { zones: this.service.listZones(), classes: this.service.listClasses() } });
  };

  createZone = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.createZone(req.body ?? {}) });
  };

  updateZone = (req: Request, res: Response): void => {
    res.json({ data: this.service.updateZone(String(req.params.id), req.body ?? {}) });
  };

  deleteZone = (req: Request, res: Response): void => {
    this.service.deleteZone(String(req.params.id));
    res.status(204).end();
  };

  createMethod = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.createMethod(String(req.params.id), req.body ?? {}) });
  };

  deleteMethod = (req: Request, res: Response): void => {
    this.service.deleteMethod(String(req.params.methodId));
    res.status(204).end();
  };

  quotePublic = (req: Request, res: Response): void => {
    const out = this.service.quoteAvailableMethods({
      province: String(req.body?.province || ''),
      city: String(req.body?.city || ''),
      subtotalRial: Math.max(0, Number(req.body?.subtotal_rial || 0)),
      totalWeightGrams: Math.max(0, Number(req.body?.total_weight_grams || 0)),
      shippingClassIds: Array.isArray(req.body?.shipping_class_ids) ? req.body.shipping_class_ids.map(String) : [],
    });
    res.json({ data: out });
  };
}

export function createShippingAdminRouter(handler: ShippingHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('shipping.manage'), asyncHandler(handler.listZones));
  router.post('/zones', requirePerm('shipping.manage'), asyncHandler(handler.createZone));
  router.put('/zones/:id', requirePerm('shipping.manage'), asyncHandler(handler.updateZone));
  router.delete('/zones/:id', requirePerm('shipping.manage'), asyncHandler(handler.deleteZone));
  router.post('/zones/:id/methods', requirePerm('shipping.manage'), asyncHandler(handler.createMethod));
  router.delete('/methods/:methodId', requirePerm('shipping.manage'), asyncHandler(handler.deleteMethod));
  return router;
}
