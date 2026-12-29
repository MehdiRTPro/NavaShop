import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/auth-context';
import {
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
import { PageLoadingState } from '../../components/ui/loading';
import { EmptyState, ErrorBanner, StatusText, Surface } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyRial, formatNumber } from '../../lib/money';

interface DashboardPeriodSummary extends SalesReportSummary {
  preset: JalaliRangeValue['preset'];
  label: string;
  from_iso: string;
  to_iso: string;
  new_customers: number;
}

interface DashboardData {
  kpis: {
    today_revenue_rial: number;
    week_revenue_rial: number;
    month_revenue_rial: number;
    awaiting_processing_count: number;
    low_stock_count: number;
    new_customers_30d: number;
  };
  period_summary?: DashboardPeriodSummary;
  monthly_sales?: SalesSeriesPoint[];
  revenue_analysis?: RevenueAnalysisData;
  conversion_funnel?: ConversionFunnelData;
  recent_orders: {
    id: string;
    order_number: string;
    status: string;
    total_rial: number;
    created_at: string;
    customer_name: string;
  }[];
  pending_comments: {
    id: string;
    author_name: string;
    body: string;
    created_at: string;
    post_title: string;
  }[];
}

const ORDER_STATUS_META: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info' }> = {
  pending_payment: { label: 'در انتظار پرداخت', tone: 'warning' },
  processing: { label: 'در حال پردازش', tone: 'info' },
  on_hold: { label: 'معلق', tone: 'warning' },
  completed: { label: 'تکمیل شده', tone: 'success' },
  cancelled: { label: 'لغو شده', tone: 'danger' },
  refunded: { label: 'مسترد شده', tone: 'neutral' },
  failed: { label: 'ناموفق', tone: 'danger' },
};

export function DashboardPage() {
  const { settings, hasPermission } = useAuth();
  const [chartMonths, setChartMonths] = useState<6 | 12>(6);
  const [jalaliRange, setJalaliRange] = useState<JalaliRangeValue | null>(null);
  const [funnelRange, setFunnelRange] = useState<FunnelRangeOption | null>(null);

  const queryParams = new URLSearchParams();
  if (jalaliRange) {
    appendJalaliRangeQuery(queryParams, jalaliRange);
  } else {
    queryParams.set('months', String(chartMonths));
  }
  const queryUrl = `/api/v1/admin/reports/dashboard?${queryParams.toString()}`;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-dashboard', jalaliRange ? jalaliRange.preset : `months-${chartMonths}`, jalaliRange?.fromIso, jalaliRange?.toIso],
    queryFn: () => apiFetch<{ data: DashboardData }>(queryUrl).then((r) => r.data),
  });

  const funnelQuery = useQuery({
    queryKey: ['admin-dashboard-funnel', funnelRange],
    enabled: Boolean(funnelRange),
    queryFn: () =>
      apiFetch<{ data: FunnelRangeResponse }>(`/api/v1/admin/reports/dashboard/funnel?range=${funnelRange}`).then(
        (r) => r.data,
      ),
  });

  if (error) {
    return <ErrorBanner message={error instanceof Error ? error.message : 'خطا در بارگذاری داشبورد'} onRetry={() => refetch()} />;
  }

  const kpis = data?.kpis;
  const periodSummary = data?.period_summary;
  const chartTitle = periodSummary ? `تحلیل فروش — ${periodSummary.label}` : 'تحلیل فروش ماهانه';
  const chartSubtitle = periodSummary
    ? `روند درآمد خالص فروشگاه بر اساس تقویم جلالی (${periodSummary.label})`
    : `روند درآمد خالص فروشگاه در ${formatNumber(chartMonths, settings.persian_digits)} ماه اخیر (تقویم جلالی)`;

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">پیشخوان مدیریت</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">خلاصه وضعیت فروش، سفارش‌ها، انبار و دیدگاه‌ها</p>
          </div>
          <div className="flex items-center gap-3">
            {hasPermission('products.create') && (
              <Link
                to="/products/new"
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
              >
                افزودن محصول
              </Link>
            )}
            {hasPermission('blog.create') && (
              <Link
                to="/blog/posts/new"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 dark:bg-teal-600 text-white hover:bg-teal-800 dark:hover:bg-teal-500 whitespace-nowrap shrink-0 transition-colors"
              >
                نوشتن مقاله جدید
              </Link>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <JalaliRangeFilter
            value={jalaliRange}
            onChange={(next) => setJalaliRange(next)}
            persianDigits={settings.persian_digits}
            activeRangeLabel={periodSummary?.label}
          />
          {jalaliRange && (
            <button
              type="button"
              onClick={() => setJalaliRange(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              بازگشت به نمای پیش‌فرض
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <PageLoadingState
          variant="dashboard"
          title="در حال دریافت خلاصه وضعیت فروشگاه..."
          subtitle="آمار فروش، سفارش‌های اخیر و دیدگاه‌ها در حال بارگذاری است"
        />
      ) : (
        <>
          {periodSummary ? (
            <div className="space-y-4">
              <ReportsKpiStrip
                summary={periodSummary}
                currencyDisplay={settings.currency_display}
                persianDigits={settings.persian_digits}
                timeframeLabel={periodSummary.label}
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Surface className="p-4 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">سفارش‌های در جریان</span>
                  <span className="text-lg font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                    {formatNumber(kpis?.awaiting_processing_count || 0, settings.persian_digits)}
                  </span>
                </Surface>
                <Surface className="p-4 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">کالاهای کم‌موجود</span>
                  <span className="text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                    {formatNumber(kpis?.low_stock_count || 0, settings.persian_digits)}
                  </span>
                </Surface>
                <Surface className="p-4 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">مشتریان جدید ({periodSummary.label})</span>
                  <span className="text-lg font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                    {formatNumber(periodSummary.new_customers, settings.persian_digits)}
                  </span>
                </Surface>
              </div>
            </div>
          ) : (
            /* KPI Strip */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Surface className="p-5 space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">فروش امروز</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatMoneyRial(kpis?.today_revenue_rial || 0, settings.currency_display, settings.persian_digits)}
                </p>
              </Surface>
              <Surface className="p-5 space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">فروش ۷ روز اخیر</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatMoneyRial(kpis?.week_revenue_rial || 0, settings.currency_display, settings.persian_digits)}
                </p>
              </Surface>
              <Surface className="p-5 space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">فروش ۳۰ روز اخیر</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatMoneyRial(kpis?.month_revenue_rial || 0, settings.currency_display, settings.persian_digits)}
                </p>
              </Surface>
              <Surface className="p-5 space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">سفارش‌های در جریان</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatNumber(kpis?.awaiting_processing_count || 0, settings.persian_digits)}
                </p>
              </Surface>
              <Surface className="p-5 space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">کالاهای کم‌موجود</p>
                <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                  {formatNumber(kpis?.low_stock_count || 0, settings.persian_digits)}
                </p>
              </Surface>
              <Surface className="p-5 space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">مشتریان جدید (۳۰ روز)</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatNumber(kpis?.new_customers_30d || 0, settings.persian_digits)}
                </p>
              </Surface>
            </div>
          )}

          {/* Monthly Sales Analysis Chart */}
          <MonthlySalesChart
            title={chartTitle}
            subtitle={chartSubtitle}
            data={data?.monthly_sales || []}
            currencyDisplay={settings.currency_display}
            persianDigits={settings.persian_digits}
            headerActions={
              <div className="flex items-center gap-2">
                {!jalaliRange && (
                  <div
                    className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
                    role="group"
                    aria-label="بازه ماهانه نمودار"
                  >
                    <button
                      type="button"
                      onClick={() => setChartMonths(6)}
                      aria-pressed={chartMonths === 6}
                      className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                        chartMonths === 6
                          ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                          : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      ۶ ماه اخیر
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMonths(12)}
                      aria-pressed={chartMonths === 12}
                      className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
                        chartMonths === 12
                          ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
                          : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      ۱۲ ماه اخیر
                    </button>
                  </div>
                )}
                {hasPermission('reports.view') && (
                  <Link
                    to="/reports"
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 px-1"
                  >
                    گزارش کامل
                  </Link>
                )}
              </div>
            }
          />

          {/* Monthly & Quarterly Revenue Analysis Chart & Table */}
          <RevenueAnalysisPanel
            data={data?.revenue_analysis}
            currencyDisplay={settings.currency_display}
            persianDigits={settings.persian_digits}
            defaultPeriod="quarterly"
            height={260}
          />

          {/* Shopping Cart Conversion Funnel Chart */}
          <ConversionFunnelChart
            data={funnelRange ? (funnelQuery.data?.funnel ?? data?.conversion_funnel) : data?.conversion_funnel}
            persianDigits={settings.persian_digits}
            timeframeLabel={
              funnelRange
                ? funnelQuery.data?.label
                : periodSummary?.label || `${formatNumber(chartMonths, settings.persian_digits)} ماه اخیر`
            }
            selectedRange={funnelRange}
            onRangeChange={setFunnelRange}
            loading={Boolean(funnelRange) && funnelQuery.isFetching}
          />

          {/* Recent Orders & Pending Comments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Surface>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">سفارش‌های اخیر</h2>
                {hasPermission('orders.view') && (
                  <Link to="/orders" className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline">
                    مشاهده همه
                  </Link>
                )}
              </div>
              {!data?.recent_orders.length ? (
                <EmptyState title="سفارشی ثبت نشده است" description="سفارش‌های مشتریان پس از ثبت از طریق API فروشگاه در این بخش نمایش داده می‌شوند." />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recent_orders.map((ord) => {
                    const st = ORDER_STATUS_META[ord.status] || { label: ord.status, tone: 'neutral' as const };
                    return (
                      <Link
                        key={ord.id}
                        to={`/orders/${ord.id}`}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">{ord.order_number}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {ord.customer_name} · {formatJalaliDateTime(ord.created_at, settings.persian_digits)}
                          </p>
                        </div>
                        <div className="text-left shrink-0 space-y-0.5">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatMoneyRial(ord.total_rial, settings.currency_display, settings.persian_digits)}
                          </p>
                          <StatusText tone={st.tone} label={st.label} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </Surface>

            <Surface>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">دیدگاه‌های در انتظار تایید</h2>
                {hasPermission('blog.comments_moderate') && (
                  <Link to="/blog/comments" className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline">
                    صف بررسی
                  </Link>
                )}
              </div>
              {!data?.pending_comments.length ? (
                <EmptyState title="دیدگاه معلقی وجود ندارد" description="تمامی دیدگاه‌های وبلاگ بررسی شده‌اند." />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.pending_comments.map((c) => (
                    <div key={c.id} className="px-5 py-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{c.author_name}</span>
                        <span className="tabular-nums">{formatJalaliDateTime(c.created_at, settings.persian_digits)}</span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-2">{c.body}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">در نوشته: {c.post_title}</p>
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          </div>
        </>
      )}
    </div>
  );
}
