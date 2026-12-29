import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth, type StaffUserSession } from '../../app/auth-context';
import { ThemeToggleButton } from '../../app/theme-context';
import { Button, ErrorBanner, Field, Input, Surface } from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';

const loginSchema = z.object({
  email: z.string().email('نشانی ایمیل معتبر نیست.'),
  password: z.string().min(1, 'رمز عبور الزامی است.'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const { setSessionFromLogin, settings } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [resetInfo, setResetInfo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    try {
      const res = await apiFetch<{ data: { user: StaffUserSession; csrf_token: string } }>(
        '/api/v1/admin/auth/login',
        { method: 'POST', body: JSON.stringify(values) },
      );
      setSessionFromLogin(res.data.user, res.data.csrf_token);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'ورود ناموفق بود.');
    }
  };

  const handleResetHint = async () => {
    setResetInfo(null);
    try {
      const res = await apiFetch<{ data: { message: string } }>('/api/v1/admin/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: getValues('email') || '' }),
      });
      setResetInfo(res.data.message);
    } catch (err) {
      setResetInfo(err instanceof Error ? err.message : 'امکان ارسال درخواست وجود ندارد.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 relative transition-colors">
      <div className="absolute top-4 left-4">
        <ThemeToggleButton compact />
      </div>
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">ورود به پنل مدیریت</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{settings.store_name}</p>
        </div>

        <Surface className="p-6 sm:p-8">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && <ErrorBanner message={serverError} />}
            {resetInfo && (
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {resetInfo}
              </div>
            )}

            <Field label="ایمیل" required error={errors.email?.message}>
              <Input {...register('email')} type="email" dir="ltr" autoComplete="email" />
            </Field>

            <Field label="رمز عبور" required error={errors.password?.message}>
              <Input {...register('password')} type="password" dir="ltr" autoComplete="current-password" />
            </Field>

            <div className="pt-2 space-y-3">
              <Button type="submit" loading={isSubmitting} className="w-full">
                ورود به پیشخوان
              </Button>
              <button
                type="button"
                onClick={handleResetHint}
                className="w-full text-center text-xs text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer"
              >
                فراموشی رمز عبور
              </button>
            </div>
          </form>
        </Surface>
      </div>
    </div>
  );
}
