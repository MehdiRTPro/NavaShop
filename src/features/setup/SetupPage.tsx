import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../../app/auth-context';
import { ThemeToggleButton } from '../../app/theme-context';
import { evaluatePasswordRules, PasswordConfirmField, PasswordWithRulesField } from '../../components/ui/PasswordChecklistInput';
import { Button, ErrorBanner, Field, Input, Select, Surface } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';

const setupSchema = z
  .object({
    store_name: z.string().min(2, 'نام فروشگاه باید حداقل ۲ کاراکتر باشد.'),
    full_name: z.string().min(2, 'نام و نام خانوادگی مالک الزامی است.'),
    email: z.string().email('نشانی ایمیل معتبر نیست.'),
    password: z
      .string()
      .superRefine((val, ctx) => {
        const { allMet, tooLong } = evaluatePasswordRules(val);
        if (tooLong) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.' });
          return;
        }
        if (!allMet) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'رمز عبور شرایط امنیتی لازم را ندارد.' });
        }
      }),
    password_confirmation: z.string(),
    currency_display: z.enum(['toman', 'rial']),
  })
  .refine((d) => d.password === d.password_confirmation, {
    message: 'رمز عبور و تکرار آن یکسان نیستند.',
    path: ['password_confirmation'],
  });

type SetupForm = z.infer<typeof setupSchema>;

export function SetupPage() {
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const { notify } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetupForm>({
    resolver: zodResolver(setupSchema),
    defaultValues: { currency_display: 'toman', password: '', password_confirmation: '' },
  });

  const passwordValue = watch('password') || '';
  const confirmValue = watch('password_confirmation') || '';

  const onSubmit = async (values: SetupForm) => {
    setServerError(null);
    try {
      await apiFetch('/api/v1/setup/install', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      await refreshSession();
      notify('راه‌اندازی فروشگاه با موفقیت انجام شد. اکنون وارد شوید.', 'success');
      navigate('/login', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'خطا در نصب اولیه');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 relative transition-colors">
      <div className="absolute top-4 left-4">
        <ThemeToggleButton compact />
      </div>
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">راه‌اندازی اولیه فروشگاه</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            حساب مالک سیستم و تنظیمات پایه فروشگاه را ایجاد کنید. این صفحه تنها یک‌بار قابل اجراست.
          </p>
        </div>

        <Surface className="p-6 sm:p-8">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && <ErrorBanner message={serverError} />}

            <Field label="نام فروشگاه" required error={errors.store_name?.message}>
              <Input {...register('store_name')} placeholder="مثلاً: کارگاه سرامیک نوا" />
            </Field>

            <Field label="نام و نام خانوادگی مالک" required error={errors.full_name?.message}>
              <Input {...register('full_name')} placeholder="نام کامل مدیر اصلی" />
            </Field>

            <Field label="ایمیل مالک" required error={errors.email?.message}>
              <Input {...register('email')} type="email" dir="ltr" placeholder="owner@example.com" />
            </Field>

            <div className="space-y-4">
              <PasswordWithRulesField
                {...register('password')}
                label="رمز عبور"
                required
                autoComplete="new-password"
                valueText={passwordValue}
                error={errors.password?.message}
              />
              <PasswordConfirmField
                {...register('password_confirmation')}
                label="تکرار رمز عبور"
                required
                autoComplete="new-password"
                passwordText={passwordValue}
                confirmText={confirmValue}
                error={errors.password_confirmation?.message}
              />
            </div>

            <Field
              label="واحد نمایش قیمت"
              required
              hint="مبالغ در پایگاه‌داده همیشه به صورت عدد صحیح ریال ذخیره می‌شوند."
              error={errors.currency_display?.message}
            >
              <Select {...register('currency_display')}>
                <option value="toman">تومان (تقسیم بر ۱۰ در نمایش)</option>
                <option value="rial">ریال</option>
              </Select>
            </Field>

            <div className="pt-2">
              <Button type="submit" loading={isSubmitting} className="w-full">
                نصب و ایجاد حساب مالک
              </Button>
            </div>
          </form>
        </Surface>
      </div>
    </div>
  );
}
