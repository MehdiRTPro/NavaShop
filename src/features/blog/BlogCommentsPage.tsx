import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MessageSquareReply, ShieldAlert, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  PaginationBar,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

type CommentStatus = 'pending' | 'approved' | 'spam' | 'trash';

interface AdminCommentRow {
  id: string;
  post_id: string;
  post_title: string;
  author_name: string;
  author_email: string;
  body: string;
  status: CommentStatus;
  created_at: string;
}

const STATUS_TABS: { key: string; label: string }[] = [
  { key: 'pending', label: 'در انتظار تایید' },
  { key: 'approved', label: 'تاییدشده' },
  { key: 'spam', label: 'هرزنامه' },
  { key: 'trash', label: 'زباله‌دان' },
  { key: '', label: 'همه' },
];

export function BlogCommentsPage() {
  const { settings } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();

  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [replyTarget, setReplyTarget] = useState<AdminCommentRow | null>(null);
  const [replyBody, setReplyBody] = useState('');

  const query = useQuery({
    queryKey: ['admin-blog-comments', status, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '20' });
      if (status) qs.set('status', status);
      return apiFetch<PaginatedResult<AdminCommentRow>>(`/api/v1/admin/blog/comments?${qs.toString()}`);
    },
  });

  const moderateMut = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: CommentStatus }) =>
      apiFetch(`/api/v1/admin/blog/comments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-blog-comments'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      notify('وضعیت دیدگاه به‌روزرسانی شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در تغییر وضعیت دیدگاه', 'error'),
  });

  const replyMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/blog/comments/${replyTarget?.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ body: replyBody }),
      }),
    onSuccess: () => {
      setReplyTarget(null);
      setReplyBody('');
      qc.invalidateQueries({ queryKey: ['admin-blog-comments'] });
      notify('پاسخ مدیریت ثبت و تایید شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ثبت پاسخ', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">مدیریت دیدگاه‌های وبلاگ</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">بررسی، تایید، پاسخ‌گویی و پالایش هرزنامه‌ها</p>
      </div>

      <Surface className="p-3">
        <div className="flex flex-wrap items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-1 bg-slate-50 dark:bg-slate-800/80 w-fit">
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
      </Surface>

      {query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : (
        <Surface className="overflow-hidden">
          {query.isLoading ? (
            <SkeletonRows rows={5} cols={4} />
          ) : !query.data?.data.length ? (
            <EmptyState title="دیدگاهی وجود ندارد" description="در این وضعیت دیدگاهی برای نمایش یافت نشد." />
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {query.data.data.map((cmt) => (
                  <div key={cmt.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{cmt.author_name}</span>
                        <span>({cmt.author_email})</span>
                        <span>·</span>
                        <span>مقاله: {cmt.post_title}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatJalaliDateTime(cmt.created_at, settings.persian_digits)}</span>
                        <StatusText
                          tone={
                            cmt.status === 'approved'
                              ? 'success'
                              : cmt.status === 'pending'
                                ? 'warning'
                                : cmt.status === 'spam'
                                  ? 'danger'
                                  : 'neutral'
                          }
                          label={
                            cmt.status === 'approved'
                              ? 'تاییدشده'
                              : cmt.status === 'pending'
                                ? 'در انتظار'
                                : cmt.status === 'spam'
                                  ? 'هرزنامه'
                                  : 'زباله‌دان'
                          }
                        />
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">{cmt.body}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {cmt.status !== 'approved' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => moderateMut.mutate({ id: cmt.id, nextStatus: 'approved' })}
                        >
                          <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                          تایید
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setReplyTarget(cmt)}>
                        <MessageSquareReply className="w-4 h-4" />
                        پاسخ
                      </Button>
                      {cmt.status !== 'spam' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          onClick={() => moderateMut.mutate({ id: cmt.id, nextStatus: 'spam' })}
                        >
                          <ShieldAlert className="w-4 h-4" />
                        </Button>
                      )}
                      {cmt.status !== 'trash' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                          onClick={() => moderateMut.mutate({ id: cmt.id, nextStatus: 'trash' })}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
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

      <Modal open={Boolean(replyTarget)} title="پاسخ به دیدگاه" onClose={() => setReplyTarget(null)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            replyMut.mutate();
          }}
        >
          <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {replyTarget?.body}
          </div>
          <Field label="متن پاسخ مدیریت" required>
            <Textarea rows={4} value={replyBody} onChange={(e) => setReplyBody(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReplyTarget(null)}>
              انصراف
            </Button>
            <Button type="submit" loading={replyMut.isPending} disabled={replyBody.trim().length < 2}>
              ارسال پاسخ
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
