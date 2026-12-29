import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../app/auth-context';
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
  StatusText,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDate } from '../../lib/jalali';

interface StaffUser {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  roles: { id: string; slug: string; name: string }[];
  created_at: string;
}

interface RoleItem {
  id: string;
  slug: string;
  name: string;
}

export function UsersPage() {
  const { user: currentUser, settings, hasPermission } = useAuth();
  const qc = useQueryClient();
  const { notify } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [roleModalUser, setRoleModalUser] = useState<StaffUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffUser | null>(null);

  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRoles, setFormRoles] = useState<string[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-users', page, search],
    queryFn: () =>
      apiFetch<PaginatedResult<StaffUser>>(
        `/api/v1/admin/users?page=${page}&limit=20${search ? `&q=${encodeURIComponent(search)}` : ''}`,
      ),
  });

  const { data: rolesData } = useQuery({
    queryKey: ['admin-roles-list'],
    queryFn: () => apiFetch<{ data: RoleItem[] }>('/api/v1/admin/rbac/roles').then((r) => r.data),
    enabled: hasPermission('roles.manage'),
  });

  const handleCreate = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: formName,
          email: formEmail,
          password: formPassword,
          role_ids: formRoles,
        }),
      });
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      setCreateOpen(false);
      setFormName('');
      setFormEmail('');
      setFormPassword('');
      setFormRoles([]);
      notify('کاربر جدید ایجاد شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ایجاد کاربر', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (u: StaffUser) => {
    try {
      await apiFetch(`/api/v1/admin/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      notify('وضعیت کاربر به‌روزرسانی شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تغییر وضعیت', 'error');
    }
  };

  const handleSaveRoles = async () => {
    if (!roleModalUser) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/users/${roleModalUser.id}/roles`, {
        method: 'PUT',
        body: JSON.stringify({ role_ids: selectedRoleIds }),
      });
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      setRoleModalUser(null);
      notify('نقش‌های کاربر ذخیره شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تخصیص نقش', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/users/${deleteTarget.id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      setDeleteTarget(null);
      notify('کاربر حذف شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف کاربر', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">کارکنان پنل مدیریت</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">مدیریت حساب‌های همکاران، وضعیت فعالیت و نقش‌های دسترسی</p>
        </div>
        {hasPermission('users.create') && (
          <Button onClick={() => setCreateOpen(true)}>افزودن همکار جدید</Button>
        )}
      </div>

      <Surface>
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="جستجو بر اساس نام یا ایمیل..."
            className="max-w-sm"
          />
        </div>

        {error ? (
          <div className="p-4">
            <ErrorBanner message={error instanceof Error ? error.message : 'خطا در دریافت لیست'} onRetry={() => refetch()} />
          </div>
        ) : isLoading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : !data?.data.length ? (
          <EmptyState title="کاربری یافت نشد" description="همکاری با این مشخصات در سامانه ثبت نشده است." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-medium">نام</th>
                    <th className="px-4 py-3 font-medium">ایمیل</th>
                    <th className="px-4 py-3 font-medium">نقش‌ها</th>
                    <th className="px-4 py-3 font-medium">وضعیت</th>
                    <th className="px-4 py-3 font-medium">تاریخ عضویت</th>
                    <th className="px-4 py-3 font-medium text-left">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.data.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{u.full_name}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300" dir="ltr">{u.email}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{u.roles.map((r) => r.name).join(' · ') || 'بدون نقش'}</td>
                      <td className="px-4 py-3">
                        <StatusText tone={u.is_active ? 'success' : 'danger'} label={u.is_active ? 'فعال' : 'غیرفعال'} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatJalaliDate(u.created_at, settings.persian_digits)}
                      </td>
                      <td className="px-4 py-3 text-left">
                        <div className="flex items-center justify-end gap-2">
                          {hasPermission('users.assign_roles') && u.id !== currentUser?.id && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setRoleModalUser(u);
                                setSelectedRoleIds(u.roles.map((r) => r.id));
                              }}
                            >
                              نقش‌ها
                            </Button>
                          )}
                          {hasPermission('users.update') && u.id !== currentUser?.id && (
                            <Button variant="ghost" size="sm" onClick={() => handleToggleActive(u)}>
                              {u.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                            </Button>
                          )}
                          {hasPermission('users.delete') && u.id !== currentUser?.id && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                              onClick={() => setDeleteTarget(u)}
                            >
                              حذف
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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

      {/* Create User Modal */}
      <Modal open={createOpen} title="ایجاد کاربر جدید پنل" onClose={() => setCreateOpen(false)}>
        <div className="space-y-4">
          <Field label="نام و نام خانوادگی" required>
            <Input value={formName} onChange={(e) => setFormName(e.target.value)} />
          </Field>
          <Field label="ایمیل" required>
            <Input value={formEmail} onChange={(e) => setFormEmail(e.target.value)} type="email" dir="ltr" />
          </Field>
          <Field label="رمز عبور اولیه" required hint="حداقل ۸ کاراکتر شامل حروف و عدد">
            <Input value={formPassword} onChange={(e) => setFormPassword(e.target.value)} type="password" dir="ltr" />
          </Field>
          {rolesData && (
            <Field label="نقش‌ها">
              <div className="grid grid-cols-2 gap-2 pt-1">
                {rolesData.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formRoles.includes(r.id)}
                      onChange={(e) =>
                        setFormRoles((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)))
                      }
                    />
                    <span>{r.name}</span>
                  </label>
                ))}
              </div>
            </Field>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button onClick={handleCreate} loading={busy}>
              ایجاد کاربر
            </Button>
          </div>
        </div>
      </Modal>

      {/* Assign Roles Modal */}
      <Modal
        open={Boolean(roleModalUser)}
        title={`تخصیص نقش به ${roleModalUser?.full_name || ''}`}
        onClose={() => setRoleModalUser(null)}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {(rolesData || []).map((r) => (
              <label key={r.id} className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedRoleIds.includes(r.id)}
                  onChange={(e) =>
                    setSelectedRoleIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)))
                  }
                />
                <span>{r.name}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setRoleModalUser(null)}>
              انصراف
            </Button>
            <Button onClick={handleSaveRoles} loading={busy}>
              ذخیره نقش‌ها
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف کاربر"
        description={`آیا از حذف کاربر «${deleteTarget?.full_name}» مطمئن هستید؟`}
        confirmLabel="حذف کاربر"
        danger
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
