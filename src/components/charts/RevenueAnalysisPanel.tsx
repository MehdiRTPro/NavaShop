import { useId, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Download,
  LineChart as LineChartIcon,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useResolvedTheme } from '../../app/theme-context';
import {
  formatMoneyRial,
  formatNumber,
  rialToDisplayAmount,
  toPersianDigits,
  type CurrencyDisplay,
} from '../../lib/money';
import { EmptyState, Surface } from '../ui/primitives';

export interface RevenueAnalysisRow {
  key: string;
  label: string;
  short_label: string;
  period_months_label?: string;
  orders_count: number;
  paid_orders_count: number;
  gross_revenue_rial: number;
  refunded_rial: number;
  revenue_rial: number;
  avg_order_value_rial: number;
  share_percent: number;
  growth_percent: number | null;
}

export interface RevenueAnalysisData {
  monthly: RevenueAnalysisRow[];
  quarterly: RevenueAnalysisRow[];
}

export interface RevenueAnalysisPanelProps {
  data?: RevenueAnalysisData;
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
  defaultPeriod?: 'monthly' | 'quarterly';
  height?: number;
  title?: string;
  subtitle?: string;
  showCsvExport?: boolean;
}

type PeriodMode = 'monthly' | 'quarterly';
type ChartMode = 'composed' | 'bar' | 'area';
type SortKey = 'key' | 'orders_count' | 'revenue_rial' | 'avg_order_value_rial';

interface EnrichedChartPoint extends RevenueAnalysisRow {
  xLabel: string;
  displayRevenue: number;
  displayRefunded: number;
}

function formatCompactAxisValue(value: number, persianDigits: boolean): string {
  if (!Number.isFinite(value) || value === 0) {
    return persianDigits ? '۰' : '0';
  }
  const abs = Math.abs(value);
  let text = '';
  if (abs >= 1_000_000_000) {
    text = `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, '')} م‌د`;
  } else if (abs >= 1_000_000) {
    text = `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')} م`;
  } else if (abs >= 1_000) {
    text = `${Math.round(value / 1_000)} هز`;
  } else {
    text = String(Math.round(value));
  }
  return persianDigits ? toPersianDigits(text) : text;
}

function formatPercent(value: number, persianDigits: boolean, withSign = false): string {
  const abs = Math.abs(value);
  const numStr = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  const formatted = persianDigits ? toPersianDigits(numStr) : numStr;
  if (withSign) {
    const sign = value > 0 ? '+' : value < 0 ? '−' : '';
    return `${sign}${formatted}٪`;
  }
  return `${formatted}٪`;
}

function sanitizeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  const trimmed = str.trimStart();
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportBreakdownCsv(rows: RevenueAnalysisRow[], period: PeriodMode, currencyDisplay: CurrencyDisplay) {
  const unitLabel = currencyDisplay === 'toman' ? 'تومان' : 'ریال';
  const headers = [
    period === 'quarterly' ? 'فصل (دوره)' : 'ماه (دوره)',
    'تعداد سفارش',
    'سفارش پرداخت‌شده',
    `فروش ناخالص (${unitLabel})`,
    `مرجوعی (${unitLabel})`,
    `درآمد خالص (${unitLabel})`,
    `میانگین سبد (${unitLabel})`,
    'سهم از کل (٪)',
    'تغییر دوره‌ای (٪)',
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.label,
        r.orders_count,
        r.paid_orders_count,
        rialToDisplayAmount(r.gross_revenue_rial, currencyDisplay),
        rialToDisplayAmount(r.refunded_rial, currencyDisplay),
        rialToDisplayAmount(r.revenue_rial, currencyDisplay),
        rialToDisplayAmount(r.avg_order_value_rial, currencyDisplay),
        r.share_percent,
        r.growth_percent === null ? '' : r.growth_percent,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    ),
  ];

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = period === 'quarterly' ? 'quarterly-revenue-analysis.csv' : 'monthly-revenue-analysis.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: EnrichedChartPoint }>;
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
}

function RevenueTooltip({ active, payload, currencyDisplay, persianDigits }: TooltipProps) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-sm text-right space-y-1.5 min-w-[205px]"
    >
      <div className="space-y-0.5 pb-1 border-b border-slate-100 dark:border-slate-800">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
        {item.period_months_label && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.period_months_label}</p>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">درآمد خالص:</span>
        <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
          {formatMoneyRial(item.revenue_rial, currencyDisplay, persianDigits)}
        </span>
      </div>
      {item.refunded_rial > 0 && (
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-slate-500 dark:text-slate-400">مرجوعی:</span>
          <span className="font-medium text-red-600 dark:text-red-400 tabular-nums">
            {formatMoneyRial(item.refunded_rial, currencyDisplay, persianDigits)}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">سفارش‌ها:</span>
        <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
          {formatNumber(item.orders_count, persianDigits)} سفارش
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">سهم از کل:</span>
        <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
          {formatPercent(item.share_percent, persianDigits)}
        </span>
      </div>
      {item.growth_percent !== null && (
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-slate-500 dark:text-slate-400">تغییر دوره‌ای:</span>
          <span
            dir="ltr"
            className={`font-semibold tabular-nums ${
              item.growth_percent > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : item.growth_percent < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {formatPercent(item.growth_percent, persianDigits, true)}
          </span>
        </div>
      )}
    </div>
  );
}

export function RevenueAnalysisPanel({
  data,
  currencyDisplay,
  persianDigits,
  defaultPeriod = 'quarterly',
  height = 280,
  title = 'تحلیل درآمد ماهانه و فصلی',
  subtitle,
  showCsvExport = true,
}: RevenueAnalysisPanelProps) {
  const [period, setPeriod] = useState<PeriodMode>(defaultPeriod);
  const [chartMode, setChartMode] = useState<ChartMode>('composed');
  const [sortKey, setSortKey] = useState<SortKey>('key');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === 'dark';
  const rawGradId = useId().replace(/:/g, '');
  const gradientId = `nv-rev-grad-${rawGradId}`;

  const rawRows = useMemo<RevenueAnalysisRow[]>(() => {
    if (!data) return [];
    return period === 'quarterly' ? data.quarterly || [] : data.monthly || [];
  }, [data, period]);

  const chartData = useMemo<EnrichedChartPoint[]>(
    () =>
      rawRows.map((row) => ({
        ...row,
        xLabel: row.short_label || row.label,
        displayRevenue: rialToDisplayAmount(row.revenue_rial, currencyDisplay),
        displayRefunded: rialToDisplayAmount(row.refunded_rial, currencyDisplay),
      })),
    [rawRows, currencyDisplay],
  );

  const summary = useMemo(() => {
    let totalGross = 0;
    let totalRefunded = 0;
    let totalNet = 0;
    let totalOrders = 0;
    let totalPaidOrders = 0;
    let peak: RevenueAnalysisRow | null = null;

    for (const r of rawRows) {
      totalGross += r.gross_revenue_rial;
      totalRefunded += r.refunded_rial;
      totalNet += r.revenue_rial;
      totalOrders += r.orders_count;
      totalPaidOrders += r.paid_orders_count;
      if (!peak || r.revenue_rial > peak.revenue_rial) {
        peak = r;
      }
    }

    const avgPeriodRevenue = rawRows.length > 0 ? Math.round(totalNet / rawRows.length) : 0;
    const avgOrderValue = totalPaidOrders > 0 ? Math.round(totalNet / totalPaidOrders) : 0;
    return {
      totalGross,
      totalRefunded,
      totalNet,
      totalOrders,
      totalPaidOrders,
      avgPeriodRevenue,
      avgOrderValue,
      peak: peak && peak.revenue_rial > 0 ? peak : null,
    };
  }, [rawRows]);

  const sortedRows = useMemo(() => {
    const copy = rawRows.slice();
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'key') {
        cmp = a.key.localeCompare(b.key);
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rawRows, sortKey, sortDir]);

  const handleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === 'key' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-45" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-teal-700 dark:text-teal-400" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-teal-700 dark:text-teal-400" aria-hidden="true" />
    );
  };

  const hasAnyActivity = summary.totalNet > 0 || summary.totalOrders > 0 || summary.totalGross > 0;
  const unitLabel = currencyDisplay === 'toman' ? 'تومان' : 'ریال';
  const primaryBarColor = isDark ? '#2dd4bf' : '#0f766e';
  const ordersLineColor = isDark ? '#f59e0b' : '#b45309';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#475569';

  const resolvedSubtitle =
    subtitle ||
    (period === 'quarterly'
      ? `مقایسه عملکرد مالی، تعداد سفارش‌ها و سهم درآمد در ${formatNumber(rawRows.length, persianDigits)} فصل اخیر (تقویم جلالی)`
      : `جدول و نمودار تفصیلی درآمد ناخالص، مرجوعی و خالص در ${formatNumber(rawRows.length, persianDigits)} ماه اخیر (تقویم جلالی)`);

  return (
    <Surface className="p-5 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {resolvedSubtitle} · واحد مبالغ: {unitLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Monthly / Quarterly Toggle */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="تفکیک زمانی تحلیل درآمد"
          >
            <button
              type="button"
              onClick={() => setPeriod('quarterly')}
              aria-pressed={period === 'quarterly'}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                period === 'quarterly'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              فصلی
            </button>
            <button
              type="button"
              onClick={() => setPeriod('monthly')}
              aria-pressed={period === 'monthly'}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                period === 'monthly'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              ماهانه
            </button>
          </div>

          {/* Chart Style Switcher */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="نوع نمودار تحلیل درآمد"
          >
            <button
              type="button"
              onClick={() => setChartMode('composed')}
              aria-pressed={chartMode === 'composed'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'composed'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <LineChartIcon className="w-3.5 h-3.5" aria-hidden="true" />
              ترکیبی
            </button>
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              aria-pressed={chartMode === 'bar'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'bar'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              ستونی
            </button>
            <button
              type="button"
              onClick={() => setChartMode('area')}
              aria-pressed={chartMode === 'area'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'area'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              مساحتی
            </button>
          </div>

          {showCsvExport && rawRows.length > 0 && (
            <button
              type="button"
              onClick={() => exportBreakdownCsv(rawRows, period, currencyDisplay)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              خروجی CSV جدول
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {!rawRows.length || !hasAnyActivity ? (
        <EmptyState
          title="داده درآمدی در این بازه ثبت نشده است"
          description="پس از ثبت و تایید سفارش‌های مشتریان، جدول و نمودار مقایسه درآمد ماهانه و فصلی در این بخش نمایش داده می‌شود."
        />
      ) : (
        <>
          {/* Compact Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 border-y border-slate-100 dark:border-slate-800 text-xs">
            <div className="space-y-1">
              <p className="text-slate-500 dark:text-slate-400">
                مجموع درآمد خالص ({period === 'quarterly' ? 'فصول نمایش‌داده‌شده' : 'ماه‌های نمایش‌داده‌شده'})
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                {formatMoneyRial(summary.totalNet, currencyDisplay, persianDigits)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-slate-500 dark:text-slate-400">
                {period === 'quarterly' ? 'میانگین درآمد هر فصل' : 'میانگین درآمد هر ماه'}
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                {formatMoneyRial(summary.avgPeriodRevenue, currencyDisplay, persianDigits)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-slate-500 dark:text-slate-400">
                {summary.peak
                  ? `پرفروش‌ترین ${period === 'quarterly' ? 'فصل' : 'ماه'} (${summary.peak.short_label})`
                  : `پرفروش‌ترین ${period === 'quarterly' ? 'فصل' : 'ماه'}`}
              </p>
              <p className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                {summary.peak
                  ? formatMoneyRial(summary.peak.revenue_rial, currencyDisplay, persianDigits)
                  : formatMoneyRial(0, currencyDisplay, persianDigits)}
              </p>
            </div>
          </div>

          {/* Chart */}
          <div className="space-y-2">
            {chartMode === 'composed' && (
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 dark:bg-teal-400" aria-hidden="true" />
                  درآمد خالص ({unitLabel})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-amber-700 dark:bg-amber-400" aria-hidden="true" />
                  تعداد سفارش‌ها
                </span>
              </div>
            )}
            <div dir="ltr" className="w-full min-w-0" style={{ height }}>
              <ResponsiveContainer width="100%" height={height} minWidth={0} initialDimension={{ width: 640, height }}>
                {chartMode === 'composed' ? (
                  <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: 4, bottom: 4 }} maxBarSize={period === 'quarterly' ? 56 : 38}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={{ stroke: gridColor }}
                      tickLine={false}
                      interval={period === 'quarterly' ? 0 : 'preserveStartEnd'}
                      minTickGap={12}
                    />
                    <YAxis
                      yAxisId="revenue"
                      tickFormatter={(v) => formatCompactAxisValue(Number(v), persianDigits)}
                      tick={{ fill: tickColor, fontSize: 11, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <YAxis
                      yAxisId="orders"
                      orientation="right"
                      allowDecimals={false}
                      tickFormatter={(v) => formatNumber(Math.round(Number(v)), persianDigits)}
                      tick={{ fill: ordersLineColor, fontSize: 11, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
                      content={<RevenueTooltip currencyDisplay={currencyDisplay} persianDigits={persianDigits} />}
                    />
                    <Bar
                      yAxisId="revenue"
                      dataKey="displayRevenue"
                      name="درآمد خالص"
                      fill={primaryBarColor}
                      radius={[6, 6, 0, 0]}
                    />
                    <Line
                      yAxisId="orders"
                      type="monotone"
                      dataKey="orders_count"
                      name="تعداد سفارش"
                      stroke={ordersLineColor}
                      strokeWidth={2.25}
                      dot={{ r: 3.5, fill: ordersLineColor, strokeWidth: 0 }}
                      activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0f172a' : '#ffffff', fill: ordersLineColor }}
                    />
                  </ComposedChart>
                ) : chartMode === 'bar' ? (
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }} maxBarSize={period === 'quarterly' ? 56 : 38}>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={{ stroke: gridColor }}
                      tickLine={false}
                      interval={period === 'quarterly' ? 0 : 'preserveStartEnd'}
                      minTickGap={12}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactAxisValue(Number(v), persianDigits)}
                      tick={{ fill: tickColor, fontSize: 11, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
                      content={<RevenueTooltip currencyDisplay={currencyDisplay} persianDigits={persianDigits} />}
                    />
                    <Bar dataKey="displayRevenue" name="درآمد خالص" fill={primaryBarColor} radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                    <defs>
                      <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={primaryBarColor} stopOpacity={isDark ? 0.28 : 0.22} />
                        <stop offset="95%" stopColor={primaryBarColor} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={{ stroke: gridColor }}
                      tickLine={false}
                      interval={period === 'quarterly' ? 0 : 'preserveStartEnd'}
                      minTickGap={12}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactAxisValue(Number(v), persianDigits)}
                      tick={{ fill: tickColor, fontSize: 11, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <Tooltip
                      cursor={{ stroke: gridColor, strokeWidth: 1 }}
                      content={<RevenueTooltip currencyDisplay={currencyDisplay} persianDigits={persianDigits} />}
                    />
                    <Area
                      type="monotone"
                      dataKey="displayRevenue"
                      name="درآمد خالص"
                      stroke={primaryBarColor}
                      strokeWidth={2.25}
                      fill={`url(#${gradientId})`}
                      activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0f172a' : '#ffffff', fill: primaryBarColor }}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Detailed Breakdown Table */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-right" aria-label={`جدول تحلیل درآمد ${period === 'quarterly' ? 'فصلی' : 'ماهانه'}`}>
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
                  <tr>
                    <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('key')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        {period === 'quarterly' ? 'فصل' : 'ماه'}
                        {renderSortIcon('key')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('orders_count')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        سفارش‌ها
                        {renderSortIcon('orders_count')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">فروش ناخالص</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">مرجوعی</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('revenue_rial')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        درآمد خالص
                        {renderSortIcon('revenue_rial')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('avg_order_value_rial')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        میانگین سبد
                        {renderSortIcon('avg_order_value_rial')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap min-w-[116px]">سهم درآمد</th>
                    <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap text-left">تغییر دوره‌ای</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedRows.map((row) => {
                    const isPeak = summary.peak?.key === row.key;
                    return (
                      <tr
                        key={row.key}
                        className={`transition-colors ${
                          isPeak
                            ? 'bg-teal-50/45 dark:bg-teal-950/25'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="font-medium text-slate-900 dark:text-slate-100">{row.label}</span>
                            {row.period_months_label && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {row.period_months_label}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatNumber(row.orders_count, persianDigits)}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatMoneyRial(row.gross_revenue_rial, currencyDisplay, persianDigits)}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                          <span className={row.refunded_rial > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-slate-500'}>
                            {formatMoneyRial(row.refunded_rial, currencyDisplay, persianDigits)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-semibold text-slate-900 dark:text-slate-50 whitespace-nowrap">
                          {formatMoneyRial(row.revenue_rial, currencyDisplay, persianDigits)}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatMoneyRial(row.avg_order_value_rial, currencyDisplay, persianDigits)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2 min-w-[96px]">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-teal-600 dark:bg-teal-400"
                                style={{ width: `${Math.min(100, Math.max(0, row.share_percent))}%` }}
                              />
                            </div>
                            <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300 w-9 text-left shrink-0">
                              {formatPercent(row.share_percent, persianDigits)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5 text-left whitespace-nowrap">
                          {row.growth_percent === null ? (
                            <span className="text-slate-400 dark:text-slate-500">—</span>
                          ) : (
                            <span
                              dir="ltr"
                              className={`text-xs font-semibold tabular-nums ${
                                row.growth_percent > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : row.growth_percent < 0
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {formatPercent(row.growth_percent, persianDigits, true)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-50/90 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <tr>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">جمع کل / میانگین</td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {formatNumber(summary.totalOrders, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {formatMoneyRial(summary.totalGross, currencyDisplay, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {formatMoneyRial(summary.totalRefunded, currencyDisplay, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-teal-800 dark:text-teal-300 whitespace-nowrap">
                      {formatMoneyRial(summary.totalNet, currencyDisplay, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {formatMoneyRial(summary.avgOrderValue, currencyDisplay, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      {formatPercent(100, persianDigits)}
                    </td>
                    <td className="py-2.5 px-3.5 text-left text-slate-400 dark:text-slate-500">—</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </Surface>
  );
}
