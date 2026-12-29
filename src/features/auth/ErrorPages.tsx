import { Link } from 'react-router-dom';
import { Button, Surface } from '../../components/ui/primitives';

export function ForbiddenPage() {
  return (
    <Surface className="p-10 text-center max-w-lg mx-auto mt-10 space-y-4">
      <p className="text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">۴۰۳</p>
      <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">دسترسی غیرمجاز</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">شما مجوز لازم برای مشاهده یا ویرایش این بخش را ندارید.</p>
      <div className="pt-2 flex justify-center">
        <Link to="/">
          <Button variant="secondary">بازگشت به پیشخوان</Button>
        </Link>
      </div>
    </Surface>
  );
}

export function NotFoundPage() {
  return (
    <Surface className="p-10 text-center max-w-lg mx-auto mt-10 space-y-4">
      <p className="text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">۴۰۴</p>
      <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">صفحه یافت نشد</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">نشانی درخواستی در پنل مدیریت وجود ندارد.</p>
      <div className="pt-2 flex justify-center">
        <Link to="/">
          <Button variant="secondary">بازگشت به پیشخوان</Button>
        </Link>
      </div>
    </Surface>
  );
}
