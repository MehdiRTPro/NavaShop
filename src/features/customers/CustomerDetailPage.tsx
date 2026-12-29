import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Save } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyRial } from '../../lib/money';
import { PageLoadingState } from '../../components/ui/loading';
import { Button, ErrorBanner, Field, Input, StatusText, Surface, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { ORDER_STATUS_META, type OrderStatus } from '../orders/OrdersPage';

interface CustomerDetail {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_active: boolean;
  notes: string;
  created_at: string;
  addresses: {
    id: string;
    label: string;
    recipient_name: string;
    province: string;
    city: string;
    address_line: string;
    postal_code: string;
    phone: string;
    is_default: number;
  }[];
  orders: {
    id: string;
    order_number: string;
    status: OrderStatus;
    total_rial: number;
    created_at: string;
  }[];
}

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const canUpdate = hasPermission('customers.update');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');

  const query = useQuery({
    queryKey: ['admin-customer', id],
    queryFn: () => apiFetch<{ data: CustomerDetail }>(`/api/v1/admin/customers/${id}`),
    enabled: Boolean(id),
  });

  useEffect(() => {
    const c = query.data?.data;
    if (!c) return;
    setFullName(c.full_name);
    setPhone(c.phone || '');
    setIsActive(c.is_active);
    setNotes(c.notes || '');
  }, [query.data]);

  const updateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/customers/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ full_name: fullName, phone, is_active: isActive, notes }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-customer', id] });
      qc.invalidateQueries({ queryKey: ['admin-customers'] });
      notify('اطلاعات مشتری بروزرسانی شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در بروزرسانی مشتری', 'error'),
  });

  if (query.isLoading) {
    return (
      <PageLoadingState
        variant="detail"
        title="در حال دریافت پرونده مشتری..."
        subtitle="اطلاعات تماس، نشانی‌ها و تاریخچه سفارش‌ها در حال بارگذاری است"
      />
    );
  }

  if (query.isError || !query.data?.data) {
    return <ErrorBanner message={(query.error as Error)?.message || 'مشتری یافت نشد'} onRetry={() => query.refetch()} />;
  }

  const cust = query.data.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate('/customers')}>
          <ArrowRight className="w-4 h-4" />
          بازگشت
        </Button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">{cust.full_name}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{cust.email}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <Surface className="p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">اطلاعات و یادداشت مدیریت</h2>
          <Field label="نام کامل">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} disabled={!canUpdate} />
          </Field>
          <Field label="شماره تماس">
            <Input dir="ltr" className="text-left" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!canUpdate} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} disabled={!canUpdate} />
            حساب مشتری فعال باشد
          </label>
          <Field label="یادداشت داخلی">
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canUpdate} />
          </Field>
          {canUpdate && (
            <Button className="w-full" loading={updateMut.isPending} onClick={() => updateMut.mutate()}>
              <Save className="w-4 h-4" />
              ذخیره تغییرات
            </Button>
          )}
        </Surface>

        <div className="lg:col-span-2 space-y-6">
          <Surface className="p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">نشانی‌های ثبت‌شده</h2>
            {!cust.addresses.length ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">نشانی توسط مشتری ثبت نشده است.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {cust.addresses.map((a) => (
                  <div key={a.id} className="p-3.5 border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/40 rounded-lg text-xs space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {a.label} — {a.recipient_name}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {a.province}، {a.city} — {a.address_line}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                      کد پستی: {a.postal_code} · تلفن: {a.phone}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Surface>

          <Surface className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">سابقه سفارش‌ها</h2>
            </div>
            {!cust.orders.length ? (
              <p className="p-5 text-sm text-slate-500 dark:text-slate-400">هنوز سفارشی ثبت نشده است.</p>
            ) : (
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-3 px-4 font-medium">شماره سفارش</th>
                    <th className="py-3 px-4 font-medium">وضعیت</th>
                    <th className="py-3 px-4 font-medium">مبلغ کل</th>
                    <th className="py-3 px-4 font-medium">تاریخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cust.orders.map((o) => {
                    const st = ORDER_STATUS_META[o.status] || { label: o.status, tone: 'neutral' as const };
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3 px-4 font-semibold tabular-nums">
                          <Link to={`/orders/${o.id}`} className="text-teal-700 dark:text-teal-400 hover:underline">
                            {o.order_number}
                          </Link>
                        </td>
                        <td className="py-3 px-4">
                          <StatusText tone={st.tone} label={st.label} />
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoneyRial(o.total_rial, settings.currency_display, settings.persian_digits)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatJalaliDateTime(o.created_at, settings.persian_digits)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Surface>
        </div>
      </div>
    </div>
  );
}
