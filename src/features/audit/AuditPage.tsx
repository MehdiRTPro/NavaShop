import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/auth-context';
import { EmptyState, ErrorBanner, Input, PaginationBar, SkeletonRows, Surface } from '../../components/ui/primitives';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { LiveSystemLogsPanel } from './LiveSystemLogsPanel';

interface AuditRow {
  id: string;
  actor_type: string;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip: string;
  request_id: string;
  diff: Record<string, unknown>;
  created_at: string;
}

export function AuditPage() {
  const { settings } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-audit', page, actionFilter],
    queryFn: () =>
      apiFetch<PaginatedResult<AuditRow>>(
        `/api/v1/admin/audit-logs?page=${page}&limit=25${actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : ''}`,
      ),
  });

  const handleLiveAuditReceived = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['admin-audit'] });
  }, [queryClient]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">گزارش ممیزی، امنیت و مانیتورینگ زنده</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          پایش زنده لاگ‌های سیستمی و ترافیک امنیتی هم‌زمان با ثبت تغییرناپذیر (Append-only) رویدادهای ممیزی
        </p>
      </div>

      <LiveSystemLogsPanel
        persianDigits={settings.persian_digits}
        onAuditEventReceived={handleLiveAuditReceived}
      />

      <Surface>
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تاریخچه تغییرناپذیر ممیزی (Audit Trail)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">کلیه رخدادهای حساس ثبت‌شده در پایگاه داده</p>
          </div>
          <Input
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="فیلتر بر اساس رویداد (مثلاً orders. یا auth.)..."
            className="max-w-sm"
          />
        </div>

        {error ? (
          <div className="p-4">
            <ErrorBanner message="خطا در دریافت گزارش ممیزی" onRetry={() => refetch()} />
          </div>
        ) : isLoading ? (
          <SkeletonRows rows={6} cols={5} />
        ) : !data?.data.length ? (
          <EmptyState title="رویدادی ثبت نشده است" description="رویدادهای امنیتی و عملیاتی به صورت خودکار اینجا ثبت می‌شوند." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-medium">زمان (جلالی)</th>
                    <th className="px-4 py-3 font-medium">عامل</th>
                    <th className="px-4 py-3 font-medium">رویداد</th>
                    <th className="px-4 py-3 font-medium">منبع</th>
                    <th className="px-4 py-3 font-medium">خلاصه تغییرات</th>
                    <th className="px-4 py-3 font-medium">شناسه پیگیری</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.data.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatJalaliDateTime(row.created_at, settings.persian_digits)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-200" dir="ltr">
                        {row.actor_email || row.actor_type}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-900 dark:text-slate-100" dir="ltr">{row.action}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                        {row.resource_type}{row.resource_id ? `:${row.resource_id}` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate" dir="ltr">
                        {JSON.stringify(row.diff)}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-500 dark:text-slate-400" dir="ltr">{row.request_id || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={data.meta.page}
              totalPages={data.meta.total_pages}
              total={data.meta.total}
              persianDigits={settings.persian_digits}
              onPageChange={setPage}
            />
          </>
        )}
      </Surface>
    </div>
  );
}
