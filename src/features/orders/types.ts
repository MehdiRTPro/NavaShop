export type OrderStatus =
  | 'pending_payment'
  | 'processing'
  | 'on_hold'
  | 'completed'
  | 'cancelled'
  | 'refunded'
  | 'failed';

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; tone: 'warning' | 'info' | 'success' | 'danger' | 'neutral' }
> = {
  pending_payment: { label: 'در انتظار پرداخت', tone: 'warning' },
  on_hold: { label: 'معلق / بررسی', tone: 'warning' },
  processing: { label: 'در حال پردازش', tone: 'info' },
  completed: { label: 'تکمیل‌شده', tone: 'success' },
  cancelled: { label: 'لغوشده', tone: 'danger' },
  refunded: { label: 'بازپرداخت‌شده', tone: 'danger' },
  failed: { label: 'ناموفق', tone: 'danger' },
};

export interface OrderListItem {
  id: string;
  order_number: string;
  customer_id?: string;
  customer_name: string;
  customer_email: string;
  status: OrderStatus;
  total_rial: number;
  items_count: number;
  created_at: string;
}

export interface OrderDetail {
  id: string;
  order_number: string;
  customer_id: string;
  status: OrderStatus;
  subtotal_rial: number;
  discount_rial: number;
  shipping_rial: number;
  tax_rial: number;
  total_rial: number;
  refunded_rial: number;
  coupon_code: string | null;
  shipping_method_title: string;
  shipping_address: {
    recipient_name?: string;
    province?: string;
    city?: string;
    address_line?: string;
    postal_code?: string;
    phone?: string;
  };
  customer_note: string;
  internal_note: string;
  paid_at: string | null;
  created_at: string;
  customer: { id: string; full_name: string; email: string; phone: string } | null;
  items: {
    id: string;
    product_name: string;
    sku: string;
    attributes: Record<string, string>;
    qty: number;
    unit_price_rial: number;
    tax_amount_rial: number;
    line_total_rial: number;
  }[];
  events: {
    id: string;
    event_type: string;
    from_status: string | null;
    to_status: string | null;
    note: string;
    actor_type?: string;
    actor_id?: string | null;
    created_at: string;
  }[];
  payments: {
    id: string;
    provider: string;
    status: string;
    amount_rial: number;
    refunded_rial: number;
    reference_code: string;
    created_at: string;
  }[];
  returns?: OrderReturnRecord[];
  gift_cards?: OrderGiftCardRecord[];
}

export type OrderReturnStatus = 'requested' | 'approved' | 'rejected' | 'refunded';
export type OrderReturnResolution = 'refund' | 'exchange' | 'store_credit';
export type OrderReturnRefundMethod = 'bank_transfer' | 'card_to_card' | 'original_payment' | 'store_credit';

export const RETURN_STATUS_META: Record<
  OrderReturnStatus,
  { label: string; tone: 'warning' | 'info' | 'success' | 'danger' | 'neutral' }
> = {
  requested: { label: 'در انتظار بررسی', tone: 'warning' },
  approved: { label: 'تاییدشده', tone: 'info' },
  rejected: { label: 'ردشده', tone: 'danger' },
  refunded: { label: 'استرداد شده', tone: 'success' },
};

export const RETURN_RESOLUTION_LABELS: Record<OrderReturnResolution, string> = {
  refund: 'استرداد وجه',
  exchange: 'تعویض کالا',
  store_credit: 'اعتبار فروشگاه',
};

export const RETURN_REFUND_METHOD_LABELS: Record<OrderReturnRefundMethod, string> = {
  bank_transfer: 'حواله بانکی',
  card_to_card: 'کارت به کارت',
  original_payment: 'بازگشت به مبدا پرداخت',
  store_credit: 'اعتبار کیف پول فروشگاه',
};

export interface OrderReturnItemRecord {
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

export interface OrderReturnRecord {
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
  created_at: string;
  updated_at: string;
  refunded_at: string | null;
  items: OrderReturnItemRecord[];
}

export type GiftCardTheme = 'emerald' | 'gold' | 'navy' | 'minimal';

export const GIFT_CARD_THEME_META: Record<GiftCardTheme, { label: string; swatchClass: string }> = {
  emerald: { label: 'زمردی کلاسیک', swatchClass: 'bg-teal-800 border-teal-900' },
  gold: { label: 'طلایی تشریفاتی', swatchClass: 'bg-amber-600 border-amber-700' },
  navy: { label: 'سرمه‌ای رسمی', swatchClass: 'bg-slate-800 border-slate-900' },
  minimal: { label: 'مینیمال کاغذی', swatchClass: 'bg-stone-200 border-stone-400' },
};

export interface OrderGiftCardRecord {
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
  created_at: string;
  updated_at: string;
}
