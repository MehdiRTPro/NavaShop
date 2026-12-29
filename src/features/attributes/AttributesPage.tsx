import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { Button, EmptyState, ErrorBanner, Field, Input, SkeletonRows, Surface } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface AttributeWithTerms {
  id: string;
  name: string;
  slug: string;
  terms: { id: string; name: string; slug: string }[];
}

export function AttributesPage() {
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const canManage = hasPermission('attributes.manage');

  const [attrName, setAttrName] = useState('');
  const [termInputs, setTermInputs] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: ['admin-attributes'],
    queryFn: () => apiFetch<{ data: AttributeWithTerms[] }>('/api/v1/admin/attributes'),
  });

  const createAttrMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/attributes', {
        method: 'POST',
        body: JSON.stringify({ name: attrName }),
      }),
    onSuccess: () => {
      setAttrName('');
      qc.invalidateQueries({ queryKey: ['admin-attributes'] });
      notify('ویژگی جدید ایجاد شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ایجاد ویژگی', 'error'),
  });

  const deleteAttrMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/attributes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-attributes'] });
      notify('ویژگی حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف ویژگی', 'error'),
  });

  const addTermMut = useMutation({
    mutationFn: ({ attrId, name }: { attrId: string; name: string }) =>
      apiFetch(`/api/v1/admin/attributes/${attrId}/terms`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    onSuccess: (_, vars) => {
      setTermInputs((prev) => ({ ...prev, [vars.attrId]: '' }));
      qc.invalidateQueries({ queryKey: ['admin-attributes'] });
      notify('مقدار ویژگی افزوده شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در افزودن مقدار', 'error'),
  });

  const deleteTermMut = useMutation({
    mutationFn: (termId: string) => apiFetch(`/api/v1/admin/attributes/terms/${termId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-attributes'] });
      notify('مقدار حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف مقدار', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">ویژگی‌های سراسری کالا</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">تعریف ویژگی‌هایی مانند رنگ، سایز و جنس برای ساخت تنوع محصولات</p>
      </div>

      {canManage && (
        <Surface className="p-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              createAttrMut.mutate();
            }}
          >
            <div className="w-full sm:w-72">
              <Field label="نام ویژگی جدید" required>
                <Input value={attrName} onChange={(e) => setAttrName(e.target.value)} placeholder="مثلاً: رنگ یا سایز" />
              </Field>
            </div>
            <Button type="submit" loading={createAttrMut.isPending} disabled={attrName.trim().length < 1}>
              <Plus className="w-4 h-4" />
              افزودن ویژگی
            </Button>
          </form>
        </Surface>
      )}

      {query.isLoading ? (
        <Surface className="p-5">
          <SkeletonRows rows={4} cols={3} />
        </Surface>
      ) : query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : !query.data?.data.length ? (
        <Surface>
          <EmptyState title="ویژگی تعریف نشده است" description="برای ایجاد تنوع محصولات ابتدا یک ویژگی بسازید." />
        </Surface>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {query.data.data.map((attr) => (
            <Surface key={attr.id} className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{attr.name}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">/{attr.slug}</p>
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                    onClick={() => deleteAttrMut.mutate(attr.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {attr.terms.length === 0 ? (
                  <span className="text-xs text-slate-500 dark:text-slate-400">هنوز مقداری ثبت نشده است.</span>
                ) : (
                  attr.terms.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-md text-xs"
                    >
                      {t.name}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => deleteTermMut.mutate(t.id)}
                          className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          aria-label={`حذف ${t.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>

              {canManage && (
                <form
                  className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const val = (termInputs[attr.id] || '').trim();
                    if (val) addTermMut.mutate({ attrId: attr.id, name: val });
                  }}
                >
                  <Input
                    value={termInputs[attr.id] || ''}
                    onChange={(e) => setTermInputs((prev) => ({ ...prev, [attr.id]: e.target.value }))}
                    placeholder={`افزودن مقدار برای ${attr.name}...`}
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    افزودن
                  </Button>
                </form>
              )}
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
