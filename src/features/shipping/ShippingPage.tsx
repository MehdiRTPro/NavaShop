import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { displayAmountToRial, formatMoneyRial } from '../../lib/money';
import { Button, EmptyState, ErrorBanner, Field, Input, Modal, Select, SkeletonRows, Surface } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

type ShippingMethodType = 'flat_rate' | 'free_above_threshold' | 'weight_based' | 'local_pickup';

interface ShippingMethod {
  id: string;
  title: string;
  method_type: ShippingMethodType;
  base_cost_rial: number;
  free_threshold_rial: number | null;
  per_kg_cost_rial: number;
}

interface ShippingZone {
  id: string;
  name: string;
  provinces: string[];
  cities: string[];
  methods: ShippingMethod[];
}

const METHOD_LABELS: Record<ShippingMethodType, string> = {
  flat_rate: 'نرخ ثابت',
  free_above_threshold: 'رایگان بالای سقف خرید',
  weight_based: 'محاسبه بر اساس وزن',
  local_pickup: 'تحویل حضوری',
};

export function ShippingPage() {
  const { settings } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const currency = settings.currency_display;
  const currencyLabel = currency === 'toman' ? 'تومان' : 'ریال';

  const [zoneName, setZoneName] = useState('');
  const [provincesText, setProvincesText] = useState('');
  const [citiesText, setCitiesText] = useState('');

  const [methodZoneId, setMethodZoneId] = useState<string | null>(null);
  const [methodTitle, setMethodTitle] = useState('');
  const [methodType, setMethodType] = useState<ShippingMethodType>('flat_rate');
  const [baseCostDisplay, setBaseCostDisplay] = useState('0');
  const [freeThresholdDisplay, setFreeThresholdDisplay] = useState('');
  const [perKgDisplay, setPerKgDisplay] = useState('0');

  const query = useQuery({
    queryKey: ['admin-shipping'],
    queryFn: () => apiFetch<{ data: { zones: ShippingZone[] } }>('/api/v1/admin/shipping'),
  });

  const createZoneMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/shipping/zones', {
        method: 'POST',
        body: JSON.stringify({
          name: zoneName,
          provinces: provincesText.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
          cities: citiesText.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
        }),
      }),
    onSuccess: () => {
      setZoneName('');
      setProvincesText('');
      setCitiesText('');
      qc.invalidateQueries({ queryKey: ['admin-shipping'] });
      notify('منطقه ارسال ایجاد شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ایجاد منطقه', 'error'),
  });

  const deleteZoneMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/shipping/zones/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-shipping'] });
      notify('منطقه ارسال حذف شد.', 'success');
    },
  });

  const createMethodMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/shipping/zones/${methodZoneId}/methods`, {
        method: 'POST',
        body: JSON.stringify({
          title: methodTitle,
          method_type: methodType,
          base_cost_rial: displayAmountToRial(baseCostDisplay, currency),
          free_threshold_rial: freeThresholdDisplay ? displayAmountToRial(freeThresholdDisplay, currency) : null,
          per_kg_cost_rial: displayAmountToRial(perKgDisplay, currency),
        }),
      }),
    onSuccess: () => {
      setMethodZoneId(null);
      setMethodTitle('');
      setBaseCostDisplay('0');
      setFreeThresholdDisplay('');
      setPerKgDisplay('0');
      qc.invalidateQueries({ queryKey: ['admin-shipping'] });
      notify('روش ارسال افزوده شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در افزودن روش ارسال', 'error'),
  });

  const deleteMethodMut = useMutation({
    mutationFn: (methodId: string) => apiFetch(`/api/v1/admin/shipping/methods/${methodId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-shipping'] });
      notify('روش ارسال حذف شد.', 'success');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">مناطق و روش‌های حمل‌ونقل</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">تعریف تعرفه ارسال برای تهران، شهرستان‌ها و سراسر ایران</p>
      </div>

      <Surface className="p-5">
        <form
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            createZoneMut.mutate();
          }}
        >
          <Field label="نام منطقه ارسال" required>
            <Input value={zoneName} onChange={(e) => setZoneName(e.target.value)} placeholder="مثلاً: کلانشهر تهران" />
          </Field>
          <Field label="استان‌ها (با ویرگول جدا کنید)">
            <Input value={provincesText} onChange={(e) => setProvincesText(e.target.value)} placeholder="تهران، البرز" />
          </Field>
          <Field label="شهرها (اختیاری)">
            <Input value={citiesText} onChange={(e) => setCitiesText(e.target.value)} placeholder="تهران، کرج" />
          </Field>
          <Button type="submit" loading={createZoneMut.isPending} disabled={zoneName.trim().length < 2}>
            <Plus className="w-4 h-4" />
            افزودن منطقه
          </Button>
        </form>
      </Surface>

      {query.isLoading ? (
        <Surface className="p-5">
          <SkeletonRows rows={4} cols={3} />
        </Surface>
      ) : query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : !query.data?.data.zones.length ? (
        <Surface>
          <EmptyState title="منطقه ارسالی تعریف نشده است" description="حداقل یک منطقه ارسال بسازید تا در تسویه‌حساب محاسبه شود." />
        </Surface>
      ) : (
        <div className="space-y-4">
          {query.data.data.zones.map((z) => (
            <Surface key={z.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{z.name}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {z.provinces.length || z.cities.length
                      ? [...z.provinces, ...z.cities].join('، ')
                      : 'سراسر کشور (منطقه پیش‌فرض)'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setMethodZoneId(z.id)}>
                    <Plus className="w-4 h-4" />
                    افزودن روش ارسال
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                    onClick={() => deleteZoneMut.mutate(z.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {!z.methods.length ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">هنوز روش ارسالی برای این منطقه ثبت نشده است.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {z.methods.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{m.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {METHOD_LABELS[m.method_type]} · پایه:{' '}
                          {formatMoneyRial(m.base_cost_rial, currency, settings.persian_digits)}
                          {m.free_threshold_rial !== null &&
                            ` · رایگان بالای ${formatMoneyRial(m.free_threshold_rial, currency, settings.persian_digits)}`}
                          {m.per_kg_cost_rial > 0 &&
                            ` · به ازای هر کیلو: ${formatMoneyRial(m.per_kg_cost_rial, currency, settings.persian_digits)}`}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                        onClick={() => deleteMethodMut.mutate(m.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}

      <Modal open={Boolean(methodZoneId)} title="افزودن روش ارسال" onClose={() => setMethodZoneId(null)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createMethodMut.mutate();
          }}
        >
          <Field label="عنوان روش ارسال" required>
            <Input value={methodTitle} onChange={(e) => setMethodTitle(e.target.value)} placeholder="مثلاً: پست پیشتاز" />
          </Field>
          <Field label="نوع محاسبه">
            <Select value={methodType} onChange={(e) => setMethodType(e.target.value as ShippingMethodType)}>
              <option value="flat_rate">نرخ ثابت</option>
              <option value="free_above_threshold">رایگان بالای مبلغ مشخص</option>
              <option value="weight_based">بر اساس وزن (کیلوگرم)</option>
              <option value="local_pickup">تحویل حضوری (رایگان)</option>
            </Select>
          </Field>
          {methodType !== 'local_pickup' && (
            <Field label={`هزینه پایه (${currencyLabel})`}>
              <Input dir="ltr" className="text-left tabular-nums" value={baseCostDisplay} onChange={(e) => setBaseCostDisplay(e.target.value)} />
            </Field>
          )}
          {methodType === 'free_above_threshold' && (
            <Field label={`حداقل سبد برای ارسال رایگان (${currencyLabel})`}>
              <Input dir="ltr" className="text-left tabular-nums" value={freeThresholdDisplay} onChange={(e) => setFreeThresholdDisplay(e.target.value)} />
            </Field>
          )}
          {methodType === 'weight_based' && (
            <Field label={`هزینه هر کیلوگرم اضافه (${currencyLabel})`}>
              <Input dir="ltr" className="text-left tabular-nums" value={perKgDisplay} onChange={(e) => setPerKgDisplay(e.target.value)} />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMethodZoneId(null)}>
              انصراف
            </Button>
            <Button type="submit" loading={createMethodMut.isPending} disabled={methodTitle.trim().length < 2}>
              ثبت روش ارسال
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
