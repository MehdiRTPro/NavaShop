import { useIsFetching } from '@tanstack/react-query';

export type PageLoadingVariant = 'table' | 'detail' | 'dashboard' | 'form' | 'editor';

const CARD_SURFACE_CLS = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl';

interface BrandSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Refined dual-ring geometric spinner in primary teal accent.
 */
export function BrandSpinner({ size = 'md', className = '' }: BrandSpinnerProps) {
  const dim = size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-12 h-12' : 'w-8 h-8';
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${dim} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 40 40" className="w-full h-full">
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="62 40"
          className="text-teal-700 dark:text-teal-400 origin-center nv-orbit-spin"
        />
        <circle
          cx="20"
          cy="20"
          r="10"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="30 35"
          className="text-teal-500/70 dark:text-teal-300/70 origin-center nv-orbit-spin-reverse"
        />
      </svg>
    </span>
  );
}

/**
 * Slim global top progress bar shown whenever React Query fetches page data.
 */
export function TopFetchProgressBar() {
  const isFetching = useIsFetching();
  if (isFetching === 0) return null;

  return (
    <div
      className="fixed top-0 inset-x-0 z-50 h-0.5 bg-slate-200/60 dark:bg-slate-800/80 overflow-hidden pointer-events-none no-print"
      role="progressbar"
      aria-label="در حال بارگذاری اطلاعات"
      aria-busy="true"
    >
      <div className="h-full w-1/2 bg-teal-600 dark:bg-teal-400 nv-progress-bar rounded-full" />
    </div>
  );
}

export function ShimmerBar({ className = '' }: { className?: string }) {
  return <div className={`nv-shimmer rounded-md ${className}`} aria-hidden="true" />;
}

interface LoadingBannerProps {
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export function LoadingStatusHeader({
  title = 'در حال دریافت اطلاعات...',
  subtitle = 'لطفاً چند لحظه شکیبا باشید',
  compact = false,
}: LoadingBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 ${
        compact ? 'px-4 py-3' : 'px-5 py-4'
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BrandSpinner size={compact ? 'sm' : 'md'} />
          <div className="min-w-0">
            <p className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-slate-800 dark:text-slate-100 truncate`}>
              {title}
            </p>
            {!compact && subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="hidden sm:block w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
          <div className="h-full w-1/2 bg-teal-700 dark:bg-teal-400 nv-progress-bar rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function PageLoadingState({
  title = 'در حال دریافت اطلاعات صفحه...',
  subtitle = 'اطلاعات به‌صورت ایمن در حال بارگذاری است',
  variant = 'table',
  rows = 6,
  cols = 5,
}: {
  title?: string;
  subtitle?: string;
  variant?: PageLoadingVariant;
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className={`${CARD_SURFACE_CLS} overflow-hidden`}>
        <LoadingStatusHeader title={title} subtitle={subtitle} />

        {variant === 'table' && <TableShimmerBody rows={rows} cols={cols} />}

        {variant === 'detail' && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <ShimmerBar className="h-5 w-44" />
                <ShimmerBar className="h-3.5 w-72 max-w-full" />
              </div>
              <TableShimmerBody rows={4} cols={4} inset={false} />
            </div>
            <div className="space-y-4 border-t lg:border-t-0 lg:border-r border-slate-100 dark:border-slate-800 pt-4 lg:pt-0 lg:pr-5">
              <ShimmerBar className="h-5 w-32" />
              <div className="space-y-2.5">
                <ShimmerBar className="h-4 w-full" />
                <ShimmerBar className="h-4 w-5/6" />
                <ShimmerBar className="h-4 w-2/3" />
                <ShimmerBar className="h-4 w-3/4" />
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <ShimmerBar className="h-9 w-full rounded-lg" />
                <ShimmerBar className="h-9 w-2/3 rounded-lg" />
              </div>
            </div>
          </div>
        )}

        {variant === 'editor' && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <ShimmerBar className="h-10 w-full rounded-lg" />
              <ShimmerBar className="h-8 w-3/4 rounded-lg" />
              <ShimmerBar className="h-64 w-full rounded-xl" />
            </div>
            <div className="space-y-4 border-t lg:border-t-0 lg:border-r border-slate-100 dark:border-slate-800 pt-4 lg:pt-0 lg:pr-5">
              <ShimmerBar className="h-5 w-28" />
              <ShimmerBar className="h-10 w-full rounded-lg" />
              <ShimmerBar className="h-10 w-full rounded-lg" />
              <ShimmerBar className="h-32 w-full rounded-xl" />
            </div>
          </div>
        )}

        {variant === 'form' && (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="space-y-2">
                  <ShimmerBar className="h-3.5 w-28" />
                  <ShimmerBar className="h-10 w-full rounded-lg" />
                </div>
              ))}
            </div>
            <div className="pt-2 flex justify-end">
              <ShimmerBar className="h-10 w-36 rounded-lg" />
            </div>
          </div>
        )}

        {variant === 'dashboard' && (
          <div className="p-5 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="p-4 rounded-lg border border-slate-100 dark:border-slate-800 space-y-2.5">
                  <ShimmerBar className="h-3.5 w-24" />
                  <ShimmerBar className="h-6 w-36" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <TableShimmerBody rows={4} cols={3} inset={false} />
              <TableShimmerBody rows={4} cols={2} inset={false} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function TableShimmerBody({
  rows = 5,
  cols = 5,
  inset = true,
}: {
  rows?: number;
  cols?: number;
  inset?: boolean;
}) {
  const widths = ['w-4/5', 'w-2/3', 'w-1/2', 'w-3/4', 'w-3/5', 'w-2/5', 'w-1/3'];

  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className={`grid items-center gap-4 ${inset ? 'px-4 py-3.5' : 'py-3'}`}
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, cIdx) => {
            const wCls = widths[(rIdx + cIdx) % widths.length];
            if (cIdx === 0) {
              return (
                <div key={cIdx} className="space-y-1.5">
                  <ShimmerBar className={`h-3.5 ${wCls}`} />
                  <ShimmerBar className="h-2.5 w-1/2 opacity-75" />
                </div>
              );
            }
            return <ShimmerBar key={cIdx} className={`h-3.5 ${wCls}`} />;
          })}
        </div>
      ))}
    </div>
  );
}

export function FullScreenLoader({
  title = 'در حال آماده‌سازی پنل مدیریت...',
  subtitle = 'در حال بررسی نشست و بارگذاری تنظیمات فروشگاه',
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className={`${CARD_SURFACE_CLS} w-full max-w-md p-7 space-y-6`}>
        <div className="flex flex-col items-center text-center gap-4">
          <BrandSpinner size="lg" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">{title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full w-1/2 bg-teal-700 dark:bg-teal-400 nv-progress-bar rounded-full" />
        </div>

        <div className="space-y-2.5 pt-1">
          <ShimmerBar className="h-3.5 w-full" />
          <ShimmerBar className="h-3.5 w-4/5 mx-auto" />
        </div>
      </div>
    </div>
  );
}
