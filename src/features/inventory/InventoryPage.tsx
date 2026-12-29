import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PaginationBar,
  SkeletonRows,
  StatusText,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface StockItem {
  product_id: string;
  variation_id: string | null;
  name: string;
  sku: string | null;
  attributes_json?: string;
  manage_stock: number;
  stock_qty: number;
  low_stock_threshold: number;
}

interface MovementRow {
  id: string;
  product_name: string;
  variation_sku: string | null;
  delta: number;
  before_qty: number;
  after_qty: number;
  reason: string;
  actor_type: string;
  created_at: string;
}

export function InventoryPage() {
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const canAdjust = hasPermission('inventory.adjust');

  const [lowOnly, setLowOnly] = useState(false);
  const [movPage, setMovPage] = useState(1);
  const [adjustItem, setAdjustItem] = useState<StockItem | null>(null);
  const [delta, setDelta] = useState('0');
  const [reason, setReason] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['admin-inventory-summary', lowOnly],
    queryFn: () => apiFetch<{ data: StockItem[] }>(`/api/v1/admin/inventory?low_stock=${lowOnly}`),
  });

  const movementsQuery = useQuery({
    queryKey: ['admin-inventory-movements', movPage],
    queryFn: () => apiFetch<PaginatedResult<MovementRow>>(`/api/v1/admin/inventory/movements?page=${movPage}&limit=15`),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          product_id: adjustItem?.product_id,
          variation_id: adjustItem?.variation_id,
          delta: Number(delta),
          reason,
        }),
      }),
    onSuccess: () => {
      setAdjustItem(null);
      setDelta('0');
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin-inventory-summary'] });
      qc.invalidateQueries({ queryKey: ['admin-inventory-movements'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      notify('موجودی انبار با موفقیت تعدیل و در دفتر کل ثبت شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در تعدیل موجودی', 'error'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">موجودی انبار و دفتر گردش کالا</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">پایش کالاهای کم‌موجودی، تعدیل دستی با ثبت دلیل و تاریخچه کامل تغییرات</p>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg cursor-pointer">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
          فقط کالاهای رو به اتمام
        </label>
      </div>

      {/* Stock Summary Table */}
      <Surface className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">وضعیت فعلی موجودی</h2>
        </div>
        {summaryQuery.isLoading ? (
          <SkeletonRows rows={5} cols={4} />
        ) : summaryQuery.isError ? (
          <ErrorBanner message={(summaryQuery.error as Error).message} onRetry={() => summaryQuery.refetch()} />
        ) : !summaryQuery.data?.data.length ? (
          <EmptyState title="موردی یافت نشد" description="کالایی با این وضعیت در انبار وجود ندارد." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-3 px-4 font-medium">نام کالا</th>
                  <th className="py-3 px-4 font-medium">SKU</th>
                  <th className="py-3 px-4 font-medium">موجودی فعلی</th>
                  <th className="py-3 px-4 font-medium">آستانه هشدار</th>
                  {canAdjust && <th className="py-3 px-4 font-medium text-left">تعدیل</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summaryQuery.data.data.map((item) => {
                  const attrs = item.attributes_json ? (JSON.parse(item.attributes_json) as Record<string, string>) : null;
                  const attrText = attrs ? Object.values(attrs).join(' / ') : '';
                  return (
                    <tr key={`${item.product_id}-${item.variation_id || 'base'}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {item.name} {attrText && <span className="text-xs text-slate-500 dark:text-slate-400">({attrText})</span>}
                      </td>
                      <td dir="ltr" className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 text-right">
                        {item.sku || '—'}
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <StatusText
                          tone={item.stock_qty <= 0 ? 'danger' : item.stock_qty <= item.low_stock_threshold ? 'warning' : 'success'}
                          label={`${formatNumber(item.stock_qty, settings.persian_digits)} عدد`}
                        />
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumber(item.low_stock_threshold, settings.persian_digits)}
                      </td>
                      {canAdjust && (
                        <td className="py-3 px-4 text-left">
                          <Button variant="secondary" size="sm" onClick={() => setAdjustItem(item)}>
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            تعدیل موجودی
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Movements Ledger */}
      <Surface className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">دفتر کل گردش انبار</h2>
        </div>
        {movementsQuery.isLoading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : movementsQuery.isError ? (
          <ErrorBanner message={(movementsQuery.error as Error).message} />
        ) : !movementsQuery.data?.data.length ? (
          <EmptyState title="تراکنش انباری ثبت نشده است" description="تغییرات سفارش‌ها و تعدیل‌های دستی در این بخش ثبت می‌شوند." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-3 px-4 font-medium">محصول</th>
                    <th className="py-3 px-4 font-medium">تغییر</th>
                    <th className="py-3 px-4 font-medium">قبل / بعد</th>
                    <th className="py-3 px-4 font-medium">دلیل</th>
                    <th className="py-3 px-4 font-medium">زمان ثبت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {movementsQuery.data.data.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {m.product_name} {m.variation_sku && <span className="text-xs text-slate-500 dark:text-slate-400">({m.variation_sku})</span>}
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <StatusText
                          tone={m.delta > 0 ? 'success' : 'danger'}
                          label={`${m.delta > 0 ? '+' : ''}${formatNumber(m.delta, settings.persian_digits)}`}
                        />
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatNumber(m.before_qty, settings.persian_digits)} ← {formatNumber(m.after_qty, settings.persian_digits)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-200">{m.reason}</td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatJalaliDateTime(m.created_at, settings.persian_digits)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={movementsQuery.data.meta.page}
              totalPages={movementsQuery.data.meta.total_pages}
              total={movementsQuery.data.meta.total}
              persianDigits={settings.persian_digits}
              onPageChange={setMovPage}
            />
          </>
        )}
      </Surface>

      <Modal open={Boolean(adjustItem)} title={`تعدیل موجودی: ${adjustItem?.name || ''}`} onClose={() => setAdjustItem(null)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            adjustMut.mutate();
          }}
        >
          <p className="text-xs text-slate-500 dark:text-slate-300 tabular-nums">
            موجودی فعلی: {formatNumber(adjustItem?.stock_qty ?? 0, settings.persian_digits)} عدد
          </p>
          <Field label="مقدار تغییر (مثبت برای افزایش، منفی برای کاهش)" required>
            <Input dir="ltr" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} />
          </Field>
          <Field label="دلیل تعدیل انبار" required>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: شمارش انبارگردانی دوره پاییز" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAdjustItem(null)}>
              انصراف
            </Button>
            <Button type="submit" loading={adjustMut.isPending} disabled={Number(delta) === 0 || reason.trim().length < 3}>
              ثبت تغییر موجودی
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
