import { useId, useMemo, useState, type ReactNode } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useResolvedTheme } from '../../app/theme-context';
import { EmptyState, Surface } from '../ui/primitives';
import {
  formatMoneyRial,
  formatNumber,
  rialToDisplayAmount,
  toPersianDigits,
  type CurrencyDisplay,
} from '../../lib/money';

export interface SalesSeriesPoint {
  key: string;
  label: string;
  short_label?: string;
  orders_count: number;
  revenue_rial: number;
}

export interface MonthlySalesChartProps {
  title: string;
  subtitle?: string;
  data: SalesSeriesPoint[];
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  headerActions?: ReactNode;
  height?: number;
}

interface ChartPoint extends SalesSeriesPoint {
  xLabel: string;
  displayRevenue: number;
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

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartPoint }>;
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
}

function SalesChartTooltip({ active, payload, currencyDisplay, persianDigits }: ChartTooltipProps) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-sm text-right space-y-1 min-w-[175px]"
    >
      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">درآمد خالص:</span>
        <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
          {formatMoneyRial(item.revenue_rial, currencyDisplay, persianDigits)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-slate-500 dark:text-slate-400">تعداد سفارش:</span>
        <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
          {formatNumber(item.orders_count, persianDigits)} سفارش
        </span>
      </div>
    </div>
  );
}

export function MonthlySalesChart({
  title,
  subtitle,
  data,
  currencyDisplay,
  persianDigits,
  emptyTitle = 'داده‌ای در این بازه ثبت نشده است',
  emptyDescription = 'پس از ثبت و تایید سفارش‌ها، روند فروش در این نمودار نمایش داده می‌شود.',
  headerActions,
  height = 300,
}: MonthlySalesChartProps) {
  const [chartType, setChartType] = useState<'area' | 'bar'>('area');
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === 'dark';
  const rawGradientId = useId().replace(/:/g, '');
  const gradientId = `nv-sales-grad-${rawGradientId}`;

  const chartData = useMemo<ChartPoint[]>(
    () =>
      data.map((d) => ({
        ...d,
        xLabel: d.short_label || d.label,
        displayRevenue: rialToDisplayAmount(d.revenue_rial, currencyDisplay),
      })),
    [data, currencyDisplay],
  );

  const summary = useMemo(() => {
    let totalRevenueRial = 0;
    let totalOrders = 0;
    let peak: ChartPoint | null = null;
    for (const p of chartData) {
      totalRevenueRial += p.revenue_rial;
      totalOrders += p.orders_count;
      if (!peak || p.revenue_rial > peak.revenue_rial) {
        peak = p;
      }
    }
    const avgRevenueRial = chartData.length > 0 ? Math.round(totalRevenueRial / chartData.length) : 0;
    return {
      totalRevenueRial,
      totalOrders,
      avgRevenueRial,
      peak: peak && peak.revenue_rial > 0 ? peak : null,
    };
  }, [chartData]);

  const hasAnyActivity = summary.totalRevenueRial > 0 || summary.totalOrders > 0;
  const strokeColor = isDark ? '#2dd4bf' : '#0f766e';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const unitLabel = currencyDisplay === 'toman' ? 'تومان' : 'ریال';

  return (
    <Surface className="p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {subtitle} · واحد محور عمودی: {unitLabel}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerActions}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="نوع نمودار فروش"
          >
            <button
              type="button"
              onClick={() => setChartType('area')}
              aria-pressed={chartType === 'area'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                chartType === 'area'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              روند مساحتی
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              aria-pressed={chartType === 'bar'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                chartType === 'bar'
                  ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              نمودار ستونی
            </button>
          </div>
        </div>
      </div>

      {chartData.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 pb-2 border-y border-slate-100 dark:border-slate-800 text-xs">
          <div className="space-y-1">
            <p className="text-slate-500 dark:text-slate-400">مجموع درآمد بازه</p>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatMoneyRial(summary.totalRevenueRial, currencyDisplay, persianDigits)}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-slate-500 dark:text-slate-400">تعداد کل سفارش‌ها</p>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatNumber(summary.totalOrders, persianDigits)} سفارش
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-slate-500 dark:text-slate-400">
              {summary.peak ? `بیشترین درآمد (${summary.peak.label})` : 'میانگین هر دوره'}
            </p>
            <p className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
              {formatMoneyRial(summary.peak ? summary.peak.revenue_rial : summary.avgRevenueRial, currencyDisplay, persianDigits)}
            </p>
          </div>
        </div>
      )}

      {!chartData.length || !hasAnyActivity ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div dir="ltr" className="w-full min-w-0" style={{ height }}>
          <ResponsiveContainer width="100%" height={height} minWidth={0} initialDimension={{ width: 640, height }}>
            {chartType === 'area' ? (
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={strokeColor} stopOpacity={isDark ? 0.28 : 0.22} />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="xLabel"
                  tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={16}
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
                  content={<SalesChartTooltip currencyDisplay={currencyDisplay} persianDigits={persianDigits} />}
                />
                <Area
                  type="monotone"
                  dataKey="displayRevenue"
                  name="درآمد خالص"
                  stroke={strokeColor}
                  strokeWidth={2.25}
                  fill={`url(#${gradientId})`}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0f172a' : '#ffffff', fill: strokeColor }}
                />
              </AreaChart>
            ) : (
              <BarChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }} maxBarSize={42}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="xLabel"
                  tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={16}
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
                  content={<SalesChartTooltip currencyDisplay={currencyDisplay} persianDigits={persianDigits} />}
                />
                <Bar dataKey="displayRevenue" name="درآمد خالص" fill={strokeColor} radius={[6, 6, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Surface>
  );
}
