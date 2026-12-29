import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { EmptyState, Surface } from '../ui/primitives';
import {
  formatMoneyRial,
  formatNumber,
  rialToDisplayAmount,
  toPersianDigits,
  type CurrencyDisplay,
} from '../../lib/money';

export interface TopProductItem {
  product_id: string;
  product_name: string;
  sku?: string;
  category_name?: string;
  qty_sold: number;
  orders_count?: number;
  unique_customers?: number;
  revenue_rial: number;
  avg_unit_price_rial?: number;
  revenue_share_percent?: number;
}

type AnalysisMetric = 'revenue' | 'qty' | 'customers';

interface ChartRow extends TopProductItem {
  shortName: string;
  metricValue: number;
}

interface TopProductsAnalysisProps {
  products: TopProductItem[];
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
  canLinkProducts?: boolean;
  timeframeLabel: string;
}

const METRIC_OPTIONS: Array<{ key: AnalysisMetric; label: string }> = [
  { key: 'revenue', label: 'درآمد فروش' },
  { key: 'qty', label: 'تعداد فروش' },
  { key: 'customers', label: 'محبوبیت مشتریان' },
];

function truncateLabel(text: string, maxLen = 22): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function formatCompactTick(value: number, metric: AnalysisMetric, persianDigits: boolean): string {
  if (!Number.isFinite(value) || value === 0) return persianDigits ? '۰' : '0';
  if (metric !== 'revenue') {
    return formatNumber(value, persianDigits);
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

function formatPercent(value: number, persianDigits: boolean): string {
  const formatted = Number.isFinite(value) ? value.toFixed(1).replace(/\.0$/, '') : '0';
  return `${persianDigits ? toPersianDigits(formatted) : formatted}٪`;
}

interface ProductTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartRow }>;
  currencyDisplay: CurrencyDisplay;
  persianDigits: boolean;
}

function ProductTooltip({ active, payload, currencyDisplay, persianDigits }: ProductTooltipProps) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div
      dir="rtl"
      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-sm text-right space-y-1.5 min-w-[210px] max-w-[280px]"
    >
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">{item.product_name}</p>
        {(item.category_name || item.sku) && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {[item.category_name, item.sku].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">درآمد کل:</span>
          <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
            {formatMoneyRial(item.revenue_rial, currencyDisplay, persianDigits)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">تعداد فروش:</span>
          <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
            {formatNumber(item.qty_sold, persianDigits)} عدد
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">مشتریان یکتا:</span>
          <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
            {formatNumber(item.unique_customers ?? item.orders_count ?? 0, persianDigits)} نفر
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">سهم از فروش:</span>
          <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
            {formatPercent(item.revenue_share_percent ?? 0, persianDigits)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TopProductsAnalysis({
  products,
  currencyDisplay,
  persianDigits,
  canLinkProducts = false,
  timeframeLabel,
}: TopProductsAnalysisProps) {
  const [metric, setMetric] = useState<AnalysisMetric>('revenue');
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === 'dark';

  const rankedProducts = useMemo(() => {
    const copy = [...products];
    copy.sort((a, b) => {
      if (metric === 'qty') return b.qty_sold - a.qty_sold || b.revenue_rial - a.revenue_rial;
      if (metric === 'customers') {
        const custDiff = (b.unique_customers ?? b.orders_count ?? 0) - (a.unique_customers ?? a.orders_count ?? 0);
        return custDiff !== 0 ? custDiff : b.qty_sold - a.qty_sold;
      }
      return b.revenue_rial - a.revenue_rial || b.qty_sold - a.qty_sold;
    });
    return copy;
  }, [products, metric]);

  const chartData = useMemo<ChartRow[]>(
    () =>
      rankedProducts.slice(0, 8).map((p) => ({
        ...p,
        shortName: truncateLabel(p.product_name, 22),
        metricValue:
          metric === 'qty'
            ? p.qty_sold
            : metric === 'customers'
              ? (p.unique_customers ?? p.orders_count ?? 0)
              : rialToDisplayAmount(p.revenue_rial, currencyDisplay),
      })),
    [rankedProducts, metric, currencyDisplay],
  );

  const summary = useMemo(() => {
    const totalRevenue = rankedProducts.reduce((acc, p) => acc + p.revenue_rial, 0);
    const totalQty = rankedProducts.reduce((acc, p) => acc + p.qty_sold, 0);
    const leader = rankedProducts[0] ?? null;
    return { totalRevenue, totalQty, leader };
  }, [rankedProducts]);

  const primaryBarColor = isDark ? '#2dd4bf' : '#0f766e';
  const secondaryBarColor = isDark ? '#14b8a6' : '#0d9488';
  const mutedBarColor = isDark ? '#334155' : '#99f6e4';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const chartHeight = Math.max(240, chartData.length * 42 + 28);

  const unitLabel =
    metric === 'revenue'
      ? currencyDisplay === 'toman'
        ? 'تومان'
        : 'ریال'
      : metric === 'qty'
        ? 'عدد'
        : 'مشتری یکتا';

  return (
    <Surface className="overflow-hidden">
      <div className="p-5 space-y-5">
        {/* Header & Metric Segmented Control */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              تحلیل محصولات پرفروش و محبوب مشتریان
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              مقایسه عملکرد کالاها در {timeframeLabel} · معیار محور افقی: {unitLabel}
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="معیار رتبه‌بندی محصولات"
          >
            {METRIC_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={metric === opt.key}
                onClick={() => setMetric(opt.key)}
                className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                  metric === opt.key
                    ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                    : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {!rankedProducts.length ? (
          <EmptyState
            title="فروش محصولی در این بازه ثبت نشده است"
            description="پس از تایید سفارش‌های مشتریان در این بازه زمانی، نمودار و جدول محصولات پرفروش نمایش داده می‌شود."
          />
        ) : (
          <>
            {/* Compact Summary Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 pb-3 border-y border-slate-100 dark:border-slate-800 text-xs">
              <div className="space-y-1">
                <p className="text-slate-500 dark:text-slate-400">مجموع فروش محصولات برتر</p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatMoneyRial(summary.totalRevenue, currencyDisplay, persianDigits)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-slate-500 dark:text-slate-400">مجموع تعداد فروخته‌شده</p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatNumber(summary.totalQty, persianDigits)} عدد
                </p>
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-slate-500 dark:text-slate-400">
                  {metric === 'customers' ? 'محبوب‌ترین محصول مشتریان' : metric === 'qty' ? 'پرتیراژترین محصول' : 'پرفروش‌ترین محصول'}
                </p>
                <p className="text-sm font-bold text-teal-700 dark:text-teal-400 truncate">
                  {summary.leader?.product_name}
                </p>
              </div>
            </div>

            {/* Recharts Horizontal Bar Chart */}
            <div dir="ltr" className="w-full min-w-0" style={{ height: chartHeight }}>
              <ResponsiveContainer width="100%" height={chartHeight} minWidth={0} initialDimension={{ width: 640, height: chartHeight }}>
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                  maxBarSize={26}
                >
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatCompactTick(Number(v), metric, persianDigits)}
                    tick={{ fill: tickColor, fontSize: 11, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    allowDecimals={metric === 'revenue'}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={150}
                    tick={{ fill: tickColor, fontSize: 12, fontFamily: 'Vazirmatn, system-ui, sans-serif' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
                    content={<ProductTooltip currencyDisplay={currencyDisplay} persianDigits={persianDigits} />}
                  />
                  <Bar dataKey="metricValue" radius={[0, 6, 6, 0]}>
                    {chartData.map((entry, idx) => (
                      <Cell
                        key={entry.product_id}
                        fill={idx === 0 ? primaryBarColor : idx < 3 ? secondaryBarColor : isDark ? '#0f766e' : '#5eead4'}
                        fillOpacity={idx < 3 ? 1 : 0.85}
                        stroke={idx >= 3 && !isDark ? mutedBarColor : 'none'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      {/* Detailed Ranking Table */}
      {rankedProducts.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-3 px-4 font-medium w-12 text-center">رتبه</th>
                <th className="py-3 px-4 font-medium">محصول</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">تعداد فروش</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">سفارش‌ها</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">مشتریان یکتا</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">درآمد کل</th>
                <th className="py-3 px-4 font-medium whitespace-nowrap">سهم فروش</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rankedProducts.map((p, index) => {
                const share = p.revenue_share_percent ?? 0;
                const barWidth = Math.min(100, Math.max(share > 0 ? 4 : 0, Math.round(share)));
                return (
                  <tr
                    key={`${p.product_id}-${p.product_name}`}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-4 text-center font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                      {formatNumber(index + 1, persianDigits)}
                    </td>
                    <td className="py-3 px-4 min-w-[200px]">
                      {canLinkProducts ? (
                        <Link
                          to={`/products/${p.product_id}`}
                          className="font-medium text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                        >
                          {p.product_name}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-900 dark:text-slate-100">{p.product_name}</span>
                      )}
                      {(p.category_name || p.sku) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {[p.category_name, p.sku].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatNumber(p.qty_sold, persianDigits)} عدد
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatNumber(p.orders_count ?? 0, persianDigits)}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatNumber(p.unique_customers ?? p.orders_count ?? 0, persianDigits)} نفر
                    </td>
                    <td className="py-3 px-4 font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatMoneyRial(p.revenue_rial, currencyDisplay, persianDigits)}
                    </td>
                    <td className="py-3 px-4 min-w-[120px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-700 dark:bg-teal-400 transition-all"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300 w-10 text-left">
                          {formatPercent(share, persianDigits)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Surface>
  );
}
