import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, CheckCircle2, FileDown, FileText, Gift, Printer, RotateCcw, Stamp, Trash2, Undo2, X, XCircle } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { displayAmountToRial, formatMoneyRial, formatNumber, rialToDisplayAmount } from '../../lib/money';
import { exportElementToPdf } from '../../lib/pdf';
import { PageLoadingState } from '../../components/ui/loading';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  StatusText,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { GiftCardModal } from './GiftCardModal';
import { GiftCardSheet, type GiftCardSheetData } from './GiftCardSheet';
import {
  DEFAULT_INVOICE_PRINT_OPTIONS,
  OrderInvoiceSheet,
  type InvoicePrintOptions,
  type ProformaSheetMeta,
} from './OrderInvoiceSheet';
import { ProformaInvoiceModal } from './ProformaInvoiceModal';
import { ReturnRequestModal } from './ReturnRequestModal';
import { OrderStatusTimeline } from './OrderStatusTimeline';
import {
  GIFT_CARD_THEME_META,
  ORDER_STATUS_META,
  RETURN_REFUND_METHOD_LABELS,
  RETURN_RESOLUTION_LABELS,
  RETURN_STATUS_META,
  type OrderDetail,
  type OrderGiftCardRecord,
  type OrderReturnRecord,
  type OrderReturnRefundMethod,
  type OrderStatus,
} from './types';

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['processing', 'on_hold', 'cancelled', 'failed'],
  on_hold: ['processing', 'cancelled', 'failed'],
  processing: ['completed', 'on_hold', 'cancelled', 'refunded'],
  completed: ['refunded'],
  failed: ['pending_payment', 'cancelled'],
  cancelled: [],
  refunded: [],
};

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, hasPermission, refreshSession } = useAuth();
  const { notify } = useToast();

  const canUpdate = hasPermission('orders.update');
  const canPay = hasPermission('payments.manage');
  const canRefund = hasPermission('orders.refund');
  const canManageSettings = hasPermission('settings.update');
  const currency = settings.currency_display;
  const currencyLabel = currency === 'toman' ? 'تومان' : 'ریال';

  const [nextStatus, setNextStatus] = useState<string>('');
  const [statusNote, setStatusNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [refCode, setRefCode] = useState('');
  const [payNote, setPayNote] = useState('');
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundAmountDisplay, setRefundAmountDisplay] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [rejectReturnTarget, setRejectReturnTarget] = useState<OrderReturnRecord | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [refundReturnTarget, setRefundReturnTarget] = useState<OrderReturnRecord | null>(null);
  const [retRefundAmountDisplay, setRetRefundAmountDisplay] = useState('');
  const [retRefundMethod, setRetRefundMethod] = useState<OrderReturnRefundMethod>('bank_transfer');
  const [retRefundReference, setRetRefundReference] = useState('');
  const [retRefundRestock, setRetRefundRestock] = useState(true);
  const [retRefundNote, setRetRefundNote] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [proformaOpen, setProformaOpen] = useState(false);
  const [giftCardOpen, setGiftCardOpen] = useState(false);
  const [activeGiftCardSheet, setActiveGiftCardSheet] = useState<GiftCardSheetData | null>(null);
  const [deleteGiftCardTarget, setDeleteGiftCardTarget] = useState<OrderGiftCardRecord | null>(null);
  const [printTarget, setPrintTarget] = useState<'invoice' | 'proforma' | 'gift_card'>('invoice');
  const [activeProformaMeta, setActiveProformaMeta] = useState<ProformaSheetMeta | null>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [printOptions, setPrintOptions] = useState<InvoicePrintOptions>(DEFAULT_INVOICE_PRINT_OPTIONS);

  const pdfCaptureRef = useRef<HTMLDivElement>(null);
  const giftPdfCaptureRef = useRef<HTMLDivElement>(null);

  const query = useQuery({
    queryKey: ['admin-order', id],
    queryFn: () => apiFetch<{ data: OrderDetail }>(`/api/v1/admin/orders/${id}`),
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (query.data?.data) {
      setInternalNote(query.data.data.internal_note || '');
    }
  }, [query.data]);

  const statusMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, note: statusNote }),
      }),
    onSuccess: () => {
      setNextStatus('');
      setStatusNote('');
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      qc.invalidateQueries({ queryKey: ['admin-orders'] });
      notify('وضعیت سفارش تغییر یافت.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در تغییر وضعیت سفارش', 'error'),
  });

  const noteMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/orders/${id}/note`, {
        method: 'PATCH',
        body: JSON.stringify({ internal_note: internalNote }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      notify('یادداشت داخلی ذخیره شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ذخیره یادداشت', 'error'),
  });

  const manualPaidMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/orders/${id}/payments/manual`, {
        method: 'POST',
        body: JSON.stringify({ reference_code: refCode, note: payNote }),
      }),
    onSuccess: () => {
      setPayModalOpen(false);
      setRefCode('');
      setPayNote('');
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      qc.invalidateQueries({ queryKey: ['admin-orders'] });
      notify('پرداخت دستی تایید و سفارش به حالت در حال پردازش منتقل شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ثبت پرداخت دستی', 'error'),
  });

  const refundMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/orders/${id}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          amount_rial: displayAmountToRial(refundAmountDisplay, currency),
          reason: refundReason,
        }),
      }),
    onSuccess: () => {
      setRefundModalOpen(false);
      setRefundAmountDisplay('');
      setRefundReason('');
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      qc.invalidateQueries({ queryKey: ['admin-orders'] });
      notify('بازپرداخت دستی با موفقیت ثبت شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ثبت بازپرداخت', 'error'),
  });

  const updateReturnMut = useMutation({
    mutationFn: (payload: {
      returnId: string;
      status: 'approved' | 'rejected' | 'refunded';
      staff_note?: string;
      refund_amount_rial?: number;
      refund_method?: OrderReturnRefundMethod;
      refund_reference?: string;
      restock_items?: boolean;
    }) =>
      apiFetch(`/api/v1/admin/orders/${id}/returns/${payload.returnId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: payload.status,
          staff_note: payload.staff_note,
          refund_amount_rial: payload.refund_amount_rial,
          refund_method: payload.refund_method,
          refund_reference: payload.refund_reference,
          restock_items: payload.restock_items,
        }),
      }),
    onSuccess: (_data, vars) => {
      setRejectReturnTarget(null);
      setRejectNote('');
      setRefundReturnTarget(null);
      setRetRefundReference('');
      setRetRefundNote('');
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      qc.invalidateQueries({ queryKey: ['admin-orders'] });
      if (vars.status === 'approved') {
        notify('درخواست مرجوعی تایید شد.', 'success');
      } else if (vars.status === 'rejected') {
        notify('درخواست مرجوعی رد شد.', 'success');
      } else {
        notify('مرجوعی تکمیل و استرداد وجه با موفقیت ثبت شد.', 'success');
      }
    },
    onError: (err) =>
      notify(err instanceof Error ? err.message : 'خطا در به‌روزرسانی درخواست مرجوعی', 'error'),
  });

  const deleteGiftCardMut = useMutation({
    mutationFn: (cardId: string) =>
      apiFetch(`/api/v1/admin/orders/${id}/gift-cards/${cardId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteGiftCardTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      notify('کارت هدیه حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف کارت هدیه', 'error'),
  });

  const handlePrint = () => {
    if (printTarget === 'invoice') {
      window.print();
      return;
    }
    setPrintTarget('invoice');
    requestAnimationFrame(() => window.print());
  };

  const handlePrintProforma = (meta: ProformaSheetMeta) => {
    setActiveProformaMeta(meta);
    setPrintTarget('proforma');
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const handlePrintGiftCard = (data: GiftCardSheetData) => {
    setActiveGiftCardSheet(data);
    setPrintTarget('gift_card');
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const toGiftCardSheetData = (card: OrderGiftCardRecord, ord: OrderDetail): GiftCardSheetData => ({
    card_code: card.card_code,
    order_number: ord.order_number,
    store_name: settings.store_legal_name || settings.store_name,
    recipient_name: card.recipient_name,
    sender_name: card.sender_name,
    message: card.message,
    theme: card.theme,
    amount_rial: card.amount_rial,
    show_amount: card.show_amount === 1,
    show_order_number: card.show_order_number === 1,
    issued_at_iso: card.created_at,
    currency,
    persian_digits: settings.persian_digits,
  });

  const handleDownloadSavedGiftCardPdf = async (card: OrderGiftCardRecord, ord: OrderDetail) => {
    if (pdfExporting) return;
    setActiveGiftCardSheet(toGiftCardSheetData(card, ord));
    setPdfExporting(true);
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!giftPdfCaptureRef.current) throw new Error('بوم چاپ کارت هدیه در دسترس نیست.');
      await exportElementToPdf(giftPdfCaptureRef.current, `gift-card-${card.card_code}.pdf`);
      notify(`فایل PDF کارت هدیه ${card.card_code} دانلود شد.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تولید فایل PDF کارت هدیه', 'error');
    } finally {
      setPdfExporting(false);
    }
  };

  const handleExportPdf = async (orderNumber: string) => {
    if (!pdfCaptureRef.current || pdfExporting) return;
    setPdfExporting(true);
    try {
      await exportElementToPdf(pdfCaptureRef.current, `invoice-${orderNumber}.pdf`);
      notify('فایل PDF فاکتور سفارش آماده و دانلود شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تولید فایل PDF فاکتور', 'error');
    } finally {
      setPdfExporting(false);
    }
  };

  if (query.isLoading) {
    return (
      <PageLoadingState
        variant="detail"
        title="در حال دریافت جزئیات سفارش..."
        subtitle="اقلام سفارش، نشانی ارسال و سوابق تراکنش در حال بارگذاری است"
      />
    );
  }

  if (query.isError || !query.data?.data) {
    return <ErrorBanner message={(query.error as Error)?.message || 'سفارش یافت نشد'} onRetry={() => query.refetch()} />;
  }

  const order = query.data.data;
  const stMeta = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'neutral' as const };
  const allowedNext = ALLOWED_TRANSITIONS[order.status] || [];
  const remainingRefundableRial = Math.max(0, order.total_rial - order.refunded_rial);
  const cancelledEvent =
    order.status === 'cancelled'
      ? [...order.events]
          .reverse()
          .find((ev) => ev.to_status === 'cancelled' || ev.event_type === 'order_cancelled')
      : null;

  return (
    <div className="space-y-6">
      {/* Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/orders')}>
            <ArrowRight className="w-4 h-4" />
            بازگشت
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">سفارش {order.order_number}</h1>
              <StatusText tone={stMeta.tone} label={stMeta.label} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              ثبت‌شده در {formatJalaliDateTime(order.created_at, settings.persian_digits)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>
            <FileText className="w-4 h-4" />
            پیش‌نمایش چاپ
          </Button>
          <Button variant="secondary" size="sm" onClick={handlePrint}>
            <Printer className="w-4 h-4" />
            چاپ فاکتور
          </Button>
          <Button variant="secondary" size="sm" loading={pdfExporting} onClick={() => handleExportPdf(order.order_number)}>
            <FileDown className="w-4 h-4" />
            خروجی PDF
          </Button>
          {canUpdate && (
            <Button variant="secondary" size="sm" onClick={() => setProformaOpen(true)}>
              <Stamp className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              صدور و ارسال پیش‌فاکتور
            </Button>
          )}
          {canUpdate && (
            <Button variant="secondary" size="sm" onClick={() => setGiftCardOpen(true)}>
              <Gift className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              کارت هدیه و یادداشت
            </Button>
          )}
          {canUpdate && (order.status === 'processing' || order.status === 'completed') && (
            <Button variant="secondary" size="sm" onClick={() => setReturnModalOpen(true)}>
              <Undo2 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              درخواست مرجوعی و استرداد
            </Button>
          )}
          {canPay && (order.status === 'pending_payment' || order.status === 'on_hold') && (
            <Button size="sm" onClick={() => setPayModalOpen(true)}>
              <CheckCircle2 className="w-4 h-4" />
              تایید پرداخت دستی
            </Button>
          )}
          {canRefund && (order.status === 'processing' || order.status === 'completed') && remainingRefundableRial > 0 && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setRefundAmountDisplay(String(rialToDisplayAmount(remainingRefundableRial, currency)));
                setRefundModalOpen(true);
              }}
            >
              <RotateCcw className="w-4 h-4" />
              ثبت بازپرداخت
            </Button>
          )}
        </div>
      </div>

      {/* Prominent Cancelled Order Alert Banner */}
      {order.status === 'cancelled' && (
        <div
          role="alert"
          className="no-print relative overflow-hidden rounded-xl border-2 border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-5 py-4 shadow-sm"
        >
          <span aria-hidden="true" className="absolute inset-y-0 right-0 w-1.5 bg-red-600 dark:bg-red-500" />
          <div className="flex flex-wrap items-start gap-3.5 pr-2">
            <div className="w-10 h-10 rounded-full bg-red-600 dark:bg-red-500 text-white flex items-center justify-center shrink-0">
              <XCircle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              <h2 className="text-base sm:text-lg font-bold text-red-900 dark:text-red-100">
                این سفارش لغو شده است
              </h2>
              <p className="text-sm text-red-800 dark:text-red-200 leading-relaxed">
                این سفارش در وضعیت لغوشده قرار دارد و فرآیند پردازش، ارسال یا تغییر وضعیت آن متوقف شده است.
                {cancelledEvent?.created_at && (
                  <span className="font-medium tabular-nums">
                    {' '}
                    تاریخ لغو: {formatJalaliDateTime(cancelledEvent.created_at, settings.persian_digits)}
                  </span>
                )}
              </p>
              {cancelledEvent?.note && (
                <p className="text-xs sm:text-sm text-red-900/90 dark:text-red-100/90 bg-white/70 dark:bg-red-950/60 border border-red-200 dark:border-red-800/80 rounded-lg px-3 py-2 mt-2">
                  <span className="font-semibold">علت / توضیح لغو: </span>
                  {cancelledEvent.note}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated A4 Print-Only View (Invoice, Official Proforma, or Gift Card) */}
      <div className="hidden print:block print-only">
        {printTarget === 'gift_card' && activeGiftCardSheet ? (
          <GiftCardSheet data={activeGiftCardSheet} />
        ) : printTarget === 'proforma' && activeProformaMeta ? (
          <OrderInvoiceSheet
            order={order}
            settings={settings}
            options={printOptions}
            documentType="proforma"
            proformaMeta={activeProformaMeta}
          />
        ) : (
          <OrderInvoiceSheet order={order} settings={settings} options={printOptions} />
        )}
      </div>

      {/* Hidden Off-Screen Gift Card PDF Capture */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{ position: 'fixed', left: '-99999px', top: 0, opacity: 0, pointerEvents: 'none' }}
      >
        <div ref={giftPdfCaptureRef} style={{ width: '740px', backgroundColor: '#ffffff' }}>
          {activeGiftCardSheet && <GiftCardSheet data={activeGiftCardSheet} />}
        </div>
      </div>

      {/* Hidden Off-Screen A4 Capture Container for High-DPI PDF Generation */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{ position: 'fixed', left: '-99999px', top: 0, opacity: 0, pointerEvents: 'none' }}
      >
        <div ref={pdfCaptureRef} style={{ width: '794px', backgroundColor: '#ffffff', padding: '8px' }}>
          <OrderInvoiceSheet order={order} settings={settings} options={printOptions} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start no-print">
        {/* Main Column: Items + Summary + Timeline */}
        <div className="lg:col-span-2 space-y-6">
          <Surface className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">اقلام سفارش</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-3 px-4 font-medium">شرح کالا</th>
                    <th className="py-3 px-4 font-medium">تعداد</th>
                    <th className="py-3 px-4 font-medium">قیمت واحد</th>
                    <th className="py-3 px-4 font-medium">جمع ردیف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {order.items.map((it) => {
                    const attrStr = Object.entries(it.attributes || {})
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ');
                    return (
                      <tr key={it.id}>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{it.product_name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {it.sku ? `SKU: ${it.sku}` : ''}
                            {attrStr ? ` · ${attrStr}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200">{formatNumber(it.qty, settings.persian_digits)}</td>
                        <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200">
                          {formatMoneyRial(it.unit_price_rial, currency, settings.persian_digits)}
                        </td>
                        <td className="py-3 px-4 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoneyRial(it.line_total_rial, currency, settings.persian_digits)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">جمع کل اقلام</span>
                <span className="tabular-nums text-slate-900 dark:text-slate-100">{formatMoneyRial(order.subtotal_rial, currency, settings.persian_digits)}</span>
              </div>
              {order.discount_rial > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>تخفیف {order.coupon_code ? `(${order.coupon_code})` : ''}</span>
                  <span className="tabular-nums">-{formatMoneyRial(order.discount_rial, currency, settings.persian_digits)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">هزینه ارسال ({order.shipping_method_title || 'پستی'})</span>
                <span className="tabular-nums text-slate-900 dark:text-slate-100">{formatMoneyRial(order.shipping_rial, currency, settings.persian_digits)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">مالیات بر ارزش افزوده</span>
                <span className="tabular-nums text-slate-900 dark:text-slate-100">{formatMoneyRial(order.tax_rial, currency, settings.persian_digits)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-base font-bold text-slate-900 dark:text-slate-50">
                <span>مبلغ قابل پرداخت</span>
                <span className="tabular-nums">{formatMoneyRial(order.total_rial, currency, settings.persian_digits)}</span>
              </div>
              {order.refunded_rial > 0 && (
                <div className="flex justify-between text-red-700 dark:text-red-400 text-xs pt-1">
                  <span>مبلغ بازپرداخت‌شده</span>
                  <span className="tabular-nums">{formatMoneyRial(order.refunded_rial, currency, settings.persian_digits)}</span>
                </div>
              )}
            </div>
          </Surface>

          {/* Saved Gift Cards & Custom Customer Notes */}
          {(order.gift_cards || []).length > 0 && (
            <Surface className="overflow-hidden no-print">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gift className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    کارت‌های هدیه و یادداشت‌های مشتری
                  </h2>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatNumber((order.gift_cards || []).length, settings.persian_digits)} کارت
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(order.gift_cards || []).map((card) => {
                  const tMeta = GIFT_CARD_THEME_META[card.theme] || GIFT_CARD_THEME_META.emerald;
                  return (
                    <div key={card.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full border ${tMeta.swatchClass}`} />
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {card.card_code}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tMeta.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          گیرنده: <strong className="text-slate-900 dark:text-slate-100">{card.recipient_name}</strong>
                          {card.sender_name ? (
                            <>
                              {' '}
                              · فرستنده: <strong className="text-slate-900 dark:text-slate-100">{card.sender_name}</strong>
                            </>
                          ) : null}
                          {card.show_amount === 1 && card.amount_rial !== null ? (
                            <>
                              {' '}
                              · مبلغ:{' '}
                              <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                                {formatMoneyRial(card.amount_rial, currency, settings.persian_digits)}
                              </strong>
                            </>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-2">
                          «{card.message}»
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {formatJalaliDateTime(card.created_at, settings.persian_digits)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handlePrintGiftCard(toGiftCardSheetData(card, order))}
                        >
                          <Printer className="w-3.5 h-3.5" />
                          چاپ
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={pdfExporting}
                          onClick={() => void handleDownloadSavedGiftCardPdf(card, order)}
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          PDF
                        </Button>
                        {canUpdate && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`حذف کارت هدیه ${card.card_code}`}
                            onClick={() => setDeleteGiftCardTarget(card)}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Surface>
          )}

          {/* Product Returns & Refunds Card */}
          {(order.returns || []).length > 0 && (
            <Surface className="overflow-hidden no-print">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Undo2 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    درخواست‌های مرجوعی و استرداد
                  </h2>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatNumber((order.returns || []).length, settings.persian_digits)} درخواست
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(order.returns || []).map((ret) => {
                  const rMeta = RETURN_STATUS_META[ret.status] || { label: ret.status, tone: 'neutral' as const };
                  const canApprove = canUpdate && ret.status === 'requested';
                  const canReject = canUpdate && (ret.status === 'requested' || ret.status === 'approved');
                  const canCompleteRefund =
                    canRefund &&
                    (ret.status === 'requested' || ret.status === 'approved') &&
                    (order.status === 'processing' || order.status === 'completed') &&
                    remainingRefundableRial > 0;

                  return (
                    <div key={ret.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {ret.return_number}
                            </span>
                            <StatusText tone={rMeta.tone} label={rMeta.label} />
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            ثبت در {formatJalaliDateTime(ret.created_at, settings.persian_digits)}
                            {ret.refunded_at
                              ? ` · استرداد در ${formatJalaliDateTime(ret.refunded_at, settings.persian_digits)}`
                              : ''}
                          </p>
                        </div>

                        <div className="text-left">
                          <p className="text-xs text-slate-500 dark:text-slate-400">مبلغ استرداد</p>
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatMoneyRial(ret.refund_amount_rial, currency, settings.persian_digits)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <span>
                          تسویه: <strong className="text-slate-800 dark:text-slate-100">{RETURN_RESOLUTION_LABELS[ret.resolution] || ret.resolution}</strong>
                        </span>
                        <span>
                          روش استرداد: <strong className="text-slate-800 dark:text-slate-100">{RETURN_REFUND_METHOD_LABELS[ret.refund_method] || ret.refund_method}</strong>
                        </span>
                        <span>
                          موجودی انبار:{' '}
                          <strong className="text-slate-800 dark:text-slate-100">
                            {ret.restock_items === 1 ? 'بازگشت به انبار' : 'بدون بازگشت به انبار'}
                          </strong>
                        </span>
                        {ret.refund_reference && (
                          <span className="tabular-nums">
                            کد پیگیری: <strong className="text-slate-800 dark:text-slate-100">{ret.refund_reference}</strong>
                          </span>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 divide-y divide-slate-200/70 dark:divide-slate-800">
                        {ret.items.map((it) => (
                          <div key={it.id} className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-slate-800 dark:text-slate-100 font-medium">
                              {it.product_name}
                              {it.sku ? <span className="text-slate-400 font-normal ms-1.5">({it.sku})</span> : null}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                              {formatNumber(it.qty, settings.persian_digits)} عدد ·{' '}
                              {formatMoneyRial(it.line_refund_rial, currency, settings.persian_digits)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        <span className="font-semibold">دلیل:</span> {ret.reason}
                      </p>

                      {ret.staff_note && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                          <span className="font-semibold">یادداشت پشتیبانی:</span> {ret.staff_note}
                        </p>
                      )}

                      {(canApprove || canReject || canCompleteRefund) && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          {canApprove && (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={updateReturnMut.isPending}
                              onClick={() => updateReturnMut.mutate({ returnId: ret.id, status: 'approved' })}
                            >
                              <Check className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                              تایید مرجوعی
                            </Button>
                          )}
                          {canReject && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setRejectReturnTarget(ret);
                                setRejectNote(ret.staff_note || '');
                              }}
                            >
                              <X className="w-4 h-4 text-red-600 dark:text-red-400" />
                              رد درخواست
                            </Button>
                          )}
                          {canCompleteRefund && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setRefundReturnTarget(ret);
                                const suggested = Math.min(ret.refund_amount_rial || remainingRefundableRial, remainingRefundableRial);
                                setRetRefundAmountDisplay(String(rialToDisplayAmount(suggested, currency)));
                                setRetRefundMethod(ret.refund_method);
                                setRetRefundReference(ret.refund_reference || '');
                                setRetRefundRestock(ret.restock_items === 1);
                                setRetRefundNote(ret.staff_note || '');
                              }}
                            >
                              <RotateCcw className="w-4 h-4" />
                              تکمیل و استرداد وجه
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Surface>
          )}

          {/* Visual Status & Events Timeline */}
          <OrderStatusTimeline order={order} persianDigits={settings.persian_digits} />
        </div>

        {/* Side Column */}
        <div className="space-y-6">
          <Surface className="p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">مشتری و نشانی ارسال</h2>
            {order.customer && (
              <div className="text-sm space-y-1 pb-3 border-b border-slate-100 dark:border-slate-800">
                <Link to={`/customers/${order.customer.id}`} className="font-semibold text-teal-700 dark:text-teal-400 hover:underline block">
                  {order.customer.full_name}
                </Link>
                <p className="text-xs text-slate-500 dark:text-slate-400">{order.customer.email}</p>
                {order.customer.phone && <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{order.customer.phone}</p>}
              </div>
            )}
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 leading-relaxed">
              <p className="font-medium text-slate-900 dark:text-slate-100">{order.shipping_address.recipient_name}</p>
              <p>
                {order.shipping_address.province}، {order.shipping_address.city}
              </p>
              <p>{order.shipping_address.address_line}</p>
              <p className="tabular-nums">کد پستی: {order.shipping_address.postal_code}</p>
              <p className="tabular-nums">تلفن گیرنده: {order.shipping_address.phone}</p>
            </div>
            {order.customer_note && (
              <div className="mt-3 p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                <span className="font-semibold block mb-1">توضیح مشتری:</span>
                {order.customer_note}
              </div>
            )}
          </Surface>

          {canUpdate && allowedNext.length > 0 && (
            <Surface className="p-5 space-y-3 no-print">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تغییر وضعیت سفارش</h2>
              <Field label="وضعیت جدید">
                <Select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                  <option value="">انتخاب وضعیت...</option>
                  {allowedNext.map((st) => (
                    <option key={st} value={st}>
                      {ORDER_STATUS_META[st].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="یادداشت تغییر وضعیت">
                <Input value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder="مثلاً: بسته تحویل پست شد" />
              </Field>
              <Button className="w-full" disabled={!nextStatus} loading={statusMut.isPending} onClick={() => statusMut.mutate()}>
                اعمال وضعیت جدید
              </Button>
            </Surface>
          )}

          {canUpdate && (
            <Surface className="p-5 space-y-3 no-print">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">یادداشت داخلی کارکنان</h2>
              <Textarea rows={3} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} placeholder="این یادداشت برای مشتری نمایش داده نمی‌شود..." />
              <Button variant="secondary" size="sm" loading={noteMut.isPending} onClick={() => noteMut.mutate()}>
                ذخیره یادداشت
              </Button>
            </Surface>
          )}
        </div>
      </div>

      {/* Manual Payment Modal */}
      <Modal open={payModalOpen} title="تایید پرداخت دستی سفارش" onClose={() => setPayModalOpen(false)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            manualPaidMut.mutate();
          }}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
            مبلغ سفارش: {formatMoneyRial(order.total_rial, currency, settings.persian_digits)}
          </p>
          <Field label="کد پیگیری / شماره فیش بانکی" required>
            <Input dir="ltr" className="text-left" value={refCode} onChange={(e) => setRefCode(e.target.value)} placeholder="TRK-1404-9988" />
          </Field>
          <Field label="توضیحات پرداخت">
            <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="مثلاً: واریز کارت به کارت تایید شد" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayModalOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={manualPaidMut.isPending} disabled={refCode.trim().length < 2}>
              تایید و ثبت پرداخت
            </Button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal open={refundModalOpen} title="ثبت بازپرداخت دستی" onClose={() => setRefundModalOpen(false)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            refundMut.mutate();
          }}
        >
          <Field label={`مبلغ بازپرداخت (${currencyLabel})`} required>
            <Input
              dir="ltr"
              className="text-left tabular-nums"
              value={refundAmountDisplay}
              onChange={(e) => setRefundAmountDisplay(e.target.value)}
            />
          </Field>
          <Field label="دلیل بازپرداخت" required>
            <Textarea rows={3} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRefundModalOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" variant="danger" loading={refundMut.isPending} disabled={refundReason.trim().length < 3}>
              ثبت بازپرداخت
            </Button>
          </div>
        </form>
      </Modal>
      {/* Print Preview Modal */}
      <Modal
        open={previewOpen}
        title={`پیش‌نمایش چاپ فاکتور ${order.order_number}`}
        onClose={() => setPreviewOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              نمای استاندارد صفحه A4 (در زمان چاپ یا خروجی PDF با پس‌زمینه سفید و چیدمان چاپی صادر می‌شود)
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handlePrint}>
                <Printer className="w-4 h-4" />
                چاپ فاکتور
              </Button>
              <Button size="sm" loading={pdfExporting} onClick={() => handleExportPdf(order.order_number)}>
                <FileDown className="w-4 h-4" />
                دانلود PDF
              </Button>
            </div>
          </div>

          {/* Configurable Print Sections */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                className="accent-teal-700 dark:accent-teal-400 rounded"
                checked={printOptions.showItemTax}
                onChange={(e) => setPrintOptions((o) => ({ ...o, showItemTax: e.target.checked }))}
              />
              ستون مالیات ردیف‌ها
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                className="accent-teal-700 dark:accent-teal-400 rounded"
                checked={printOptions.showPayments}
                onChange={(e) => setPrintOptions((o) => ({ ...o, showPayments: e.target.checked }))}
              />
              سوابق پرداخت و تراکنش
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                className="accent-teal-700 dark:accent-teal-400 rounded"
                checked={printOptions.showBarcode}
                onChange={(e) => setPrintOptions((o) => ({ ...o, showBarcode: e.target.checked }))}
              />
              بارکد شماره سفارش
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                className="accent-teal-700 dark:accent-teal-400 rounded"
                checked={printOptions.showSignatures}
                onChange={(e) => setPrintOptions((o) => ({ ...o, showSignatures: e.target.checked }))}
              />
              کادر مهر و امضا
            </label>
          </div>

          <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            <div className="max-w-[794px] mx-auto">
              <OrderInvoiceSheet order={order} settings={settings} options={printOptions} />
            </div>
          </div>
        </div>
      </Modal>

      {/* Official Proforma Invoice Modal */}
      <ProformaInvoiceModal
        open={proformaOpen}
        onClose={() => setProformaOpen(false)}
        order={order}
        settings={settings}
        canManageSettings={canManageSettings}
        onPrintProforma={handlePrintProforma}
        onIssued={(meta) => {
          setActiveProformaMeta(meta);
          qc.invalidateQueries({ queryKey: ['admin-order', id] });
        }}
        onSettingsUpdated={async () => {
          await refreshSession();
        }}
      />

      {/* Return Request Creation Modal */}
      <ReturnRequestModal
        open={returnModalOpen}
        onClose={() => setReturnModalOpen(false)}
        order={order}
        currency={currency}
        persianDigits={settings.persian_digits}
        canRefund={canRefund}
        onSuccess={() => {
          qc.invalidateQueries({ queryKey: ['admin-order', id] });
          qc.invalidateQueries({ queryKey: ['admin-orders'] });
        }}
      />

      {/* Reject Return Modal */}
      <Modal
        open={Boolean(rejectReturnTarget)}
        title={`رد درخواست مرجوعی ${rejectReturnTarget?.return_number || ''}`}
        onClose={() => setRejectReturnTarget(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!rejectReturnTarget) return;
            updateReturnMut.mutate({
              returnId: rejectReturnTarget.id,
              status: 'rejected',
              staff_note: rejectNote.trim(),
            });
          }}
        >
          <Field label="دلیل یا توضیح رد درخواست">
            <Textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="مثلاً: کالا خارج از مهلت مرجوعی یا دچار آسیب فیزیکی پس از تحویل شده است"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRejectReturnTarget(null)}>
              انصراف
            </Button>
            <Button type="submit" variant="danger" loading={updateReturnMut.isPending}>
              تایید رد درخواست
            </Button>
          </div>
        </form>
      </Modal>

      {/* Complete Return Refund Modal */}
      <Modal
        open={Boolean(refundReturnTarget)}
        title={`تکمیل مرجوعی و استرداد وجه ${refundReturnTarget?.return_number || ''}`}
        onClose={() => setRefundReturnTarget(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!refundReturnTarget) return;
            updateReturnMut.mutate({
              returnId: refundReturnTarget.id,
              status: 'refunded',
              refund_amount_rial: displayAmountToRial(retRefundAmountDisplay, currency),
              refund_method: retRefundMethod,
              refund_reference: retRefundReference.trim(),
              restock_items: retRefundRestock,
              staff_note: retRefundNote.trim(),
            });
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field
              label={`مبلغ استرداد (${currencyLabel})`}
              hint={`مانده قابل استرداد: ${formatMoneyRial(remainingRefundableRial, currency, settings.persian_digits)}`}
              required
            >
              <Input
                dir="ltr"
                className="text-left tabular-nums"
                value={retRefundAmountDisplay}
                onChange={(e) => setRetRefundAmountDisplay(e.target.value)}
              />
            </Field>
            <Field label="روش استرداد وجه">
              <Select
                value={retRefundMethod}
                onChange={(e) => setRetRefundMethod(e.target.value as OrderReturnRefundMethod)}
              >
                {Object.entries(RETURN_REFUND_METHOD_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="کد پیگیری / شماره مرجع استرداد">
            <Input
              dir="ltr"
              className="text-left"
              value={retRefundReference}
              onChange={(e) => setRetRefundReference(e.target.value)}
              placeholder="REF-1404-001"
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={retRefundRestock}
              onChange={(e) => setRetRefundRestock(e.target.checked)}
              className="accent-teal-700 dark:accent-teal-400 rounded"
            />
            <span>بازگرداندن اقلام مرجوعی به موجودی انبار</span>
          </label>
          <Field label="یادداشت داخلی (اختیاری)">
            <Textarea
              rows={2}
              value={retRefundNote}
              onChange={(e) => setRetRefundNote(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRefundReturnTarget(null)}>
              انصراف
            </Button>
            <Button type="submit" loading={updateReturnMut.isPending}>
              تایید و استرداد وجه
            </Button>
          </div>
        </form>
      </Modal>

      {/* Gift Card & Custom Customer Note Modal */}
      <GiftCardModal
        open={giftCardOpen}
        onClose={() => setGiftCardOpen(false)}
        order={order}
        settings={settings}
        onIssued={() => {
          qc.invalidateQueries({ queryKey: ['admin-order', id] });
        }}
        onPrintCard={handlePrintGiftCard}
      />

      {/* Delete Gift Card Confirmation Modal */}
      <Modal
        open={Boolean(deleteGiftCardTarget)}
        title={`حذف کارت هدیه ${deleteGiftCardTarget?.card_code || ''}`}
        onClose={() => setDeleteGiftCardTarget(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            آیا از حذف کارت هدیه صادرشده برای «{deleteGiftCardTarget?.recipient_name}» مطمئن هستید؟
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteGiftCardTarget(null)}>
              انصراف
            </Button>
            <Button
              variant="danger"
              loading={deleteGiftCardMut.isPending}
              onClick={() => deleteGiftCardTarget && deleteGiftCardMut.mutate(deleteGiftCardTarget.id)}
            >
              تایید حذف
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

