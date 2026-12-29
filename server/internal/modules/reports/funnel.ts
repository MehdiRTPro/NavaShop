import type { Clock } from '../../platform/clock.ts';
import type { AppDatabase } from '../../platform/db.ts';
import { newId } from '../../platform/idgen.ts';

export type FunnelStageKey = 'product_view' | 'add_to_cart' | 'checkout_started' | 'payment_completed';

export const FUNNEL_STAGE_ORDER: readonly FunnelStageKey[] = [
  'product_view',
  'add_to_cart',
  'checkout_started',
  'payment_completed',
];

export const FUNNEL_STAGE_META: Record<FunnelStageKey, { label: string; description: string }> = {
  product_view: {
    label: 'بازدید محصول',
    description: 'مشاهده صفحه جزئیات محصولات توسط کاربران',
  },
  add_to_cart: {
    label: 'افزودن به سبد خرید',
    description: 'افزودن کالا به سبد خرید فعال',
  },
  checkout_started: {
    label: 'شروع تسویه و ثبت سفارش',
    description: 'انتقال سبد به مرحله ثبت سفارش و صدور فاکتور',
  },
  payment_completed: {
    label: 'پرداخت نهایی موفق',
    description: 'تایید و تکمیل پرداخت موفق سفارش',
  },
};

export interface ConversionFunnelStage {
  key: FunnelStageKey;
  label: string;
  description: string;
  count: number;
  percent_of_top: number;
  conversion_from_prev_percent: number;
  dropoff_percent: number;
  dropoff_count: number;
}

export interface ConversionFunnelReport {
  stages: ConversionFunnelStage[];
  overall_conversion_percent: number;
  view_to_cart_percent: number;
  cart_to_checkout_percent: number;
  checkout_to_payment_percent: number;
  cart_abandonment_percent: number;
}

export class FunnelTracker {
  private readonly db: AppDatabase;
  private readonly clock: Clock;

  constructor(db: AppDatabase, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  record(input: {
    stage: FunnelStageKey;
    sessionKey: string;
    customerId?: string | null;
    productId?: string | null;
    orderId?: string | null;
    meta?: Record<string, unknown>;
    createdAt?: string;
  }): void {
    const cleanSession = String(input.sessionKey || 'anon').slice(0, 120) || 'anon';
    this.db.run(
      `INSERT INTO store_funnel_events (id, session_key, customer_id, stage, product_id, order_id, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('fnl'),
      cleanSession,
      input.customerId ?? null,
      input.stage,
      input.productId ?? null,
      input.orderId ?? null,
      JSON.stringify(input.meta ?? {}),
      input.createdAt || this.clock.nowIso(),
    );
  }
}
