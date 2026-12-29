export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded' | 'partially_refunded';

export interface PaymentRow {
  id: string;
  order_id: string;
  provider: string;
  status: PaymentStatus;
  amount_rial: number;
  refunded_rial: number;
  reference_code: string;
  callback_idempotency_key: string | null;
  raw_meta_json: string;
  recorded_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentInitiateResult {
  provider: string;
  payment_url?: string;
  authority?: string;
  requires_manual_confirmation: boolean;
}

export interface PaymentVerifyResult {
  verified: boolean;
  reference_code: string;
  meta?: Record<string, unknown>;
}

export interface PaymentRefundResult {
  refunded: boolean;
  reference_code: string;
}

export interface PaymentProvider {
  readonly code: string;
  readonly displayName: string;
  initiate(params: { orderId: string; orderNumber: string; amountRial: number; callbackUrl?: string }): Promise<PaymentInitiateResult>;
  verify(params: { paymentId: string; amountRial: number; referenceCode?: string }): Promise<PaymentVerifyResult>;
  refund(params: { paymentId: string; amountRial: number; reason: string }): Promise<PaymentRefundResult>;
  handleCallback(payload: Record<string, unknown>): Promise<{ orderId: string; idempotencyKey: string; success: boolean; referenceCode: string }>;
}

export class ManualPaymentProvider implements PaymentProvider {
  readonly code = 'manual';
  readonly displayName = 'پرداخت دستی / کارت‌به‌کارت (تایید توسط مدیر)';

  async initiate() {
    return {
      provider: this.code,
      requires_manual_confirmation: true,
    };
  }

  async verify(params: { paymentId: string; amountRial: number; referenceCode?: string }) {
    return {
      verified: true,
      reference_code: params.referenceCode || `MAN-${params.paymentId.slice(-6).toUpperCase()}`,
      meta: { mode: 'manual_admin_verification' },
    };
  }

  async refund(params: { paymentId: string; amountRial: number; reason: string }) {
    return {
      refunded: true,
      reference_code: `REF-${params.paymentId.slice(-6).toUpperCase()}`,
    };
  }

  async handleCallback(): Promise<{ orderId: string; idempotencyKey: string; success: boolean; referenceCode: string }> {
    throw new Error('Manual payment provider does not accept external gateway callbacks');
  }
}

export class DevMockPaymentProvider implements PaymentProvider {
  readonly code = 'dev_mock';
  readonly displayName = 'درگاه آزمایشی توسعه (فقط محیط Development)';

  async initiate(params: { orderId: string; orderNumber: string; amountRial: number }) {
    return {
      provider: this.code,
      payment_url: `/api/v1/store/payments/dev-mock/callback?order_id=${params.orderId}`,
      authority: `DEV_${params.orderNumber}`,
      requires_manual_confirmation: false,
    };
  }

  async verify(params: { paymentId: string; amountRial: number; referenceCode?: string }) {
    return {
      verified: true,
      reference_code: params.referenceCode || `DEVMOCK-${Date.now()}`,
      meta: { dev_only: true },
    };
  }

  async refund(params: { paymentId: string; amountRial: number }) {
    return {
      refunded: true,
      reference_code: `DEVMOCK-REF-${params.paymentId.slice(-6)}`,
    };
  }

  async handleCallback(payload: Record<string, unknown>) {
    return {
      orderId: String(payload.order_id || ''),
      idempotencyKey: String(payload.idempotency_key || `devcb_${payload.order_id || ''}`),
      success: payload.status !== 'failed',
      referenceCode: String(payload.ref_id || `DEVMOCK-${Date.now()}`),
    };
  }
}
