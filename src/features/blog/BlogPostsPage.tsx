import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  PaginationBar,
  SkeletonRows,
  StatusText,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface BlogPostItem {
  id: string;
  title: string;
  slug: string;
  status: 'draft' | 'scheduled' | 'published' | 'archived';
  published_at: string | null;
  author_id: string;
  author_name: string;
  word_count: number;
  reading_time_minutes: number;
  categories: { id: string; name: string }[];
  updated_at: string;
}

const STATUS_TABS: { key: string; label: string }[] = [
  { key: '', label: 'همه' },
  { key: 'published', label: 'منتشرشده' },
  { key: 'scheduled', label: 'زمان‌بندی‌شده' },
  { key: 'draft', label: 'پیش‌نویس' },
  { key: 'archived', label: 'بایگانی' },
];

const STATUS_META: Record<BlogPostItem['status'], { label: string; tone: 'success' | 'info' | 'neutral' | 'warning' }> = {
  published: { label: 'منتشرشده', tone: 'success' },
  scheduled: { label: 'زمان‌بندی‌شده', tone: 'info' },
  draft: { label: 'پیش‌نویس', tone: 'neutral' },
  archived: { label: 'بایگانی', tone: 'warning' },
};

export function BlogPostsPage() {
  const { settings, user, hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BlogPostItem | null>(null);

  const canCreate = hasPermission('blog.create');
  const canDelete = hasPermission('blog.delete');
  const canEditAny = hasPermission('blog.update_any');
  const canEditOwn = hasPermission('blog.update_own');

  const query = useQuery({
    queryKey: ['admin-blog-posts', page, status, search],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (status) qs.set('status', status);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<PaginatedResult<BlogPostItem>>(`/api/v1/admin/blog/posts?${qs.toString()}`);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/blog/posts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-blog-posts'] });
      notify('نوشته با موفقیت به سطل حذف منتقل شد.', 'success');
      setDeleteTarget(null);
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف نوشته', 'error'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">نوشته‌های وبلاگ</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">مدیریت مقالات، پیش‌نویس‌ها و زمان‌بندی انتشار</p>
        </div>
        {canCreate && (
          <Button onClick={() => navigate('/blog/posts/new')}>
            <Plus className="w-4 h-4" />
            نوشته جدید
          </Button>
        )}
      </div>

      <Surface className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-1 bg-slate-50 dark:bg-slate-800/80">
            {STATUS_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setStatus(t.key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  status === t.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="جستجو در عنوان یا اسلاگ..."
              className="pr-9"
            />
          </div>
        </div>
      </Surface>

      {query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : (
        <Surface className="overflow-hidden">
          {query.isLoading ? (
            <SkeletonRows rows={6} cols={5} />
          ) : !query.data?.data.length ? (
            <EmptyState
              title="نوشته‌ای یافت نشد"
              description="هنوز مقاله‌ای در این بخش ثبت نشده است. اولین نوشته خود را با ویرایشگر متمرکز بنویسید."
              action={
                canCreate ? (
                  <Button onClick={() => navigate('/blog/posts/new')}>
                    <Plus className="w-4 h-4" />
                    شروع نوشتن
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-3 px-4 font-medium">عنوان و خلاصه</th>
                      <th className="py-3 px-4 font-medium">نویسنده</th>
                      <th className="py-3 px-4 font-medium">وضعیت</th>
                      <th className="py-3 px-4 font-medium">زمان مطالعه</th>
                      <th className="py-3 px-4 font-medium">تاریخ انتشار / بروزرسانی</th>
                      <th className="py-3 px-4 font-medium text-left">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {query.data.data.map((post) => {
                      const canEdit = canEditAny || (canEditOwn && post.author_id === user?.id);
                      const st = STATUS_META[post.status];
                      return (
                        <tr key={post.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3.5 px-4 max-w-md">
                            <Link to={`/blog/posts/${post.id}`} className="font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 block truncate">
                              {post.title}
                            </Link>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              /{post.slug}
                              {post.categories.length > 0 && ` · ${post.categories.map((c) => c.name).join('، ')}`}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-slate-700 dark:text-slate-200 whitespace-nowrap">{post.author_name}</td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusText tone={st.tone} label={st.label} />
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatNumber(post.reading_time_minutes, settings.persian_digits)} دقیقه ({formatNumber(post.word_count, settings.persian_digits)} کلمه)
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatJalaliDateTime(post.published_at || post.updated_at, settings.persian_digits)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              {canEdit && (
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/blog/posts/${post.id}`)}>
                                  <Edit2 className="w-4 h-4" />
                                  ویرایش
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                                  onClick={() => setDeleteTarget(post)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={query.data.meta.page}
                totalPages={query.data.meta.total_pages}
                total={query.data.meta.total}
                persianDigits={settings.persian_digits}
                onPageChange={setPage}
              />
            </>
          )}
        </Surface>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف نوشته"
        description={`آیا از حذف نوشته «${deleteTarget?.title || ''}» اطمینان دارید؟`}
        confirmLabel="حذف نوشته"
        danger
        loading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
}
