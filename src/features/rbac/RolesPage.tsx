import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageLoadingState } from '../../components/ui/loading';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';

interface PermissionItem {
  code: string;
  module: string;
  description: string;
}

interface RoleItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  is_system: number;
  permissions: string[];
}

export function RolesPage() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<RoleItem | null>(null);
  const [busy, setBusy] = useState(false);

  const rolesQ = useQuery({
    queryKey: ['admin-rbac-roles'],
    queryFn: () => apiFetch<{ data: RoleItem[] }>('/api/v1/admin/rbac/roles').then((r) => r.data),
  });

  const permsQ = useQuery({
    queryKey: ['admin-rbac-perms'],
    queryFn: () => apiFetch<{ data: PermissionItem[] }>('/api/v1/admin/rbac/permissions').then((r) => r.data),
  });

  const roles = rolesQ.data || [];
  const perms = permsQ.data || [];

  const activeRole = roles.find((r) => r.id === selectedRoleId) || roles[0] || null;

  const selectRole = (r: RoleItem) => {
    setSelectedRoleId(r.id);
    setEditName(r.name);
    setEditDesc(r.description);
    setEditPerms(r.permissions);
  };

  // Group permissions by module
  const permsByModule = perms.reduce<Record<string, PermissionItem[]>>((acc, p) => {
    acc[p.module] = acc[p.module] || [];
    acc[p.module].push(p);
    return acc;
  }, {});

  const effectivePerms = selectedRoleId && activeRole ? editPerms : activeRole?.permissions || [];
  const effectiveName = selectedRoleId && activeRole ? editName : activeRole?.name || '';
  const effectiveDesc = selectedRoleId && activeRole ? editDesc : activeRole?.description || '';

  const handleSaveRole = async () => {
    if (!activeRole) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/rbac/roles/${activeRole.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: effectiveName,
          description: effectiveDesc,
          permissions: effectivePerms,
        }),
      });
      await qc.invalidateQueries({ queryKey: ['admin-rbac-roles'] });
      notify('تغییرات نقش و دسترسی‌ها ذخیره شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ذخیره نقش', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRole = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ data: RoleItem }>('/api/v1/admin/rbac/roles', {
        method: 'POST',
        body: JSON.stringify({ name: newName, description: newDesc, permissions: [] }),
      });
      await qc.invalidateQueries({ queryKey: ['admin-rbac-roles'] });
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      selectRole(res.data);
      notify('نقش جدید ایجاد شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ایجاد نقش', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/rbac/roles/${deleteTarget.id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['admin-rbac-roles'] });
      setDeleteTarget(null);
      setSelectedRoleId(null);
      notify('نقش حذف شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف نقش', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (rolesQ.error || permsQ.error) {
    return <ErrorBanner message="خطا در دریافت نقش‌ها و دسترسی‌ها" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">نقش‌ها و ماتریس دسترسی</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">اعمال تغییرات دسترسی در همان لحظه روی درخواست بعدی کاربران اثر می‌گذارد.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>ایجاد نقش سفارشی</Button>
      </div>

      {rolesQ.isLoading || permsQ.isLoading ? (
        <PageLoadingState
          variant="detail"
          title="در حال دریافت نقش‌ها و مجوزها..."
          subtitle="ماتریس دسترسی کارکنان در حال بارگذاری است"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Surface className="lg:col-span-4 p-3 space-y-1 h-fit">
            {roles.map((r) => {
              const isSelected = activeRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectRole(r)}
                  className={`w-full text-right px-3.5 py-2.5 rounded-lg transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm">{r.name}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{r.is_system ? 'سیستمی' : 'سفارشی'}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{r.description}</p>
                </button>
              );
            })}
          </Surface>

          <Surface className="lg:col-span-8 p-6 space-y-6">
            {activeRole && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{activeRole.name}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">شناسه: {activeRole.slug}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeRole.is_system === 0 && (
                      <Button variant="danger" size="sm" onClick={() => setDeleteTarget(activeRole)}>
                        حذف نقش
                      </Button>
                    )}
                    {activeRole.slug !== 'owner' && (
                      <Button onClick={handleSaveRole} loading={busy}>
                        ذخیره دسترسی‌ها
                      </Button>
                    )}
                  </div>
                </div>

                {activeRole.slug === 'owner' && (
                  <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg p-3 leading-relaxed">
                    نقش مالک همواره دارای دسترسی کامل است و غیرقابل ویرایش یا حذف می‌باشد.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="نام نقش">
                    <Input
                      value={effectiveName}
                      disabled={activeRole.slug === 'owner'}
                      onChange={(e) => {
                        if (!selectedRoleId) selectRole(activeRole);
                        setEditName(e.target.value);
                      }}
                    />
                  </Field>
                  <Field label="توضیحات">
                    <Input
                      value={effectiveDesc}
                      disabled={activeRole.slug === 'owner'}
                      onChange={(e) => {
                        if (!selectedRoleId) selectRole(activeRole);
                        setEditDesc(e.target.value);
                      }}
                    />
                  </Field>
                </div>

                <div className="space-y-5">
                  {Object.entries(permsByModule).map(([mod, list]) => (
                    <div key={mod} className="space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">{mod}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {list.map((p) => {
                          const checked = effectivePerms.includes(p.code);
                          return (
                            <label key={p.code} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                className="mt-1"
                                disabled={activeRole.slug === 'owner'}
                                checked={checked}
                                onChange={(e) => {
                                  const base = selectedRoleId ? editPerms : activeRole.permissions;
                                  if (!selectedRoleId) selectRole(activeRole);
                                  setEditPerms(
                                    e.target.checked
                                      ? Array.from(new Set([...base, p.code]))
                                      : base.filter((c) => c !== p.code),
                                  );
                                }}
                              />
                              <span>
                                <span className="block font-medium text-slate-900 dark:text-slate-100">{p.description}</span>
                                <span className="block text-xs text-slate-500 dark:text-slate-400" dir="ltr">{p.code}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Surface>
        </div>
      )}

      <Modal open={createOpen} title="ایجاد نقش جدید" onClose={() => setCreateOpen(false)}>
        <div className="space-y-4">
          <Field label="نام نقش" required>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="مثلاً: مدیر محتوا" />
          </Field>
          <Field label="توضیحات">
            <Input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button onClick={handleCreateRole} loading={busy}>
              ایجاد نقش
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف نقش"
        description={`آیا از حذف نقش «${deleteTarget?.name}» مطمئن هستید؟`}
        confirmLabel="حذف"
        danger
        loading={busy}
        onConfirm={handleDeleteRole}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
