import { useMemo } from 'react';
import type { PublicStoreSettings } from '../../app/auth-context';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyInWordsRial, formatMoneyRial, formatNumber } from '../../lib/money';
import { ORDER_STATUS_META, type OrderDetail } from './types';

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  paid: 'پرداخت‌شده',
  pending: 'در انتظار تایید',
  failed: 'ناموفق',
  refunded: 'بازپرداخت‌شده',
};

const PAYMENT_PROVIDER_LABELS: Record<string, string> = {
  manual: 'ثبت پرداخت دستی / کارت به کارت',
  cod: 'پرداخت در محل',
  gateway: 'درگاه بانکی',
};

export interface InvoicePrintOptions {
  showItemTax: boolean;
  showPayments: boolean;
  showSignatures: boolean;
  showBarcode: boolean;
}

export const DEFAULT_INVOICE_PRINT_OPTIONS: InvoicePrintOptions = {
  showItemTax: true,
  showPayments: true,
  showSignatures: true,
  showBarcode: true,
};

export interface ProformaSheetMeta {
  proforma_number: string;
  valid_until_iso: string;
  validity_days: number;
  note?: string;
  include_stamp: boolean;
  include_signature: boolean;
  stamp_url?: string;
  signature_url?: string;
  signer_name?: string;
  seller_legal_name?: string;
  seller_economic_code?: string;
  seller_phone?: string;
  seller_address?: string;
}

export interface OrderInvoiceSheetProps {
  order: OrderDetail;
  settings: Pick<
    PublicStoreSettings,
    | 'store_name'
    | 'currency_display'
    | 'persian_digits'
    | 'prices_include_tax'
    | 'store_legal_name'
    | 'store_economic_code'
    | 'store_phone'
    | 'store_address'
    | 'store_stamp_url'
    | 'store_signature_url'
    | 'proforma_signer_name'
  >;
  printedAtIso?: string;
  options?: Partial<InvoicePrintOptions>;
  documentType?: 'invoice' | 'proforma';
  proformaMeta?: ProformaSheetMeta;
}

export function isSafeSealImageUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  const val = raw.trim();
  if (!val) return false;
  if (val.startsWith('/api/v1/public/media/') || val.startsWith('/uploads/')) {
    return !val.includes('..') && !/[\r\n"'<>]/.test(val);
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(val)) {
    return true;
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Crisp vector official store stamp rendered when digital stamp is enabled
 * and no custom PNG/JPEG/WEBP stamp image has been uploaded yet.
 */
function GeneratedDigitalStamp({
  storeName,
  economicCode,
  issuedDateLabel,
}: {
  storeName: string;
  economicCode?: string;
  issuedDateLabel: string;
}) {
  const shortName = (storeName || 'فروشگاه').trim().slice(0, 22);
  const subLabel = economicCode ? `کد: ${economicCode.slice(0, 16)}` : 'مهر رسمی دیجیتال';

  return (
    <div
      className="inline-flex flex-col items-center justify-center w-[112px] h-[112px] rounded-full border-[2.5px] border-teal-800/80 text-teal-900 select-none rotate-[-8deg] relative bg-teal-50/20"
      aria-label="مهر دیجیتال فروشگاه"
    >
      <div className="absolute inset-[4px] rounded-full border border-dashed border-teal-800/60" aria-hidden="true" />
      <span className="text-[8px] font-bold tracking-wider text-teal-800/90">تاییدشده</span>
      <span className="text-[10px] font-extrabold text-teal-900 text-center leading-tight px-2 mt-0.5 line-clamp-2">
        {shortName}
      </span>
      <span className="text-[7.5px] font-semibold text-teal-800 mt-1 tabular-nums">{subLabel}</span>
      <span className="text-[7px] text-teal-700/90 mt-0.5 tabular-nums">{issuedDateLabel}</span>
    </div>
  );
}

/**
 * Clean vector digital signature rendered when digital signature is enabled
 * and no custom signature image has been uploaded.
 */
function GeneratedDigitalSignature({ signerName, issuedDateLabel }: { signerName: string; issuedDateLabel: string }) {
  return (
    <div className="flex flex-col items-center justify-end h-[78px] select-none" aria-label="امضای دیجیتال مجاز">
      <svg width="136" height="42" viewBox="0 0 136 42" fill="none" aria-hidden="true" className="text-slate-800">
        <path
          d="M12 31 C22 10, 34 8, 30 27 C27 39, 44 12, 52 24 C58 33, 66 15, 76 22 C83 27, 88 18, 97 23 C108 28, 118 20, 127 17"
          stroke="#1e3a5f"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M28 34 C56 31, 88 30, 122 33"
          stroke="#1e3a5f"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>
      <span className="text-[10px] font-bold text-slate-800 mt-0.5">{signerName}</span>
      <span className="text-[8.5px] text-slate-500 tabular-nums">امضای دیجیتال · {issuedDateLabel}</span>
    </div>
  );
}

/**
 * Deterministic visual barcode strip derived from the order number for crisp
 * invoice identification on printed A4 sheets (no external fonts or assets).
 */
function OrderBarcode({ code }: { code: string }) {
  const bars = useMemo(() => {
    const clean = code.trim() || 'ORDER';
    const result: Array<{ x: number; w: number }> = [];
    let x = 0;
    result.push({ x, w: 2 });
    x += 4;
    result.push({ x, w: 1 });
    x += 3;

    for (let i = 0; i < clean.length; i++) {
      const val = clean.charCodeAt(i);
      const pattern = [(val % 3) + 1, ((val >> 2) % 2) + 1, ((val >> 3) % 3) + 1, ((val >> 5) % 2) + 1];
      for (let j = 0; j < pattern.length; j++) {
        if (j % 2 === 0) {
          result.push({ x, w: pattern[j] });
        }
        x += pattern[j] + 1;
      }
    }

    result.push({ x, w: 1 });
    x += 3;
    result.push({ x, w: 2 });
    x += 2;
    return { bars: result, width: x };
  }, [code]);

  return (
    <svg
      width={Math.min(180, bars.width)}
      height={28}
      viewBox={`0 0 ${bars.width} 28`}
      preserveAspectRatio="none"
      className="block"
      aria-hidden="true"
    >
      {bars.bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={0} width={b.w} height={28} fill="#0f172a" />
      ))}
    </svg>
  );
}

/**
 * Formal light-paper Persian A4 sales invoice & official proforma invoice sheet.
 * Always uses explicit light colors (no dark: overrides) so print preview,
 * browser @media print, and PDF rasterization remain crisp on white paper
 * regardless of the active admin theme.
 */
export function OrderInvoiceSheet({
  order,
  settings,
  printedAtIso,
  options,
  documentType = 'invoice',
  proformaMeta,
}: OrderInvoiceSheetProps) {
  const isProforma = documentType === 'proforma';
  const opts: InvoicePrintOptions = { ...DEFAULT_INVOICE_PRINT_OPTIONS, ...options };
  const currency = settings.currency_display;
  const persianDigits = settings.persian_digits;
  const statusLabel = ORDER_STATUS_META[order.status]?.label || order.status;
  const issuedAt = printedAtIso || new Date().toISOString();
  const issuedDateShort = formatJalaliDateTime(issuedAt, persianDigits).split(' ')[0] || '';

  const sellerLegalName = (proformaMeta?.seller_legal_name ?? settings.store_legal_name ?? '').trim();
  const sellerEconomicCode = (proformaMeta?.seller_economic_code ?? settings.store_economic_code ?? '').trim();
  const sellerPhone = (proformaMeta?.seller_phone ?? settings.store_phone ?? '').trim();
  const sellerAddress = (proformaMeta?.seller_address ?? settings.store_address ?? '').trim();
  const signerName = (proformaMeta?.signer_name ?? settings.proforma_signer_name ?? '').trim() || `مدیریت فروش ${settings.store_name}`;

  const rawStampUrl = proformaMeta?.stamp_url ?? settings.store_stamp_url ?? '';
  const rawSignatureUrl = proformaMeta?.signature_url ?? settings.store_signature_url ?? '';
  const safeStampUrl = isSafeSealImageUrl(rawStampUrl) ? rawStampUrl : '';
  const safeSignatureUrl = isSafeSealImageUrl(rawSignatureUrl) ? rawSignatureUrl : '';

  const showStamp = isProforma ? Boolean(proformaMeta?.include_stamp ?? true) : Boolean(opts.showSignatures && safeStampUrl);
  const showSignature = isProforma
    ? Boolean(proformaMeta?.include_signature ?? true)
    : Boolean(opts.showSignatures && safeSignatureUrl);

  const recipientName = order.shipping_address?.recipient_name || order.customer?.full_name || '—';
  const recipientPhone = order.shipping_address?.phone || order.customer?.phone || '—';
  const addressLocation = [order.shipping_address?.province, order.shipping_address?.city].filter(Boolean).join('، ');
  const totalQty = order.items.reduce((acc, it) => acc + it.qty, 0);
  const netPayableRial = Math.max(0, order.total_rial - order.refunded_rial);
  const hasTaxColumn = opts.showItemTax && order.items.some((it) => it.tax_amount_rial > 0);
  const storeInitial = (sellerLegalName || settings.store_name || 'ف').trim().slice(0, 1);

  const docNumber = isProforma ? proformaMeta?.proforma_number || `PF-${order.order_number}` : order.order_number;

  return (
    <article
      dir="rtl"
      className="print-invoice-root bg-white text-slate-900 border border-slate-300 rounded-lg overflow-hidden text-right leading-relaxed"
      style={{ colorScheme: 'light' }}
    >
      {/* Top Official Accent Band */}
      <div className={`h-2 w-full ${isProforma ? 'bg-teal-900' : 'bg-teal-800'}`} aria-hidden="true" />

      <div className="p-7 sm:p-8 space-y-6">
        {/* Invoice / Proforma Header */}
        <header className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch pb-5 border-b border-slate-300">
          {/* Brand, Title & Notice (Right in RTL) */}
          <div className="sm:col-span-7 flex flex-col justify-center gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-12 h-12 rounded-xl text-white flex items-center justify-center text-xl font-extrabold shrink-0 shadow-xs ${
                  isProforma ? 'bg-teal-900' : 'bg-teal-800'
                }`}
                aria-hidden="true"
              >
                {storeInitial}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold text-teal-800">
                    {isProforma ? 'پیش‌فاکتور رسمی فروش کالا و خدمات' : 'صورتحساب فروش کالا و خدمات'}
                  </p>
                  {isProforma && (
                    <span className="inline-block px-2 py-0.5 text-[10px] font-bold border border-teal-800/40 text-teal-900 bg-teal-50 rounded">
                      رسمی
                    </span>
                  )}
                </div>
                <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight leading-tight">
                  {sellerLegalName || settings.store_name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 pt-0.5">
                  {sellerLegalName && sellerLegalName !== settings.store_name && (
                    <span className="font-medium text-slate-600">نام تجاری: {settings.store_name}</span>
                  )}
                  <span className="tabular-nums">
                    {isProforma
                      ? `صدور: ${formatJalaliDateTime(issuedAt, persianDigits)}`
                      : `تاریخ صدور نسخه چاپی: ${formatJalaliDateTime(issuedAt, persianDigits)}`}
                  </span>
                </div>
              </div>
            </div>

            {isProforma ? (
              <div className="rounded-md border border-amber-200/90 border-r-[3px] border-r-amber-500 bg-amber-50/75 px-3.5 py-2.5 text-[11px] text-amber-950 leading-relaxed">
                این سند پیش‌فاکتور رسمی است و فاقد ارزش مالیاتی تا زمان تسویه و صدور صورتحساب نهایی می‌باشد.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 border-r-[3px] border-r-teal-700 bg-slate-50/80 px-3.5 py-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">وضعیت سفارش:</span>
                  <strong className="text-slate-900">{statusLabel}</strong>
                </div>
                <div className="flex items-center justify-between gap-2 border-r border-slate-200 pr-3">
                  <span className="text-slate-500">وضعیت تسویه:</span>
                  <strong className={order.paid_at ? 'text-teal-800' : 'text-amber-800'}>
                    {order.paid_at ? 'پرداخت‌شده' : 'در انتظار پرداخت'}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {/* Document Metadata & Barcode Card (Left in RTL) */}
          <div className="sm:col-span-5 flex flex-col justify-between rounded-lg border border-slate-300 bg-slate-50 overflow-hidden">
            <div>
              <div
                className={`px-3.5 py-2 text-white flex items-center justify-between gap-2 ${
                  isProforma ? 'bg-teal-900' : 'bg-slate-800'
                }`}
              >
                <span className="text-[11px] font-medium text-white/85 whitespace-nowrap">
                  {isProforma ? 'شماره پیش‌فاکتور' : 'شماره سفارش'}
                </span>
                <span className="font-extrabold text-sm tabular-nums tracking-wide" dir="ltr">
                  {docNumber}
                </span>
              </div>

              <div className="px-3.5 py-2 text-xs divide-y divide-slate-200/80">
                {isProforma && (
                  <div className="py-1.5 first:pt-0.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">سفارش مرجع:</span>
                    <span className="font-semibold text-slate-800 tabular-nums" dir="ltr">
                      {order.order_number}
                    </span>
                  </div>
                )}
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500">تاریخ ثبت سفارش:</span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    {formatJalaliDateTime(order.created_at, persianDigits)}
                  </span>
                </div>
                {isProforma && proformaMeta?.valid_until_iso ? (
                  <div className="py-1.5 last:pb-0.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">اعتبار تا تاریخ:</span>
                    <span className="font-bold text-teal-900 tabular-nums bg-teal-100/70 px-1.5 py-0.5 rounded">
                      {formatJalaliDateTime(proformaMeta.valid_until_iso, persianDigits).split(' ')[0]}
                    </span>
                  </div>
                ) : (
                  <div className="py-1.5 last:pb-0.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">روش ارسال:</span>
                    <span className="font-semibold text-slate-900 truncate">
                      {order.shipping_method_title || 'ارسال استاندارد'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {opts.showBarcode && (
              <div className="border-t border-slate-200 bg-white px-3 py-2 flex flex-col items-center justify-center gap-0.5">
                <OrderBarcode code={docNumber} />
                <span className="text-[9.5px] text-slate-500 font-mono tabular-nums tracking-wider" dir="ltr">
                  {docNumber}
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Official Seller Details (shown on Proforma or when legal seller metadata exists) */}
        {(isProforma || sellerEconomicCode || sellerPhone || sellerAddress) && (
          <section className="border border-slate-300 rounded-md p-3.5 bg-slate-50/70 text-xs print-avoid-break">
            <h3 className="text-[11px] font-bold text-teal-900 pb-1.5 mb-2 border-b border-slate-200 flex items-center justify-between">
              <span>مشخصات فروشنده</span>
              <span className="text-[10px] font-medium text-slate-500">طرف فروشنده</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 text-slate-700">
              <div className="flex items-center justify-between sm:justify-start gap-2">
                <span className="text-slate-500 shrink-0">نام شخص / شرکت:</span>
                <span className="font-semibold text-slate-900">{sellerLegalName || settings.store_name}</span>
              </div>
              {sellerEconomicCode && (
                <div className="flex items-center justify-between sm:justify-start gap-2">
                  <span className="text-slate-500 shrink-0">کد اقتصادی / شناسه ملی:</span>
                  <span className="font-semibold text-slate-900 tabular-nums" dir="ltr">
                    {sellerEconomicCode}
                  </span>
                </div>
              )}
              {sellerPhone && (
                <div className="flex items-center justify-between sm:justify-start gap-2">
                  <span className="text-slate-500 shrink-0">تلفن فروشنده:</span>
                  <span className="font-semibold text-slate-900 tabular-nums" dir="ltr">
                    {sellerPhone}
                  </span>
                </div>
              )}
              {sellerAddress && (
                <div className="sm:col-span-2 lg:col-span-3 flex items-start gap-2">
                  <span className="text-slate-500 shrink-0">نشانی فروشنده:</span>
                  <span className="text-slate-900">{sellerAddress}</span>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Buyer & Shipping Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 print-avoid-break">
          <div className="border border-slate-300 rounded-md p-4 space-y-2">
            <h3 className="text-xs font-bold text-slate-900 pb-1.5 border-b border-slate-200 flex items-center justify-between">
              <span>مشخصات خریدار و تحویل‌گیرنده</span>
              <span className="text-[10px] font-medium text-slate-500">طرف خریدار</span>
            </h3>
            <dl className="text-xs text-slate-700 space-y-1.5">
              {order.customer && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 shrink-0">نام مشتری:</dt>
                  <dd className="font-semibold text-slate-900 text-left">{order.customer.full_name}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">تحویل‌گیرنده:</dt>
                <dd className="font-medium text-slate-900 text-left">{recipientName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">تلفن تماس:</dt>
                <dd className="font-medium text-slate-900 tabular-nums text-left" dir="ltr">
                  {recipientPhone}
                </dd>
              </div>
              {order.customer?.email && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 shrink-0">ایمیل:</dt>
                  <dd className="font-medium text-slate-900 text-left truncate" dir="ltr">
                    {order.customer.email}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="border border-slate-300 rounded-md p-4 space-y-2">
            <h3 className="text-xs font-bold text-slate-900 pb-1.5 border-b border-slate-200 flex items-center justify-between">
              <span>نشانی ارسال و حمل‌ونقل</span>
              <span className="text-[10px] font-medium text-slate-500">مقصد تحویل</span>
            </h3>
            <dl className="text-xs text-slate-700 space-y-1.5">
              {addressLocation && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 shrink-0">استان / شهر:</dt>
                  <dd className="font-medium text-slate-900 text-left">{addressLocation}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">نشانی کامل:</dt>
                <dd className="text-slate-900 text-left leading-relaxed">{order.shipping_address?.address_line || '—'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">کد پستی:</dt>
                <dd className="font-medium text-slate-900 tabular-nums text-left" dir="ltr">
                  {order.shipping_address?.postal_code || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">روش ارسال:</dt>
                <dd className="font-semibold text-slate-900 text-left">{order.shipping_method_title || 'ارسال استاندارد'}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Items Table */}
        <section>
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-800 text-white">
                <th className="py-2.5 px-2.5 text-center font-semibold border-l border-slate-700 w-10">ردیف</th>
                <th className="py-2.5 px-3 text-right font-semibold border-l border-slate-700">شرح کالا و مشخصات</th>
                <th className="py-2.5 px-2.5 text-center font-semibold border-l border-slate-700 w-14">تعداد</th>
                <th className="py-2.5 px-3 text-left font-semibold border-l border-slate-700 whitespace-nowrap">مبلغ واحد</th>
                {hasTaxColumn && (
                  <th className="py-2.5 px-3 text-left font-semibold border-l border-slate-700 whitespace-nowrap">مالیات ردیف</th>
                )}
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">جمع ردیف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {order.items.map((item, idx) => {
                const attrParts = Object.entries(item.attributes || {}).map(([k, v]) => `${k}: ${v}`);
                const metaParts = [item.sku ? `SKU: ${item.sku}` : '', ...attrParts].filter(Boolean);
                return (
                  <tr key={item.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    <td className="py-2.5 px-2.5 text-center tabular-nums text-slate-600 border-l border-slate-200">
                      {formatNumber(idx + 1, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 border-l border-slate-200">
                      <p className="font-semibold text-slate-900">{item.product_name}</p>
                      {metaParts.length > 0 && (
                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{metaParts.join(' · ')}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-center tabular-nums font-semibold text-slate-900 border-l border-slate-200">
                      {formatNumber(item.qty, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 text-left tabular-nums text-slate-800 border-l border-slate-200 whitespace-nowrap">
                      {formatMoneyRial(item.unit_price_rial, currency, persianDigits)}
                    </td>
                    {hasTaxColumn && (
                      <td className="py-2.5 px-3 text-left tabular-nums text-slate-700 border-l border-slate-200 whitespace-nowrap">
                        {formatMoneyRial(item.tax_amount_rial, currency, persianDigits)}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-left tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatMoneyRial(item.line_total_rial, currency, persianDigits)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t border-slate-300 text-slate-800 font-semibold">
                <td colSpan={2} className="py-2 px-3 border-l border-slate-200 text-xs">
                  جمع اقلام {isProforma ? 'پیش‌فاکتور' : 'فاکتور'} ({formatNumber(order.items.length, persianDigits)} ردیف کالا)
                </td>
                <td className="py-2 px-2.5 text-center tabular-nums border-l border-slate-200">
                  {formatNumber(totalQty, persianDigits)}
                </td>
                <td colSpan={hasTaxColumn ? 2 : 1} className="py-2 px-3 text-left text-[11px] text-slate-500 border-l border-slate-200">
                  جمع کل پیش از تخفیف و ارسال
                </td>
                <td className="py-2 px-3 text-left tabular-nums text-slate-900 whitespace-nowrap">
                  {formatMoneyRial(order.subtotal_rial, currency, persianDigits)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        {/* Notes, Payments & Totals */}
        <section className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start print-avoid-break">
          <div className="sm:col-span-7 space-y-3">
            {isProforma && proformaMeta?.note && (
              <div className="border border-teal-200 rounded-md p-3.5 text-xs bg-teal-50/50">
                <p className="font-bold text-teal-900 mb-1">شرایط پرداخت و توضیحات پیش‌فاکتور</p>
                <p className="text-slate-800 leading-relaxed whitespace-pre-line">{proformaMeta.note}</p>
              </div>
            )}

            {order.customer_note && (
              <div className="border border-slate-300 rounded-md p-3.5 text-xs bg-slate-50/60">
                <p className="font-bold text-slate-800 mb-1">توضیحات خریدار</p>
                <p className="text-slate-700 leading-relaxed">{order.customer_note}</p>
              </div>
            )}

            {!isProforma && opts.showPayments && order.payments.length > 0 && (
              <div className="border border-slate-300 rounded-md p-3.5 text-xs space-y-2">
                <p className="font-bold text-slate-800 pb-1 border-b border-slate-200">سوابق تراکنش و پرداخت</p>
                <div className="divide-y divide-slate-200">
                  {order.payments.map((pay) => (
                    <div key={pay.id} className="py-1.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-slate-700 space-y-0.5">
                        <p>
                          <span className="font-semibold text-slate-900">
                            {PAYMENT_PROVIDER_LABELS[pay.provider] || pay.provider}
                          </span>
                          <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
                          <span>{PAYMENT_STATUS_LABELS[pay.status] || pay.status}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {pay.reference_code ? `کد پیگیری: ${pay.reference_code}` : 'بدون کد پیگیری'}
                          {' · '}
                          {formatJalaliDateTime(pay.created_at, persianDigits)}
                        </p>
                      </div>
                      <span className="tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoneyRial(pay.amount_rial, currency, persianDigits)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Persian Amount in Words */}
            <div className="border border-slate-300 rounded-md px-3.5 py-2.5 text-xs bg-slate-50">
              <span className="text-slate-500 font-medium">مبلغ به حروف: </span>
              <span className="font-bold text-slate-900">{formatMoneyInWordsRial(netPayableRial, currency)}</span>
            </div>
          </div>

          <div className="sm:col-span-5 border border-slate-300 rounded-md overflow-hidden text-xs">
            <div className="divide-y divide-slate-200">
              <div className="flex items-center justify-between px-3.5 py-2">
                <span className="text-slate-600">جمع کل اقلام</span>
                <span className="tabular-nums font-medium text-slate-900">
                  {formatMoneyRial(order.subtotal_rial, currency, persianDigits)}
                </span>
              </div>
              {order.discount_rial > 0 && (
                <div className="flex items-center justify-between px-3.5 py-2 text-emerald-800 bg-emerald-50/50">
                  <span>تخفیف {order.coupon_code ? `(کد ${order.coupon_code})` : ''}</span>
                  <span className="tabular-nums font-semibold">
                    −{formatMoneyRial(order.discount_rial, currency, persianDigits)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between px-3.5 py-2">
                <span className="text-slate-600">
                  هزینه ارسال ({order.shipping_method_title || 'پستی'})
                </span>
                <span className="tabular-nums font-medium text-slate-900">
                  {formatMoneyRial(order.shipping_rial, currency, persianDigits)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2">
                <span className="text-slate-600">
                  مالیات بر ارزش افزوده
                  {settings.prices_include_tax ? ' (مندرج)' : ''}
                </span>
                <span className="tabular-nums font-medium text-slate-900">
                  {formatMoneyRial(order.tax_rial, currency, persianDigits)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-3 bg-slate-900 text-white font-bold text-sm">
                <span>{isProforma ? 'مبلغ کل پیش‌فاکتور' : 'مبلغ قابل پرداخت'}</span>
                <span className="tabular-nums">{formatMoneyRial(order.total_rial, currency, persianDigits)}</span>
              </div>
              {!isProforma && order.refunded_rial > 0 && (
                <>
                  <div className="flex items-center justify-between px-3.5 py-2 text-red-700 bg-red-50/50">
                    <span>مبلغ بازپرداخت‌شده</span>
                    <span className="tabular-nums font-semibold">
                      −{formatMoneyRial(order.refunded_rial, currency, persianDigits)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2 font-bold text-slate-900 bg-slate-100">
                    <span>خالص دریافتی</span>
                    <span className="tabular-nums">{formatMoneyRial(netPayableRial, currency, persianDigits)}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Signatures, Digital Stamp & Footer */}
        <footer className="pt-5 border-t border-slate-300 space-y-5 print-avoid-break">
          {opts.showSignatures && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-700">
              <div className="border border-dashed border-slate-300 rounded-md p-3.5 min-h-[146px] flex flex-col justify-between">
                <p className="font-semibold text-slate-800">
                  مهر و امضای فروشنده ({sellerLegalName || settings.store_name})
                </p>
                <div className="flex items-center justify-around gap-3 pt-2">
                  {showStamp &&
                    (safeStampUrl ? (
                      <img
                        src={safeStampUrl}
                        alt="مهر دیجیتال فروشگاه"
                        className="w-[104px] h-[104px] object-contain mix-blend-multiply"
                      />
                    ) : (
                      <GeneratedDigitalStamp
                        storeName={sellerLegalName || settings.store_name}
                        economicCode={sellerEconomicCode}
                        issuedDateLabel={issuedDateShort}
                      />
                    ))}
                  {showSignature &&
                    (safeSignatureUrl ? (
                      <div className="flex flex-col items-center gap-1">
                        <img
                          src={safeSignatureUrl}
                          alt="امضای دیجیتال فروشگاه"
                          className="max-w-[140px] max-h-[72px] object-contain mix-blend-multiply"
                        />
                        <span className="text-[10px] font-semibold text-slate-700">{signerName}</span>
                      </div>
                    ) : (
                      <GeneratedDigitalSignature signerName={signerName} issuedDateLabel={issuedDateShort} />
                    ))}
                  {!showStamp && !showSignature && <div className="h-12 w-full border-b border-slate-200" />}
                </div>
              </div>
              <div className="border border-dashed border-slate-300 rounded-md p-3.5 min-h-[146px] flex flex-col justify-between">
                <p className="font-semibold text-slate-800">
                  {isProforma
                    ? `تایید و امضای خریدار (${recipientName})`
                    : `امضا و تایید تحویل‌گیرنده (${recipientName})`}
                </p>
                <div className="border-b border-slate-200 pt-10" />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
            <span>
              {isProforma
                ? `این پیش‌فاکتور تا تاریخ ${
                    proformaMeta?.valid_until_iso
                      ? formatJalaliDateTime(proformaMeta.valid_until_iso, persianDigits).split(' ')[0]
                      : '—'
                  } دارای اعتبار است — ${sellerLegalName || settings.store_name}`
                : `از خرید و اعتماد شما سپاسگزاریم — ${settings.store_name}`}
            </span>
            <span className="tabular-nums">
              {isProforma ? `شماره پیش‌فاکتور: ${docNumber}` : `کد سفارش: ${order.order_number}`} · صدور:{' '}
              {formatJalaliDateTime(issuedAt, persianDigits)}
            </span>
          </div>
        </footer>
      </div>
    </article>
  );
}
