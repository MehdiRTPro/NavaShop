import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  PenLine,
  Printer,
  Send,
  Stamp,
} from 'lucide-react';
import type { PublicStoreSettings } from '../../app/auth-context';
import { Button, Field, Input, Modal, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';
import { formatMoneyRial, formatNumber } from '../../lib/money';
import { OrderInvoiceSheet, type ProformaSheetMeta } from './OrderInvoiceSheet';
import type { OrderDetail } from './types';

export interface BulkProformaSendResult {
  issued_count: number;
  failed_count: number;
  smtp_configured: boolean;
  delivery_mode: string;
  issued: Array<{
    proforma_number: string;
    order_id: string;
    order_number: string;
    recipient_email: string;
  }>;
  failed: Array<{
    order_id: string;
    order_number: string | null;
    reason: string;
  }>;
}

export interface BulkProformaModalProps {
  open: boolean;
  onClose: () => void;
  orders: OrderDetail[];
  settings: PublicStoreSettings;
  canUpdate: boolean;
  onPrintBulk: (
    orders: OrderDetail[],
    buildMeta: (order: OrderDetail) => ProformaSheetMeta,
    issuedAtIso: string,
  ) => void;
  onSent?: (result: BulkProformaSendResult) => void;
}

const DEFAULT_NOTE =
  'این پیش‌فاکتور جهت بررسی و پرداخت صادر شده است. قیمت‌های مندرج تا پایان مهلت اعتبار محفوظ خواهد بود.';

export function BulkProformaModal({
  open,
  onClose,
  orders,
  settings,
  canUpdate,
  onPrintBulk,
  onSent,
}: BulkProformaModalProps) {
  const { notify } = useToast();
  const [validityDays, setValidityDays] = useState(7);
  const [includeStamp, setIncludeStamp] = useState(true);
  const [includeSignature, setIncludeSignature] = useState(true);
  const [note, setNote] = useState(DEFAULT_NOTE);
  const [signerName, setSignerName] = useState(settings.proforma_signer_name || '');
  const [previewIdx, setPreviewIdx] = useState(0);
  const [issuedAtIso, setIssuedAtIso] = useState(() => new Date().toISOString());
  const [lastResult, setLastResult] = useState<BulkProformaSendResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setValidityDays(7);
    setIncludeStamp(true);
    setIncludeSignature(true);
    setNote(DEFAULT_NOTE);
    setSignerName(settings.proforma_signer_name || '');
    setPreviewIdx(0);
    setIssuedAtIso(new Date().toISOString());
    setLastResult(null);
  }, [open, settings.proforma_signer_name]);

  const validUntilIso = useMemo(() => {
    const days = Number.isInteger(validityDays) && validityDays >= 1 && validityDays <= 90 ? validityDays : 7;
    return new Date(new Date(issuedAtIso).getTime() + days * 86400 * 1000).toISOString();
  }, [issuedAtIso, validityDays]);

  const buildMetaForOrder = (order: OrderDetail): ProformaSheetMeta => ({
    proforma_number: `PF-${order.order_number}`,
    valid_until_iso: validUntilIso,
    validity_days: validityDays,
    note: note.trim(),
    include_stamp: includeStamp,
    include_signature: includeSignature,
    stamp_url: settings.store_stamp_url || '',
    signature_url: settings.store_signature_url || '',
    signer_name: signerName.trim(),
    seller_legal_name: settings.store_legal_name || '',
    seller_economic_code: settings.store_economic_code || '',
    seller_phone: settings.store_phone || '',
    seller_address: settings.store_address || '',
  });

  const totalSumRial = useMemo(
    () => orders.reduce((acc, o) => acc + (o.total_rial || 0), 0),
    [orders],
  );

  const missingEmailCount = useMemo(
    () =>
      orders.filter((o) => {
        const email = String(o.customer?.email || '').trim();
        return !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      }).length,
    [orders],
  );

  const sendBulkMut = useMutation({
    mutationFn: () =>
      apiFetch<{ data: BulkProformaSendResult }>('/api/v1/admin/orders/proforma/bulk-send', {
        method: 'POST',
        body: JSON.stringify({
          order_ids: orders.map((o) => o.id),
          validity_days: validityDays,
          include_stamp: includeStamp,
          include_signature: includeSignature,
          note: note.trim(),
        }),
      }),
    onSuccess: (res) => {
      const result = res.data;
      setLastResult(result);
      onSent?.(result);
      if (result.failed_count === 0) {
        notify(
          result.smtp_configured
            ? `${formatNumber(result.issued_count, settings.persian_digits)} پیش‌فاکتور صادر و در صف ارسال ایمیل قرار گرفت.`
            : `${formatNumber(result.issued_count, settings.persian_digits)} پیش‌فاکتور با موفقیت صادر و در تاریخچه سفارش‌ها ثبت شد.`,
          'success',
        );
      } else {
        notify(
          `${formatNumber(result.issued_count, settings.persian_digits)} پیش‌فاکتور صادر شد و ${formatNumber(result.failed_count, settings.persian_digits)} مورد ناموفق بود.`,
          result.issued_count > 0 ? 'info' : 'error',
        );
      }
    },
    onError: (err) =>
      notify(err instanceof Error ? err.message : 'خطا در صدور دسته‌جمعی پیش‌فاکتورها', 'error'),
  });

  const safeIdx = Math.min(previewIdx, Math.max(0, orders.length - 1));
  const activePreviewOrder = orders[safeIdx];

  return (
    <Modal
      open={open}
      title={`چاپ و ارسال دسته‌جمعی پیش‌فاکتور (${formatNumber(orders.length, settings.persian_digits)} سفارش)`}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Selected Orders Summary Bar */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              <span>
                تعداد سفارش‌های انتخابی:{' '}
                <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatNumber(orders.length, settings.persian_digits)}
                </strong>
              </span>
              <span>
                مجموع مبالغ:{' '}
                <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoneyRial(totalSumRial, settings.currency_display, settings.persian_digits)}
                </strong>
              </span>
            </div>
            {missingEmailCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {formatNumber(missingEmailCount, settings.persian_digits)} سفارش فاقد ایمیل معتبر است
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
            {orders.map((ord, idx) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => setPreviewIdx(idx)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border tabular-nums transition-colors cursor-pointer ${
                  idx === safeIdx
                    ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-500'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-500'
                }`}
              >
                {ord.order_number}
              </button>
            ))}
          </div>
        </div>

        {/* Shared Bulk Settings */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="md:col-span-7 space-y-3">
            <Field label="مدت اعتبار مشترک (روز)">
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                  {[3, 7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setValidityDays(d)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                        validityDays === d
                          ? 'bg-teal-700 text-white shadow-xs dark:bg-teal-600'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700'
                      }`}
                    >
                      {d} روز
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center gap-2 shrink-0">
                  <span className="text-xs text-slate-500 dark:text-slate-400">دلخواه:</span>
                  <div className="w-20">
                    <Input
                      type="number"
                      min={1}
                      max={90}
                      dir="ltr"
                      aria-label="مدت اعتبار دلخواه دسته‌جمعی به روز"
                      className="text-center tabular-nums"
                      value={validityDays}
                      onChange={(e) =>
                        setValidityDays(Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 7))))
                      }
                    />
                  </div>
                  <span className="text-xs text-slate-600 dark:text-slate-300">روز</span>
                </div>
              </div>
            </Field>

            <Field label="نام / سمت امضاکننده">
              <Input
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder={`مدیریت فروش ${settings.store_name}`}
              />
            </Field>

            <Field label="توضیحات و شرایط مشترک پیش‌فاکتورها">
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>

          <div className="md:col-span-5 flex flex-col justify-between gap-3 md:border-r md:border-slate-200 md:dark:border-slate-800 md:pr-4">
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeStamp}
                  onChange={(e) => setIncludeStamp(e.target.checked)}
                  className="accent-teal-700 dark:accent-teal-400 mt-0.5"
                />
                <div className="text-xs space-y-0.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Stamp className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    درج مهر دیجیتال فروشگاه
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    مهر رسمی روی تمام پیش‌فاکتورهای انتخاب‌شده درج می‌شود.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => setIncludeSignature(e.target.checked)}
                  className="accent-teal-700 dark:accent-teal-400 mt-0.5"
                />
                <div className="text-xs space-y-0.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <PenLine className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    درج امضای دیجیتال
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    امضای دیجیتال با نام امضاکننده و تاریخ صدور اعمال می‌گردد.
                  </p>
                </div>
              </label>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              در چاپ دسته‌جمعی، هر پیش‌فاکتور در یک صفحه A4 مجزا با شکست صفحه استاندارد آماده می‌شود.
            </p>
          </div>
        </div>

        {/* Result Banner after Bulk Send */}
        {lastResult && (
          <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/40 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              نتیجه صدور دسته‌جمعی: {formatNumber(lastResult.issued_count, settings.persian_digits)} صادرشده
              {lastResult.failed_count > 0
                ? ` · ${formatNumber(lastResult.failed_count, settings.persian_digits)} ناموفق`
                : ''}
            </div>
            {lastResult.failed.length > 0 && (
              <ul className="list-disc list-inside text-amber-800 dark:text-amber-200 space-y-0.5">
                {lastResult.failed.map((f) => (
                  <li key={f.order_id}>
                    {f.order_number || f.order_id}: {f.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={orders.length === 0}
              onClick={() => onPrintBulk(orders, buildMetaForOrder, issuedAtIso)}
            >
              <Printer className="w-4 h-4" />
              چاپ دسته‌جمعی پیش‌فاکتورها
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              بستن
            </Button>
            {canUpdate && (
              <Button
                size="sm"
                loading={sendBulkMut.isPending}
                disabled={orders.length === 0}
                onClick={() => sendBulkMut.mutate()}
              >
                <Send className="w-4 h-4" />
                صدور و ارسال دسته‌جمعی
              </Button>
            )}
          </div>
        </div>

        {/* Live Single-Sheet Preview Switcher */}
        {activePreviewOrder && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium tabular-nums">
                پیش‌نمایش {formatNumber(safeIdx + 1, settings.persian_digits)} از{' '}
                {formatNumber(orders.length, settings.persian_digits)} — سفارش{' '}
                {activePreviewOrder.order_number}
              </span>
              {orders.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="پیش‌فاکتور قبلی"
                    disabled={safeIdx === 0}
                    onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="پیش‌فاکتور بعدی"
                    disabled={safeIdx === orders.length - 1}
                    onClick={() => setPreviewIdx((i) => Math.min(orders.length - 1, i + 1))}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
              <div className="max-w-[794px] mx-auto bg-white">
                <OrderInvoiceSheet
                  order={activePreviewOrder}
                  settings={settings}
                  printedAtIso={issuedAtIso}
                  documentType="proforma"
                  proformaMeta={buildMetaForOrder(activePreviewOrder)}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
