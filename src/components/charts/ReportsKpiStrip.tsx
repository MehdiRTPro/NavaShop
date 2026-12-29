import { Minus, ShoppingBag, ShoppingCart, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { Surface } from '../ui/primitives';
import { formatMoneyRial, formatNumber, toPersianDigits, type CurrencyDisplay } from '../../lib/money';

export interface SalesReportSummary {
  net_revenue_rial: number;
  previous_revenue_rial: number;
  total_orders: number;
  paid_orders: number;
  previous_orders: number;
  avg_order_value_rial: number;
  previous_avg_order_value_rial: number;
  unique_customers: number;
  previous_unique_customers: number;
  revenue_growth_percent: number | null;
  orders_growth_percent: number | null;
  aov_growth_percent: number | null;
  customers_growth_percent: number | null;
}

interface ReportsKpiStripProps {
  summary: SalesReportSummary;
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
  timeframeLabel: string;
}

function formatSignedPercent(value: number, persianDigits: boolean): string {
  const abs = Math.abs(value).toFixed(1).replace(/\.0$/, '');
  const formatted = persianDigits ? toPersianDigits(abs) : abs;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatted}٪`;
}

interface TrendLineProps {
  growth: number | null;
  contextLabel: string;
  persianDigits: boolean;
  fallbackText?: string;
}

function TrendLine({ growth, contextLabel, persianDigits, fallbackText }: TrendLineProps) {
  if (growth === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
        <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{fallbackText || 'بدون مبنا در دوره قبل'}</span>
      </span>
    );
  }

  const isPositive = growth > 0;
  const isNegative = growth < 0;
  const toneClass = isPositive
    ? 'text-emerald-700 dark:text-emerald-400'
    : isNegative
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-600 dark:text-slate-400';

  const Icon = isPositive ? TrendingUp : isNegative ? TrendingDown : Minus;

  return (
    <span className="inline-flex items-center gap-1.5 text-xs min-w-0">
      <span className={`inline-flex items-center gap-1 font-semibold tabular-nums whitespace-nowrap shrink-0 ${toneClass}`} dir="ltr">
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {formatSignedPercent(growth, persianDigits)}
      </span>
      <span className="text-slate-500 dark:text-slate-400 truncate">{contextLabel}</span>
    </span>
  );
}

export function ReportsKpiStrip({
  summary,
  currencyDisplay,
  persianDigits,
  timeframeLabel,
}: ReportsKpiStripProps) {
  const revGrowth = summary.revenue_growth_percent;
  const isGrowthPositive = revGrowth !== null && revGrowth > 0;
  const isGrowthNegative = revGrowth !== null && revGrowth < 0;

  const GrowthIcon = isGrowthPositive ? TrendingUp : isGrowthNegative ? TrendingDown : Minus;
  const growthIconBoxClass = isGrowthPositive
    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
    : isGrowthNegative
      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400';
  const growthValueClass = isGrowthPositive
    ? 'text-emerald-700 dark:text-emerald-400'
    : isGrowthNegative
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-900 dark:text-slate-50';

  return (
    <section
      aria-label="شاخص‌های کلیدی عملکرد فروش"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      {/* 1. Net Revenue */}
      <Surface className="p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">درآمد خالص بازه</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight truncate">
              {formatMoneyRial(summary.net_revenue_rial, currencyDisplay, persianDigits)}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <TrendLine
            growth={summary.revenue_growth_percent}
            contextLabel="نسبت به دوره قبل"
            persianDigits={persianDigits}
            fallbackText={`ثبت‌شده در ${timeframeLabel}`}
          />
        </div>
      </Surface>

      {/* 2. Average Order Value (AOV) */}
      <Surface className="p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">میانگین سبد خرید</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight truncate">
              {formatMoneyRial(summary.avg_order_value_rial, currencyDisplay, persianDigits)}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <TrendLine
            growth={summary.aov_growth_percent}
            contextLabel="نسبت به دوره قبل"
            persianDigits={persianDigits}
            fallbackText={`از ${formatNumber(summary.paid_orders, persianDigits)} سفارش پرداخت‌شده`}
          />
        </div>
      </Surface>

      {/* 3. Growth Rate */}
      <Surface className="p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">نرخ رشد فروش</p>
            <p className={`text-xl font-bold tabular-nums tracking-tight truncate ${growthValueClass}`}>
              {revGrowth !== null ? (
                <span dir="ltr" className="inline-block">
                  {formatSignedPercent(revGrowth, persianDigits)}
                </span>
              ) : (
                'نخستین دوره'
              )}
            </p>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${growthIconBoxClass}`}>
            <GrowthIcon className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
            {summary.previous_revenue_rial > 0
              ? `دوره قبل: ${formatMoneyRial(summary.previous_revenue_rial, currencyDisplay, persianDigits)}`
              : 'داده مقایسه‌ای برای دوره قبل ثبت نشده'}
          </p>
        </div>
      </Surface>

      {/* 4. Orders & Unique Customers */}
      <Surface className="p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">سفارش‌های معتبر</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums tracking-tight truncate">
              {formatNumber(summary.total_orders, persianDigits)} سفارش
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
            {formatNumber(summary.unique_customers, persianDigits)} خریدار یکتا
          </span>
          {summary.orders_growth_percent !== null && (
            <span
              className={`font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                summary.orders_growth_percent > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : summary.orders_growth_percent < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
              dir="ltr"
            >
              {formatSignedPercent(summary.orders_growth_percent, persianDigits)}
            </span>
          )}
        </div>
      </Surface>
    </section>
  );
}
