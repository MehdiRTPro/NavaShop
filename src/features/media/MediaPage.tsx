import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import type { MediaAsset } from '../../components/ui/MediaPickerModal';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PaginationBar,
  SkeletonRows,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch, ApiClientError, type PaginatedResult } from '../../lib/api';
import { formatNumber } from '../../lib/money';

export function MediaPage() {
  const { settings, hasPermission } = useAuth();
  const qc = useQueryClient();
  const { notify } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<MediaAsset | null>(null);
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ item: MediaAsset; force: boolean; warning?: string } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-media', page, search],
    queryFn: () =>
      apiFetch<PaginatedResult<MediaAsset>>(
        `/api/v1/admin/media?page=${page}&limit=24${search ? `&q=${encodeURIComponent(search)}` : ''}`,
      ),
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiFetch('/api/v1/admin/media', { method: 'POST', body: fd });
      await qc.invalidateQueries({ queryKey: ['admin-media'] });
      notify('تصویر با موفقیت بارگذاری شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در بارگذاری فایل', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveMeta = async () => {
    if (!editing) return;
    try {
      await apiFetch(`/api/v1/admin/media/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({ alt_text: altText, caption }),
      });
      await qc.invalidateQueries({ queryKey: ['admin-media'] });
      setEditing(null);
      notify('اطلاعات تصویر ذخیره شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ویرایش', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/admin/media/${deleteTarget.item.id}${deleteTarget.force ? '?force=true' : ''}`, {
        method: 'DELETE',
      });
      await qc.invalidateQueries({ queryKey: ['admin-media'] });
      setDeleteTarget(null);
      notify('فایل حذف شد.', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && !deleteTarget.force) {
        setDeleteTarget({
          item: deleteTarget.item,
          force: true,
          warning: `${err.message} آیا با حذف اجباری موافقید؟`,
        });
        return;
      }
      notify(err instanceof Error ? err.message : 'خطا در حذف فایل', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">کتابخانه رسانه</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">مدیریت تصاویر امن و بهینه‌شده فروشگاه و وبلاگ</p>
        </div>
        {hasPermission('media.upload') && (
          <label className="inline-flex">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleUpload} />
            <span className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 dark:bg-teal-600 text-white hover:bg-teal-800 dark:hover:bg-teal-500 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
              <Upload className="w-4 h-4" />
              {uploading ? 'در حال بارگذاری...' : 'بارگذاری تصویر'}
            </span>
          </label>
        )}
      </div>

      <Surface>
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="جستجو در نام فایل یا متن جایگزین..."
            className="max-w-sm"
          />
        </div>

        {error ? (
          <div className="p-4">
            <ErrorBanner message="خطا در دریافت کتابخانه رسانه" onRetry={() => refetch()} />
          </div>
        ) : isLoading ? (
          <SkeletonRows rows={4} cols={4} />
        ) : !data?.data.length ? (
          <EmptyState title="رسانه‌ای یافت نشد" description="تصاویر بارگذاری‌شده برای محصولات و نوشته‌ها اینجا نمایش داده می‌شوند." />
        ) : (
          <>
            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
              {data.data.map((m) => (
                <div key={m.id} className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800/40 flex flex-col">
                  <div className="aspect-square bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <img src={m.url} alt={m.alt_text || m.original_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{m.alt_text || m.original_name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {formatNumber(Math.round(m.size_bytes / 1024), settings.persian_digits)} KB
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      {hasPermission('media.upload') && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(m);
                            setAltText(m.alt_text);
                            setCaption(m.caption);
                          }}
                          className="text-xs text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          ویرایش
                        </button>
                      )}
                      {hasPermission('media.delete') && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ item: m, force: false })}
                          className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <PaginationBar
              page={data.meta.page}
              totalPages={data.meta.total_pages}
              total={data.meta.total}
              persianDigits={settings.persian_digits}
              onPageChange={setPage}
            />
          </>
        )}
      </Surface>

      <Modal open={Boolean(editing)} title="ویرایش مشخصات تصویر" onClose={() => setEditing(null)}>
        <div className="space-y-4">
          <Field label="متن جایگزین (Alt Text)">
            <Input value={altText} onChange={(e) => setAltText(e.target.value)} />
          </Field>
          <Field label="زیرنویس (Caption)">
            <Input value={caption} onChange={(e) => setCaption(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              انصراف
            </Button>
            <Button onClick={handleSaveMeta}>ذخیره</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget?.force ? 'هشدار: تصویر در حال استفاده است' : 'حذف تصویر'}
        description={deleteTarget?.warning || `آیا از حذف فایل «${deleteTarget?.item.original_name}» مطمئن هستید؟`}
        confirmLabel={deleteTarget?.force ? 'حذف اجباری' : 'حذف'}
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
