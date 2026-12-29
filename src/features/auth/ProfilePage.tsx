import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAuth } from '../../app/auth-context';
import { ThemeToggleButton } from '../../app/theme-context';
import { Button, ErrorBanner, Field, Input, Surface } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';

const pwSchema = z
  .object({
    current_password: z.string().min(1, 'رمز عبور فعلی الزامی است.'),
    new_password: z.string().min(8, 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.'),
    new_password_confirmation: z.string(),
  })
  .refine((d) => d.new_password === d.new_password_confirmation, {
    message: 'رمز عبور جدید و تکرار آن یکسان نیستند.',
    path: ['new_password_confirmation'],
  });

type PwForm = z.infer<typeof pwSchema>;

export function ProfilePage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PwForm>({ resolver: zodResolver(pwSchema) });

  const onSubmit = async (values: PwForm) => {
    setServerError(null);
    try {
      await apiFetch('/api/v1/admin/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      notify('رمز عبور با موفقیت تغییر یافت.', 'success');
      reset();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'خطا در تغییر رمز عبور');
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">حساب کاربری و امنیت</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">اطلاعات نشست فعلی، تنظیمات ظاهری و تغییر رمز عبور</p>
      </div>

      <Surface className="p-6 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">نام کامل</span>
          <span className="font-medium text-slate-900 dark:text-slate-100">{user?.full_name}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">ایمیل</span>
          <span className="font-medium text-slate-900 dark:text-slate-100" dir="ltr">{user?.email}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">نقش‌های فعال</span>
          <span className="font-medium text-slate-900 dark:text-slate-100">{user?.roles.join(' · ') || '—'}</span>
        </div>
      </Surface>

      <Surface className="p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">حالت نمایش پنل</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            انتخاب بین پوسته روشن، تاریک یا هماهنگ با تنظیمات سیستم عامل
          </p>
        </div>
        <ThemeToggleButton />
      </Surface>

      <Surface className="p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">تغییر رمز عبور</h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError && <ErrorBanner message={serverError} />}
          <Field label="رمز عبور فعلی" required error={errors.current_password?.message}>
            <Input {...register('current_password')} type="password" dir="ltr" />
          </Field>
          <Field label="رمز عبور جدید" required error={errors.new_password?.message}>
            <Input {...register('new_password')} type="password" dir="ltr" />
          </Field>
          <Field label="تکرار رمز عبور جدید" required error={errors.new_password_confirmation?.message}>
            <Input {...register('new_password_confirmation')} type="password" dir="ltr" />
          </Field>
          <Button type="submit" loading={isSubmitting}>
            ذخیره رمز عبور جدید
          </Button>
        </form>
      </Surface>
    </div>
  );
}
