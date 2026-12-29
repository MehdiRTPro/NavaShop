import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { formatNumber } from '../../lib/money';
import { Button, EmptyState, ErrorBanner, Field, Input, SkeletonRows, StatusText, Surface } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface TaxClassRow {
  id: string;
  name: string;
  slug: string;
  rate_percent: number;
  is_default: number;
}

export function TaxPage() {
  const { settings } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [rate, setRate] = useState('10');
  const [isDefault, setIsDefault] = useState(false);

  const query = useQuery({
    queryKey: ['admin-tax-classes'],
    queryFn: () => apiFetch<{ data: TaxClassRow[] }>('/api/v1/admin/tax'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/tax', {
        method: 'POST',
        body: JSON.stringify({ name, rate_percent: Number(rate), is_default: isDefault }),
      }),
    onSuccess: () => {
      setName('');
      setRate('10');
      setIsDefault(false);
      qc.invalidateQueries({ queryKey: ['admin-tax-classes'] });
      notify('کلاس مالیاتی ایجاد شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ایجاد کلاس مالیاتی', 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/tax/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-tax-classes'] });
      notify('کلاس مالیاتی حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">کلاس‌های مالیاتی</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">مدیریت نرخ مالیات بر ارزش افزوده و کالاهای معاف از مالیات</p>
      </div>

      <Surface className="p-5">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
        >
          <div className="w-full sm:w-64">
            <Field label="عنوان کلاس مالیاتی" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: نرخ استاندارد ۱۰٪" />
            </Field>
          </div>
          <div className="w-36">
            <Field label="درصد مالیات" required>
              <Input dir="ltr" type="number" step="0.5" value={rate} onChange={(e) => setRate(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 pb-2.5 cursor-pointer">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
            کلاس پیش‌فرض
          </label>
          <Button type="submit" loading={createMut.isPending} disabled={name.trim().length < 2}>
            <Plus className="w-4 h-4" />
            افزودن
          </Button>
        </form>
      </Surface>

      <Surface className="overflow-hidden">
        {query.isLoading ? (
          <SkeletonRows rows={3} cols={4} />
        ) : query.isError ? (
          <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
        ) : !query.data?.data.length ? (
          <EmptyState title="کلاس مالیاتی تعریف نشده است" description="برای محاسبه مالیات در سبد خرید یک کلاس تعریف کنید." />
        ) : (
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-3 px-4 font-medium">عنوان</th>
                <th className="py-3 px-4 font-medium">نرخ مالیات</th>
                <th className="py-3 px-4 font-medium">وضعیت</th>
                <th className="py-3 px-4 font-medium text-left">حذف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {query.data.data.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{t.name}</td>
                  <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200">{formatNumber(t.rate_percent, settings.persian_digits)}٪</td>
                  <td className="py-3 px-4">
                    {t.is_default === 1 ? <StatusText tone="info" label="پیش‌فرض فروشگاه" /> : <StatusText tone="neutral" label="معمولی" />}
                  </td>
                  <td className="py-3 px-4 text-left">
                    {t.is_default !== 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                        onClick={() => deleteMut.mutate(t.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>
    </div>
  );
}
