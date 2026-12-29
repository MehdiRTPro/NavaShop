import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { randomToken, sha256Hex } from '../../platform/crypto.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import type { CouponsService } from '../coupons/module.ts';
import { computeEffectivePrice } from '../products/model.ts';
import type { ProductsRepository } from '../products/repository.ts';
import type { SettingsService } from '../settings/service.ts';
import { calculateLineTaxRial, type TaxService } from '../tax/module.ts';
import type { FunnelTracker } from '../reports/funnel.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export interface CartRow {
  id: string;
  token_hash: string | null;
  customer_id: string | null;
  coupon_code: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface CartItemRow {
  id: string;
  cart_id: string;
  product_id: string;
  variation_id: string | null;
  qty: number;
  created_at: string;
}

export class CartRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  findByCustomerId(customerId: string): CartRow | null {
    return this.db.get<CartRow>('SELECT * FROM carts WHERE customer_id = ? LIMIT 1', customerId) ?? null;
  }

  findByTokenHash(tokenHash: string): CartRow | null {
    return this.db.get<CartRow>('SELECT * FROM carts WHERE token_hash = ? LIMIT 1', tokenHash) ?? null;
  }

  createCart(row: CartRow): void {
    this.db.run(
      'INSERT INTO carts (id, token_hash, customer_id, coupon_code, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      row.id, row.token_hash, row.customer_id, row.coupon_code, row.expires_at, row.created_at, row.updated_at,
    );
  }

  updateCartMeta(id: string, couponCode: string | null, expiresAt: string, nowIso: string): void {
    this.db.run('UPDATE carts SET coupon_code = ?, expires_at = ?, updated_at = ? WHERE id = ?', couponCode, expiresAt, nowIso, id);
  }

  deleteCart(id: string): void {
    this.db.run('DELETE FROM carts WHERE id = ?', id);
  }

  listItems(cartId: string): CartItemRow[] {
    return this.db.all<CartItemRow>('SELECT * FROM cart_items WHERE cart_id = ? ORDER BY created_at ASC', cartId);
  }

  findItem(cartId: string, productId: string, variationId: string | null): CartItemRow | null {
    if (variationId) {
      return this.db.get<CartItemRow>(
        'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ? AND variation_id = ?',
        cartId, productId, variationId,
      ) ?? null;
    }
    return this.db.get<CartItemRow>(
      'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ? AND variation_id IS NULL',
      cartId, productId,
    ) ?? null;
  }

  upsertItem(row: CartItemRow): void {
    this.db.run(
      `INSERT INTO cart_items (id, cart_id, product_id, variation_id, qty, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET qty = excluded.qty`,
      row.id, row.cart_id, row.product_id, row.variation_id, row.qty, row.created_at,
    );
  }

  deleteItem(cartId: string, itemId: string): number {
    const res = this.db.run('DELETE FROM cart_items WHERE cart_id = ? AND id = ?', cartId, itemId);
    return Number(res.changes);
  }

  clearItems(cartId: string): void {
    this.db.run('DELETE FROM cart_items WHERE cart_id = ?', cartId);
    this.db.run('UPDATE carts SET coupon_code = NULL WHERE id = ?', cartId);
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }
}

export class CartService {
  private readonly repo: CartRepository;
  private readonly productsRepo: ProductsRepository;
  private readonly coupons: CouponsService;
  private readonly tax: TaxService;
  private readonly settings: SettingsService;
  private readonly clock: Clock;
  private readonly funnel?: FunnelTracker;

  constructor(
    repo: CartRepository,
    productsRepo: ProductsRepository,
    coupons: CouponsService,
    tax: TaxService,
    settings: SettingsService,
    clock: Clock,
    funnel?: FunnelTracker,
  ) {
    this.repo = repo;
    this.productsRepo = productsRepo;
    this.coupons = coupons;
    this.tax = tax;
    this.settings = settings;
    this.clock = clock;
    this.funnel = funnel;
  }

  private nextExpiryIso(): string {
    return new Date(this.clock.now().getTime() + 14 * 86400 * 1000).toISOString();
  }

  private getOrCreateCart(identity: { customerId?: string; guestToken?: string }): { cart: CartRow; issuedGuestToken?: string } {
    const now = this.clock.now();
    const nowIso = now.toISOString();

    if (identity.customerId) {
      const existing = this.repo.findByCustomerId(identity.customerId);
      if (existing) {
        if (now.getTime() > new Date(existing.expires_at).getTime()) {
          this.repo.clearItems(existing.id);
        }
        return { cart: existing };
      }
      const created: CartRow = {
        id: newId('cart'),
        token_hash: null,
        customer_id: identity.customerId,
        coupon_code: null,
        expires_at: this.nextExpiryIso(),
        created_at: nowIso,
        updated_at: nowIso,
      };
      this.repo.createCart(created);
      return { cart: created };
    }

    if (identity.guestToken) {
      const existing = this.repo.findByTokenHash(sha256Hex(identity.guestToken));
      if (existing) {
        if (now.getTime() > new Date(existing.expires_at).getTime()) {
          this.repo.clearItems(existing.id);
        }
        return { cart: existing };
      }
    }

    const freshToken = randomToken(28);
    const created: CartRow = {
      id: newId('cart'),
      token_hash: sha256Hex(freshToken),
      customer_id: null,
      coupon_code: null,
      expires_at: this.nextExpiryIso(),
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.repo.createCart(created);
    return { cart: created, issuedGuestToken: freshToken };
  }

  buildCartSummary(identity: { customerId?: string; guestToken?: string }) {
    const { cart, issuedGuestToken } = this.getOrCreateCart(identity);
    const rawItems = this.repo.listItems(cart.id);
    const nowMs = this.clock.now().getTime();
    const storeCfg = this.settings.getSettings();

    const items = [];
    let subtotalRial = 0;
    let totalWeightGrams = 0;
    const shippingClassIds: string[] = [];

    for (const ci of rawItems) {
      const product = this.productsRepo.getById(ci.product_id, nowMs);
      if (!product || product.status !== 'published') continue;

      let unitPrice = product.effective_price_rial;
      let isOnSale = product.is_on_sale;
      let sku = product.sku || '';
      let manageStock = product.manage_stock === 1;
      let stockQty = product.stock_qty;
      let backorder = product.backorder_policy;
      let weightGrams = product.weight_grams;
      let attributes: Record<string, string> = {};
      let imageUrl = product.featured_url;

      if (ci.variation_id) {
        const v = product.variations.find((vr) => vr.id === ci.variation_id && vr.is_active === 1);
        if (!v) continue;
        const eff = computeEffectivePrice(v.regular_price_rial, v.sale_price_rial, v.sale_starts_at, v.sale_ends_at, nowMs);
        unitPrice = eff.effective_price_rial;
        isOnSale = eff.is_on_sale;
        sku = v.sku || sku;
        manageStock = v.manage_stock === 1;
        stockQty = v.stock_qty;
        backorder = v.backorder_policy;
        weightGrams = v.weight_grams || weightGrams;
        attributes = v.attributes;
        imageUrl = v.image_url || imageUrl;
      }

      const inStock = !manageStock || backorder === 'yes' || stockQty >= ci.qty;
      const lineTotal = unitPrice * ci.qty;
      const taxRate = this.tax.getRateForClass(product.tax_class_id);
      const lineTax = calculateLineTaxRial(lineTotal, taxRate, storeCfg.prices_include_tax, storeCfg.tax_rounding_mode);

      subtotalRial += lineTotal;
      totalWeightGrams += weightGrams * ci.qty;
      if (product.shipping_class_id) shippingClassIds.push(product.shipping_class_id);

      items.push({
        id: ci.id,
        product_id: product.id,
        variation_id: ci.variation_id,
        product_name: product.name,
        slug: product.slug,
        sku,
        attributes,
        image_url: imageUrl,
        qty: ci.qty,
        unit_price_rial: unitPrice,
        is_on_sale: isOnSale,
        line_total_rial: lineTotal,
        tax_amount_rial: lineTax,
        in_stock: inStock,
        available_stock: manageStock ? stockQty : null,
        category_ids: product.category_ids,
        shipping_class_id: product.shipping_class_id,
      });
    }

    let discountRial = 0;
    let freeShipping = false;
    let couponError: string | null = null;
    if (cart.coupon_code && items.length > 0) {
      try {
        const evalRes = this.coupons.evaluateCoupon(cart.coupon_code, items, subtotalRial, identity.customerId);
        discountRial = evalRes.discount_rial;
        freeShipping = evalRes.free_shipping;
      } catch (e) {
        couponError = e instanceof Error ? e.message : 'کد تخفیف نامعتبر است.';
      }
    }

    const totalTaxRial = items.reduce((sum, i) => sum + i.tax_amount_rial, 0);
    const payableBeforeShipping = Math.max(0, subtotalRial - discountRial + (storeCfg.prices_include_tax ? 0 : totalTaxRial));

    return {
      id: cart.id,
      cart_token: issuedGuestToken,
      coupon_code: cart.coupon_code,
      coupon_error: couponError,
      free_shipping: freeShipping,
      items,
      subtotal_rial: subtotalRial,
      discount_rial: discountRial,
      tax_rial: totalTaxRial,
      prices_include_tax: storeCfg.prices_include_tax,
      estimated_total_rial: payableBeforeShipping,
      total_weight_grams: totalWeightGrams,
      shipping_class_ids: Array.from(new Set(shippingClassIds)),
    };
  }

  addItem(identity: { customerId?: string; guestToken?: string }, input: { product_id: string; variation_id?: string | null; qty: number }) {
    const qty = Number(input.qty || 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
      throw Errors.validation('تعداد کالا باید عدد صحیح بین ۱ تا ۱۰۰ باشد.');
    }
    const product = this.productsRepo.getById(input.product_id, this.clock.now().getTime());
    if (!product || product.status !== 'published') throw Errors.notFound('محصول یافت نشد.');

    let variationId: string | null = input.variation_id || null;
    let manageStock = product.manage_stock === 1;
    let stockQty = product.stock_qty;
    let backorder = product.backorder_policy;

    if (product.product_type === 'variable') {
      if (!variationId) throw Errors.validation('برای محصول متغیر، انتخاب تنوع الزامی است.');
      const v = product.variations.find((vr) => vr.id === variationId && vr.is_active === 1);
      if (!v) throw Errors.notFound('تنوع انتخاب‌شده یافت نشد.');
      manageStock = v.manage_stock === 1;
      stockQty = v.stock_qty;
      backorder = v.backorder_policy;
    } else {
      variationId = null;
    }

    const { cart, issuedGuestToken } = this.getOrCreateCart(identity);
    const existing = this.repo.findItem(cart.id, product.id, variationId);
    const nextQty = (existing?.qty ?? 0) + qty;
    if (manageStock && backorder !== 'yes' && nextQty > stockQty) {
      throw Errors.insufficientStock(`موجودی این کالا کافی نیست (موجودی فعلی: ${stockQty}).`);
    }

    this.repo.upsertItem({
      id: existing?.id ?? newId('ci'),
      cart_id: cart.id,
      product_id: product.id,
      variation_id: variationId,
      qty: nextQty,
      created_at: existing?.created_at ?? this.clock.nowIso(),
    });
    this.repo.updateCartMeta(cart.id, cart.coupon_code, this.nextExpiryIso(), this.clock.nowIso());

    if (this.funnel) {
      this.funnel.record({
        stage: 'add_to_cart',
        sessionKey: identity.customerId || issuedGuestToken || identity.guestToken || cart.id,
        customerId: identity.customerId ?? null,
        productId: product.id,
        meta: { variation_id: variationId, qty },
      });
    }

    const summary = this.buildCartSummary(identity.customerId ? { customerId: identity.customerId } : { guestToken: issuedGuestToken || identity.guestToken });
    return { ...summary, cart_token: issuedGuestToken ?? identity.guestToken };
  }

  updateItemQty(identity: { customerId?: string; guestToken?: string }, itemId: string, qty: number) {
    if (!Number.isInteger(qty) || qty < 0 || qty > 100) throw Errors.validation('تعداد نامعتبر است.');
    const { cart } = this.getOrCreateCart(identity);
    if (qty === 0) {
      this.repo.deleteItem(cart.id, itemId);
      return this.buildCartSummary(identity);
    }
    const items = this.repo.listItems(cart.id);
    const item = items.find((i) => i.id === itemId);
    if (!item) throw Errors.notFound('آیتم در سبد خرید یافت نشد.');

    const product = this.productsRepo.getById(item.product_id, this.clock.now().getTime());
    if (!product) throw Errors.notFound('محصول یافت نشد.');
    const v = item.variation_id ? product.variations.find((vr) => vr.id === item.variation_id) : null;
    const manageStock = v ? v.manage_stock === 1 : product.manage_stock === 1;
    const stockQty = v ? v.stock_qty : product.stock_qty;
    const backorder = v ? v.backorder_policy : product.backorder_policy;
    if (manageStock && backorder !== 'yes' && qty > stockQty) {
      throw Errors.insufficientStock(`موجودی کافی نیست (موجودی فعلی: ${stockQty}).`);
    }
    this.repo.upsertItem({ ...item, qty });
    return this.buildCartSummary(identity);
  }

  removeItem(identity: { customerId?: string; guestToken?: string }, itemId: string) {
    const { cart } = this.getOrCreateCart(identity);
    this.repo.deleteItem(cart.id, itemId);
    return this.buildCartSummary(identity);
  }

  applyCoupon(identity: { customerId?: string; guestToken?: string }, couponCode: string | null) {
    const { cart } = this.getOrCreateCart(identity);
    if (!couponCode) {
      this.repo.updateCartMeta(cart.id, null, this.nextExpiryIso(), this.clock.nowIso());
      return this.buildCartSummary(identity);
    }
    const summary = this.buildCartSummary(identity);
    const evalRes = this.coupons.evaluateCoupon(couponCode, summary.items, summary.subtotal_rial, identity.customerId);
    this.repo.updateCartMeta(cart.id, evalRes.coupon.code, this.nextExpiryIso(), this.clock.nowIso());
    return this.buildCartSummary(identity);
  }

  mergeGuestCartIntoCustomer(guestToken: string, customerId: string) {
    if (!guestToken) return this.buildCartSummary({ customerId });
    const guestCart = this.repo.findByTokenHash(sha256Hex(guestToken));
    if (!guestCart) return this.buildCartSummary({ customerId });

    this.repo.withTx(() => {
      const { cart: custCart } = this.getOrCreateCart({ customerId });
      const guestItems = this.repo.listItems(guestCart.id);
      for (const gi of guestItems) {
        const existing = this.repo.findItem(custCart.id, gi.product_id, gi.variation_id);
        this.repo.upsertItem({
          id: existing?.id ?? newId('ci'),
          cart_id: custCart.id,
          product_id: gi.product_id,
          variation_id: gi.variation_id,
          qty: (existing?.qty ?? 0) + gi.qty,
          created_at: existing?.created_at ?? this.clock.nowIso(),
        });
      }
      if (!custCart.coupon_code && guestCart.coupon_code) {
        this.repo.updateCartMeta(custCart.id, guestCart.coupon_code, this.nextExpiryIso(), this.clock.nowIso());
      }
      this.repo.deleteCart(guestCart.id);
    });
    return this.buildCartSummary({ customerId });
  }

  clearCartInTx(cartId: string) {
    this.repo.clearItems(cartId);
  }
}

export class CartHandler {
  private readonly service: CartService;
  constructor(service: CartService) {
    this.service = service;
  }

  private getIdentity(req: Request) {
    return {
      customerId: req.customerAuth?.customerId,
      guestToken: req.header('X-Cart-Token') || (typeof req.query.cart_token === 'string' ? req.query.cart_token : undefined),
    };
  }

  get = (req: Request, res: Response): void => {
    res.json({ data: this.service.buildCartSummary(this.getIdentity(req)) });
  };

  addItem = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.addItem(this.getIdentity(req), req.body ?? {}) });
  };

  updateItem = (req: Request, res: Response): void => {
    res.json({ data: this.service.updateItemQty(this.getIdentity(req), String(req.params.itemId), Number(req.body?.qty ?? 0)) });
  };

  removeItem = (req: Request, res: Response): void => {
    res.json({ data: this.service.removeItem(this.getIdentity(req), String(req.params.itemId)) });
  };

  applyCoupon = (req: Request, res: Response): void => {
    res.json({ data: this.service.applyCoupon(this.getIdentity(req), req.body?.code ?? null) });
  };

  merge = (req: Request, res: Response): void => {
    const token = String(req.body?.guest_cart_token || req.header('X-Cart-Token') || '');
    res.json({ data: this.service.mergeGuestCartIntoCustomer(token, req.customerAuth!.customerId) });
  };
}

export function createCartPublicRouter(handler: CartHandler, optionalCustomer: RequestHandler, requireCustomer: RequestHandler): Router {
  const router = Router();
  router.get('/', optionalCustomer, asyncHandler(handler.get));
  router.post('/items', optionalCustomer, asyncHandler(handler.addItem));
  router.put('/items/:itemId', optionalCustomer, asyncHandler(handler.updateItem));
  router.delete('/items/:itemId', optionalCustomer, asyncHandler(handler.removeItem));
  router.post('/coupon', optionalCustomer, asyncHandler(handler.applyCoupon));
  router.post('/merge', requireCustomer, asyncHandler(handler.merge));
  return router;
}
