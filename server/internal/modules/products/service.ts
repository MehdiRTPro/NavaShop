import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import { normalizePersianText, slugifyPersian } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { BackorderPolicy, ProductRow, ProductStatus, ProductType, ProductVariationRow } from './model.ts';
import type { ProductsRepository } from './repository.ts';

function cartesianProduct(groups: { name: string; options: string[] }[]): Record<string, string>[] {
  if (groups.length === 0) return [];
  let acc: Record<string, string>[] = [{}];
  for (const g of groups) {
    if (g.options.length === 0) continue;
    const next: Record<string, string>[] = [];
    for (const prev of acc) {
      for (const opt of g.options) {
        next.push({ ...prev, [g.name]: opt });
      }
    }
    acc = next;
  }
  return acc.filter((o) => Object.keys(o).length > 0);
}

export class ProductsService {
  private readonly repo: ProductsRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: ProductsRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  private ensureUniqueSlug(raw: string, excludeId?: string): string {
    const base = slugifyPersian(raw);
    let candidate = base;
    let i = 2;
    while (this.repo.slugExists(candidate, excludeId)) {
      candidate = `${base}-${i++}`;
    }
    return candidate;
  }

  private validateMoney(val: unknown, label: string, allowNull = false): number | null {
    if (allowNull && (val === null || val === undefined || val === '')) return null;
    const num = Number(val);
    if (!Number.isInteger(num) || num < 0) {
      throw Errors.validation(`${label} باید عدد صحیح نامنفی به ریال باشد.`);
    }
    return num;
  }

  listAdmin(filters: { status?: ProductStatus; search?: string; categoryId?: string }, pg: PaginationParams) {
    return this.repo.list(
      {
        status: filters.status,
        search: filters.search ? normalizePersianText(filters.search) : undefined,
        categoryId: filters.categoryId,
      },
      pg,
      this.clock.now().getTime(),
    );
  }

  getAdmin(id: string) {
    const prod = this.repo.getById(id, this.clock.now().getTime());
    if (!prod) throw Errors.notFound('محصول یافت نشد.');
    return prod;
  }

  listPublic(filters: { search?: string; categoryId?: string }, pg: PaginationParams) {
    return this.repo.list(
      {
        onlyPublished: true,
        search: filters.search ? normalizePersianText(filters.search) : undefined,
        categoryId: filters.categoryId,
      },
      pg,
      this.clock.now().getTime(),
    );
  }

  getPublicBySlug(slug: string) {
    const prod = this.repo.getBySlug(slug, true, this.clock.now().getTime());
    if (!prod) throw Errors.notFound('محصول یافت نشد.');
    return prod;
  }

  create(
    input: Record<string, unknown>,
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const name = normalizePersianText(String(input.name || ''));
    if (name.length < 2 || name.length > 200) throw Errors.validation('نام محصول باید بین ۲ تا ۲۰۰ کاراکتر باشد.');

    const productType: ProductType = input.product_type === 'variable' ? 'variable' : 'simple';
    const status: ProductStatus =
      input.status === 'published' || input.status === 'archived' ? input.status : 'draft';
    if (status === 'published' && !actor.permissions.has('products.publish')) {
      throw Errors.forbidden('شما مجوز انتشار محصول ندارید.');
    }

    const regularPrice = this.validateMoney(input.regular_price_rial ?? 0, 'قیمت اصلی')!;
    const salePrice = this.validateMoney(input.sale_price_rial, 'قیمت فروش ویژه', true);
    if (salePrice !== null && salePrice > regularPrice) {
      throw Errors.validation('قیمت فروش ویژه نمی‌تواند از قیمت اصلی بیشتر باشد.');
    }

    const backorder: BackorderPolicy =
      input.backorder_policy === 'yes' || input.backorder_policy === 'notify' ? input.backorder_policy : 'no';
    const manageStock = input.manage_stock === false || input.manage_stock === 0 ? 0 : 1;
    const stockQty = Number(input.stock_qty ?? 0);
    if (!Number.isInteger(stockQty) || (manageStock === 1 && backorder !== 'yes' && stockQty < 0)) {
      throw Errors.validation('موجودی انبار نامعتبر است.');
    }

    const nowIso = this.clock.nowIso();
    const row: ProductRow = {
      id: newId('prd'),
      product_type: productType,
      name,
      slug: this.ensureUniqueSlug(String(input.slug || name)),
      sku: input.sku ? String(input.sku).trim() : null,
      short_description: normalizePersianText(String(input.short_description || '')),
      description: normalizePersianText(String(input.description || '')),
      status,
      regular_price_rial: regularPrice,
      sale_price_rial: salePrice,
      sale_starts_at: input.sale_starts_at ? String(input.sale_starts_at) : null,
      sale_ends_at: input.sale_ends_at ? String(input.sale_ends_at) : null,
      featured_media_id: input.featured_media_id ? String(input.featured_media_id) : null,
      manage_stock: manageStock,
      stock_qty: stockQty,
      backorder_policy: backorder,
      low_stock_threshold: Math.max(0, Number(input.low_stock_threshold ?? 5)),
      weight_grams: Math.max(0, Number(input.weight_grams ?? 0)),
      length_cm: Math.max(0, Number(input.length_cm ?? 0)),
      width_cm: Math.max(0, Number(input.width_cm ?? 0)),
      height_cm: Math.max(0, Number(input.height_cm ?? 0)),
      tax_class_id: input.tax_class_id ? String(input.tax_class_id) : 'tax_standard',
      shipping_class_id: input.shipping_class_id ? String(input.shipping_class_id) : 'ship_class_standard',
      tags_json: JSON.stringify(Array.isArray(input.tags) ? input.tags.map((t) => normalizePersianText(String(t))).filter(Boolean) : []),
      custom_attributes_json: JSON.stringify(Array.isArray(input.custom_attributes) ? input.custom_attributes : []),
      meta_title: normalizePersianText(String(input.meta_title || '')),
      meta_description: normalizePersianText(String(input.meta_description || '')),
      deleted_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const catIds = Array.isArray(input.category_ids) ? input.category_ids.map(String) : [];
    const galIds = Array.isArray(input.gallery_media_ids) ? input.gallery_media_ids.map(String) : [];

    this.repo.create(row, catIds, galIds);
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'products.created',
      resourceType: 'product',
      resourceId: row.id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { name: row.name, regular_price_rial: row.regular_price_rial, status: row.status },
    });

    return this.repo.getById(row.id, this.clock.now().getTime())!;
  }

  update(
    id: string,
    input: Record<string, unknown>,
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const existing = this.repo.getById(id, this.clock.now().getTime());
    if (!existing) throw Errors.notFound('محصول یافت نشد.');

    const name = input.name !== undefined ? normalizePersianText(String(input.name)) : existing.name;
    if (name.length < 2 || name.length > 200) throw Errors.validation('نام محصول معتبر نیست.');

    const nextStatus: ProductStatus =
      input.status === 'draft' || input.status === 'published' || input.status === 'archived'
        ? input.status
        : existing.status;
    if (nextStatus !== existing.status && nextStatus === 'published' && !actor.permissions.has('products.publish')) {
      throw Errors.forbidden('شما مجوز انتشار محصول ندارید.');
    }

    const regularPrice =
      input.regular_price_rial !== undefined
        ? this.validateMoney(input.regular_price_rial, 'قیمت اصلی')!
        : existing.regular_price_rial;
    const salePrice =
      input.sale_price_rial !== undefined
        ? this.validateMoney(input.sale_price_rial, 'قیمت فروش ویژه', true)
        : existing.sale_price_rial;
    if (salePrice !== null && salePrice > regularPrice) {
      throw Errors.validation('قیمت فروش ویژه نمی‌تواند از قیمت اصلی بیشتر باشد.');
    }

    const backorder: BackorderPolicy =
      input.backorder_policy === 'yes' || input.backorder_policy === 'notify' || input.backorder_policy === 'no'
        ? input.backorder_policy
        : existing.backorder_policy;
    const manageStock =
      input.manage_stock !== undefined ? (input.manage_stock === false || input.manage_stock === 0 ? 0 : 1) : existing.manage_stock;
    const stockQty = input.stock_qty !== undefined ? Number(input.stock_qty) : existing.stock_qty;
    if (!Number.isInteger(stockQty) || (manageStock === 1 && backorder !== 'yes' && stockQty < 0)) {
      throw Errors.validation('موجودی انبار نامعتبر است.');
    }

    const nowIso = this.clock.nowIso();
    const updatedRow: ProductRow = {
      ...existing,
      product_type: input.product_type === 'variable' ? 'variable' : input.product_type === 'simple' ? 'simple' : existing.product_type,
      name,
      slug: input.slug !== undefined ? this.ensureUniqueSlug(String(input.slug), id) : existing.slug,
      sku: input.sku !== undefined ? (input.sku ? String(input.sku).trim() : null) : existing.sku,
      short_description: input.short_description !== undefined ? normalizePersianText(String(input.short_description)) : existing.short_description,
      description: input.description !== undefined ? normalizePersianText(String(input.description)) : existing.description,
      status: nextStatus,
      regular_price_rial: regularPrice,
      sale_price_rial: salePrice,
      sale_starts_at: input.sale_starts_at !== undefined ? (input.sale_starts_at ? String(input.sale_starts_at) : null) : existing.sale_starts_at,
      sale_ends_at: input.sale_ends_at !== undefined ? (input.sale_ends_at ? String(input.sale_ends_at) : null) : existing.sale_ends_at,
      featured_media_id: input.featured_media_id !== undefined ? (input.featured_media_id ? String(input.featured_media_id) : null) : existing.featured_media_id,
      manage_stock: manageStock,
      stock_qty: stockQty,
      backorder_policy: backorder,
      low_stock_threshold: input.low_stock_threshold !== undefined ? Math.max(0, Number(input.low_stock_threshold)) : existing.low_stock_threshold,
      weight_grams: input.weight_grams !== undefined ? Math.max(0, Number(input.weight_grams)) : existing.weight_grams,
      length_cm: input.length_cm !== undefined ? Math.max(0, Number(input.length_cm)) : existing.length_cm,
      width_cm: input.width_cm !== undefined ? Math.max(0, Number(input.width_cm)) : existing.width_cm,
      height_cm: input.height_cm !== undefined ? Math.max(0, Number(input.height_cm)) : existing.height_cm,
      tax_class_id: input.tax_class_id !== undefined ? (input.tax_class_id ? String(input.tax_class_id) : null) : existing.tax_class_id,
      shipping_class_id: input.shipping_class_id !== undefined ? (input.shipping_class_id ? String(input.shipping_class_id) : null) : existing.shipping_class_id,
      tags_json: input.tags !== undefined ? JSON.stringify((input.tags as unknown[]).map((t) => normalizePersianText(String(t))).filter(Boolean)) : existing.tags_json,
      custom_attributes_json: input.custom_attributes !== undefined ? JSON.stringify(input.custom_attributes) : existing.custom_attributes_json,
      meta_title: input.meta_title !== undefined ? normalizePersianText(String(input.meta_title)) : existing.meta_title,
      meta_description: input.meta_description !== undefined ? normalizePersianText(String(input.meta_description)) : existing.meta_description,
      updated_at: nowIso,
    };

    const catIds = Array.isArray(input.category_ids) ? input.category_ids.map(String) : existing.category_ids;
    const galIds = Array.isArray(input.gallery_media_ids) ? input.gallery_media_ids.map(String) : existing.gallery.map((g) => g.media_id);

    this.repo.update(updatedRow, catIds, galIds);
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'products.updated',
      resourceType: 'product',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: {
        before_price: existing.regular_price_rial,
        after_price: regularPrice,
        before_status: existing.status,
        after_status: nextStatus,
      },
    });

    return this.repo.getById(id, this.clock.now().getTime())!;
  }

  delete(id: string, actor: { userId: string; email: string; ip?: string; requestId?: string }) {
    const existing = this.repo.getById(id, this.clock.now().getTime());
    if (!existing) throw Errors.notFound('محصول یافت نشد.');
    this.repo.softDelete(id, this.clock.nowIso());
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'products.soft_deleted',
      resourceType: 'product',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { name: existing.name, had_orders: this.repo.hasOrderReferences(id) },
    });
  }

  generateVariations(productId: string, groups: { name: string; options: string[] }[]) {
    const product = this.repo.getById(productId, this.clock.now().getTime());
    if (!product) throw Errors.notFound('محصول یافت نشد.');
    const combos = cartesianProduct(groups);
    if (combos.length === 0) throw Errors.validation('حداقل یک ویژگی با مقادیر معتبر وارد کنید.');

    const existingKeys = new Set(product.variations.map((v) => JSON.stringify(v.attributes)));
    const nowIso = this.clock.nowIso();
    let createdCount = 0;

    for (const combo of combos) {
      const key = JSON.stringify(combo);
      if (existingKeys.has(key)) continue;
      const v: ProductVariationRow = {
        id: newId('var'),
        product_id: productId,
        sku: product.sku ? `${product.sku}-${createdCount + product.variations.length + 1}` : null,
        attributes_json: key,
        regular_price_rial: product.regular_price_rial,
        sale_price_rial: product.sale_price_rial,
        sale_starts_at: product.sale_starts_at,
        sale_ends_at: product.sale_ends_at,
        manage_stock: product.manage_stock,
        stock_qty: 0,
        backorder_policy: product.backorder_policy,
        weight_grams: product.weight_grams,
        length_cm: product.length_cm,
        width_cm: product.width_cm,
        height_cm: product.height_cm,
        image_media_id: null,
        is_active: 1,
        created_at: nowIso,
        updated_at: nowIso,
      };
      this.repo.upsertVariation(v);
      createdCount++;
    }

    return this.repo.getById(productId, this.clock.now().getTime())!;
  }

  upsertVariation(productId: string, variationId: string | null, input: Record<string, unknown>) {
    const product = this.repo.getById(productId, this.clock.now().getTime());
    if (!product) throw Errors.notFound('محصول یافت نشد.');

    const existing = variationId ? this.repo.getVariationById(variationId) : null;
    if (variationId && (!existing || existing.product_id !== productId)) {
      throw Errors.notFound('تنوع یافت نشد.');
    }

    const regularPrice =
      input.regular_price_rial !== undefined
        ? this.validateMoney(input.regular_price_rial, 'قیمت تنوع')!
        : existing?.regular_price_rial ?? product.regular_price_rial;
    const salePrice =
      input.sale_price_rial !== undefined
        ? this.validateMoney(input.sale_price_rial, 'قیمت ویژه تنوع', true)
        : existing?.sale_price_rial ?? null;
    if (salePrice !== null && salePrice > regularPrice) {
      throw Errors.validation('قیمت ویژه تنوع نمی‌تواند از قیمت اصلی بیشتر باشد.');
    }

    const nowIso = this.clock.nowIso();
    const row: ProductVariationRow = {
      id: existing?.id ?? newId('var'),
      product_id: productId,
      sku: input.sku !== undefined ? (input.sku ? String(input.sku).trim() : null) : existing?.sku ?? null,
      attributes_json: input.attributes ? JSON.stringify(input.attributes) : existing?.attributes_json ?? '{}',
      regular_price_rial: regularPrice,
      sale_price_rial: salePrice,
      sale_starts_at: input.sale_starts_at !== undefined ? (input.sale_starts_at ? String(input.sale_starts_at) : null) : existing?.sale_starts_at ?? null,
      sale_ends_at: input.sale_ends_at !== undefined ? (input.sale_ends_at ? String(input.sale_ends_at) : null) : existing?.sale_ends_at ?? null,
      manage_stock: input.manage_stock !== undefined ? (input.manage_stock ? 1 : 0) : existing?.manage_stock ?? 1,
      stock_qty: input.stock_qty !== undefined ? Math.max(0, Number(input.stock_qty)) : existing?.stock_qty ?? 0,
      backorder_policy:
        input.backorder_policy === 'yes' || input.backorder_policy === 'notify' || input.backorder_policy === 'no'
          ? input.backorder_policy
          : existing?.backorder_policy ?? 'no',
      weight_grams: input.weight_grams !== undefined ? Math.max(0, Number(input.weight_grams)) : existing?.weight_grams ?? 0,
      length_cm: input.length_cm !== undefined ? Math.max(0, Number(input.length_cm)) : existing?.length_cm ?? 0,
      width_cm: input.width_cm !== undefined ? Math.max(0, Number(input.width_cm)) : existing?.width_cm ?? 0,
      height_cm: input.height_cm !== undefined ? Math.max(0, Number(input.height_cm)) : existing?.height_cm ?? 0,
      image_media_id: input.image_media_id !== undefined ? (input.image_media_id ? String(input.image_media_id) : null) : existing?.image_media_id ?? null,
      is_active: input.is_active !== undefined ? (input.is_active ? 1 : 0) : existing?.is_active ?? 1,
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    };

    this.repo.upsertVariation(row);
    return this.repo.getById(productId, this.clock.now().getTime())!;
  }

  deleteVariation(productId: string, variationId: string) {
    const existing = this.repo.getVariationById(variationId);
    if (!existing || existing.product_id !== productId) throw Errors.notFound('تنوع یافت نشد.');
    this.repo.deleteVariation(variationId);
  }

  bulkUpdate(
    input: Record<string, unknown>,
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ): { updated_count: number; updated_ids: string[] } {
    const rawIds = Array.isArray(input.product_ids) ? input.product_ids : [];
    const uniqueIds = Array.from(new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      throw Errors.validation('حداقل یک محصول برای به‌روزرسانی گروهی انتخاب کنید.');
    }
    if (uniqueIds.length > 100) {
      throw Errors.validation('در هر مرحله حداکثر ۱۰۰ محصول قابل به‌روزرسانی گروهی است.');
    }

    const priceCfg =
      input.price_update && typeof input.price_update === 'object'
        ? (input.price_update as Record<string, unknown>)
        : null;
    const stockCfg =
      input.stock_update && typeof input.stock_update === 'object'
        ? (input.stock_update as Record<string, unknown>)
        : null;

    if (!priceCfg && !stockCfg) {
      throw Errors.validation('حداقل یکی از تغییرات قیمت یا وضعیت موجودی را مشخص کنید.');
    }

    // Validate price configuration
    let priceMode: 'set_fixed' | 'percent_adjust' | null = null;
    let fixedRegularPrice: number | null = null;
    let percentDelta = 0;
    let saleMode: 'keep' | 'clear' | 'set_fixed' = 'keep';
    let fixedSalePrice: number | null = null;
    let applyPriceToVariations = true;

    if (priceCfg) {
      if (priceCfg.mode !== 'set_fixed' && priceCfg.mode !== 'percent_adjust') {
        throw Errors.validation('نوع تغییر قیمت معتبر نیست.');
      }
      priceMode = priceCfg.mode;
      applyPriceToVariations = priceCfg.apply_to_variations !== false;

      if (priceMode === 'set_fixed') {
        fixedRegularPrice = this.validateMoney(priceCfg.regular_price_rial, 'قیمت اصلی جدید')!;
      } else {
        const pct = Number(priceCfg.percent);
        if (!Number.isFinite(pct) || pct === 0 || pct < -90 || pct > 1000) {
          throw Errors.validation('درصد تغییر قیمت باید عددی غیرصفر بین ۹۰- تا ۱۰۰۰+ باشد.');
        }
        percentDelta = pct;
      }

      if (priceCfg.sale_mode === 'clear' || priceCfg.sale_mode === 'set_fixed' || priceCfg.sale_mode === 'keep') {
        saleMode = priceCfg.sale_mode;
      }
      if (saleMode === 'set_fixed') {
        fixedSalePrice = this.validateMoney(priceCfg.sale_price_rial, 'قیمت فروش ویژه جدید')!;
      }
    }

    // Validate stock configuration
    let stockMode: 'set_qty' | 'out_of_stock' | 'unlimited' | 'adjust_delta' | null = null;
    let targetStockQty = 0;
    let stockDelta = 0;

    if (stockCfg) {
      if (
        stockCfg.mode !== 'set_qty' &&
        stockCfg.mode !== 'out_of_stock' &&
        stockCfg.mode !== 'unlimited' &&
        stockCfg.mode !== 'adjust_delta'
      ) {
        throw Errors.validation('نوع تغییر وضعیت موجودی معتبر نیست.');
      }
      stockMode = stockCfg.mode;
      if (stockMode === 'set_qty') {
        const qty = Number(stockCfg.stock_qty);
        if (!Number.isInteger(qty) || qty < 0) {
          throw Errors.validation('تعداد موجودی جدید باید عدد صحیح نامنفی باشد.');
        }
        targetStockQty = qty;
      } else if (stockMode === 'adjust_delta') {
        const delta = Number(stockCfg.delta);
        if (!Number.isInteger(delta) || delta === 0) {
          throw Errors.validation('مقدار تغییر موجودی باید عدد صحیح غیرصفر باشد.');
        }
        stockDelta = delta;
      }
    }

    const nowIso = this.clock.nowIso();

    this.repo.withTx(() => {
      const targets = this.repo.getBulkTargets(uniqueIds);
      if (targets.length !== uniqueIds.length) {
        throw Errors.notFound('برخی از محصولات انتخاب‌شده یافت نشدند یا حذف شده‌اند.');
      }

      const allVariations = this.repo.getVariationsForProducts(uniqueIds);
      const varsByProduct = new Map<string, ProductVariationRow[]>();
      for (const v of allVariations) {
        const list = varsByProduct.get(v.product_id) ?? [];
        list.push(v);
        varsByProduct.set(v.product_id, list);
      }

      const computeNextPrices = (
        label: string,
        curRegular: number,
        curSale: number | null,
      ): { regular: number; sale: number | null } => {
        if (!priceMode) {
          return { regular: curRegular, sale: curSale };
        }
        const nextRegular =
          priceMode === 'set_fixed'
            ? fixedRegularPrice!
            : Math.max(0, Math.round(curRegular * (1 + percentDelta / 100)));

        let nextSale: number | null = curSale;
        if (saleMode === 'clear') {
          nextSale = null;
        } else if (saleMode === 'set_fixed') {
          nextSale = fixedSalePrice;
        } else if (priceMode === 'percent_adjust' && curSale !== null) {
          nextSale = Math.max(0, Math.round(curSale * (1 + percentDelta / 100)));
        }

        if (nextSale !== null && nextSale > nextRegular) {
          throw Errors.validation(
            `برای «${label}» قیمت فروش ویژه نمی‌تواند از قیمت اصلی جدید بیشتر باشد. لطفاً گزینه حذف قیمت ویژه را انتخاب کنید.`,
          );
        }
        return { regular: nextRegular, sale: nextSale };
      };

      const computeNextStock = (
        label: string,
        curManage: number,
        curQty: number,
        curBackorder: BackorderPolicy,
      ): { manage: number; qty: number; backorder: BackorderPolicy; deltaForLedger: number | null } => {
        if (!stockMode) {
          return { manage: curManage, qty: curQty, backorder: curBackorder, deltaForLedger: null };
        }
        if (stockMode === 'out_of_stock') {
          return {
            manage: 1,
            qty: 0,
            backorder: 'no',
            deltaForLedger: curQty !== 0 ? -curQty : null,
          };
        }
        if (stockMode === 'unlimited') {
          return {
            manage: 0,
            qty: Math.max(0, curQty),
            backorder: curBackorder,
            deltaForLedger: null,
          };
        }
        if (stockMode === 'set_qty') {
          const d = targetStockQty - curQty;
          return {
            manage: 1,
            qty: targetStockQty,
            backorder: curBackorder,
            deltaForLedger: d !== 0 ? d : null,
          };
        }
        // adjust_delta
        const nextQty = curQty + stockDelta;
        if (curBackorder !== 'yes' && nextQty < 0) {
          throw Errors.insufficientStock(`موجودی «${label}» پس از این کاهش نمی‌تواند منفی شود.`);
        }
        return {
          manage: 1,
          qty: nextQty,
          backorder: curBackorder,
          deltaForLedger: stockDelta,
        };
      };

      for (const p of targets) {
        const nextPrices = computeNextPrices(p.name, p.regular_price_rial, p.sale_price_rial);
        const vars = varsByProduct.get(p.id) ?? [];

        if (p.product_type === 'simple') {
          const nextStock = computeNextStock(p.name, p.manage_stock, p.stock_qty, p.backorder_policy);
          this.repo.updateBulkProductFields(
            p.id,
            {
              regular_price_rial: nextPrices.regular,
              sale_price_rial: nextPrices.sale,
              manage_stock: nextStock.manage,
              stock_qty: nextStock.qty,
              backorder_policy: nextStock.backorder,
            },
            nowIso,
          );
          if (nextStock.deltaForLedger !== null) {
            this.repo.insertInventoryMovement({
              id: newId('inv'),
              product_id: p.id,
              variation_id: null,
              delta: nextStock.deltaForLedger,
              before_qty: p.stock_qty,
              after_qty: nextStock.qty,
              reason: 'به‌روزرسانی گروهی از لیست محصولات',
              actor_type: 'staff',
              actor_id: actor.userId,
              created_at: nowIso,
            });
          }
        } else {
          // Variable product: update parent prices + apply price/stock to variations
          this.repo.updateBulkProductFields(
            p.id,
            {
              regular_price_rial: nextPrices.regular,
              sale_price_rial: nextPrices.sale,
              manage_stock: stockMode === 'unlimited' ? 0 : stockMode ? 1 : p.manage_stock,
              stock_qty: p.stock_qty,
              backorder_policy: stockMode === 'out_of_stock' ? 'no' : p.backorder_policy,
            },
            nowIso,
          );

          for (const v of vars) {
            const vLabel = `${p.name} (${v.sku || v.id})`;
            const vNextPrices =
              priceMode && applyPriceToVariations
                ? computeNextPrices(vLabel, v.regular_price_rial, v.sale_price_rial)
                : { regular: v.regular_price_rial, sale: v.sale_price_rial };
            const vNextStock = computeNextStock(vLabel, v.manage_stock, v.stock_qty, v.backorder_policy);

            this.repo.updateBulkVariationFields(
              v.id,
              {
                regular_price_rial: vNextPrices.regular,
                sale_price_rial: vNextPrices.sale,
                manage_stock: vNextStock.manage,
                stock_qty: vNextStock.qty,
                backorder_policy: vNextStock.backorder,
              },
              nowIso,
            );

            if (vNextStock.deltaForLedger !== null) {
              this.repo.insertInventoryMovement({
                id: newId('inv'),
                product_id: p.id,
                variation_id: v.id,
                delta: vNextStock.deltaForLedger,
                before_qty: v.stock_qty,
                after_qty: vNextStock.qty,
                reason: 'به‌روزرسانی گروهی از لیست محصولات',
                actor_type: 'staff',
                actor_id: actor.userId,
                created_at: nowIso,
              });
            }
          }
        }
      }

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'products.bulk_updated',
        resourceType: 'product',
        resourceId: uniqueIds[0],
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          count: targets.length,
          product_ids: uniqueIds,
          price_mode: priceMode,
          stock_mode: stockMode,
        },
      });
    });

    return { updated_count: uniqueIds.length, updated_ids: uniqueIds };
  }
}
