import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { Button, EmptyState, ErrorBanner, Field, Input, SkeletonRows, Surface, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
}

interface BlogTag {
  id: string;
  name: string;
  slug: string;
}

export function BlogTaxonomiesPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const canManage = hasPermission('blog.taxonomy_manage');

  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [tagName, setTagName] = useState('');

  const catsQuery = useQuery({
    queryKey: ['admin-blog-categories'],
    queryFn: () => apiFetch<{ data: BlogCategory[] }>('/api/v1/admin/blog/categories'),
  });

  const tagsQuery = useQuery({
    queryKey: ['admin-blog-tags'],
    queryFn: () => apiFetch<{ data: BlogTag[] }>('/api/v1/admin/blog/tags'),
  });

  const createCatMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/blog/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName, slug: catSlug || undefined, description: catDesc }),
      }),
    onSuccess: () => {
      setCatName('');
      setCatSlug('');
      setCatDesc('');
      qc.invalidateQueries({ queryKey: ['admin-blog-categories'] });
      notify('دسته‌بندی وبلاگ ایجاد شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ایجاد دسته‌بندی', 'error'),
  });

  const deleteCatMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/blog/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-blog-categories'] });
      notify('دسته‌بندی حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف', 'error'),
  });

  const createTagMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/blog/tags', {
        method: 'POST',
        body: JSON.stringify({ name: tagName }),
      }),
    onSuccess: () => {
      setTagName('');
      qc.invalidateQueries({ queryKey: ['admin-blog-tags'] });
      notify('برچسب ایجاد شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ایجاد برچسب', 'error'),
  });

  const deleteTagMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/blog/tags/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-blog-tags'] });
      notify('برچسب حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف برچسب', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">دسته‌بندی‌ها و برچسب‌های وبلاگ</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">سازماندهی موضوعی مقاله‌ها و راهنماهای فروشگاه</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Categories */}
        <Surface className="p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">دسته‌بندی‌ها</h2>
          {canManage && (
            <form
              className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800"
              onSubmit={(e) => {
                e.preventDefault();
                createCatMut.mutate();
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="نام دسته‌بندی" required>
                  <Input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="مثلاً: راهنمای خرید" />
                </Field>
                <Field label="نامک (اختیاری)">
                  <Input dir="ltr" className="text-left" value={catSlug} onChange={(e) => setCatSlug(e.target.value)} />
                </Field>
              </div>
              <Field label="توضیحات">
                <Textarea rows={2} value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
              </Field>
              <Button type="submit" size="sm" loading={createCatMut.isPending} disabled={catName.trim().length < 2}>
                <Plus className="w-4 h-4" />
                افزودن دسته‌بندی
              </Button>
            </form>
          )}

          {catsQuery.isLoading ? (
            <SkeletonRows rows={3} cols={2} />
          ) : catsQuery.isError ? (
            <ErrorBanner message={(catsQuery.error as Error).message} />
          ) : !catsQuery.data?.data.length ? (
            <EmptyState title="دسته‌بندی ثبت نشده است" description="اولین دسته‌بندی وبلاگ را ایجاد کنید." />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {catsQuery.data.data.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{c.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">/{c.slug}</p>
                  </div>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                      onClick={() => deleteCatMut.mutate(c.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Surface>

        {/* Tags */}
        <Surface className="p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">برچسب‌ها</h2>
          {canManage && (
            <form
              className="flex items-end gap-2 pb-4 border-b border-slate-100 dark:border-slate-800"
              onSubmit={(e) => {
                e.preventDefault();
                createTagMut.mutate();
              }}
            >
              <div className="flex-1">
                <Field label="نام برچسب" required>
                  <Input value={tagName} onChange={(e) => setTagName(e.target.value)} placeholder="مثلاً: سرامیک" />
                </Field>
              </div>
              <Button type="submit" size="sm" loading={createTagMut.isPending} disabled={tagName.trim().length < 2}>
                <Plus className="w-4 h-4" />
                افزودن
              </Button>
            </form>
          )}

          {tagsQuery.isLoading ? (
            <SkeletonRows rows={3} cols={2} />
          ) : tagsQuery.isError ? (
            <ErrorBanner message={(tagsQuery.error as Error).message} />
          ) : !tagsQuery.data?.data.length ? (
            <EmptyState title="برچسبی ثبت نشده است" description="برچسب‌ها به جستجوی بهتر مقالات کمک می‌کنند." />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {tagsQuery.data.data.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm text-slate-800 dark:text-slate-200">
                    #{t.name} <span className="text-xs text-slate-500 dark:text-slate-400">({t.slug})</span>
                  </span>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                      onClick={() => deleteTagMut.mutate(t.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}
