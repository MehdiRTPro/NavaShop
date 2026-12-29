import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/auth-context';
import { PageLoadingState } from '../../components/ui/loading';
import { Button, ErrorBanner, Field, Input, Select, Surface, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';

interface StoreSettingsData {
  store_name: string;
  currency_display: 'toman' | 'rial';
  persian_digits: boolean;
  timezone: string;
  allow_guest_comments: boolean;
  require_comment_approval: boolean;
  low_stock_threshold: number;
  order_hold_minutes: number;
  prices_include_tax: boolean;
  tax_rounding_mode: 'half_up' | 'floor' | 'ceil';
  seo_title: string;
  seo_description: string;
  store_legal_name: string;
  store_economic_code: string;
  store_phone: string;
  store_address: string;
  store_stamp_url: string;
  store_signature_url: string;
  proforma_signer_name: string;
}

const ALLOWED_SEAL_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_SEAL_BYTES = 500 * 1024;

function readSealFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_SEAL_MIMES.has(file.type)) {
      reject(new Error('فرمت فایل باید PNG، JPEG یا WEBP باشد.'));
      return;
    }
    if (file.size > MAX_SEAL_BYTES) {
      reject(new Error('حجم فایل تصویر نباید بیشتر از ۵۰۰ کیلوبایت باشد.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خطا در خواندن فایل تصویر'));
    reader.readAsDataURL(file);
  });
}

export function SettingsPage() {
  const { hasPermission, refreshSession } = useAuth();
  const qc = useQueryClient();
  const { notify } = useToast();
  const canEdit = hasPermission('settings.update');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiFetch<{ data: StoreSettingsData }>('/api/v1/admin/settings').then((r) => r.data),
  });

  const [form, setForm] = useState<StoreSettingsData | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await apiFetch('/api/v1/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await qc.invalidateQueries({ queryKey: ['admin-settings'] });
      await refreshSession();
      notify('تنظیمات فروشگاه ذخیره شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSealUpload = async (field: 'store_stamp_url' | 'store_signature_url', file: File | undefined) => {
    if (!file || !form) return;
    try {
      const dataUrl = await readSealFile(file);
      setForm({ ...form, [field]: dataUrl });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در انتخاب فایل تصویر', 'error');
    }
  };

  if (error) return <ErrorBanner message="خطا در بارگذاری تنظیمات" onRetry={() => refetch()} />;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">تنظیمات فروشگاه</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">پیکربندی نمایش ارز، ارقام فارسی، قوانین موجودی، سفارش، سئو و مهر و امضای پیش‌فاکتور</p>
        </div>
        {canEdit && (
          <Button onClick={handleSave} loading={saving}>
            ذخیره تنظیمات
          </Button>
        )}
      </div>

      {isLoading || !form ? (
        <PageLoadingState
          variant="form"
          title="در حال دریافت تنظیمات فروشگاه..."
          subtitle="پیکربندی ارز، ارقام فارسی، قوانین موجودی و سئو در حال بارگذاری است"
        />
      ) : (
        <Surface className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="نام فروشگاه" required>
              <Input
                disabled={!canEdit}
                value={form.store_name}
                onChange={(e) => setForm({ ...form, store_name: e.target.value })}
              />
            </Field>
            <Field label="منطقه زمانی">
              <Input disabled={!canEdit} dir="ltr" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
            </Field>
            <Field label="واحد نمایش قیمت" hint="ذخیره‌سازی پایگاه‌داده همیشه به ریال است">
              <Select
                disabled={!canEdit}
                value={form.currency_display}
                onChange={(e) => setForm({ ...form, currency_display: e.target.value as 'toman' | 'rial' })}
              >
                <option value="toman">تومان</option>
                <option value="rial">ریال</option>
              </Select>
            </Field>
            <Field label="آستانه پیش‌فرض کمبود موجودی">
              <Input
                disabled={!canEdit}
                type="number"
                value={form.low_stock_threshold}
                onChange={(e) => setForm({ ...form, low_stock_threshold: Number(e.target.value) })}
              />
            </Field>
            <Field label="مهلت نگهداری سفارش در انتظار پرداخت (دقیقه)">
              <Input
                disabled={!canEdit}
                type="number"
                value={form.order_hold_minutes}
                onChange={(e) => setForm({ ...form, order_hold_minutes: Number(e.target.value) })}
              />
            </Field>
            <Field label="روش گرد کردن مالیات">
              <Select
                disabled={!canEdit}
                value={form.tax_rounding_mode}
                onChange={(e) => setForm({ ...form, tax_rounding_mode: e.target.value as 'half_up' | 'floor' | 'ceil' })}
              >
                <option value="half_up">گرد کردن استاندارد (Half-up)</option>
                <option value="floor">گرد به پایین</option>
                <option value="ceil">گرد به بالا</option>
              </Select>
            </Field>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.persian_digits}
                onChange={(e) => setForm({ ...form, persian_digits: e.target.checked })}
              />
              <span>نمایش ارقام به صورت فارسی (۰-۹)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.prices_include_tax}
                onChange={(e) => setForm({ ...form, prices_include_tax: e.target.checked })}
              />
              <span>قیمت‌های ثبت‌شده محصولات شامل مالیات هستند</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.allow_guest_comments}
                onChange={(e) => setForm({ ...form, allow_guest_comments: e.target.checked })}
              />
              <span>اجازه ثبت دیدگاه در وبلاگ برای کاربران مهمان</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.require_comment_approval}
                onChange={(e) => setForm({ ...form, require_comment_approval: e.target.checked })}
              />
              <span>نیاز به تایید مدیر پیش از نمایش دیدگاه‌های وبلاگ</span>
            </label>
          </div>

          <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">اطلاعات فروشنده، مهر و امضای دیجیتال پیش‌فاکتور</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                این اطلاعات در پیش‌فاکتور رسمی و صورتحساب‌های چاپی درج می‌شود (تصاویر مجاز: PNG، JPEG یا WEBP حداکثر ۵۰۰ کیلوبایت).
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="نام حقوقی / رسمی فروشنده">
                <Input
                  disabled={!canEdit}
                  value={form.store_legal_name || ''}
                  onChange={(e) => setForm({ ...form, store_legal_name: e.target.value })}
                  placeholder="شرکت تجارت الکترونیک نواشاپ"
                />
              </Field>
              <Field label="کد اقتصادی / شناسه ملی">
                <Input
                  disabled={!canEdit}
                  dir="ltr"
                  className="text-left tabular-nums"
                  value={form.store_economic_code || ''}
                  onChange={(e) => setForm({ ...form, store_economic_code: e.target.value })}
                />
              </Field>
              <Field label="تلفن رسمی فروشگاه">
                <Input
                  disabled={!canEdit}
                  dir="ltr"
                  className="text-left tabular-nums"
                  value={form.store_phone || ''}
                  onChange={(e) => setForm({ ...form, store_phone: e.target.value })}
                  placeholder="021-88000000"
                />
              </Field>
              <Field label="نام / سمت امضاکننده مجاز">
                <Input
                  disabled={!canEdit}
                  value={form.proforma_signer_name || ''}
                  onChange={(e) => setForm({ ...form, proforma_signer_name: e.target.value })}
                  placeholder="مدیریت فروش"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="نشانی رسمی فروشنده">
                  <Input
                    disabled={!canEdit}
                    value={form.store_address || ''}
                    onChange={(e) => setForm({ ...form, store_address: e.target.value })}
                  />
                </Field>
              </div>
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">تصویر مهر دیجیتال فروشگاه</p>
                {form.store_stamp_url && (
                  <div className="bg-white rounded p-2 inline-block border border-slate-200">
                    <img src={form.store_stamp_url} alt="مهر دیجیتال" className="w-24 h-24 object-contain" />
                  </div>
                )}
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      انتخاب تصویر مهر
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleSealUpload('store_stamp_url', e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {form.store_stamp_url && (
                      <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, store_stamp_url: '' })}>
                        حذف
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">تصویر امضای دیجیتال</p>
                {form.store_signature_url && (
                  <div className="bg-white rounded p-2 inline-block border border-slate-200">
                    <img src={form.store_signature_url} alt="امضای دیجیتال" className="max-w-[140px] max-h-20 object-contain" />
                  </div>
                )}
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      انتخاب تصویر امضا
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleSealUpload('store_signature_url', e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {form.store_signature_url && (
                      <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, store_signature_url: '' })}>
                        حذف
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Field label="عنوان پیش‌فرض سئو (Meta Title)">
              <Input
                disabled={!canEdit}
                value={form.seo_title}
                onChange={(e) => setForm({ ...form, seo_title: e.target.value })}
              />
            </Field>
            <Field label="توضیحات پیش‌فرض سئو (Meta Description)">
              <Textarea
                rows={3}
                disabled={!canEdit}
                value={form.seo_description}
                onChange={(e) => setForm({ ...form, seo_description: e.target.value })}
              />
            </Field>
          </div>
        </Surface>
      )}
    </div>
  );
}
