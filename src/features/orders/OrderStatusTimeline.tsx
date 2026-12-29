import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  PackageCheck,
  PauseCircle,
  RotateCcw,
  ShoppingBag,
  Stamp,
  Truck,
  Undo2,
  XCircle,
} from 'lucide-react';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';
import { Surface } from '../../components/ui/primitives';
import { ORDER_STATUS_META, type OrderDetail, type OrderStatus } from './types';

type TimelineFilter = 'all' | 'status' | 'payment' | 'proforma' | 'returns';

const ACTOR_LABELS: Record<string, string> = {
  customer: 'مشتری',
  staff: 'کارکنان',
  system: 'سیستم',
};

interface EventVisual {
  title: string;
  category: Exclude<TimelineFilter, 'all'>;
  nodeClass: string;
  icon: typeof ShoppingBag;
}

function resolveEventVisual(ev: OrderDetail['events'][number]): EventVisual {
  switch (ev.event_type) {
    case 'order_created':
      return {
        title: 'ثبت سفارش',
        category: 'status',
        nodeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
        icon: ShoppingBag,
      };
    case 'manual_payment_confirmed':
      return {
        title: 'تایید پرداخت دستی',
        category: 'payment',
        nodeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        icon: CreditCard,
      };
    case 'dev_mock_callback':
      return {
        title: 'تایید پرداخت درگاه (آزمایشی)',
        category: 'payment',
        nodeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        icon: CreditCard,
      };
    case 'manual_refund':
      return {
        title: 'ثبت بازپرداخت وجه',
        category: 'payment',
        nodeClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
        icon: RotateCcw,
      };
    case 'order_expired':
      return {
        title: 'انقضای مهلت پرداخت',
        category: 'status',
        nodeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        icon: Clock,
      };
    case 'proforma_sent':
      return {
        title: 'صدور پیش‌فاکتور رسمی',
        category: 'proforma',
        nodeClass: 'bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-700',
        icon: Stamp,
      };
    case 'return_requested':
      return {
        title: 'ثبت درخواست مرجوعی کالا',
        category: 'returns',
        nodeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        icon: Undo2,
      };
    case 'return_approved':
      return {
        title: 'تایید درخواست مرجوعی',
        category: 'returns',
        nodeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
        icon: CheckCircle2,
      };
    case 'return_rejected':
      return {
        title: 'رد درخواست مرجوعی',
        category: 'returns',
        nodeClass: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        icon: XCircle,
      };
    case 'return_refunded':
      return {
        title: 'تکمیل مرجوعی و استرداد وجه',
        category: 'returns',
        nodeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        icon: RotateCcw,
      };
    case 'gift_card_issued':
      return {
        title: 'صدور کارت هدیه و یادداشت مشتری',
        category: 'status',
        nodeClass: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
        icon: Gift,
      };
    case 'status_changed': {
      if (ev.to_status === 'completed') {
        return {
          title: 'تکمیل و تحویل سفارش',
          category: 'status',
          nodeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
          icon: PackageCheck,
        };
      }
      if (ev.to_status === 'processing') {
        return {
          title: 'پردازش و آماده‌سازی ارسال',
          category: 'status',
          nodeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
          icon: Truck,
        };
      }
      if (ev.to_status === 'on_hold') {
        return {
          title: 'تعلیق جهت بررسی',
          category: 'status',
          nodeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
          icon: PauseCircle,
        };
      }
      if (ev.to_status === 'cancelled') {
        return {
          title: 'لغو سفارش',
          category: 'status',
          nodeClass: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
          icon: XCircle,
        };
      }
      if (ev.to_status === 'refunded') {
        return {
          title: 'بازپرداخت کامل سفارش',
          category: 'payment',
          nodeClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
          icon: RotateCcw,
        };
      }
      if (ev.to_status === 'failed') {
        return {
          title: 'ثبت وضعیت ناموفق',
          category: 'status',
          nodeClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
          icon: AlertTriangle,
        };
      }
      return {
        title: 'تغییر وضعیت سفارش',
        category: 'status',
        nodeClass: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        icon: ArrowLeftRight,
      };
    }
    default:
      return {
        title: ev.event_type,
        category: 'status',
        nodeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        icon: Clock,
      };
  }
}

interface MilestoneStep {
  key: string;
  label: string;
  state: 'done' | 'active' | 'pending';
  dateIso?: string | null;
  icon: typeof ShoppingBag;
}

const FILTER_TABS: { key: TimelineFilter; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: 'status', label: 'وضعیت' },
  { key: 'payment', label: 'پرداخت' },
  { key: 'returns', label: 'مرجوعی' },
  { key: 'proforma', label: 'پیش‌فاکتور' },
];

export interface OrderStatusTimelineProps {
  order: OrderDetail;
  persianDigits: boolean;
}

export function OrderStatusTimeline({ order, persianDigits }: OrderStatusTimelineProps) {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const steps: MilestoneStep[] = useMemo(() => {
    const createdEvent = order.events.find((e) => e.event_type === 'order_created');
    const paidEvent = order.events.find(
      (e) => e.event_type === 'manual_payment_confirmed' || e.event_type === 'dev_mock_callback',
    );
    const paidPayment = order.payments.find((p) => p.status === 'paid' || p.status === 'refunded');
    const processingEvent = order.events.find((e) => e.to_status === 'processing');
    const completedEvent = order.events.find((e) => e.to_status === 'completed');

    const hasPaid = Boolean(order.paid_at || paidEvent || paidPayment);
    const isProcessingOrBeyond = order.status === 'processing' || order.status === 'completed';
    const isCompleted = order.status === 'completed';
    const isExceptional =
      order.status === 'cancelled' || order.status === 'refunded' || order.status === 'failed' || order.status === 'on_hold';

    return [
      {
        key: 'created',
        label: 'ثبت سفارش',
        state: 'done',
        dateIso: createdEvent?.created_at || order.created_at,
        icon: ShoppingBag,
      },
      {
        key: 'paid',
        label: 'پرداخت',
        state: hasPaid ? 'done' : !isExceptional && order.status === 'pending_payment' ? 'active' : 'pending',
        dateIso: order.paid_at || paidEvent?.created_at || (paidPayment ? paidPayment.created_at : null),
        icon: CreditCard,
      },
      {
        key: 'processing',
        label: 'پردازش و ارسال',
        state: isCompleted ? 'done' : isProcessingOrBeyond ? 'active' : 'pending',
        dateIso: processingEvent?.created_at || (isProcessingOrBeyond ? paidEvent?.created_at || order.paid_at : null),
        icon: Truck,
      },
      {
        key: 'completed',
        label: 'تحویل و تکمیل',
        state: isCompleted ? 'done' : 'pending',
        dateIso: completedEvent?.created_at || null,
        icon: CheckCircle2,
      },
    ];
  }, [order]);

  const exceptionalBanner = useMemo(() => {
    if (order.status === 'cancelled') {
      return {
        text: 'این سفارش لغو شده است.',
        cls: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200',
        icon: XCircle,
      };
    }
    if (order.status === 'refunded') {
      return {
        text: 'مبلغ این سفارش بازپرداخت شده است.',
        cls: 'border-red-200 bg-red-50/70 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200',
        icon: RotateCcw,
      };
    }
    if (order.status === 'failed') {
      return {
        text: 'پرداخت یا ثبت نهایی این سفارش ناموفق بوده است.',
        cls: 'border-red-200 bg-red-50/70 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200',
        icon: AlertTriangle,
      };
    }
    if (order.status === 'on_hold') {
      return {
        text: 'سفارش در وضعیت معلق است و نیازمند بررسی توسط تیم پشتیبانی می‌باشد.',
        cls: 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-200',
        icon: PauseCircle,
      };
    }
    return null;
  }, [order.status]);

  const filteredEvents = useMemo(() => {
    const decorated = order.events.map((ev) => ({ ev, visual: resolveEventVisual(ev) }));
    const subset = filter === 'all' ? decorated : decorated.filter((item) => item.visual.category === filter);
    return [...subset].sort((a, b) => {
      const ta = new Date(a.ev.created_at).getTime() || 0;
      const tb = new Date(b.ev.created_at).getTime() || 0;
      return sortOrder === 'desc' ? tb - ta : ta - tb;
    });
  }, [order.events, filter, sortOrder]);

  return (
    <Surface className="overflow-hidden no-print">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تایم‌لاین وضعیت و تاریخچه سفارش</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            ({formatNumber(order.events.length, persianDigits)} رویداد)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/90">
            {FILTER_TABS.map((t) => {
              const active = filter === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setFilter(t.key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-white text-slate-900 border-slate-200 shadow-xs dark:bg-teal-700 dark:text-white dark:border-teal-500/80'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
            aria-label={sortOrder === 'desc' ? 'نمایش بر اساس قدیمی‌ترین' : 'نمایش بر اساس جدیدترین'}
          >
            <ArrowDownUp className="w-3.5 h-3.5" />
            {sortOrder === 'desc' ? 'جدیدترین' : 'قدیمی‌ترین'}
          </button>
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* Horizontal Order Fulfillment Progress Stepper */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="مراحل پیشرفت سفارش">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              const isDone = step.state === 'done';
              const isActive = step.state === 'active';
              const shortDate = step.dateIso ? formatJalaliDateTime(step.dateIso, persianDigits).split(' ')[0] : null;

              return (
                <div key={step.key} className="relative flex flex-col items-center text-center">
                  {/* Connector line toward next step (left side in RTL) */}
                  {idx < steps.length - 1 && (
                    <div
                      aria-hidden="true"
                      className={`hidden sm:block absolute top-5 left-0 -translate-x-1/2 w-[calc(100%-2.5rem)] h-[2px] ${
                        isDone ? 'bg-teal-600 dark:bg-teal-500' : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                  )}
                  <div
                    className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center border-2 transition-colors ${
                      isDone
                        ? 'bg-teal-700 border-teal-700 text-white dark:bg-teal-600 dark:border-teal-500'
                        : isActive
                          ? 'bg-teal-50 border-teal-600 text-teal-800 ring-4 ring-teal-500/15 dark:bg-teal-950/70 dark:border-teal-400 dark:text-teal-300'
                          : 'bg-white border-slate-200 text-slate-400 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-500'
                    }`}
                  >
                    {isDone ? <Check className="w-4 h-4 stroke-[2.5]" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <span
                    className={`mt-2 text-xs font-semibold ${
                      isDone || isActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {step.label}
                  </span>
                  <span className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {shortDate || (isActive ? 'در حال انجام' : 'در انتظار')}
                  </span>
                </div>
              );
            })}
          </div>

          {exceptionalBanner && (
            <div className={`flex items-center gap-2 px-3.5 py-2.5 rounded-lg border text-xs font-medium ${exceptionalBanner.cls}`}>
              <exceptionalBanner.icon className="w-4 h-4 shrink-0" />
              <span>{exceptionalBanner.text}</span>
            </div>
          )}
        </div>

        {/* Vertical Event History Rail */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          {filteredEvents.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              رویدادی در این دسته‌بندی ثبت نشده است.
            </p>
          ) : (
            <ol className="space-y-0">
              {filteredEvents.map(({ ev, visual }, idx) => {
                const Icon = visual.icon;
                const isLast = idx === filteredEvents.length - 1;
                const actorLabel = ev.actor_type ? ACTOR_LABELS[ev.actor_type] || ev.actor_type : null;
                const hasTransition = Boolean(ev.from_status && ev.to_status && ev.from_status !== ev.to_status);

                return (
                  <li key={ev.id} className="relative flex items-start gap-3.5 pb-5 last:pb-0">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute right-[17px] top-9 bottom-0 w-[2px] bg-slate-200 dark:bg-slate-800"
                      />
                    )}

                    <div
                      className={`relative z-10 w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${visual.nodeClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0 pt-0.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{visual.title}</h3>
                          {actorLabel && (
                            <span className="text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {actorLabel}
                            </span>
                          )}
                        </div>
                        <time className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                          {formatJalaliDateTime(ev.created_at, persianDigits)}
                        </time>
                      </div>

                      {hasTransition && (
                        <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200">
                            {ORDER_STATUS_META[ev.from_status as OrderStatus]?.label || ev.from_status}
                          </span>
                          <ArrowLeft className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                          <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-medium">
                            {ORDER_STATUS_META[ev.to_status as OrderStatus]?.label || ev.to_status}
                          </span>
                        </div>
                      )}

                      {ev.note && (
                        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{ev.note}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </Surface>
  );
}
