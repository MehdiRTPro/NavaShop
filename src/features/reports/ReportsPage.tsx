import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import {
  JALALI_RANGE_LABELS,
  JalaliRangeFilter,
  appendJalaliRangeQuery,
  type JalaliRangeValue,
} from '../../components/charts/JalaliRangeFilter';
import {
  ConversionFunnelChart,
  type ConversionFunnelData,
  type FunnelRangeOption,
  type FunnelRangeResponse,
} from '../../components/charts/ConversionFunnelChart';
import { MonthlySalesChart, type SalesSeriesPoint } from '../../components/charts/MonthlySalesChart';
import { RevenueAnalysisPanel, type RevenueAnalysisData } from '../../components/charts/RevenueAnalysisPanel';
import { ReportsKpiStrip, type SalesReportSummary } from '../../components/charts/ReportsKpiStrip';
import { TopProductsAnalysis, type TopProductItem } from '../../components/charts/TopProductsAnalysis';
import { apiDownloadBlob, apiFetch } from '../../lib/api';
import { formatMoneyRial, formatNumber } from '../../lib/money';
import { PageLoadingState } from '../../components/ui/loading';
import { Button, ErrorBanner, Select, Surface } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { ORDER_STATUS_META, type OrderStatus } from '../orders/OrdersPage';

type GroupByOption = 'hour' | 'day' | 'week' | 'month' | 'quarter';

interface SalesReportResponse {
  period?: {
    preset: JalaliRangeValue['preset'];
    label: string;
    from_iso: string;
    to_iso: string;
    group_by: GroupByOption;
  };
  summary?: SalesReportSummary;
  timeseries: SalesSeriesPoint[];
  revenue_analysis?: RevenueAnalysisData;
  conversion_funnel?: ConversionFunnelData;
  status_counts: { status: OrderStatus; count: number }[];
  top_products: TopProductItem[];
  top_customers: { id: string; full_name: string; email: string; orders_count: number; total_spent_rial: number }[];
  coupon_usage: { code: string; discount_type: string; amount: number; usage_count: number; usage_limit: number | null }[];
}

const GRANULARITY_TITLES: Record<GroupByOption, { title: string; subtitle: string }> = {
  quarter: {
    title: 'تحلیل فروش فصلی (تقویم جلالی)',
    subtitle: 'روند درآمد خالص و تعداد سفارش‌ها به تفکیک فصول سال شمسی',
  },
  month: {
    title: 'تحلیل فروش ماهانه (تقویم جلالی)',
    subtitle: 'روند درآمد خالص و تعداد سفارش‌ها به تفکیک ماه‌های شمسی',
  },
  week: {
    title: 'تحلیل فروش هفتگی (تقویم جلالی)',
    subtitle: 'روند درآمد خالص و تعداد سفارش‌ها به تفکیک هفته‌های شمسی',
  },
  day: {
    title: 'تحلیل فروش روزانه (تقویم جلالی)',
    subtitle: 'روند درآمد خالص و تعداد سفارش‌ها به تفکیک روزهای شمسی',
  },
  hour: {
    title: 'تحلیل فروش ساعتی (تقویم جلالی)',
    subtitle: 'روند درآمد خالص و تعداد سفارش‌ها به تفکیک ساعات روز',
  },
};

function inferGroupBy(range: JalaliRangeValue): GroupByOption {
  if (range.preset === 'today') return 'hour';
  if (range.preset === 'this_week' || range.preset === 'this_month') return 'day';
  if (range.preset === 'custom' && range.fromIso && range.toIso) {
    const diffDays = Math.max(
      1,
      Math.ceil(Math.abs(new Date(range.toIso).getTime() - new Date(range.fromIso).getTime()) / (86400 * 1000)),
    );
    if (diffDays <= 1) return 'hour';
    if (diffDays <= 45) return 'day';
    if (diffDays <= 120) return 'week';
  }
  return 'month';
}

export function ReportsPage() {
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const [range, setRange] = useState<JalaliRangeValue>({ preset: 'this_year', fromIso: null, toIso: null });
  const [groupBy, setGroupBy] = useState<GroupByOption>('month');
  const [funnelRange, setFunnelRange] = useState<FunnelRangeOption | null>(null);
  const [csvExporting, setCsvExporting] = useState(false);

  const handleRangeChange = (next: JalaliRangeValue) => {
    setRange(next);
    setGroupBy(inferGroupBy(next));
  };

  const queryParams = new URLSearchParams({ group_by: groupBy, calendar: 'jalali' });
  appendJalaliRangeQuery(queryParams, range);
  const queryString = queryParams.toString();

  const query = useQuery({
    queryKey: ['admin-reports-sales', groupBy, range.preset, range.fromIso, range.toIso],
    queryFn: () => apiFetch<{ data: SalesReportResponse }>(`/api/v1/admin/reports/sales?${queryString}`),
  });

  const funnelQuery = useQuery({
    queryKey: ['admin-reports-sales-funnel', funnelRange],
    enabled: Boolean(funnelRange),
    queryFn: () =>
      apiFetch<{ data: FunnelRangeResponse }>(`/api/v1/admin/reports/sales/funnel?range=${funnelRange}`).then(
        (r) => r.data,
      ),
  });

  const handleExportCsv = async () => {
    if (csvExporting) return;
    setCsvExporting(true);
    try {
      await apiDownloadBlob('/api/v1/admin/reports/export.csv', 'orders-report.csv');
      notify('گزارش CSV فروش دانلود شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در دانلود گزارش CSV', 'error');
    } finally {
      setCsvExporting(false);
    }
  };

  const chartCopy = GRANULARITY_TITLES[groupBy];
  const reportData = query.data?.data;
  const timeframeLabel = reportData?.period?.label || JALALI_RANGE_LABELS[range.preset];
  const fallbackTotalRevenue = (reportData?.timeseries || []).reduce((acc, p) => acc + p.revenue_rial, 0);
  const fallbackTotalOrders = (reportData?.timeseries || []).reduce((acc, p) => acc + p.orders_count, 0);
  const summary: SalesReportSummary = reportData?.summary ?? {
    net_revenue_rial: fallbackTotalRevenue,
    previous_revenue_rial: 0,
    total_orders: fallbackTotalOrders,
    paid_orders: fallbackTotalOrders,
    previous_orders: 0,
    avg_order_value_rial: fallbackTotalOrders > 0 ? Math.round(fallbackTotalRevenue / fallbackTotalOrders) : 0,
    previous_avg_order_value_rial: 0,
    unique_customers: reportData?.top_customers.length ?? 0,
    previous_unique_customers: 0,
    revenue_growth_percent: null,
    orders_growth_percent: null,
    aov_growth_percent: null,
    customers_growth_percent: null,
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">گزارش‌های فروش و عملکرد</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              تحلیل فروش بر اساس تقویم جلالی (شمسی)، محصولات پرفروش و خروجی اکسل CSV
            </p>
          </div>
          <Button variant="primary" size="sm" type="button" loading={csvExporting} onClick={handleExportCsv}>
            <Download className="w-4 h-4" />
            خروجی CSV اکسل
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <JalaliRangeFilter
            value={range}
            onChange={handleRangeChange}
            persianDigits={settings.persian_digits}
            activeRangeLabel={reportData?.period?.label}
          />
          <div className="flex items-center gap-2">
            <Select
              aria-label="بازه تفکیک نمودار"
              className="w-auto min-w-[148px] min-h-[36px] py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700/80"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByOption)}
            >
              <option value="hour">تفکیک ساعتی</option>
              <option value="day">تفکیک روزانه</option>
              <option value="week">تفکیک هفتگی</option>
              <option value="month">تفکیک ماهانه (شمسی)</option>
              <option value="quarter">تفکیک فصلی (شمسی)</option>
            </Select>
          </div>
        </div>
      </div>

      {query.isLoading ? (
        <PageLoadingState
          variant="dashboard"
          title="در حال محاسبه گزارش‌های فروش..."
          subtitle="آمار درآمد جلالی، محصولات پرفروش و مشتریان برتر در حال آماده‌سازی است"
        />
      ) : query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : (
        <>
          {/* KPI Summary Strip */}
          <ReportsKpiStrip
            summary={summary}
            currencyDisplay={settings.currency_display}
            persianDigits={settings.persian_digits}
            timeframeLabel={timeframeLabel}
          />

          {/* Recharts Jalali Revenue Timeseries */}
          <MonthlySalesChart
            title={chartCopy.title}
            subtitle={chartCopy.subtitle}
            data={reportData?.timeseries || []}
            currencyDisplay={settings.currency_display}
            persianDigits={settings.persian_digits}
            height={320}
          />

          {/* Monthly & Quarterly Revenue Analysis Chart & Table */}
          <RevenueAnalysisPanel
            data={reportData?.revenue_analysis}
            currencyDisplay={settings.currency_display}
            persianDigits={settings.persian_digits}
            defaultPeriod="quarterly"
            height={290}
          />

          {/* Shopping Cart Conversion Funnel Chart */}
          <ConversionFunnelChart
            data={funnelRange ? (funnelQuery.data?.funnel ?? reportData?.conversion_funnel) : reportData?.conversion_funnel}
            persianDigits={settings.persian_digits}
            timeframeLabel={funnelRange ? funnelQuery.data?.label : timeframeLabel}
            selectedRange={funnelRange}
            onRangeChange={setFunnelRange}
            loading={Boolean(funnelRange) && funnelQuery.isFetching}
          />

          {/* Recharts Top Products & Customer Favorites Analysis */}
          <TopProductsAnalysis
            products={reportData?.top_products || []}
            currencyDisplay={settings.currency_display}
            persianDigits={settings.persian_digits}
            canLinkProducts={hasPermission('products.view')}
            timeframeLabel={timeframeLabel}
          />

          {/* Order Status Breakdown & Top Customers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <Surface className="p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تفکیک وضعیت سفارش‌ها</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {query.data?.data.status_counts.map((s) => (
                  <div key={s.status} className="p-3 border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/40 rounded-lg">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{ORDER_STATUS_META[s.status]?.label || s.status}</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                      {formatNumber(s.count, settings.persian_digits)}
                    </p>
                  </div>
                ))}
              </div>
            </Surface>

            <Surface className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">مشتریان برتر</h2>
              </div>
              {!query.data?.data.top_customers.length ? (
                <p className="p-5 text-sm text-slate-500 dark:text-slate-400">هنوز مشتری فعالی ثبت نشده است.</p>
              ) : (
                <table className="w-full text-sm text-right">
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {query.data.data.top_customers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{c.full_name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{c.email}</p>
                        </td>
                        <td className="py-2.5 px-4 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatNumber(c.orders_count, settings.persian_digits)} سفارش
                        </td>
                        <td className="py-2.5 px-4 font-semibold tabular-nums text-left text-slate-900 dark:text-slate-100">
                          {formatMoneyRial(c.total_spent_rial, settings.currency_display, settings.persian_digits)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Surface>
          </div>
        </>
      )}
    </div>
  );
}
