import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, Search } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDate } from '../../lib/jalali';
import { formatMoneyRial, formatNumber } from '../../lib/money';
import { Button, EmptyState, ErrorBanner, Input, PaginationBar, SkeletonRows, StatusText, Surface } from '../../components/ui/primitives';

interface CustomerItem {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_active: number;
  orders_count: number;
  total_spent_rial: number;
  created_at: string;
}

export function CustomersPage() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['admin-customers', page, search],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<PaginatedResult<CustomerItem>>(`/api/v1/admin/customers?${qs.toString()}`);
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">مشتریان فروشگاه</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">فهرست مشتریان ثبت‌نام‌شده، مجموع خرید و تاریخچه سفارش‌ها</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="جستجو نام، ایمیل یا موبایل..."
            className="pr-9"
          />
        </div>
      </div>

      {query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : (
        <Surface className="overflow-hidden">
          {query.isLoading ? (
            <SkeletonRows rows={6} cols={5} />
          ) : !query.data?.data.length ? (
            <EmptyState title="مشتری یافت نشد" description="هنوز مشتری با این مشخصات ثبت نشده است." />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-3 px-4 font-medium">نام و ایمیل</th>
                      <th className="py-3 px-4 font-medium">شماره تماس</th>
                      <th className="py-3 px-4 font-medium">تعداد سفارش</th>
                      <th className="py-3 px-4 font-medium">مجموع خرید</th>
                      <th className="py-3 px-4 font-medium">وضعیت</th>
                      <th className="py-3 px-4 font-medium">عضویت</th>
                      <th className="py-3 px-4 font-medium text-left">جزئیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {query.data.data.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3.5 px-4">
                          <Link to={`/customers/${c.id}`} className="font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 block">
                            {c.full_name}
                          </Link>
                          <span className="text-xs text-slate-500 dark:text-slate-400">{c.email}</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">{c.phone || '—'}</td>
                        <td className="py-3.5 px-4 tabular-nums text-slate-700 dark:text-slate-200">{formatNumber(c.orders_count, settings.persian_digits)}</td>
                        <td className="py-3.5 px-4 font-semibold tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                          {formatMoneyRial(c.total_spent_rial, settings.currency_display, settings.persian_digits)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText tone={c.is_active ? 'success' : 'danger'} label={c.is_active ? 'فعال' : 'مسدود'} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatJalaliDate(c.created_at, settings.persian_digits)}
                        </td>
                        <td className="py-3.5 px-4 text-left">
                          <Button variant="ghost" size="sm" onClick={() => navigate(`/customers/${c.id}`)}>
                            <Eye className="w-4 h-4" />
                            پرونده
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={query.data.meta.page}
                totalPages={query.data.meta.total_pages}
                total={query.data.meta.total}
                persianDigits={settings.persian_digits}
                onPageChange={setPage}
              />
            </>
          )}
        </Surface>
      )}
    </div>
  );
}
