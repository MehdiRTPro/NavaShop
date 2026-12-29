import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Edit2, FolderTree, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDate } from '../../lib/jalali';
import { displayAmountToRial, formatMoneyRial, formatNumber, rialToDisplayAmount } from '../../lib/money';
import { JalaliDatePicker } from '../../components/ui/JalaliDatePicker';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PaginationBar,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

interface CouponRow {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed_rial';
  amount: number;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit: number | null;
  usage_count: number;
  per_customer_limit: number | null;
  min_cart_total_rial: number | null;
  exclude_sale_items: number;
  free_shipping: number;
  is_active: number;
  category_ids?: string[];
  customer_ids?: string[];
  target_categories?: { id: string; name: string }[];
  target_customers?: { id: string; full_name: string; email: string }[];
}

interface TargetCategoryItem {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
}

interface TargetCustomerItem {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_active: number;
}

interface CouponTargetsResponse {
  data: {
    categories: TargetCategoryItem[];
    customers: TargetCustomerItem[];
  };
}

type TargetAssignMode = 'add' | 'replace' | 'clear';

function formatTargetScope(c: CouponRow, persianDigits: boolean): { primary: string; secondary?: string } {
  const catNames =
    c.target_categories && c.target_categories.length > 0
      ? c.target_categories.map((cat) => cat.name)
      : (c.category_ids ?? []);
  const custNames =
    c.target_customers && c.target_customers.length > 0
      ? c.target_customers.map((cust) => cust.full_name)
      : (c.customer_ids ?? []);

  const catCount = c.category_ids?.length ?? c.target_categories?.length ?? 0;
  const custCount = c.customer_ids?.length ?? c.target_customers?.length ?? 0;

  if (catCount === 0 && custCount === 0) {
    return { primary: 'همه کالاها و مشتریان' };
  }

  const parts: string[] = [];
  const details: string[] = [];

  if (catCount > 0) {
    parts.push(`${formatNumber(catCount, persianDigits)} دسته‌بندی`);
    const preview = catNames.slice(0, 2).join('، ');
    const extra = catCount > 2 ? ` (+${formatNumber(catCount - 2, persianDigits)})` : '';
    details.push(`دسته‌ها: ${preview}${extra}`);
  }
  if (custCount > 0) {
    parts.push(`${formatNumber(custCount, persianDigits)} مشتری`);
    const preview = custNames.slice(0, 2).join('، ');
    const extra = custCount > 2 ? ` (+${formatNumber(custCount - 2, persianDigits)})` : '';
    details.push(`مشتریان: ${preview}${extra}`);
  }

  return {
    primary: parts.join(' · '),
    secondary: details.join(' · '),
  };
}

interface TargetChecklistProps {
  items: { id: string; label: string; sublabel?: string }[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  searchPlaceholder: string;
  emptyText: string;
  persianDigits: boolean;
  unitLabel: string;
}

function TargetChecklist({
  items,
  selectedIds,
  onChange,
  searchPlaceholder,
  emptyText,
  persianDigits,
  unitLabel,
}: TargetChecklistProps) {
  const [search, setSearch] = useState('');
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || (item.sublabel ? item.sublabel.toLowerCase().includes(q) : false),
    );
  }, [items, search]);

  const toggleItem = (id: string) => {
    onChange(selectedSet.has(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  };

  const selectVisible = () => {
    const merged = new Set(selectedIds);
    for (const item of filtered) merged.add(item.id);
    onChange(Array.from(merged));
  };

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-50/50 dark:bg-slate-950/40">
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full h-8 pr-8 pl-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-700 dark:focus:ring-teal-400"
          />
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
            {formatNumber(selectedIds.length, persianDigits)} {unitLabel} انتخاب‌شده
          </span>
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={selectVisible}
              className="text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              انتخاب همه
            </button>
          )}
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
            >
              پاک‌کردن
            </button>
          )}
        </div>
      </div>
      <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
        {filtered.length === 0 ? (
          <p className="py-5 px-3 text-center text-xs text-slate-500 dark:text-slate-400">{emptyText}</p>
        ) : (
          filtered.map((item) => {
            const checked = selectedSet.has(item.id);
            return (
              <label
                key={item.id}
                className={`flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer transition-colors ${
                  checked
                    ? 'bg-teal-50/60 dark:bg-teal-950/30 text-slate-900 dark:text-slate-50'
                    : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleItem(item.id)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700 shrink-0"
                  />
                  <span className="font-medium truncate">{item.label}</span>
                </span>
                {item.sublabel && (
                  <span dir="ltr" className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                    {item.sublabel}
                  </span>
                )}
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}

export function CouponsPage() {
  const { settings } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const currency = settings.currency_display;
  const currencyLabel = currency === 'toman' ? 'تومان' : 'ریال';

  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<CouponRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed_rial'>('percent');
  const [amountInput, setAmountInput] = useState('10');
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [usageLimit, setUsageLimit] = useState('');
  const [perCustomerLimit, setPerCustomerLimit] = useState('1');
  const [minCartDisplay, setMinCartDisplay] = useState('');
  const [excludeSaleItems, setExcludeSaleItems] = useState(false);
  const [freeShipping, setFreeShipping] = useState(false);
  const [formCategoryIds, setFormCategoryIds] = useState<string[]>([]);
  const [formCustomerIds, setFormCustomerIds] = useState<string[]>([]);

  // Bulk selection & bulk targeting modal state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkCatEnabled, setBulkCatEnabled] = useState(true);
  const [bulkCatMode, setBulkCatMode] = useState<TargetAssignMode>('add');
  const [bulkCatIds, setBulkCatIds] = useState<string[]>([]);
  const [bulkCustEnabled, setBulkCustEnabled] = useState(false);
  const [bulkCustMode, setBulkCustMode] = useState<TargetAssignMode>('add');
  const [bulkCustIds, setBulkCustIds] = useState<string[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<CouponRow | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const query = useQuery({
    queryKey: ['admin-coupons', page],
    queryFn: () => apiFetch<PaginatedResult<CouponRow>>(`/api/v1/admin/coupons?page=${page}&limit=15`),
  });

  const targetsQuery = useQuery({
    queryKey: ['admin-coupon-targets'],
    queryFn: () => apiFetch<CouponTargetsResponse>('/api/v1/admin/coupons/targets'),
  });

  const rows = query.data?.data ?? [];
  const rowIds = rows.map((r) => r.id);
  const selectedSet = new Set(selectedIds);
  const selectedRows = rows.filter((r) => selectedSet.has(r.id));
  const allOnPageSelected = rowIds.length > 0 && rowIds.every((id) => selectedSet.has(id));
  const someOnPageSelected = rowIds.some((id) => selectedSet.has(id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected && !allOnPageSelected;
    }
  }, [someOnPageSelected, allOnPageSelected]);

  useEffect(() => {
    setSelectedIds([]);
  }, [page]);

  const categoryItems = useMemo(
    () =>
      (targetsQuery.data?.data.categories ?? []).map((cat) => ({
        id: cat.id,
        label: cat.name,
        sublabel: cat.slug,
      })),
    [targetsQuery.data],
  );

  const customerItems = useMemo(
    () =>
      (targetsQuery.data?.data.customers ?? []).map((cust) => ({
        id: cust.id,
        label: cust.full_name,
        sublabel: cust.email || cust.phone,
      })),
    [targetsQuery.data],
  );

  const resetForm = () => {
    setEditingCoupon(null);
    setFormError(null);
    setCode('');
    setDiscountType('percent');
    setAmountInput('10');
    setStartsAt(null);
    setExpiresAt(null);
    setUsageLimit('');
    setPerCustomerLimit('1');
    setMinCartDisplay('');
    setExcludeSaleItems(false);
    setFreeShipping(false);
    setFormCategoryIds([]);
    setFormCustomerIds([]);
  };

  const openCreateModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = (c: CouponRow) => {
    setEditingCoupon(c);
    setFormError(null);
    setCode(c.code);
    setDiscountType(c.discount_type);
    setAmountInput(
      c.discount_type === 'percent' ? String(c.amount) : String(rialToDisplayAmount(c.amount, currency)),
    );
    setStartsAt(c.starts_at);
    setExpiresAt(c.expires_at);
    setUsageLimit(c.usage_limit !== null ? String(c.usage_limit) : '');
    setPerCustomerLimit(c.per_customer_limit !== null ? String(c.per_customer_limit) : '');
    setMinCartDisplay(
      c.min_cart_total_rial !== null ? String(rialToDisplayAmount(c.min_cart_total_rial, currency)) : '',
    );
    setExcludeSaleItems(c.exclude_sale_items === 1);
    setFreeShipping(c.free_shipping === 1);
    setFormCategoryIds(c.category_ids ?? []);
    setFormCustomerIds(c.customer_ids ?? []);
    setModalOpen(true);
  };

  const saveCouponMut = useMutation({
    mutationFn: () => {
      const payload = {
        code,
        discount_type: discountType,
        amount: discountType === 'percent' ? Number(amountInput) : displayAmountToRial(amountInput, currency),
        starts_at: startsAt,
        expires_at: expiresAt,
        usage_limit: usageLimit ? Number(usageLimit) : null,
        per_customer_limit: perCustomerLimit ? Number(perCustomerLimit) : null,
        min_cart_total_rial: minCartDisplay ? displayAmountToRial(minCartDisplay, currency) : null,
        exclude_sale_items: excludeSaleItems,
        free_shipping: freeShipping,
        category_ids: formCategoryIds,
        customer_ids: formCustomerIds,
        ...(editingCoupon ? {} : { is_active: true }),
      };
      if (editingCoupon) {
        return apiFetch(`/api/v1/admin/coupons/${editingCoupon.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/v1/admin/coupons', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      const wasEditing = Boolean(editingCoupon);
      setModalOpen(false);
      resetForm();
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
      notify(wasEditing ? 'کد تخفیف با موفقیت ویرایش شد.' : 'کد تخفیف ایجاد شد.', 'success');
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'خطا در ذخیره کد تخفیف');
    },
  });

  const bulkMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ data: { updated_count: number; updated_ids: string[] } }>('/api/v1/admin/coupons/bulk-targets', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
      notify(
        `هدف‌گذاری گروهی برای ${formatNumber(res.data.updated_count, settings.persian_digits)} کد تخفیف اعمال شد.`,
        'success',
      );
      setBulkOpen(false);
      setBulkError(null);
      setSelectedIds([]);
    },
    onError: (err) => {
      setBulkError(err instanceof Error ? err.message : 'خطا در اعمال گروهی محدودیت‌های کد تخفیف');
    },
  });

  const toggleActiveMut = useMutation({
    mutationFn: (c: CouponRow) =>
      apiFetch(`/api/v1/admin/coupons/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: c.is_active !== 1 }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
      notify('وضعیت کد تخفیف تغییر کرد.', 'success');
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/coupons/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget?.id));
      setDeleteTarget(null);
      notify('کد تخفیف حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف کد تخفیف', 'error'),
  });

  const toggleSelectAll = () => {
    setSelectedIds(allOnPageSelected ? [] : rowIds);
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const openBulkModal = (focus: 'categories' | 'customers' | 'both') => {
    setBulkError(null);
    setBulkCatEnabled(focus === 'categories' || focus === 'both');
    setBulkCustEnabled(focus === 'customers' || focus === 'both');
    setBulkCatMode('add');
    setBulkCustMode('add');
    setBulkCatIds([]);
    setBulkCustIds([]);
    setBulkOpen(true);
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBulkError(null);

    if (selectedIds.length === 0) {
      setBulkError('هیچ کد تخفیفی انتخاب نشده است.');
      return;
    }
    if (!bulkCatEnabled && !bulkCustEnabled) {
      setBulkError('حداقل یکی از بخش‌های دسته‌بندی محصولات یا مشتریان خاص را فعال کنید.');
      return;
    }

    const payload: Record<string, unknown> = { coupon_ids: selectedIds };

    if (bulkCatEnabled) {
      if (bulkCatMode !== 'clear' && bulkCatIds.length === 0) {
        setBulkError('حداقل یک دسته‌بندی محصول انتخاب کنید یا حالت حذف محدودیت دسته‌بندی را برگزینید.');
        return;
      }
      payload.category_targets =
        bulkCatMode === 'clear'
          ? { mode: 'clear' }
          : { mode: bulkCatMode, category_ids: bulkCatIds };
    }

    if (bulkCustEnabled) {
      if (bulkCustMode !== 'clear' && bulkCustIds.length === 0) {
        setBulkError('حداقل یک مشتری انتخاب کنید یا حالت حذف محدودیت مشتری را برگزینید.');
        return;
      }
      payload.customer_targets =
        bulkCustMode === 'clear'
          ? { mode: 'clear' }
          : { mode: bulkCustMode, customer_ids: bulkCustIds };
    }

    bulkMut.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">کدهای تخفیف</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            مدیریت تخفیف‌های درصدی، مبلغی، تخصیص گروهی به دسته‌بندی‌ها و مشتریان خاص
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="w-4 h-4" />
          ایجاد کد تخفیف
        </Button>
      </div>

      {selectedIds.length > 0 && (
        <Surface
          className="px-4 py-3 border-teal-300 dark:border-teal-700/70 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-3"
          aria-live="polite"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium text-teal-900 dark:text-teal-200">
            <CheckSquare className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>{formatNumber(selectedIds.length, settings.persian_digits)} کد تخفیف انتخاب شده</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => openBulkModal('categories')}>
              <FolderTree className="w-4 h-4" />
              اعمال روی دسته‌بندی‌ها
            </Button>
            <Button variant="secondary" size="sm" onClick={() => openBulkModal('customers')}>
              <Users className="w-4 h-4" />
              تخصیص به مشتریان خاص
            </Button>
            <Button size="sm" onClick={() => openBulkModal('both')}>
              تنظیم گروهی هردو
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
              <X className="w-4 h-4" />
              لغو انتخاب
            </Button>
          </div>
        </Surface>
      )}

      {query.isError ? (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : (
        <Surface className="overflow-hidden">
          {query.isLoading ? (
            <SkeletonRows rows={5} cols={8} />
          ) : !rows.length ? (
            <EmptyState title="کد تخفیفی وجود ندارد" description="برای کمپین‌های فروش، کد تخفیف جدید بسازید." />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-3 px-4 w-10">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={toggleSelectAll}
                          aria-label="انتخاب همه کدهای تخفیف این صفحه"
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-500 focus:ring-teal-700 dark:focus:ring-teal-400 cursor-pointer accent-teal-700"
                        />
                      </th>
                      <th className="py-3 px-4 font-medium">کد تخفیف</th>
                      <th className="py-3 px-4 font-medium">مقدار</th>
                      <th className="py-3 px-4 font-medium">محدوده اعمال</th>
                      <th className="py-3 px-4 font-medium">مصرف / سقف</th>
                      <th className="py-3 px-4 font-medium">بازه اعتبار</th>
                      <th className="py-3 px-4 font-medium">وضعیت</th>
                      <th className="py-3 px-4 font-medium text-left">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((c) => {
                      const isSelected = selectedSet.has(c.id);
                      const scope = formatTargetScope(c, settings.persian_digits);
                      return (
                        <tr
                          key={c.id}
                          className={`transition-colors ${
                            isSelected
                              ? 'bg-teal-50/50 dark:bg-teal-950/25 hover:bg-teal-50/80 dark:hover:bg-teal-950/40'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-3.5 px-4">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRow(c.id)}
                              aria-label={`انتخاب کد تخفیف ${c.code}`}
                              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-500 focus:ring-teal-700 dark:focus:ring-teal-400 cursor-pointer accent-teal-700"
                            />
                          </td>
                          <td dir="ltr" className="py-3.5 px-4 font-bold text-slate-900 dark:text-slate-100 text-right">
                            {c.code}
                          </td>
                          <td className="py-3.5 px-4 tabular-nums text-slate-800 dark:text-slate-200">
                            {c.discount_type === 'percent'
                              ? `${formatNumber(c.amount, settings.persian_digits)} درصد`
                              : formatMoneyRial(c.amount, currency, settings.persian_digits)}
                            {c.free_shipping === 1 && (
                              <span className="text-xs text-teal-700 dark:text-teal-400 mr-2">· ارسال رایگان</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 max-w-[260px]">
                            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{scope.primary}</p>
                            {scope.secondary && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate" title={scope.secondary}>
                                {scope.secondary}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 tabular-nums text-slate-700 dark:text-slate-300">
                            {formatNumber(c.usage_count, settings.persian_digits)} /{' '}
                            {c.usage_limit ? formatNumber(c.usage_limit, settings.persian_digits) : 'نامحدود'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {c.starts_at ? formatJalaliDate(c.starts_at, settings.persian_digits) : 'شروع فوری'} تا{' '}
                            {c.expires_at ? formatJalaliDate(c.expires_at, settings.persian_digits) : 'بدون انقضا'}
                          </td>
                          <td className="py-3.5 px-4">
                            <button type="button" onClick={() => toggleActiveMut.mutate(c)} className="cursor-pointer">
                              <StatusText
                                tone={c.is_active === 1 ? 'success' : 'neutral'}
                                label={c.is_active === 1 ? 'فعال' : 'غیرفعال'}
                              />
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-left">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`ویرایش ${c.code}`}
                                onClick={() => openEditModal(c)}
                              >
                                <Edit2 className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`حذف ${c.code}`}
                                className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                                onClick={() => setDeleteTarget(c)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {query.data && (
                <PaginationBar
                  page={query.data.meta.page}
                  totalPages={query.data.meta.total_pages}
                  total={query.data.meta.total}
                  persianDigits={settings.persian_digits}
                  onPageChange={setPage}
                />
              )}
            </>
          )}
        </Surface>
      )}

      {/* Create / Edit Coupon Modal */}
      <Modal
        open={modalOpen}
        title={editingCoupon ? `ویرایش کد تخفیف ${editingCoupon.code}` : 'ایجاد کد تخفیف جدید'}
        onClose={() => {
          setModalOpen(false);
          resetForm();
        }}
        maxWidthClass="max-w-2xl"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setFormError(null);
            saveCouponMut.mutate();
          }}
        >
          {formError && <ErrorBanner message={formError} />}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="کد تخفیف" required>
              <Input
                dir="ltr"
                className="text-left uppercase"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="YALDA1404"
              />
            </Field>
            <Field label="نوع تخفیف">
              <Select value={discountType} onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed_rial')}>
                <option value="percent">درصدی</option>
                <option value="fixed_rial">مبلغ ثابت ({currencyLabel})</option>
              </Select>
            </Field>
            <Field label={discountType === 'percent' ? 'درصد تخفیف (۱ تا ۱۰۰)' : `مبلغ تخفیف (${currencyLabel})`} required>
              <Input dir="ltr" className="text-left tabular-nums" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} />
            </Field>
            <Field label={`حداقل مبلغ سبد خرید (${currencyLabel})`}>
              <Input dir="ltr" className="text-left tabular-nums" value={minCartDisplay} onChange={(e) => setMinCartDisplay(e.target.value)} />
            </Field>
            <Field label="سقف استفاده کل">
              <Input dir="ltr" type="number" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="نامحدود" />
            </Field>
            <Field label="سقف استفاده هر مشتری">
              <Input dir="ltr" type="number" value={perCustomerLimit} onChange={(e) => setPerCustomerLimit(e.target.value)} />
            </Field>
            <Field label="تاریخ شروع (جلالی)">
              <JalaliDatePicker valueIso={startsAt} onChangeIso={setStartsAt} persianDigits={settings.persian_digits} />
            </Field>
            <Field label="تاریخ انقضا (جلالی)">
              <JalaliDatePicker valueIso={expiresAt} onChangeIso={setExpiresAt} persianDigits={settings.persian_digits} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                دسته‌بندی‌های مشمول تخفیف (اختیاری)
              </p>
              <TargetChecklist
                items={categoryItems}
                selectedIds={formCategoryIds}
                onChange={setFormCategoryIds}
                searchPlaceholder="جستجوی دسته‌بندی..."
                emptyText="دسته‌بندی‌ای یافت نشد."
                persianDigits={settings.persian_digits}
                unitLabel="دسته‌بندی"
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                مشتریان مجاز به استفاده (اختیاری)
              </p>
              <TargetChecklist
                items={customerItems}
                selectedIds={formCustomerIds}
                onChange={setFormCustomerIds}
                searchPlaceholder="جستجوی نام یا ایمیل مشتری..."
                emptyText="مشتری‌ای یافت نشد."
                persianDigits={settings.persian_digits}
                unitLabel="مشتری"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={excludeSaleItems} onChange={(e) => setExcludeSaleItems(e.target.checked)} />
              عدم اعمال روی کالاهای تخفیف‌دار
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={freeShipping} onChange={(e) => setFreeShipping(e.target.checked)} />
              همراه با ارسال رایگان
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setModalOpen(false);
                resetForm();
              }}
            >
              انصراف
            </Button>
            <Button type="submit" loading={saveCouponMut.isPending} disabled={code.trim().length < 2}>
              {editingCoupon ? 'ذخیره تغییرات' : 'ثبت کد تخفیف'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Target Assignment Modal */}
      <Modal
        open={bulkOpen}
        title={`تخصیص گروهی دسته‌بندی و مشتری (${formatNumber(selectedIds.length, settings.persian_digits)} کد تخفیف)`}
        onClose={() => setBulkOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form className="space-y-5" onSubmit={handleBulkSubmit}>
          {bulkError && <ErrorBanner message={bulkError} />}

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <span className="font-medium text-slate-800 dark:text-slate-100">کدهای انتخاب‌شده: </span>
            <span dir="ltr" className="font-semibold text-slate-900 dark:text-slate-100">
              {selectedRows
                .slice(0, 5)
                .map((r) => r.code)
                .join(' · ')}
            </span>
            {selectedRows.length > 5 && (
              <span className="mr-1.5 text-slate-500 dark:text-slate-400">
                و {formatNumber(selectedRows.length - 5, settings.persian_digits)} کد دیگر
              </span>
            )}
          </div>

          {/* Categories Bulk Block */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCatEnabled}
                onChange={(e) => setBulkCatEnabled(e.target.checked)}
                className="w-4 h-4 accent-teal-700"
              />
              <span>اعمال روی دسته‌بندی‌های محصولات</span>
            </label>

            {bulkCatEnabled && (
              <div className="space-y-3 pt-1">
                <Field label="نحوه اعمال دسته‌بندی‌ها">
                  <Select
                    value={bulkCatMode}
                    onChange={(e) => setBulkCatMode(e.target.value as TargetAssignMode)}
                  >
                    <option value="add">افزودن به دسته‌بندی‌های فعلی کوپن‌ها</option>
                    <option value="replace">جایگزینی کامل دسته‌بندی‌های هدف</option>
                    <option value="clear">حذف محدودیت دسته‌بندی (معتبر برای همه کالاها)</option>
                  </Select>
                </Field>

                {bulkCatMode !== 'clear' && (
                  <TargetChecklist
                    items={categoryItems}
                    selectedIds={bulkCatIds}
                    onChange={setBulkCatIds}
                    searchPlaceholder="جستجوی دسته‌بندی محصول..."
                    emptyText="دسته‌بندی‌ای برای انتخاب وجود ندارد."
                    persianDigits={settings.persian_digits}
                    unitLabel="دسته‌بندی"
                  />
                )}
              </div>
            )}
          </div>

          {/* Customers Bulk Block */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCustEnabled}
                onChange={(e) => setBulkCustEnabled(e.target.checked)}
                className="w-4 h-4 accent-teal-700"
              />
              <span>اختصاص به مشتریان خاص</span>
            </label>

            {bulkCustEnabled && (
              <div className="space-y-3 pt-1">
                <Field label="نحوه اعمال مشتریان">
                  <Select
                    value={bulkCustMode}
                    onChange={(e) => setBulkCustMode(e.target.value as TargetAssignMode)}
                  >
                    <option value="add">افزودن به لیست مشتریان فعلی کوپن‌ها</option>
                    <option value="replace">جایگزینی کامل مشتریان مجاز</option>
                    <option value="clear">حذف محدودیت مشتری (معتبر برای همه مشتریان)</option>
                  </Select>
                </Field>

                {bulkCustMode !== 'clear' && (
                  <TargetChecklist
                    items={customerItems}
                    selectedIds={bulkCustIds}
                    onChange={setBulkCustIds}
                    searchPlaceholder="جستجوی نام، ایمیل یا شماره مشتری..."
                    emptyText="مشتری‌ای برای انتخاب وجود ندارد."
                    persianDigits={settings.persian_digits}
                    unitLabel="مشتری"
                  />
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button variant="secondary" onClick={() => setBulkOpen(false)} disabled={bulkMut.isPending}>
              انصراف
            </Button>
            <Button type="submit" loading={bulkMut.isPending}>
              اعمال تغییرات گروهی
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف کد تخفیف"
        description={`آیا از حذف کد تخفیف «${deleteTarget?.code ?? ''}» اطمینان دارید؟`}
        confirmLabel="حذف"
        danger
        loading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMut.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
