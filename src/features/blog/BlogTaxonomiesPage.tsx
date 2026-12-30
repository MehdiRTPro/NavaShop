import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  SkeletonRows,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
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

  const [editingCat, setEditingCat] = useState<BlogCategory | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatSlug, setEditCatSlug] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');

  const [editingTag, setEditingTag] = useState<BlogTag | null>(null);
  const [editTagName, setEditTagName] = useState('');
  const [editTagSlug, setEditTagSlug] = useState('');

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

  const updateCatMut = useMutation({
    mutationFn: () => {
      if (!editingCat) throw new Error('دسته‌بندی انتخاب نشده است.');
      return apiFetch(`/api/v1/admin/blog/categories/${editingCat.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editCatName,
          slug: editCatSlug || undefined,
          description: editCatDesc,
        }),
      });
    },
    onSuccess: () => {
      setEditingCat(null);
      qc.invalidateQueries({ queryKey: ['admin-blog-categories'] });
      qc.invalidateQueries({ queryKey: ['admin-blog-posts'] });
      notify('دسته‌بندی وبلاگ ویرایش شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ویرایش دسته‌بندی', 'error'),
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

  const updateTagMut = useMutation({
    mutationFn: () => {
      if (!editingTag) throw new Error('برچسب انتخاب نشده است.');
      return apiFetch(`/api/v1/admin/blog/tags/${editingTag.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editTagName,
          slug: editTagSlug || undefined,
        }),
      });
    },
    onSuccess: () => {
      setEditingTag(null);
      qc.invalidateQueries({ queryKey: ['admin-blog-tags'] });
      qc.invalidateQueries({ queryKey: ['admin-blog-posts'] });
      notify('برچسب ویرایش شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ویرایش برچسب', 'error'),
  });

  const deleteTagMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/blog/tags/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-blog-tags'] });
      notify('برچسب حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف برچسب', 'error'),
  });

  const openEditCategory = (cat: BlogCategory) => {
    setEditingCat(cat);
    setEditCatName(cat.name);
    setEditCatSlug(cat.slug);
    setEditCatDesc(cat.description || '');
  };

  const openEditTag = (tag: BlogTag) => {
    setEditingTag(tag);
    setEditTagName(tag.name);
    setEditTagSlug(tag.slug);
  };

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
                <div key={c.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{c.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">/{c.slug}</p>
                    {c.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{c.description}</p>
                    )}
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`ویرایش دسته‌بندی ${c.name}`}
                        onClick={() => openEditCategory(c)}
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`حذف دسته‌بندی ${c.name}`}
                        className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                        onClick={() => deleteCatMut.mutate(c.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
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
                  <span className="text-sm text-slate-800 dark:text-slate-200 min-w-0 truncate">
                    #{t.name} <span className="text-xs text-slate-500 dark:text-slate-400">({t.slug})</span>
                  </span>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`ویرایش برچسب ${t.name}`}
                        onClick={() => openEditTag(t)}
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`حذف برچسب ${t.name}`}
                        className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                        onClick={() => deleteTagMut.mutate(t.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Edit Blog Category Modal */}
      <Modal
        open={Boolean(editingCat)}
        title="ویرایش دسته‌بندی وبلاگ"
        onClose={() => setEditingCat(null)}
        maxWidthClass="max-w-lg"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateCatMut.mutate();
          }}
        >
          <Field label="نام دسته‌بندی" required>
            <Input value={editCatName} onChange={(e) => setEditCatName(e.target.value)} />
          </Field>
          <Field label="نامک (Slug)">
            <Input dir="ltr" className="text-left" value={editCatSlug} onChange={(e) => setEditCatSlug(e.target.value)} />
          </Field>
          <Field label="توضیحات">
            <Textarea rows={3} value={editCatDesc} onChange={(e) => setEditCatDesc(e.target.value)} />
          </Field>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditingCat(null)}>
              انصراف
            </Button>
            <Button type="submit" size="sm" loading={updateCatMut.isPending} disabled={editCatName.trim().length < 2}>
              <Save className="w-4 h-4" />
              ذخیره تغییرات
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Blog Tag Modal */}
      <Modal
        open={Boolean(editingTag)}
        title="ویرایش برچسب وبلاگ"
        onClose={() => setEditingTag(null)}
        maxWidthClass="max-w-md"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateTagMut.mutate();
          }}
        >
          <Field label="نام برچسب" required>
            <Input value={editTagName} onChange={(e) => setEditTagName(e.target.value)} />
          </Field>
          <Field label="نامک (Slug)">
            <Input dir="ltr" className="text-left" value={editTagSlug} onChange={(e) => setEditTagSlug(e.target.value)} />
          </Field>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditingTag(null)}>
              انصراف
            </Button>
            <Button type="submit" size="sm" loading={updateTagMut.isPending} disabled={editTagName.trim().length < 2}>
              <Save className="w-4 h-4" />
              ذخیره تغییرات
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
