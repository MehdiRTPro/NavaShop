import { toJalaali } from 'jalaali-js';
import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import type { AppConfig } from '../../platform/config.ts';
import { buildCsvDocument } from '../../platform/csv.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { buildPaginatedResponse, parsePagination, type PaginationParams } from '../../platform/pagination.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { CartService } from '../cart/module.ts';
import type { CouponsService } from '../coupons/module.ts';
import type { CustomersRepository } from '../customers/module.ts';
import type { InventoryService } from '../inventory/module.ts';
import { DevMockPaymentProvider, ManualPaymentProvider, type PaymentProvider, type PaymentRow } from '../payments/module.ts';
import type { SettingsService } from '../settings/service.ts';
import type { ShippingService } from '../shipping/module.ts';
import type { FunnelTracker } from '../reports/funnel.ts';
import type { NotificationHub } from '../../platform/notifications.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';
import { buildOrdersReportXlsx } from './export-xlsx.ts';

export type OrderStatus =
  | 'pending_payment'
  | 'processing'
  | 'on_hold'
  | 'completed'
  | 'cancelled'
  | 'refunded'
  | 'failed';

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['processing', 'on_hold', 'cancelled', 'failed'],
  on_hold: ['processing', 'cancelled', 'failed'],
  processing: ['completed', 'on_hold', 'cancelled', 'refunded'],
  completed: ['refunded'],
  failed: ['pending_payment', 'cancelled'],
  cancelled: [],
  refunded: [],
};

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'در انتظار پرداخت',
  processing: 'در حال پردازش',
  on_hold: 'معلق',
  completed: 'تکمیل‌شده',
  cancelled: 'لغوشده',
  refunded: 'بازپرداخت',
  failed: 'ناموفق',
};

function formatJalaliTehran(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const tehran = new Date(d.getTime() + 210 * 60 * 1000);
  const j = toJalaali(tehran.getUTCFullYear(), tehran.getUTCMonth() + 1, tehran.getUTCDate());
  const hh = String(tehran.getUTCHours()).padStart(2, '0');
  const mm = String(tehran.getUTCMinutes()).padStart(2, '0');
  return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')} ${hh}:${mm}`;
}

export interface OrderRow {
  id: string;
  order_number: string;
  customer_id: string;
  status: OrderStatus;
  idempotency_key: string | null;
  subtotal_rial: number;
  discount_rial: number;
  shipping_rial: number;
  tax_rial: number;
  total_rial: number;
  refunded_rial: number;
  coupon_code: string | null;
  shipping_method_id: string | null;
  shipping_method_title: string;
  shipping_address_json: string;
  customer_note: string;
  internal_note: string;
  stock_reserved: number;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  variation_id: string | null;
  product_name: string;
  sku: string;
  attributes_json: string;
  qty: number;
  unit_price_rial: number;
  tax_amount_rial: number;
  line_total_rial: number;
}

export interface OrderEventRow {
  id: string;
  order_id: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string;
  actor_type: string;
  actor_id: string | null;
  created_at: string;
}

export type OrderReturnStatus = 'requested' | 'approved' | 'rejected' | 'refunded';
export type OrderReturnResolution = 'refund' | 'exchange' | 'store_credit';
export type OrderReturnRefundMethod = 'bank_transfer' | 'card_to_card' | 'original_payment' | 'store_credit';

export const ALLOWED_RETURN_TRANSITIONS: Record<OrderReturnStatus, OrderReturnStatus[]> = {
  requested: ['approved', 'rejected', 'refunded'],
  approved: ['refunded', 'rejected'],
  rejected: [],
  refunded: [],
};

const ALLOWED_RETURN_RESOLUTIONS = new Set<OrderReturnResolution>(['refund', 'exchange', 'store_credit']);
const ALLOWED_REFUND_METHODS = new Set<OrderReturnRefundMethod>([
  'bank_transfer',
  'card_to_card',
  'original_payment',
  'store_credit',
]);

const REFUND_METHOD_LABELS: Record<OrderReturnRefundMethod, string> = {
  bank_transfer: 'حواله بانکی',
  card_to_card: 'کارت به کارت',
  original_payment: 'بازگشت به مبدا پرداخت',
  store_credit: 'اعتبار کیف پول فروشگاه',
};

export interface OrderReturnRow {
  id: string;
  return_number: string;
  order_id: string;
  status: OrderReturnStatus;
  reason: string;
  resolution: OrderReturnResolution;
  restock_items: number;
  refund_amount_rial: number;
  refund_method: OrderReturnRefundMethod;
  refund_reference: string;
  staff_note: string;
  requested_by_user_id: string | null;
  processed_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  refunded_at: string | null;
}

export interface OrderReturnItemRow {
  id: string;
  return_id: string;
  order_item_id: string;
  product_id: string;
  variation_id: string | null;
  product_name: string;
  sku: string;
  qty: number;
  unit_price_rial: number;
  line_refund_rial: number;
}

export type GiftCardTheme = 'emerald' | 'gold' | 'navy' | 'minimal';

const ALLOWED_GIFT_CARD_THEMES = new Set<GiftCardTheme>(['emerald', 'gold', 'navy', 'minimal']);

const GIFT_CARD_THEME_LABELS: Record<GiftCardTheme, string> = {
  emerald: 'زمردی کلاسیک',
  gold: 'طلایی تشریفاتی',
  navy: 'سرمه‌ای رسمی',
  minimal: 'مینیمال کاغذی',
};

export interface OrderGiftCardRow {
  id: string;
  card_code: string;
  order_id: string;
  recipient_name: string;
  sender_name: string;
  message: string;
  theme: GiftCardTheme;
  amount_rial: number | null;
  show_order_number: number;
  show_amount: number;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export class OrdersRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  findByIdempotencyKey(key: string): OrderRow | null {
    return this.db.get<OrderRow>('SELECT * FROM orders WHERE idempotency_key = ?', key) ?? null;
  }

  getById(id: string): OrderRow | null {
    return this.db.get<OrderRow>('SELECT * FROM orders WHERE id = ?', id) ?? null;
  }

  listAdmin(filters: { status?: OrderStatus; search?: string }, pg: PaginationParams) {
    const where: string[] = ['1=1'];
    const params: (string | number)[] = [];
    if (filters.status) {
      where.push('o.status = ?');
      params.push(filters.status);
    }
    if (filters.search) {
      where.push('(o.order_number LIKE ? OR c.full_name LIKE ? OR c.email LIKE ?)');
      params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`);
    }
    const whereSql = where.join(' AND ');
    const total = this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM orders o JOIN customers c ON c.id = o.customer_id WHERE ${whereSql}`,
      ...params,
    )?.cnt ?? 0;

    const rows = this.db.all<OrderRow & { customer_name: string; customer_email: string; items_count: number }>(
      `SELECT o.*, c.full_name AS customer_name, c.email AS customer_email,
              (SELECT COALESCE(SUM(qty), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE ${whereSql}
       ORDER BY o.${pg.sortBy} ${pg.sortDir}
       LIMIT ? OFFSET ?`,
      ...params, pg.limit, pg.offset,
    );
    return { rows, total };
  }

  listForExport(filters: { status?: OrderStatus; search?: string }) {
    const where: string[] = ['1=1'];
    const params: (string | number)[] = [];
    if (filters.status) {
      where.push('o.status = ?');
      params.push(filters.status);
    }
    if (filters.search) {
      where.push('(o.order_number LIKE ? OR c.full_name LIKE ? OR c.email LIKE ?)');
      params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`);
    }
    const whereSql = where.join(' AND ');
    return this.db.all<OrderRow & { customer_name: string; customer_email: string; items_count: number }>(
      `SELECT o.*, c.full_name AS customer_name, c.email AS customer_email,
              (SELECT COALESCE(SUM(qty), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE ${whereSql}
       ORDER BY o.created_at DESC
       LIMIT 10000`,
      ...params,
    );
  }

  listItemsForExport(filters: { status?: OrderStatus; search?: string }) {
    const where: string[] = ['1=1'];
    const params: (string | number)[] = [];
    if (filters.status) {
      where.push('o2.status = ?');
      params.push(filters.status);
    }
    if (filters.search) {
      where.push('(o2.order_number LIKE ? OR c2.full_name LIKE ? OR c2.email LIKE ?)');
      params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`);
    }
    const whereSql = where.join(' AND ');
    return this.db.all<
      OrderItemRow & {
        order_number: string;
        order_status: OrderStatus;
        order_created_at: string;
        shipping_method_title: string;
        customer_name: string;
      }
    >(
      `SELECT oi.*, o.order_number, o.status AS order_status, o.created_at AS order_created_at,
              o.shipping_method_title, c.full_name AS customer_name
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN customers c ON c.id = o.customer_id
       WHERE o.id IN (
         SELECT o2.id
         FROM orders o2
         JOIN customers c2 ON c2.id = o2.customer_id
         WHERE ${whereSql}
         ORDER BY o2.created_at DESC
         LIMIT 10000
       )
       ORDER BY o.created_at DESC, oi.id ASC`,
      ...params,
    );
  }

  listByCustomer(customerId: string, pg: PaginationParams) {
    const total = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM orders WHERE customer_id = ?', customerId)?.cnt ?? 0;
    const rows = this.db.all<OrderRow>(
      `SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      customerId, pg.limit, pg.offset,
    );
    return { rows, total };
  }

  getItems(orderId: string): OrderItemRow[] {
    return this.db.all<OrderItemRow>('SELECT * FROM order_items WHERE order_id = ?', orderId);
  }

  getEvents(orderId: string): OrderEventRow[] {
    return this.db.all<OrderEventRow>('SELECT * FROM order_events WHERE order_id = ? ORDER BY created_at ASC', orderId);
  }

  getPayments(orderId: string): PaymentRow[] {
    return this.db.all<PaymentRow>('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at ASC', orderId);
  }

  getPaymentByCallbackIdem(key: string): PaymentRow | null {
    return this.db.get<PaymentRow>('SELECT * FROM payments WHERE callback_idempotency_key = ?', key) ?? null;
  }

  createOrder(row: OrderRow, items: OrderItemRow[], event: OrderEventRow, payment: PaymentRow): void {
    this.db.run(
      `INSERT INTO orders (
        id, order_number, customer_id, status, idempotency_key, subtotal_rial, discount_rial, shipping_rial,
        tax_rial, total_rial, refunded_rial, coupon_code, shipping_method_id, shipping_method_title,
        shipping_address_json, customer_note, internal_note, stock_reserved, paid_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id, row.order_number, row.customer_id, row.status, row.idempotency_key,
      row.subtotal_rial, row.discount_rial, row.shipping_rial, row.tax_rial, row.total_rial, row.refunded_rial,
      row.coupon_code, row.shipping_method_id, row.shipping_method_title, row.shipping_address_json,
      row.customer_note, row.internal_note, row.stock_reserved, row.paid_at, row.created_at, row.updated_at,
    );
    for (const it of items) {
      this.db.run(
        `INSERT INTO order_items (id, order_id, product_id, variation_id, product_name, sku, attributes_json, qty, unit_price_rial, tax_amount_rial, line_total_rial)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        it.id, it.order_id, it.product_id, it.variation_id, it.product_name, it.sku, it.attributes_json,
        it.qty, it.unit_price_rial, it.tax_amount_rial, it.line_total_rial,
      );
    }
    this.insertEvent(event);
    this.insertPayment(payment);
  }

  insertEvent(ev: OrderEventRow): void {
    this.db.run(
      'INSERT INTO order_events (id, order_id, event_type, from_status, to_status, note, actor_type, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ev.id, ev.order_id, ev.event_type, ev.from_status, ev.to_status, ev.note, ev.actor_type, ev.actor_id, ev.created_at,
    );
  }

  insertPayment(p: PaymentRow): void {
    this.db.run(
      `INSERT INTO payments (id, order_id, provider, status, amount_rial, refunded_rial, reference_code, callback_idempotency_key, raw_meta_json, recorded_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id, p.order_id, p.provider, p.status, p.amount_rial, p.refunded_rial, p.reference_code,
      p.callback_idempotency_key, p.raw_meta_json, p.recorded_by_user_id, p.created_at, p.updated_at,
    );
  }

  updateOrderStatus(id: string, status: OrderStatus, stockReserved: number, paidAt: string | null, nowIso: string): void {
    this.db.run(
      'UPDATE orders SET status = ?, stock_reserved = ?, paid_at = COALESCE(?, paid_at), updated_at = ? WHERE id = ?',
      status, stockReserved, paidAt, nowIso, id,
    );
  }

  updateInternalNote(id: string, note: string, nowIso: string): void {
    this.db.run('UPDATE orders SET internal_note = ?, updated_at = ? WHERE id = ?', note, nowIso, id);
  }

  updateOrderRefunded(id: string, refundedRial: number, nextStatus: OrderStatus, nowIso: string): void {
    this.db.run('UPDATE orders SET refunded_rial = ?, status = ?, updated_at = ? WHERE id = ?', refundedRial, nextStatus, nowIso, id);
  }

  updatePaymentPaid(paymentId: string, refCode: string, userId: string | null, callbackIdem: string | null, metaJson: string, nowIso: string): void {
    this.db.run(
      `UPDATE payments SET status = 'paid', reference_code = ?, recorded_by_user_id = COALESCE(?, recorded_by_user_id),
       callback_idempotency_key = COALESCE(?, callback_idempotency_key), raw_meta_json = ?, updated_at = ? WHERE id = ?`,
      refCode, userId, callbackIdem, metaJson, nowIso, paymentId,
    );
  }

  updatePaymentRefund(paymentId: string, refundedRial: number, status: 'refunded' | 'partially_refunded', nowIso: string): void {
    this.db.run('UPDATE payments SET refunded_rial = ?, status = ?, updated_at = ? WHERE id = ?', refundedRial, status, nowIso, paymentId);
  }

  findExpiredPendingOrders(cutoffIso: string): OrderRow[] {
    return this.db.all<OrderRow>(
      `SELECT * FROM orders WHERE status = 'pending_payment' AND stock_reserved = 1 AND created_at <= ?`,
      cutoffIso,
    );
  }

  getReturns(orderId: string): OrderReturnRow[] {
    return this.db.all<OrderReturnRow>(
      'SELECT * FROM order_returns WHERE order_id = ? ORDER BY created_at DESC',
      orderId,
    );
  }

  getReturnById(orderId: string, returnId: string): OrderReturnRow | null {
    return (
      this.db.get<OrderReturnRow>(
        'SELECT * FROM order_returns WHERE id = ? AND order_id = ?',
        returnId,
        orderId,
      ) ?? null
    );
  }

  getReturnItems(returnId: string): OrderReturnItemRow[] {
    return this.db.all<OrderReturnItemRow>(
      'SELECT * FROM order_return_items WHERE return_id = ? ORDER BY id ASC',
      returnId,
    );
  }

  getReturnedQtyByOrderItem(orderId: string): Map<string, number> {
    const rows = this.db.all<{ order_item_id: string; qty_sum: number }>(
      `SELECT ori.order_item_id, COALESCE(SUM(ori.qty), 0) AS qty_sum
       FROM order_return_items ori
       JOIN order_returns r ON r.id = ori.return_id
       WHERE r.order_id = ? AND r.status != 'rejected'
       GROUP BY ori.order_item_id`,
      orderId,
    );
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(row.order_item_id, Number(row.qty_sum || 0));
    }
    return map;
  }

  insertReturn(row: OrderReturnRow, items: OrderReturnItemRow[]): void {
    this.db.run(
      `INSERT INTO order_returns (
        id, return_number, order_id, status, reason, resolution, restock_items,
        refund_amount_rial, refund_method, refund_reference, staff_note,
        requested_by_user_id, processed_by_user_id, created_at, updated_at, refunded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.return_number,
      row.order_id,
      row.status,
      row.reason,
      row.resolution,
      row.restock_items,
      row.refund_amount_rial,
      row.refund_method,
      row.refund_reference,
      row.staff_note,
      row.requested_by_user_id,
      row.processed_by_user_id,
      row.created_at,
      row.updated_at,
      row.refunded_at,
    );
    for (const it of items) {
      this.db.run(
        `INSERT INTO order_return_items (
          id, return_id, order_item_id, product_id, variation_id, product_name,
          sku, qty, unit_price_rial, line_refund_rial
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        it.id,
        it.return_id,
        it.order_item_id,
        it.product_id,
        it.variation_id,
        it.product_name,
        it.sku,
        it.qty,
        it.unit_price_rial,
        it.line_refund_rial,
      );
    }
  }

  updateReturnStatus(
    returnId: string,
    status: OrderReturnStatus,
    staffNote: string,
    processedByUserId: string,
    restockItems: number,
    nowIso: string,
  ): void {
    this.db.run(
      `UPDATE order_returns
       SET status = ?, staff_note = ?, processed_by_user_id = ?, restock_items = ?, updated_at = ?
       WHERE id = ?`,
      status,
      staffNote,
      processedByUserId,
      restockItems,
      nowIso,
      returnId,
    );
  }

  updateReturnRefunded(
    returnId: string,
    params: {
      refundAmountRial: number;
      refundMethod: OrderReturnRefundMethod;
      refundReference: string;
      restockItems: number;
      staffNote: string;
      processedByUserId: string;
      nowIso: string;
    },
  ): void {
    this.db.run(
      `UPDATE order_returns
       SET status = 'refunded', refund_amount_rial = ?, refund_method = ?, refund_reference = ?,
           restock_items = ?, staff_note = ?, processed_by_user_id = ?, refunded_at = ?, updated_at = ?
       WHERE id = ?`,
      params.refundAmountRial,
      params.refundMethod,
      params.refundReference,
      params.restockItems,
      params.staffNote,
      params.processedByUserId,
      params.nowIso,
      params.nowIso,
      returnId,
    );
  }

  getGiftCards(orderId: string): OrderGiftCardRow[] {
    return this.db.all<OrderGiftCardRow>(
      'SELECT * FROM order_gift_cards WHERE order_id = ? ORDER BY created_at DESC',
      orderId,
    );
  }

  getGiftCardById(orderId: string, cardId: string): OrderGiftCardRow | null {
    return (
      this.db.get<OrderGiftCardRow>(
        'SELECT * FROM order_gift_cards WHERE id = ? AND order_id = ?',
        cardId,
        orderId,
      ) ?? null
    );
  }

  insertGiftCard(row: OrderGiftCardRow): void {
    this.db.run(
      `INSERT INTO order_gift_cards (
        id, card_code, order_id, recipient_name, sender_name, message, theme,
        amount_rial, show_order_number, show_amount, created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.card_code,
      row.order_id,
      row.recipient_name,
      row.sender_name,
      row.message,
      row.theme,
      row.amount_rial,
      row.show_order_number,
      row.show_amount,
      row.created_by_user_id,
      row.created_at,
      row.updated_at,
    );
  }

  deleteGiftCard(orderId: string, cardId: string): void {
    this.db.run('DELETE FROM order_gift_cards WHERE id = ? AND order_id = ?', cardId, orderId);
  }

  withTx<T>(fn: () => T): T {
    return this.db.withTx(fn);
  }
}

export class OrdersService {
  private readonly repo: OrdersRepository;
  private readonly cart: CartService;
  private readonly customers: CustomersRepository;
  private readonly shipping: ShippingService;
  private readonly coupons: CouponsService;
  private readonly inventory: InventoryService;
  private readonly settings: SettingsService;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;
  private readonly config: AppConfig;
  private readonly funnel?: FunnelTracker;
  private readonly notifications?: NotificationHub;
  private readonly providers = new Map<string, PaymentProvider>();

  constructor(deps: {
    repo: OrdersRepository;
    cart: CartService;
    customers: CustomersRepository;
    shipping: ShippingService;
    coupons: CouponsService;
    inventory: InventoryService;
    settings: SettingsService;
    clock: Clock;
    audit: AuditRecorder;
    config: AppConfig;
    funnel?: FunnelTracker;
    notifications?: NotificationHub;
  }) {
    this.repo = deps.repo;
    this.cart = deps.cart;
    this.customers = deps.customers;
    this.shipping = deps.shipping;
    this.coupons = deps.coupons;
    this.inventory = deps.inventory;
    this.settings = deps.settings;
    this.clock = deps.clock;
    this.audit = deps.audit;
    this.config = deps.config;
    this.funnel = deps.funnel;
    this.notifications = deps.notifications;

    this.providers.set('manual', new ManualPaymentProvider());
    if (this.config.nodeEnv !== 'production') {
      this.providers.set('dev_mock', new DevMockPaymentProvider());
    }
  }

  private hydrateDetail(order: OrderRow) {
    const cust = this.customers.getById(order.customer_id);
    const returns = this.repo.getReturns(order.id).map((r) => ({
      ...r,
      items: this.repo.getReturnItems(r.id),
    }));
    return {
      ...order,
      shipping_address: JSON.parse(order.shipping_address_json || '{}'),
      customer: cust ? { id: cust.id, full_name: cust.full_name, email: cust.email, phone: cust.phone } : null,
      items: this.repo.getItems(order.id).map((it) => ({ ...it, attributes: JSON.parse(it.attributes_json || '{}') })),
      events: this.repo.getEvents(order.id),
      payments: this.repo.getPayments(order.id),
      returns,
      gift_cards: this.repo.getGiftCards(order.id),
    };
  }

  checkout(
    customerId: string,
    input: {
      address_id: string;
      shipping_method_id: string;
      coupon_code?: string;
      customer_note?: string;
      payment_provider?: string;
    },
    idempotencyKeyRaw: string | undefined,
    meta: { ip?: string; requestId?: string },
  ) {
    const idempotencyKey = (idempotencyKeyRaw || '').trim();
    if (!idempotencyKey || idempotencyKey.length < 8) {
      throw Errors.validation('ارسال هدر Idempotency-Key معتبر برای ثبت سفارش الزامی است.');
    }

    // Fast path idempotency check
    const existingByIdem = this.repo.findByIdempotencyKey(idempotencyKey);
    if (existingByIdem) {
      if (existingByIdem.customer_id !== customerId) {
        throw Errors.conflict('این کلید یکتای سفارش قبلاً استفاده شده است.');
      }
      return this.hydrateDetail(existingByIdem);
    }

    const address = this.customers.getAddress(String(input.address_id || ''));
    if (!address || address.customer_id !== customerId) {
      throw Errors.validation('نشانی ارسال انتخاب‌شده معتبر نیست.');
    }

    const providerCode = input.payment_provider === 'dev_mock' && this.config.nodeEnv !== 'production' ? 'dev_mock' : 'manual';
    const provider = this.providers.get(providerCode)!;

    const orderId = newId('ord');
    const orderNumber = `NV-${this.clock.now().getUTCFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const nowIso = this.clock.nowIso();

    this.repo.withTx(() => {
      // Re-check idempotency inside transaction
      const dup = this.repo.findByIdempotencyKey(idempotencyKey);
      if (dup) return;

      const cartSummary = this.cart.buildCartSummary({ customerId });
      if (cartSummary.items.length === 0) {
        throw Errors.validation('سبد خرید شما خالی است.');
      }

      const method = this.shipping.getMethodById(String(input.shipping_method_id || ''));
      if (!method || method.is_active !== 1) {
        throw Errors.validation('روش ارسال انتخاب‌شده معتبر نیست.');
      }

      // Coupon evaluation (read-only) before inserting order
      const effectiveCouponCode = input.coupon_code !== undefined ? input.coupon_code : cartSummary.coupon_code;
      let discountRial = 0;
      let freeShipping = false;
      let appliedCouponCode: string | null = null;
      let evaluatedCoupon: { id: string; per_customer_limit: number | null } | null = null;

      if (effectiveCouponCode) {
        const evalRes = this.coupons.evaluateCoupon(effectiveCouponCode, cartSummary.items, cartSummary.subtotal_rial, customerId);
        discountRial = evalRes.discount_rial;
        freeShipping = evalRes.free_shipping;
        appliedCouponCode = evalRes.coupon.code;
        evaluatedCoupon = { id: evalRes.coupon.id, per_customer_limit: evalRes.coupon.per_customer_limit };
      }

      const shippingRial = this.shipping.calculateMethodCost(method, {
        subtotalRial: cartSummary.subtotal_rial,
        totalWeightGrams: cartSummary.total_weight_grams,
        shippingClassIds: cartSummary.shipping_class_ids,
        freeShippingByCoupon: freeShipping,
      });

      const taxRial = cartSummary.tax_rial;
      const storeCfg = this.settings.getSettings();
      const totalRial = Math.max(
        0,
        cartSummary.subtotal_rial - discountRial + shippingRial + (storeCfg.prices_include_tax ? 0 : taxRial),
      );

      const orderItems: OrderItemRow[] = cartSummary.items.map((item) => ({
        id: newId('oi'),
        order_id: orderId,
        product_id: item.product_id,
        variation_id: item.variation_id,
        product_name: item.product_name,
        sku: item.sku,
        attributes_json: JSON.stringify(item.attributes || {}),
        qty: item.qty,
        unit_price_rial: item.unit_price_rial,
        tax_amount_rial: item.tax_amount_rial,
        line_total_rial: item.line_total_rial,
      }));

      const orderRow: OrderRow = {
        id: orderId,
        order_number: orderNumber,
        customer_id: customerId,
        status: 'pending_payment',
        idempotency_key: idempotencyKey,
        subtotal_rial: cartSummary.subtotal_rial,
        discount_rial: discountRial,
        shipping_rial: shippingRial,
        tax_rial: taxRial,
        total_rial: totalRial,
        refunded_rial: 0,
        coupon_code: appliedCouponCode,
        shipping_method_id: method.id,
        shipping_method_title: method.title,
        shipping_address_json: JSON.stringify({
          recipient_name: address.recipient_name,
          province: address.province,
          city: address.city,
          address_line: address.address_line,
          postal_code: address.postal_code,
          phone: address.phone,
        }),
        customer_note: normalizePersianText(input.customer_note || ''),
        internal_note: '',
        stock_reserved: 1,
        paid_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const initEvent: OrderEventRow = {
        id: newId('oev'),
        order_id: orderId,
        event_type: 'order_created',
        from_status: null,
        to_status: 'pending_payment',
        note: 'سفارش ثبت و موجودی کالاها رزرو شد.',
        actor_type: 'customer',
        actor_id: customerId,
        created_at: nowIso,
      };

      const initPayment: PaymentRow = {
        id: newId('pay'),
        order_id: orderId,
        provider: provider.code,
        status: 'pending',
        amount_rial: totalRial,
        refunded_rial: 0,
        reference_code: '',
        callback_idempotency_key: null,
        raw_meta_json: '{}',
        recorded_by_user_id: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      // Insert parent order row first so FK-constrained child rows (coupon_redemptions, inventory_movements) succeed;
      // any error below rolls back the entire BEGIN IMMEDIATE transaction.
      this.repo.createOrder(orderRow, orderItems, initEvent, initPayment);

      if (evaluatedCoupon) {
        this.coupons.redeemInTx(evaluatedCoupon.id, customerId, orderId, evaluatedCoupon.per_customer_limit);
      }

      for (const item of cartSummary.items) {
        this.inventory.reserveItemInTx(
          { product_id: item.product_id, variation_id: item.variation_id, qty: item.qty },
          orderId,
          { actorType: 'customer', actorId: customerId },
        );
      }

      this.cart.clearCartInTx(cartSummary.id);

      this.audit.record({
        actorType: 'customer',
        actorId: customerId,
        action: 'orders.created',
        resourceType: 'order',
        resourceId: orderId,
        ip: meta.ip,
        requestId: meta.requestId,
        diff: { order_number: orderNumber, total_rial: totalRial },
      });

      this.funnel?.record({
        stage: 'checkout_started',
        sessionKey: customerId,
        customerId,
        orderId,
        meta: { order_number: orderNumber, total_rial: totalRial },
        createdAt: nowIso,
      });
    });

    const created = this.repo.findByIdempotencyKey(idempotencyKey)!;
    const detail = this.hydrateDetail(created);
    this.notifications?.publishOrderCreated({
      order_id: detail.id,
      order_number: detail.order_number,
      customer_name: detail.customer?.full_name || 'مشتری',
      total_rial: detail.total_rial,
      item_count: detail.items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0),
      created_at: detail.created_at,
    });
    return detail;
  }

  listAdmin(filters: { status?: OrderStatus; search?: string }, pg: PaginationParams) {
    return this.repo.listAdmin(
      { status: filters.status, search: filters.search ? normalizePersianText(filters.search) : undefined },
      pg,
    );
  }

  getAdminDetail(id: string) {
    const order = this.repo.getById(id);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');
    return this.hydrateDetail(order);
  }

  listCustomerOrders(customerId: string, pg: PaginationParams) {
    return this.repo.listByCustomer(customerId, pg);
  }

  getCustomerOrder(customerId: string, orderId: string) {
    const order = this.repo.getById(orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');
    if (order.customer_id !== customerId) throw Errors.forbidden('دسترسی به این سفارش مجاز نیست.');
    return this.hydrateDetail(order);
  }

  transitionStatus(
    orderId: string,
    toStatus: OrderStatus,
    note: string,
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const order = this.repo.getById(orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');

    if (toStatus === 'cancelled' && !actor.permissions.has('orders.cancel')) {
      throw Errors.forbidden('شما مجوز لغو سفارش ندارید.');
    }
    if (toStatus === 'refunded' && !actor.permissions.has('orders.refund')) {
      throw Errors.forbidden('شما مجوز بازپرداخت سفارش ندارید.');
    }

    const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] || [];
    if (!allowed.includes(toStatus)) {
      throw Errors.invalidTransition(`تغییر وضعیت از «${order.status}» به «${toStatus}» مجاز نیست.`);
    }

    const nowIso = this.clock.nowIso();
    this.repo.withTx(() => {
      let nextReserved = order.stock_reserved;
      if ((toStatus === 'cancelled' || toStatus === 'failed') && order.stock_reserved === 1) {
        const items = this.repo.getItems(order.id);
        for (const it of items) {
          this.inventory.releaseItemInTx(
            { product_id: it.product_id, variation_id: it.variation_id, qty: it.qty },
            order.id,
            `آزادسازی موجودی پس از ${toStatus === 'cancelled' ? 'لغو' : 'ناموفق شدن'} سفارش ${order.order_number}`,
            { actorType: 'staff', actorId: actor.userId },
          );
        }
        nextReserved = 0;
      }

      this.repo.updateOrderStatus(order.id, toStatus, nextReserved, null, nowIso);
      this.repo.insertEvent({
        id: newId('oev'),
        order_id: order.id,
        event_type: 'status_changed',
        from_status: order.status,
        to_status: toStatus,
        note: normalizePersianText(note || ''),
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.status_changed',
        resourceType: 'order',
        resourceId: order.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: { from: order.status, to: toStatus, note },
      });
    });

    return this.getAdminDetail(orderId);
  }

  updateInternalNote(orderId: string, note: string) {
    const order = this.repo.getById(orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');
    const clean = normalizePersianText(note || '');
    const nowIso = this.clock.nowIso();
    this.repo.updateInternalNote(orderId, clean, nowIso);
    return this.getAdminDetail(orderId);
  }

  markManualPaid(
    orderId: string,
    input: { reference_code?: string; note?: string },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const order = this.repo.getById(orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');
    if (order.status !== 'pending_payment' && order.status !== 'on_hold') {
      throw Errors.invalidTransition('تایید پرداخت دستی فقط در وضعیت در انتظار پرداخت یا معلق ممکن است.');
    }

    const nowIso = this.clock.nowIso();
    const payments = this.repo.getPayments(orderId);
    const pendingPay = payments.find((p) => p.status === 'pending') || payments[0];
    const refCode = normalizePersianText(input.reference_code || `MAN-${order.order_number}`);

    this.repo.withTx(() => {
      if (pendingPay) {
        this.repo.updatePaymentPaid(
          pendingPay.id,
          refCode,
          actor.userId,
          null,
          JSON.stringify({ mode: 'manual', note: input.note || '' }),
          nowIso,
        );
      } else {
        this.repo.insertPayment({
          id: newId('pay'),
          order_id: orderId,
          provider: 'manual',
          status: 'paid',
          amount_rial: order.total_rial,
          refunded_rial: 0,
          reference_code: refCode,
          callback_idempotency_key: null,
          raw_meta_json: JSON.stringify({ mode: 'manual' }),
          recorded_by_user_id: actor.userId,
          created_at: nowIso,
          updated_at: nowIso,
        });
      }

      this.repo.updateOrderStatus(orderId, 'processing', order.stock_reserved, nowIso, nowIso);
      this.repo.insertEvent({
        id: newId('oev'),
        order_id: orderId,
        event_type: 'manual_payment_confirmed',
        from_status: order.status,
        to_status: 'processing',
        note: `تایید پرداخت دستی با کد پیگیری: ${refCode}`,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.manual_payment_confirmed',
        resourceType: 'order',
        resourceId: orderId,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: { reference_code: refCode, amount_rial: order.total_rial },
      });

      this.funnel?.record({
        stage: 'payment_completed',
        sessionKey: order.customer_id,
        customerId: order.customer_id,
        orderId,
        meta: { provider: 'manual', reference_code: refCode },
        createdAt: nowIso,
      });
    });

    return this.getAdminDetail(orderId);
  }

  refundManual(
    orderId: string,
    input: { amount_rial: number; reason: string },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const order = this.repo.getById(orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');
    if (order.status !== 'processing' && order.status !== 'completed') {
      throw Errors.invalidTransition('بازپرداخت فقط برای سفارش‌های در حال پردازش یا تکمیل‌شده مجاز است.');
    }

    const amount = Math.round(Number(input.amount_rial || 0));
    const reason = normalizePersianText(input.reason || '');
    if (!Number.isInteger(amount) || amount <= 0) {
      throw Errors.validation('مبلغ بازپرداخت باید عدد صحیح مثبت باشد.');
    }
    if (order.refunded_rial + amount > order.total_rial) {
      throw Errors.validation('مجموع بازپرداخت نمی‌تواند از مبلغ کل سفارش بیشتر شود.');
    }
    if (reason.length < 3) {
      throw Errors.validation('ثبت دلیل بازپرداخت الزامی است.');
    }

    const nowIso = this.clock.nowIso();
    const newRefundedTotal = order.refunded_rial + amount;
    const isFull = newRefundedTotal === order.total_rial;
    const nextOrderStatus: OrderStatus = isFull ? 'refunded' : order.status;

    this.repo.withTx(() => {
      const payments = this.repo.getPayments(orderId);
      const paidPay = payments.find((p) => p.status === 'paid' || p.status === 'partially_refunded');
      if (paidPay) {
        const payRefunded = Math.min(paidPay.amount_rial, paidPay.refunded_rial + amount);
        this.repo.updatePaymentRefund(
          paidPay.id,
          payRefunded,
          payRefunded >= paidPay.amount_rial ? 'refunded' : 'partially_refunded',
          nowIso,
        );
      }

      this.repo.updateOrderRefunded(orderId, newRefundedTotal, nextOrderStatus, nowIso);
      this.repo.insertEvent({
        id: newId('oev'),
        order_id: orderId,
        event_type: 'manual_refund',
        from_status: order.status,
        to_status: nextOrderStatus,
        note: `بازپرداخت دستی مبلغ ${amount} ریال — دلیل: ${reason}`,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.manual_refund',
        resourceType: 'order',
        resourceId: orderId,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: { amount_rial: amount, total_refunded_rial: newRefundedTotal, reason },
      });
    });

    return this.getAdminDetail(orderId);
  }

  async handleDevMockCallback(payload: Record<string, unknown>) {
    if (this.config.nodeEnv === 'production') {
      throw Errors.notFound();
    }
    const provider = this.providers.get('dev_mock');
    if (!provider) throw Errors.notFound();

    const parsed = await provider.handleCallback(payload);
    const existingCb = this.repo.getPaymentByCallbackIdem(parsed.idempotencyKey);
    if (existingCb) {
      return this.getAdminDetail(existingCb.order_id);
    }

    const order = this.repo.getById(parsed.orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');
    if (order.status !== 'pending_payment') return this.getAdminDetail(order.id);

    const nowIso = this.clock.nowIso();
    const pendingPay = this.repo.getPayments(order.id).find((p) => p.status === 'pending');

    this.repo.withTx(() => {
      if (pendingPay) {
        this.repo.updatePaymentPaid(
          pendingPay.id,
          parsed.referenceCode,
          null,
          parsed.idempotencyKey,
          JSON.stringify({ dev_mock: true }),
          nowIso,
        );
      }
      this.repo.updateOrderStatus(order.id, parsed.success ? 'processing' : 'failed', order.stock_reserved, parsed.success ? nowIso : null, nowIso);
      this.repo.insertEvent({
        id: newId('oev'),
        order_id: order.id,
        event_type: 'dev_mock_callback',
        from_status: order.status,
        to_status: parsed.success ? 'processing' : 'failed',
        note: `تایید آزمایشی توسعه (dev_mock): ${parsed.referenceCode}`,
        actor_type: 'system',
        actor_id: null,
        created_at: nowIso,
      });

      if (parsed.success) {
        this.funnel?.record({
          stage: 'payment_completed',
          sessionKey: order.customer_id,
          customerId: order.customer_id,
          orderId: order.id,
          meta: { provider: 'dev_mock', reference_code: parsed.referenceCode },
          createdAt: nowIso,
        });
      }
    });
    return this.getAdminDetail(order.id);
  }

  releaseExpiredUnpaidOrders(): number {
    const holdMinutes = this.settings.getSettings().order_hold_minutes;
    const cutoffIso = new Date(this.clock.now().getTime() - holdMinutes * 60 * 1000).toISOString();
    const expired = this.repo.findExpiredPendingOrders(cutoffIso);
    const nowIso = this.clock.nowIso();
    let count = 0;
    for (const order of expired) {
      this.repo.withTx(() => {
        const items = this.repo.getItems(order.id);
        for (const it of items) {
          this.inventory.releaseItemInTx(
            { product_id: it.product_id, variation_id: it.variation_id, qty: it.qty },
            order.id,
            `انقضای مهلت نگهداری سفارش ${order.order_number}`,
            { actorType: 'system', actorId: null },
          );
        }
        this.repo.updateOrderStatus(order.id, 'cancelled', 0, null, nowIso);
        this.repo.insertEvent({
          id: newId('oev'),
          order_id: order.id,
          event_type: 'order_expired',
          from_status: 'pending_payment',
          to_status: 'cancelled',
          note: 'مهلت پرداخت سفارش به پایان رسید و موجودی آزاد شد.',
          actor_type: 'system',
          actor_id: null,
          created_at: nowIso,
        });
      });
      count++;
    }
    return count;
  }

  exportAdminCsv(filters: { status?: OrderStatus; search?: string }): string {
    if (filters.status && !Object.prototype.hasOwnProperty.call(ALLOWED_ORDER_TRANSITIONS, filters.status)) {
      throw Errors.validation('وضعیت انتخاب‌شده برای خروجی گزارش معتبر نیست.');
    }
    const search = normalizePersianText(filters.search || '').trim();
    const rows = this.repo.listForExport({
      status: filters.status,
      search: search || undefined,
    });

    const headers = [
      'شماره سفارش',
      'مشتری',
      'ایمیل',
      'تعداد اقلام',
      'وضعیت',
      'جمع اقلام (ریال)',
      'تخفیف (ریال)',
      'ارسال (ریال)',
      'مالیات (ریال)',
      'مبلغ کل (ریال)',
      'بازپرداخت (ریال)',
      'کد تخفیف',
      'روش ارسال',
      'تاریخ ثبت (شمسی)',
      'تاریخ ثبت (UTC)',
    ];

    const data = rows.map((r) => [
      r.order_number,
      r.customer_name,
      r.customer_email,
      r.items_count,
      ORDER_STATUS_LABELS[r.status] || r.status,
      r.subtotal_rial,
      r.discount_rial,
      r.shipping_rial,
      r.tax_rial,
      r.total_rial,
      r.refunded_rial,
      r.coupon_code || '',
      r.shipping_method_title || '',
      formatJalaliTehran(r.created_at),
      r.created_at,
    ]);

    return buildCsvDocument(headers, data);
  }

  async exportAdminXlsx(filters: { status?: OrderStatus; search?: string }): Promise<Buffer> {
    if (filters.status && !Object.prototype.hasOwnProperty.call(ALLOWED_ORDER_TRANSITIONS, filters.status)) {
      throw Errors.validation('وضعیت انتخاب‌شده برای خروجی گزارش معتبر نیست.');
    }
    const search = normalizePersianText(filters.search || '').trim();
    const effectiveFilters = {
      status: filters.status,
      search: search || undefined,
    };
    const orders = this.repo.listForExport(effectiveFilters);
    const items = this.repo.listItemsForExport(effectiveFilters);

    return buildOrdersReportXlsx({
      orders,
      items,
      statusLabels: ORDER_STATUS_LABELS,
      formatJalali: formatJalaliTehran,
      generatedAtIso: this.clock.nowIso(),
      filterStatus: filters.status,
      filterSearch: search || undefined,
    });
  }

  issueAndSendProforma(
    orderId: string,
    input: {
      recipient_email?: string;
      validity_days?: number;
      proforma_number?: string;
      include_stamp?: boolean;
      include_signature?: boolean;
      note?: string;
    },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const order = this.repo.getById(orderId);
    if (!order) throw Errors.notFound('سفارش یافت نشد.');

    const recipientEmail = String(input.recipient_email || '').trim().toLowerCase();
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      throw Errors.validation('آدرس ایمیل گیرنده پیش‌فاکتور معتبر نیست.');
    }

    const validityDays = input.validity_days !== undefined ? Number(input.validity_days) : 7;
    if (!Number.isInteger(validityDays) || validityDays < 1 || validityDays > 90) {
      throw Errors.validation('مدت اعتبار پیش‌فاکتور باید عدد صحیح بین ۱ تا ۹۰ روز باشد.');
    }

    const rawProformaNumber = normalizePersianText(input.proforma_number || '').trim();
    const proformaNumber = (rawProformaNumber || `PF-${order.order_number}`).slice(0, 60);
    const includeStamp = input.include_stamp !== false;
    const includeSignature = input.include_signature !== false;
    const note = normalizePersianText(input.note || '').trim().slice(0, 500);

    const issuedAt = this.clock.now();
    const issuedAtIso = issuedAt.toISOString();
    const validUntilIso = new Date(issuedAt.getTime() + validityDays * 86400 * 1000).toISOString();
    const smtpConfigured = Boolean(this.config.smtpHost);
    const deliveryMode = smtpConfigured ? 'smtp_queued' : 'logged_ready_to_share';

    const sealParts: string[] = [];
    if (includeStamp) sealParts.push('مهر دیجیتال');
    if (includeSignature) sealParts.push('امضای دیجیتال');
    const sealText = sealParts.length > 0 ? `با درج ${sealParts.join(' و ')}` : 'بدون مهر و امضای دیجیتال';

    const eventNote = `پیش‌فاکتور رسمی شماره ${proformaNumber} برای ${recipientEmail} (${sealText}، اعتبار ${validityDays} روز) صادر و ثبت شد.${note ? ` — یادداشت: ${note}` : ''}`;

    this.repo.withTx(() => {
      this.repo.insertEvent({
        id: newId('oev'),
        order_id: order.id,
        event_type: 'proforma_sent',
        from_status: order.status,
        to_status: order.status,
        note: eventNote,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: issuedAtIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.proforma_sent',
        resourceType: 'order',
        resourceId: order.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          proforma_number: proformaNumber,
          recipient_email: recipientEmail,
          validity_days: validityDays,
          valid_until: validUntilIso,
          include_stamp: includeStamp,
          include_signature: includeSignature,
          delivery_mode: deliveryMode,
        },
      });
    });

    return {
      proforma: {
        proforma_number: proformaNumber,
        order_id: order.id,
        order_number: order.order_number,
        recipient_email: recipientEmail,
        validity_days: validityDays,
        issued_at: issuedAtIso,
        valid_until: validUntilIso,
        include_stamp: includeStamp,
        include_signature: includeSignature,
        note,
        delivery_mode: deliveryMode,
        smtp_configured: smtpConfigured,
      },
      order: this.getAdminDetail(orderId),
    };
  }

  getBulkDetails(orderIdsRaw: unknown): ReturnType<OrdersService['hydrateDetail']>[] {
    const rawList = Array.isArray(orderIdsRaw) ? orderIdsRaw : [];
    const uniqueIds = Array.from(
      new Set(rawList.map((id) => String(id || '').trim()).filter(Boolean)),
    );
    if (uniqueIds.length === 0) {
      throw Errors.validation('انتخاب حداقل یک سفارش الزامی است.');
    }
    if (uniqueIds.length > 50) {
      throw Errors.validation('در هر عملیات دسته‌جمعی حداکثر ۵۰ سفارش قابل انتخاب است.');
    }
    const details: ReturnType<OrdersService['hydrateDetail']>[] = [];
    for (const id of uniqueIds) {
      const order = this.repo.getById(id);
      if (order) {
        details.push(this.hydrateDetail(order));
      }
    }
    if (details.length === 0) {
      throw Errors.notFound('هیچ‌یک از سفارش‌های انتخاب‌شده یافت نشد.');
    }
    return details;
  }

  issueAndSendProformaBulk(
    input: {
      order_ids?: unknown;
      validity_days?: number;
      include_stamp?: boolean;
      include_signature?: boolean;
      note?: string;
    },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const rawList = Array.isArray(input.order_ids) ? input.order_ids : [];
    const uniqueIds = Array.from(
      new Set(rawList.map((id) => String(id || '').trim()).filter(Boolean)),
    );
    if (uniqueIds.length === 0) {
      throw Errors.validation('انتخاب حداقل یک سفارش برای صدور دسته‌جمعی پیش‌فاکتور الزامی است.');
    }
    if (uniqueIds.length > 50) {
      throw Errors.validation('در هر ارسال دسته‌جمعی حداکثر ۵۰ سفارش مجاز است.');
    }

    const validityDays = input.validity_days !== undefined ? Number(input.validity_days) : 7;
    if (!Number.isInteger(validityDays) || validityDays < 1 || validityDays > 90) {
      throw Errors.validation('مدت اعتبار پیش‌فاکتور باید عدد صحیح بین ۱ تا ۹۰ روز باشد.');
    }

    const includeStamp = input.include_stamp !== false;
    const includeSignature = input.include_signature !== false;
    const note = normalizePersianText(input.note || '').trim().slice(0, 500);
    const issuedAt = this.clock.now();
    const issuedAtIso = issuedAt.toISOString();
    const validUntilIso = new Date(issuedAt.getTime() + validityDays * 86400 * 1000).toISOString();
    const smtpConfigured = Boolean(this.config.smtpHost);
    const deliveryMode = smtpConfigured ? 'smtp_queued' : 'logged_ready_to_share';

    const sealParts: string[] = [];
    if (includeStamp) sealParts.push('مهر دیجیتال');
    if (includeSignature) sealParts.push('امضای دیجیتال');
    const sealText = sealParts.length > 0 ? `با درج ${sealParts.join(' و ')}` : 'بدون مهر و امضای دیجیتال';

    const issued: Array<{
      proforma_number: string;
      order_id: string;
      order_number: string;
      recipient_email: string;
      validity_days: number;
      issued_at: string;
      valid_until: string;
      include_stamp: boolean;
      include_signature: boolean;
      delivery_mode: string;
    }> = [];

    const failed: Array<{
      order_id: string;
      order_number: string | null;
      reason: string;
    }> = [];

    this.repo.withTx(() => {
      for (const orderId of uniqueIds) {
        const order = this.repo.getById(orderId);
        if (!order) {
          failed.push({ order_id: orderId, order_number: null, reason: 'سفارش یافت نشد.' });
          continue;
        }
        const cust = this.customers.getById(order.customer_id);
        const recipientEmail = String(cust?.email || '').trim().toLowerCase();
        if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
          failed.push({
            order_id: order.id,
            order_number: order.order_number,
            reason: 'ایمیل معتبر برای مشتری ثبت نشده است.',
          });
          continue;
        }

        const proformaNumber = `PF-${order.order_number}`.slice(0, 60);
        const eventNote = `پیش‌فاکتور رسمی شماره ${proformaNumber} به‌صورت دسته‌جمعی برای ${recipientEmail} (${sealText}، اعتبار ${validityDays} روز) صادر و ثبت شد.${note ? ` — یادداشت: ${note}` : ''}`;

        this.repo.insertEvent({
          id: newId('oev'),
          order_id: order.id,
          event_type: 'proforma_sent',
          from_status: order.status,
          to_status: order.status,
          note: eventNote,
          actor_type: 'staff',
          actor_id: actor.userId,
          created_at: issuedAtIso,
        });

        this.audit.record({
          actorType: 'staff',
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'orders.proforma_sent',
          resourceType: 'order',
          resourceId: order.id,
          ip: actor.ip,
          requestId: actor.requestId,
          diff: {
            proforma_number: proformaNumber,
            recipient_email: recipientEmail,
            validity_days: validityDays,
            valid_until: validUntilIso,
            include_stamp: includeStamp,
            include_signature: includeSignature,
            delivery_mode: deliveryMode,
            bulk: true,
          },
        });

        issued.push({
          proforma_number: proformaNumber,
          order_id: order.id,
          order_number: order.order_number,
          recipient_email: recipientEmail,
          validity_days: validityDays,
          issued_at: issuedAtIso,
          valid_until: validUntilIso,
          include_stamp: includeStamp,
          include_signature: includeSignature,
          delivery_mode: deliveryMode,
        });
      }

      if (issued.length > 0) {
        this.audit.record({
          actorType: 'staff',
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'orders.proforma_bulk_sent',
          resourceType: 'order',
          resourceId: issued[0].order_id,
          ip: actor.ip,
          requestId: actor.requestId,
          diff: {
            issued_count: issued.length,
            failed_count: failed.length,
            order_ids: issued.map((i) => i.order_id),
            validity_days: validityDays,
            include_stamp: includeStamp,
            include_signature: includeSignature,
            delivery_mode: deliveryMode,
          },
        });
      }
    });

    return {
      issued_count: issued.length,
      failed_count: failed.length,
      smtp_configured: smtpConfigured,
      delivery_mode: deliveryMode,
      issued,
      failed,
    };
  }

  private applyRefundToPaymentAndOrderInTx(order: OrderRow, amountRial: number, nowIso: string): {
    newRefundedTotal: number;
    nextOrderStatus: OrderStatus;
  } {
    const payments = this.repo.getPayments(order.id);
    const paidPay = payments.find((p) => p.status === 'paid' || p.status === 'partially_refunded');
    if (paidPay) {
      const payRefunded = Math.min(paidPay.amount_rial, paidPay.refunded_rial + amountRial);
      this.repo.updatePaymentRefund(
        paidPay.id,
        payRefunded,
        payRefunded >= paidPay.amount_rial ? 'refunded' : 'partially_refunded',
        nowIso,
      );
    }
    const newRefundedTotal = order.refunded_rial + amountRial;
    const nextOrderStatus: OrderStatus = newRefundedTotal === order.total_rial ? 'refunded' : order.status;
    this.repo.updateOrderRefunded(order.id, newRefundedTotal, nextOrderStatus, nowIso);
    return { newRefundedTotal, nextOrderStatus };
  }

  createReturnRequest(
    orderId: string,
    input: {
      items?: { order_item_id?: string; qty?: number }[];
      reason?: string;
      resolution?: string;
      refund_method?: string;
      refund_amount_rial?: number;
      refund_reference?: string;
      restock_items?: boolean;
      staff_note?: string;
      process_refund_now?: boolean;
    },
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const processRefundNow = Boolean(input.process_refund_now);
    if (processRefundNow && !actor.permissions.has('orders.refund')) {
      throw Errors.forbidden('شما مجوز ثبت استرداد وجه ندارید.');
    }

    const reason = normalizePersianText(String(input.reason || '')).trim().slice(0, 500);
    if (reason.length < 3) {
      throw Errors.validation('ثبت دلیل مرجوعی کالا (حداقل ۳ کاراکتر) الزامی است.');
    }

    const resolution = String(input.resolution || 'refund') as OrderReturnResolution;
    if (!ALLOWED_RETURN_RESOLUTIONS.has(resolution)) {
      throw Errors.validation('نوع تسویه درخواست مرجوعی معتبر نیست.');
    }

    const refundMethod = String(input.refund_method || 'bank_transfer') as OrderReturnRefundMethod;
    if (!ALLOWED_REFUND_METHODS.has(refundMethod)) {
      throw Errors.validation('روش استرداد وجه معتبر نیست.');
    }

    const restockItems = input.restock_items !== false ? 1 : 0;
    const staffNote = normalizePersianText(String(input.staff_note || '')).trim().slice(0, 500);
    const refundReference = normalizePersianText(String(input.refund_reference || '')).trim().slice(0, 120);

    const rawItems = Array.isArray(input.items) ? input.items : [];
    if (rawItems.length === 0) {
      throw Errors.validation('انتخاب حداقل یک قلم کالا برای ثبت درخواست مرجوعی الزامی است.');
    }

    // Aggregate quantities per order_item_id to prevent duplicate-line bypass
    const requestedQtyMap = new Map<string, number>();
    for (const raw of rawItems) {
      const itemId = String(raw?.order_item_id || '').trim();
      const qty = Number(raw?.qty);
      if (!itemId) {
        throw Errors.validation('شناسه قلم سفارش نامعتبر است.');
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        throw Errors.validation('تعداد کالای مرجوعی باید عدد صحیح مثبت باشد.');
      }
      requestedQtyMap.set(itemId, (requestedQtyMap.get(itemId) || 0) + qty);
    }

    const nowIso = this.clock.nowIso();
    let createdReturnId = '';

    this.repo.withTx(() => {
      const order = this.repo.getById(orderId);
      if (!order) throw Errors.notFound('سفارش یافت نشد.');
      if (order.status !== 'processing' && order.status !== 'completed') {
        throw Errors.invalidTransition('ثبت درخواست مرجوعی فقط برای سفارش‌های در حال پردازش یا تکمیل‌شده مجاز است.');
      }

      const orderItems = this.repo.getItems(orderId);
      const orderItemById = new Map(orderItems.map((it) => [it.id, it]));
      const alreadyReturned = this.repo.getReturnedQtyByOrderItem(orderId);
      const remainingRefundable = Math.max(0, order.total_rial - order.refunded_rial);
      const taxIncludedInTotal =
        order.subtotal_rial + order.shipping_rial - order.discount_rial === order.total_rial;

      const returnId = newId('ret');
      createdReturnId = returnId;
      const returnNumber = `RET-${order.order_number}-${Math.floor(1000 + Math.random() * 9000)}`;

      const returnItems: OrderReturnItemRow[] = [];
      let calculatedRefundRial = 0;

      for (const [orderItemId, qty] of requestedQtyMap.entries()) {
        const orderItem = orderItemById.get(orderItemId);
        if (!orderItem) {
          throw Errors.validation('یکی از اقلام انتخاب‌شده متعلق به این سفارش نیست.');
        }
        const prevQty = alreadyReturned.get(orderItemId) || 0;
        const maxReturnable = orderItem.qty - prevQty;
        if (qty > maxReturnable) {
          throw Errors.validation(
            `تعداد درخواستی برای «${orderItem.product_name}» (${qty}) بیشتر از مقدار قابل مرجوعی (${maxReturnable}) است.`,
          );
        }
        const baseLine = orderItem.line_total_rial + (taxIncludedInTotal ? 0 : orderItem.tax_amount_rial);
        const lineRefund = Math.round((baseLine * qty) / orderItem.qty);
        calculatedRefundRial += lineRefund;

        returnItems.push({
          id: newId('reti'),
          return_id: returnId,
          order_item_id: orderItem.id,
          product_id: orderItem.product_id,
          variation_id: orderItem.variation_id,
          product_name: orderItem.product_name,
          sku: orderItem.sku || '',
          qty,
          unit_price_rial: orderItem.unit_price_rial,
          line_refund_rial: lineRefund,
        });
      }

      let refundAmountRial: number;
      if (input.refund_amount_rial !== undefined && input.refund_amount_rial !== null && input.refund_amount_rial !== ('' as unknown)) {
        refundAmountRial = Math.round(Number(input.refund_amount_rial));
        if (!Number.isInteger(refundAmountRial) || refundAmountRial < 0) {
          throw Errors.validation('مبلغ استرداد باید عدد صحیح نامنفی باشد.');
        }
        if (refundAmountRial > remainingRefundable) {
          throw Errors.validation('مبلغ استرداد نمی‌تواند از مانده قابل بازپرداخت سفارش بیشتر باشد.');
        }
      } else {
        refundAmountRial = Math.min(calculatedRefundRial, remainingRefundable);
      }

      if (processRefundNow && refundAmountRial <= 0) {
        throw Errors.validation('برای استرداد فوری، مبلغ بازپرداخت باید بزرگ‌تر از صفر باشد.');
      }

      const totalQty = returnItems.reduce((acc, it) => acc + it.qty, 0);
      const returnRow: OrderReturnRow = {
        id: returnId,
        return_number: returnNumber,
        order_id: order.id,
        status: processRefundNow ? 'refunded' : 'requested',
        reason,
        resolution,
        restock_items: restockItems,
        refund_amount_rial: refundAmountRial,
        refund_method: refundMethod,
        refund_reference: processRefundNow ? refundReference : '',
        staff_note: staffNote,
        requested_by_user_id: actor.userId,
        processed_by_user_id: processRefundNow ? actor.userId : null,
        created_at: nowIso,
        updated_at: nowIso,
        refunded_at: processRefundNow ? nowIso : null,
      };

      this.repo.insertReturn(returnRow, returnItems);

      this.repo.insertEvent({
        id: newId('oev'),
        order_id: order.id,
        event_type: 'return_requested',
        from_status: order.status,
        to_status: order.status,
        note: `ثبت درخواست مرجوعی ${returnNumber} (${totalQty} عدد کالا) — دلیل: ${reason}${staffNote ? ` — یادداشت: ${staffNote}` : ''}`,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.return_requested',
        resourceType: 'order',
        resourceId: order.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          return_id: returnId,
          return_number: returnNumber,
          items_count: totalQty,
          resolution,
          refund_amount_rial: refundAmountRial,
          restock_items: Boolean(restockItems),
          process_refund_now: processRefundNow,
        },
      });

      if (processRefundNow) {
        const { newRefundedTotal, nextOrderStatus } = this.applyRefundToPaymentAndOrderInTx(
          order,
          refundAmountRial,
          nowIso,
        );

        if (restockItems === 1) {
          for (const it of returnItems) {
            this.inventory.releaseItemInTx(
              { product_id: it.product_id, variation_id: it.variation_id, qty: it.qty },
              order.id,
              `بازگشت موجودی از درخواست مرجوعی ${returnNumber}`,
              { actorType: 'staff', actorId: actor.userId },
            );
          }
        }

        const refPart = refundReference ? ` (کد پیگیری: ${refundReference})` : '';
        const restockPart = restockItems === 1 ? ' و موجودی کالاها به انبار بازگشت.' : '.';
        this.repo.insertEvent({
          id: newId('oev'),
          order_id: order.id,
          event_type: 'return_refunded',
          from_status: order.status,
          to_status: nextOrderStatus,
          note: `تکمیل مرجوعی ${returnNumber} و استرداد ${refundAmountRial} ریال (${REFUND_METHOD_LABELS[refundMethod]})${refPart}${restockPart}`,
          actor_type: 'staff',
          actor_id: actor.userId,
          created_at: nowIso,
        });

        this.audit.record({
          actorType: 'staff',
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'orders.return_refunded',
          resourceType: 'order',
          resourceId: order.id,
          ip: actor.ip,
          requestId: actor.requestId,
          diff: {
            return_id: returnId,
            return_number: returnNumber,
            refund_amount_rial: refundAmountRial,
            total_refunded_rial: newRefundedTotal,
            refund_method: refundMethod,
            refund_reference: refundReference,
            restock_items: Boolean(restockItems),
          },
        });
      }
    });

    const detail = this.getAdminDetail(orderId);
    return {
      return_request: detail.returns.find((r) => r.id === createdReturnId) || null,
      order: detail,
    };
  }

  updateReturnRequest(
    orderId: string,
    returnId: string,
    input: {
      status?: string;
      staff_note?: string;
      refund_amount_rial?: number;
      refund_method?: string;
      refund_reference?: string;
      restock_items?: boolean;
    },
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const nextStatus = String(input.status || '') as OrderReturnStatus;
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_RETURN_TRANSITIONS, nextStatus)) {
      throw Errors.validation('وضعیت انتخاب‌شده برای درخواست مرجوعی معتبر نیست.');
    }

    if (nextStatus === 'refunded' && !actor.permissions.has('orders.refund')) {
      throw Errors.forbidden('شما مجوز ثبت استرداد وجه ندارید.');
    }

    const nowIso = this.clock.nowIso();

    this.repo.withTx(() => {
      const order = this.repo.getById(orderId);
      if (!order) throw Errors.notFound('سفارش یافت نشد.');

      const ret = this.repo.getReturnById(orderId, returnId);
      if (!ret) throw Errors.notFound('درخواست مرجوعی یافت نشد.');

      const allowed = ALLOWED_RETURN_TRANSITIONS[ret.status] || [];
      if (!allowed.includes(nextStatus)) {
        throw Errors.invalidTransition(`تغییر وضعیت مرجوعی از «${ret.status}» به «${nextStatus}» مجاز نیست.`);
      }

      const staffNote =
        input.staff_note !== undefined
          ? normalizePersianText(String(input.staff_note || '')).trim().slice(0, 500)
          : ret.staff_note;
      const restockItems = input.restock_items !== undefined ? (input.restock_items ? 1 : 0) : ret.restock_items;

      if (nextStatus === 'approved' || nextStatus === 'rejected') {
        this.repo.updateReturnStatus(ret.id, nextStatus, staffNote, actor.userId, restockItems, nowIso);
        this.repo.insertEvent({
          id: newId('oev'),
          order_id: order.id,
          event_type: nextStatus === 'approved' ? 'return_approved' : 'return_rejected',
          from_status: order.status,
          to_status: order.status,
          note:
            nextStatus === 'approved'
              ? `درخواست مرجوعی ${ret.return_number} تایید شد.${staffNote ? ` — یادداشت: ${staffNote}` : ''}`
              : `درخواست مرجوعی ${ret.return_number} رد شد.${staffNote ? ` — دلیل: ${staffNote}` : ''}`,
          actor_type: 'staff',
          actor_id: actor.userId,
          created_at: nowIso,
        });

        this.audit.record({
          actorType: 'staff',
          actorId: actor.userId,
          actorEmail: actor.email,
          action: nextStatus === 'approved' ? 'orders.return_approved' : 'orders.return_rejected',
          resourceType: 'order',
          resourceId: order.id,
          ip: actor.ip,
          requestId: actor.requestId,
          diff: { return_id: ret.id, return_number: ret.return_number, status: nextStatus, staff_note: staffNote },
        });
        return;
      }

      // Transition to 'refunded'
      if (order.status !== 'processing' && order.status !== 'completed') {
        throw Errors.invalidTransition('استرداد وجه مرجوعی فقط برای سفارش‌های در حال پردازش یا تکمیل‌شده مجاز است.');
      }

      const refundMethod = (input.refund_method ? String(input.refund_method) : ret.refund_method) as OrderReturnRefundMethod;
      if (!ALLOWED_REFUND_METHODS.has(refundMethod)) {
        throw Errors.validation('روش استرداد وجه معتبر نیست.');
      }

      const refundReference =
        input.refund_reference !== undefined
          ? normalizePersianText(String(input.refund_reference || '')).trim().slice(0, 120)
          : ret.refund_reference;

      const remainingRefundable = Math.max(0, order.total_rial - order.refunded_rial);
      const refundAmountRial =
        input.refund_amount_rial !== undefined
          ? Math.round(Number(input.refund_amount_rial))
          : ret.refund_amount_rial;

      if (!Number.isInteger(refundAmountRial) || refundAmountRial <= 0) {
        throw Errors.validation('مبلغ استرداد باید عدد صحیح مثبت باشد.');
      }
      if (refundAmountRial > remainingRefundable) {
        throw Errors.validation('مبلغ استرداد نمی‌تواند از مانده قابل بازپرداخت سفارش بیشتر باشد.');
      }

      const { newRefundedTotal, nextOrderStatus } = this.applyRefundToPaymentAndOrderInTx(
        order,
        refundAmountRial,
        nowIso,
      );

      this.repo.updateReturnRefunded(ret.id, {
        refundAmountRial,
        refundMethod,
        refundReference,
        restockItems,
        staffNote,
        processedByUserId: actor.userId,
        nowIso,
      });

      if (restockItems === 1) {
        const retItems = this.repo.getReturnItems(ret.id);
        for (const it of retItems) {
          this.inventory.releaseItemInTx(
            { product_id: it.product_id, variation_id: it.variation_id, qty: it.qty },
            order.id,
            `بازگشت موجودی از درخواست مرجوعی ${ret.return_number}`,
            { actorType: 'staff', actorId: actor.userId },
          );
        }
      }

      const refPart = refundReference ? ` (کد پیگیری: ${refundReference})` : '';
      const restockPart = restockItems === 1 ? ' و موجودی کالاها به انبار بازگشت.' : '.';
      this.repo.insertEvent({
        id: newId('oev'),
        order_id: order.id,
        event_type: 'return_refunded',
        from_status: order.status,
        to_status: nextOrderStatus,
        note: `تکمیل مرجوعی ${ret.return_number} و استرداد ${refundAmountRial} ریال (${REFUND_METHOD_LABELS[refundMethod]})${refPart}${restockPart}`,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.return_refunded',
        resourceType: 'order',
        resourceId: order.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          return_id: ret.id,
          return_number: ret.return_number,
          refund_amount_rial: refundAmountRial,
          total_refunded_rial: newRefundedTotal,
          refund_method: refundMethod,
          refund_reference: refundReference,
          restock_items: Boolean(restockItems),
        },
      });
    });

    const detail = this.getAdminDetail(orderId);
    return {
      return_request: detail.returns.find((r) => r.id === returnId) || null,
      order: detail,
    };
  }

  createGiftCard(
    orderId: string,
    input: {
      recipient_name?: string;
      sender_name?: string;
      message?: string;
      theme?: string;
      amount_rial?: number | null;
      show_order_number?: boolean;
      show_amount?: boolean;
    },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const recipientName = normalizePersianText(String(input.recipient_name || '')).trim().slice(0, 100);
    if (recipientName.length < 2) {
      throw Errors.validation('وارد کردن نام گیرنده کارت هدیه (حداقل ۲ کاراکتر) الزامی است.');
    }

    const senderName = normalizePersianText(String(input.sender_name || '')).trim().slice(0, 100);
    const message = normalizePersianText(String(input.message || '')).trim().slice(0, 600);
    if (message.length < 3) {
      throw Errors.validation('وارد کردن متن یادداشت یا پیام هدیه (حداقل ۳ کاراکتر) الزامی است.');
    }

    const theme = String(input.theme || 'emerald') as GiftCardTheme;
    if (!ALLOWED_GIFT_CARD_THEMES.has(theme)) {
      throw Errors.validation('قالب ظاهری انتخاب‌شده برای کارت هدیه معتبر نیست.');
    }

    const showOrderNumber = input.show_order_number !== false ? 1 : 0;
    const showAmount = input.show_amount ? 1 : 0;

    let amountRial: number | null = null;
    if (input.amount_rial !== undefined && input.amount_rial !== null && input.amount_rial !== ('' as unknown)) {
      const parsed = Math.round(Number(input.amount_rial));
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw Errors.validation('مبلغ هدیه باید عدد صحیح نامنفی باشد.');
      }
      amountRial = parsed;
    }

    const nowIso = this.clock.nowIso();
    let createdCardId = '';

    this.repo.withTx(() => {
      const order = this.repo.getById(orderId);
      if (!order) throw Errors.notFound('سفارش یافت نشد.');

      const cardId = newId('gc');
      createdCardId = cardId;
      const cardCode = `GC-${order.order_number}-${Math.floor(1000 + Math.random() * 9000)}`;

      this.repo.insertGiftCard({
        id: cardId,
        card_code: cardCode,
        order_id: order.id,
        recipient_name: recipientName,
        sender_name: senderName,
        message,
        theme,
        amount_rial: amountRial,
        show_order_number: showOrderNumber,
        show_amount: showAmount,
        created_by_user_id: actor.userId,
        created_at: nowIso,
        updated_at: nowIso,
      });

      this.repo.insertEvent({
        id: newId('oev'),
        order_id: order.id,
        event_type: 'gift_card_issued',
        from_status: order.status,
        to_status: order.status,
        note: `صدور کارت هدیه ${cardCode} برای «${recipientName}» (قالب: ${GIFT_CARD_THEME_LABELS[theme]})${senderName ? ` از طرف ${senderName}` : ''}`,
        actor_type: 'staff',
        actor_id: actor.userId,
        created_at: nowIso,
      });

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.gift_card_issued',
        resourceType: 'order',
        resourceId: order.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          card_id: cardId,
          card_code: cardCode,
          recipient_name: recipientName,
          sender_name: senderName,
          theme,
          show_amount: Boolean(showAmount),
          show_order_number: Boolean(showOrderNumber),
        },
      });
    });

    const detail = this.getAdminDetail(orderId);
    return {
      gift_card: detail.gift_cards.find((c) => c.id === createdCardId) || null,
      order: detail,
    };
  }

  deleteGiftCard(
    orderId: string,
    cardId: string,
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    this.repo.withTx(() => {
      const order = this.repo.getById(orderId);
      if (!order) throw Errors.notFound('سفارش یافت نشد.');
      const card = this.repo.getGiftCardById(orderId, cardId);
      if (!card) throw Errors.notFound('کارت هدیه یافت نشد.');
      this.repo.deleteGiftCard(orderId, cardId);

      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'orders.gift_card_deleted',
        resourceType: 'order',
        resourceId: order.id,
        ip: actor.ip,
        requestId: actor.requestId,
        diff: { card_id: card.id, card_code: card.card_code, recipient_name: card.recipient_name },
      });
    });

    return this.getAdminDetail(orderId);
  }
}

export class OrdersHandler {
  private readonly service: OrdersService;
  private readonly settings: SettingsService;
  constructor(service: OrdersService, settings: SettingsService) {
    this.service = service;
    this.settings = settings;
  }

  listAdmin = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', total_rial: 'total_rial', status: 'status' }, 'created_at');
    const status = typeof req.query.status === 'string' ? (req.query.status as OrderStatus) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const { rows, total } = this.service.listAdmin({ status, search: q }, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/orders'));
  };

  exportCsv = (req: Request, res: Response): void => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const csv = this.service.exportAdminCsv({
      status: rawStatus ? (rawStatus as OrderStatus) : undefined,
      search: q,
    });
    const safeSuffix = rawStatus ? `-${rawStatus.replace(/[^a-z0-9_]/gi, '')}` : '';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="orders-list${safeSuffix}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(csv);
  };

  exportXlsx = async (req: Request, res: Response): Promise<void> => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const buffer = await this.service.exportAdminXlsx({
      status: rawStatus ? (rawStatus as OrderStatus) : undefined,
      search: q,
    });
    const safeSuffix = rawStatus ? `-${rawStatus.replace(/[^a-z0-9_]/gi, '')}` : '';
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="orders-report${safeSuffix}.xlsx"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  };

  getAdmin = (req: Request, res: Response): void => {
    res.json({ data: this.service.getAdminDetail(String(req.params.id)) });
  };

  getInvoice = (req: Request, res: Response): void => {
    const detail = this.service.getAdminDetail(String(req.params.id));
    const store = this.settings.getPublicSettings();
    res.json({ data: { store, order: detail } });
  };

  transitionStatus = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.transitionStatus(String(req.params.id), req.body?.status, req.body?.note || '', {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  updateNote = (req: Request, res: Response): void => {
    res.json({ data: this.service.updateInternalNote(String(req.params.id), req.body?.internal_note || '') });
  };

  markManualPaid = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.markManualPaid(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  refundManual = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.refundManual(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  sendProforma = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.issueAndSendProforma(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: out });
  };

  bulkOrderDetails = (req: Request, res: Response): void => {
    const orders = this.service.getBulkDetails(req.body?.order_ids);
    res.json({ data: orders });
  };

  sendProformaBulk = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.issueAndSendProformaBulk(req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(out.issued_count > 0 ? 201 : 200).json({ data: out });
  };

  createReturn = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.createReturnRequest(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      permissions: actor.permissions,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: out });
  };

  updateReturn = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.updateReturnRequest(
      String(req.params.id),
      String(req.params.returnId),
      req.body ?? {},
      {
        userId: actor.userId,
        email: actor.email,
        permissions: actor.permissions,
        ip: req.ip,
        requestId: req.requestId,
      },
    );
    res.json({ data: out });
  };

  createGiftCard = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.createGiftCard(String(req.params.id), req.body ?? {}, {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: out });
  };

  deleteGiftCard = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    const out = this.service.deleteGiftCard(String(req.params.id), String(req.params.cardId), {
      userId: actor.userId,
      email: actor.email,
      ip: req.ip,
      requestId: req.requestId,
    });
    res.json({ data: out });
  };

  // Customer storefront handlers
  checkout = (req: Request, res: Response): void => {
    const idem = req.header('Idempotency-Key');
    const out = this.service.checkout(req.customerAuth!.customerId, req.body ?? {}, idem, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ data: out });
  };

  listCustomerOrders = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at' }, 'created_at');
    const { rows, total } = this.service.listCustomerOrders(req.customerAuth!.customerId, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/store/orders'));
  };

  getCustomerOrder = (req: Request, res: Response): void => {
    res.json({ data: this.service.getCustomerOrder(req.customerAuth!.customerId, String(req.params.id)) });
  };

  devMockCallback = async (req: Request, res: Response): Promise<void> => {
    const out = await this.service.handleDevMockCallback({ ...req.query, ...req.body });
    res.json({ data: out });
  };
}

export function createOrdersAdminRouter(handler: OrdersHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('orders.view'), asyncHandler(handler.listAdmin));
  router.get('/export.csv', requirePerm('orders.view'), asyncHandler(handler.exportCsv));
  router.get('/export.xlsx', requirePerm('orders.view'), asyncHandler(handler.exportXlsx));
  router.post('/proforma/bulk-details', requirePerm('orders.view'), asyncHandler(handler.bulkOrderDetails));
  router.post('/proforma/bulk-send', requirePerm('orders.update'), asyncHandler(handler.sendProformaBulk));
  router.get('/:id', requirePerm('orders.view'), asyncHandler(handler.getAdmin));
  router.get('/:id/invoice', requirePerm('orders.view'), asyncHandler(handler.getInvoice));
  router.patch('/:id/status', requirePerm('orders.update'), asyncHandler(handler.transitionStatus));
  router.patch('/:id/note', requirePerm('orders.update'), asyncHandler(handler.updateNote));
  router.post('/:id/payments/manual', requirePerm('payments.manage'), asyncHandler(handler.markManualPaid));
  router.post('/:id/refund', requirePerm('orders.refund'), asyncHandler(handler.refundManual));
  router.post('/:id/proforma/send', requirePerm('orders.update'), asyncHandler(handler.sendProforma));
  router.post('/:id/returns', requirePerm('orders.update'), asyncHandler(handler.createReturn));
  router.patch('/:id/returns/:returnId', requirePerm('orders.update'), asyncHandler(handler.updateReturn));
  router.post('/:id/gift-cards', requirePerm('orders.update'), asyncHandler(handler.createGiftCard));
  router.delete('/:id/gift-cards/:cardId', requirePerm('orders.update'), asyncHandler(handler.deleteGiftCard));
  return router;
}

export function createOrdersPublicRouter(handler: OrdersHandler, requireCustomer: RequestHandler): Router {
  const router = Router();
  router.get('/', requireCustomer, asyncHandler(handler.listCustomerOrders));
  router.get('/:id', requireCustomer, asyncHandler(handler.getCustomerOrder));
  return router;
}
