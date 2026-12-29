import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { formatNumber } from '../../lib/money';
import { MediaPickerModal } from '../../components/ui/MediaPickerModal';
import { Button, EmptyState, ErrorBanner, Field, Input, Select, SkeletonRows, Surface, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface ProductCategory {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  description: string;
  image_media_id: string | null;
  image_url: string | null;
  sort_order: number;
}

export function CategoriesPage() {
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const canManage = hasPermission('categories.manage');

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [parentId, setParentId] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [imageMediaId, setImageMediaId] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const query = useQuery({
    queryKey: ['admin-product-categories'],
    queryFn: () => apiFetch<{ data: ProductCategory[] }>('/api/v1/admin/categories'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/categories', {
        method: 'POST',
        body: JSON.stringify({
          name,
          slug: slug || undefined,
          parent_id: parentId || null,
          description,
          sort_order: Number(sortOrder || 0),
          image_media_id: imageMediaId,
        }),
      }),
    onSuccess: () => {
      setName('');
      setSlug('');
      setParentId('');
      setDescription('');
      setSortOrder('0');
      setImageMediaId(null);
      setImageUrl(null);
      qc.invalidateQueries({ queryKey: ['admin-product-categories'] });
      notify('دسته‌بندی محصول ایجاد شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ایجاد دسته‌بندی', 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-product-categories'] });
      notify('دسته‌بندی حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف دسته‌بندی', 'error'),
  });

  const cats = query.data?.data || [];
  const nameMap = new Map(cats.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">دسته‌بندی‌های فروشگاه</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">ساختار درختی دسته‌بندی محصولات با پشتیبانی از والد و ترتیب نمایش</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {canManage && (
          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">دسته‌بندی جدید</h2>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                createMut.mutate();
              }}
            >
              <Field label="نام دسته‌بندی" required>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: ظروف دست‌ساز" />
              </Field>
              <Field label="نامک (اختیاری)">
                <Input dir="ltr" className="text-left" value={slug} onChange={(e) => setSlug(e.target.value)} />
              </Field>
              <Field label="دسته والد">
                <Select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">بدون والد (سطح اول)</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="ترتیب نمایش">
                <Input dir="ltr" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
              </Field>
              <Field label="توضیحات">
                <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
              </Field>
              <div className="flex items-center gap-3">
                <Button type="button" variant="secondary" size="sm" onClick={() => setPickerOpen(true)}>
                  <ImageIcon className="w-4 h-4" />
                  انتخاب تصویر
                </Button>
                {imageUrl && <img src={imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />}
              </div>
              <Button type="submit" className="w-full" loading={createMut.isPending} disabled={name.trim().length < 2}>
                <Plus className="w-4 h-4" />
                ایجاد دسته‌بندی
              </Button>
            </form>
          </Surface>
        )}

        <Surface className={`overflow-hidden ${canManage ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          {query.isLoading ? (
            <SkeletonRows rows={5} cols={4} />
          ) : query.isError ? (
            <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
          ) : !cats.length ? (
            <EmptyState title="دسته‌بندی ثبت نشده است" description="هنوز دسته‌بندی محصولی ایجاد نشده است." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-3 px-4 font-medium">نام دسته</th>
                    <th className="py-3 px-4 font-medium">دسته والد</th>
                    <th className="py-3 px-4 font-medium">ترتیب</th>
                    {canManage && <th className="py-3 px-4 font-medium text-left">عملیات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cats.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {c.image_url && <img src={c.image_url} alt={c.name} className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />}
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">/{c.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{c.parent_id ? nameMap.get(c.parent_id) || '—' : 'اصلی'}</td>
                      <td className="py-3 px-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">{formatNumber(c.sort_order, settings.persian_digits)}</td>
                      {canManage && (
                        <td className="py-3 px-4 text-left">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                            onClick={() => deleteMut.mutate(c.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(m) => {
          setImageMediaId(m.id);
          setImageUrl(m.url);
        }}
      />
    </div>
  );
}
