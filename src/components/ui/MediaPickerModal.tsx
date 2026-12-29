import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { Button, EmptyState, Modal, SkeletonRows } from './primitives';
import { useToast } from './toast';

export interface MediaAsset {
  id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  alt_text: string;
  caption: string;
  url: string;
  created_at: string;
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (media: MediaAsset) => void;
}) {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [uploading, setUploading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-media-picker'],
    queryFn: () => apiFetch<PaginatedResult<MediaAsset>>('/api/v1/admin/media?limit=48'),
    enabled: open,
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch<{ data: MediaAsset }>('/api/v1/admin/media', { method: 'POST', body: fd });
      await qc.invalidateQueries({ queryKey: ['admin-media-picker'] });
      await qc.invalidateQueries({ queryKey: ['admin-media'] });
      notify('تصویر با موفقیت بارگذاری شد.', 'success');
      onSelect(res.data);
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در بارگذاری تصویر', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal open={open} title="انتخاب از کتابخانه رسانه" onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">فرمت‌های مجاز: JPG، PNG، WebP و GIF (حداکثر ۵ مگابایت)</p>
          <label className="inline-flex">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleUpload} />
            <span className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 dark:bg-teal-600 text-white hover:bg-teal-800 dark:hover:bg-teal-500 cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-4 h-4" />
              {uploading ? 'در حال بارگذاری...' : 'بارگذاری تصویر جدید'}
            </span>
          </label>
        </div>

        {isLoading ? (
          <SkeletonRows rows={3} cols={4} />
        ) : !data?.data.length ? (
          <EmptyState title="رسانه‌ای وجود ندارد" description="هنوز تصویری در کتابخانه رسانه بارگذاری نشده است." />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {data.data.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onSelect(m);
                  onClose();
                }}
                className="group text-right border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden hover:border-teal-700 dark:hover:border-teal-400 transition-colors cursor-pointer bg-white dark:bg-slate-950"
              >
                <div className="aspect-square bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <img
                    src={m.url}
                    alt={m.alt_text || m.original_name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                </div>
                <div className="p-2 text-xs text-slate-700 dark:text-slate-200 truncate">{m.alt_text || m.original_name}</div>
              </button>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <Button variant="secondary" onClick={onClose}>
            بستن
          </Button>
        </div>
      </div>
    </Modal>
  );
}
