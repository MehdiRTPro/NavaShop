import { useMemo, useState } from 'react';
import { ArrowDown, BarChart3, Filter, Loader2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useResolvedTheme } from '../../app/theme-context';
import { formatNumber, toPersianDigits } from '../../lib/money';
import { EmptyState, Surface } from '../ui/primitives';

export type FunnelStageKey = 'product_view' | 'add_to_cart' | 'checkout_started' | 'payment_completed';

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

export interface ConversionFunnelData {
  stages: ConversionFunnelStage[];
  overall_conversion_percent: number;
  view_to_cart_percent: number;
  cart_to_checkout_percent: number;
  checkout_to_payment_percent: number;
  cart_abandonment_percent: number;
}

export type FunnelRangeOption = 'today' | 'this_month' | 'last_3_months';

export interface FunnelRangeResponse {
  range: FunnelRangeOption;
  label: string;
  from_iso: string;
  to_iso: string;
  funnel: ConversionFunnelData;
}

export const FUNNEL_RANGE_OPTIONS: ReadonlyArray<{
  value: FunnelRangeOption;
  label: string;
  ariaLabel: string;
}> = [
  { value: 'today', label: 'امروز', ariaLabel: 'فیلتر قیف: امروز' },
  { value: 'this_month', label: 'این ماه', ariaLabel: 'فیلتر قیف: این ماه' },
  { value: 'last_3_months', label: '۳ ماه اخیر', ariaLabel: 'فیلتر قیف: ۳ ماه اخیر' },
];

interface ConversionFunnelChartProps {
  data?: ConversionFunnelData | null;
  persianDigits: boolean;
  timeframeLabel?: string;
  title?: string;
  selectedRange?: FunnelRangeOption | null;
  onRangeChange?: (range: FunnelRangeOption | null) => void;
  loading?: boolean;
}

function formatPct(value: number, persianDigits: boolean): string {
  const clean = Number.isFinite(value) ? value.toFixed(1).replace(/\.0$/, '') : '0';
  return `${persianDigits ? toPersianDigits(clean) : clean}٪`;
}

const LIGHT_STAGE_COLORS = ['#0f766e', '#0d9488', '#0284c7', '#15803d'];
const DARK_STAGE_COLORS = ['#14b8a6', '#2dd4bf', '#38bdf8', '#22c55e'];

interface FunnelTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ConversionFunnelStage }>;
  persianDigits: boolean;
}

function FunnelBarTooltip({ active, payload, persianDigits }: FunnelTooltipProps) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-sm text-right space-y-1 min-w-[200px]"
    >
      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">تعداد رویداد:</span>
        <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
          {formatNumber(item.count, persianDigits)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">نسبت به بازدید اولیه:</span>
        <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
          {formatPct(item.percent_of_top, persianDigits)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">نرخ تبدیل از مرحله قبل:</span>
        <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
          {formatPct(item.conversion_from_prev_percent, persianDigits)}
        </span>
      </div>
    </div>
  );
}

export function ConversionFunnelChart({
  data,
  persianDigits,
  timeframeLabel,
  title = 'قیف تبدیل سبد خرید و پرداخت',
  selectedRange = null,
  onRangeChange,
  loading = false,
}: ConversionFunnelChartProps) {
  const [viewMode, setViewMode] = useState<'funnel' | 'bar'>('funnel');
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === 'dark';

  const stages = data?.stages ?? [];
  const totalActivity = useMemo(
    () => stages.reduce((sum, s) => sum + s.count, 0),
    [stages],
  );
  const maxStageCount = useMemo(
    () => stages.reduce((max, s) => (s.count > max ? s.count : max), 0),
    [stages],
  );

  const stageColors = isDark ? DARK_STAGE_COLORS : LIGHT_STAGE_COLORS;
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#475569';

  return (
    <Surface className="p-5 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
            {loading && (
              <Loader2
                className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-400"
                aria-label="در حال به‌روزرسانی قیف تبدیل"
              />
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            تحلیل درصدی مسیر خرید از بازدید محصول تا پرداخت نهایی موفق
            {timeframeLabel ? ` · ${timeframeLabel}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRangeChange && (
            <div
              className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
              role="group"
              aria-label="بازه زمانی قیف تبدیل"
            >
              {FUNNEL_RANGE_OPTIONS.map((opt) => {
                const active = selectedRange === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-label={opt.ariaLabel}
                    aria-pressed={active}
                    onClick={() => onRangeChange(active ? null : opt.value)}
                    className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                      active
                        ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                        : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="حالت نمایش قیف تبدیل"
          >
            <button
              type="button"
              onClick={() => setViewMode('funnel')}
              aria-pressed={viewMode === 'funnel'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                viewMode === 'funnel'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <Filter className="w-3.5 h-3.5" aria-hidden="true" />
              نمای قیفی
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bar')}
              aria-pressed={viewMode === 'bar'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                viewMode === 'bar'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              مقایسه ستونی
            </button>
          </div>
        </div>
      </div>

      {/* Top Conversion Summary Strip */}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 pb-2 border-y border-slate-100 dark:border-slate-800 text-xs">
          <div className="space-y-1">
            <p className="text-slate-500 dark:text-slate-400">نرخ تبدیل کل (بازدید تا پرداخت)</p>
            <p className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
              {formatPct(data.overall_conversion_percent, persianDigits)}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-slate-500 dark:text-slate-400">تبدیل سبد خرید به تسویه</p>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatPct(data.cart_to_checkout_percent, persianDigits)}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-slate-500 dark:text-slate-400">نرخ رهاسازی سبد خرید</p>
            <p className="text-sm font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {formatPct(data.cart_abandonment_percent, persianDigits)}
            </p>
          </div>
        </div>
      )}

      <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
      {!stages.length || totalActivity === 0 ? (
        <EmptyState
          title="داده‌ای برای قیف تبدیل ثبت نشده است"
          description="پس از ثبت بازدید محصولات، افزودن به سبد خرید و تکمیل سفارش‌ها، مراحل قیف تبدیل در این بخش نمایش داده می‌شود."
        />
      ) : viewMode === 'funnel' ? (
        <div className="space-y-2" role="region" aria-label="نمودار قیفی نرخ تبدیل سبد خرید">
          {stages.map((stage, idx) => {
            const widthRatio = maxStageCount > 0 ? (stage.count / maxStageCount) * 100 : 0;
            const barWidthPct = stage.count > 0 ? Math.max(22, Math.min(100, Math.round(widthRatio))) : 8;
            const barColor = stageColors[idx % stageColors.length];
            const prevStage = idx > 0 ? stages[idx - 1] : null;

            return (
              <div key={stage.key} className="space-y-1.5">
                {prevStage && (
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 py-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                      <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      نرخ عبور از مرحله قبل: {formatPct(stage.conversion_from_prev_percent, persianDigits)}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="tabular-nums text-amber-700 dark:text-amber-400">
                      ریزش: {formatPct(stage.dropoff_percent, persianDigits)} ({formatNumber(stage.dropoff_count, persianDigits)} مورد)
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-3 py-1.5">
                  {/* Stage Title & Hint */}
                  <div className="md:col-span-4 space-y-0.5 text-right">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold tabular-nums text-slate-400 dark:text-slate-500">
                        {formatNumber(idx + 1, persianDigits)}.
                      </span>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{stage.label}</p>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 pr-5">{stage.description}</p>
                  </div>

                  {/* Proportional Tapered Centered Funnel Bar */}
                  <div className="md:col-span-6 flex items-center justify-center">
                    <div className="w-full h-11 rounded-lg bg-slate-100/80 dark:bg-slate-800/60 flex items-center justify-center p-1 overflow-hidden">
                      <div
                        className="h-full rounded-md transition-all duration-300 flex items-center justify-center px-3 text-white font-semibold text-xs tabular-nums"
                        style={{
                          width: `${barWidthPct}%`,
                          backgroundColor: barColor,
                          clipPath:
                            idx < stages.length - 1
                              ? 'polygon(0% 0%, 100% 0%, 96% 100%, 4% 100%)'
                              : 'polygon(2% 0%, 98% 0%, 95% 100%, 5% 100%)',
                        }}
                      >
                        {formatPct(stage.percent_of_top, persianDigits)}
                      </div>
                    </div>
                  </div>

                  {/* Count & Relative Share */}
                  <div className="md:col-span-2 flex md:flex-col items-center md:items-end justify-between gap-1 text-left">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                      {formatNumber(stage.count, persianDigits)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      از کل: {formatPct(stage.percent_of_top, persianDigits)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div dir="ltr" className="w-full min-w-0 h-[270px]">
          <ResponsiveContainer width="100%" height={270} minWidth={0} initialDimension={{ width: 640, height: 270 }}>
            <BarChart data={stages} margin={{ top: 10, right: 16, left: 8, bottom: 4 }} maxBarSize={56}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => formatNumber(Number(v), persianDigits)}
                tick={{ fill: tickColor, fontSize: 11, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                axisLine={false}
                tickLine={false}
                width={48}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
                content={<FunnelBarTooltip persianDigits={persianDigits} />}
              />
              <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                {stages.map((entry, idx) => (
                  <Cell key={entry.key} fill={stageColors[idx % stageColors.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      </div>
    </Surface>
  );
}
