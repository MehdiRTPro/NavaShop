import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, CheckSquare, Edit2, Package, Plus, Search, SlidersHorizontal, Tag, Trash2, X } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { displayAmountToRial, formatMoneyRial, formatNumber, toAsciiDigits } from '../../lib/money';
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

interface ProductListItem {
  id: string;
  product_type: 'simple' | 'variable';
  name: string;
  slug: string;
  sku: string | null;
  status: 'draft' | 'published' | 'archived';
  regular_price_rial: number;
  effective_price_rial: number;
  is_on_sale: boolean;
  featured_url: string | null;
  manage_stock: number;
  stock_qty: number;
  low_stock_threshold: number;
  categories: { id: string; name: string }[];
  variations: { id: string; stock_qty: number; manage_stock?: number }[];
}

interface CategoryItem {
  id: string;
  name: string;
}

type BulkPriceMode = 'percent_adjust' | 'set_fixed';
type BulkSaleMode = 'keep' | 'clear' | 'set_fixed';
type BulkStockMode = 'set_qty' | 'out_of_stock' | 'unlimited' | 'adjust_delta';

const STATUS_META: Record<ProductListItem['status'], { label: string; tone: 'success' | 'neutral' | 'warning' }> = {
  published: { label: 'منتشرشده', tone: 'success' },
  draft: { label: 'پیش‌نویس', tone: 'neutral' },
  archived: { label: 'بایگانی', tone: 'warning' },
};

export function ProductsPage() {
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ProductListItem | null>(null);

  // Bulk selection & quick-update modal state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const [priceEnabled, setPriceEnabled] = useState(true);
  const [priceMode, setPriceMode] = useState<BulkPriceMode>('percent_adjust');
  const [percentInput, setPercentInput] = useState('10');
  const [fixedRegularDisplay, setFixedRegularDisplay] = useState('');
  const [saleMode, setSaleMode] = useState<BulkSaleMode>('keep');
  const [fixedSaleDisplay, setFixedSaleDisplay] = useState('');
  const [applyPriceToVariations, setApplyPriceToVariations] = useState(true);

  const [stockEnabled, setStockEnabled] = useState(false);
  const [stockMode, setStockMode] = useState<BulkStockMode>('set_qty');
  const [stockQtyInput, setStockQtyInput] = useState('10');
  const [stockDeltaInput, setStockDeltaInput] = useState('5');

  const selectAllRef = useRef<HTMLInputElement>(null);

  const canCreate = hasPermission('products.create');
  const canUpdate = hasPermission('products.update');
  const canDelete = hasPermission('products.delete');

  const currencyLabel = settings.currency_display === 'toman' ? 'تومان' : 'ریال';

  const catsQuery = useQuery({
    queryKey: ['admin-product-categories'],
    queryFn: () => apiFetch<{ data: CategoryItem[] }>('/api/v1/admin/categories'),
  });

  const query = useQuery({
    queryKey: ['admin-products', page, status, categoryId, search],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (status) qs.set('status', status);
      if (categoryId) qs.set('category_id', categoryId);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<PaginatedResult<ProductListItem>>(`/api/v1/admin/products?${qs.toString()}`);
    },
  });

  const rows = query.data?.data ?? [];
  const rowIds = rows.map((r) => r.id);
  const selectedSet = new Set(selectedIds);
  const selectedRows = rows.filter((r) => selectedSet.has(r.id));
  const allOnPageSelected = rowIds.length > 0 && rowIds.every((id) => selectedSet.has(id));
  const someOnPageSelected = rowIds.some((id) => selectedSet.has(id));
  const hasVariableSelected = selectedRows.some((r) => r.product_type === 'variable');

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected && !allOnPageSelected;
    }
  }, [someOnPageSelected, allOnPageSelected]);

  // Clear selection when filter or page changes so actions only apply to visible selections
  useEffect(() => {
    setSelectedIds([]);
  }, [page, status, categoryId, search]);

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/products/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-products'] });
      notify('محصول با موفقیت حذف (بایگانی) شد.', 'success');
      setDeleteTarget(null);
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف محصول', 'error'),
  });

  const bulkMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ data: { updated_count: number; updated_ids: string[] } }>('/api/v1/admin/products/bulk', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-products'] });
      qc.invalidateQueries({ queryKey: ['admin-inventory-summary'] });
      qc.invalidateQueries({ queryKey: ['admin-inventory-movements'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      notify(
        `به‌روزرسانی گروهی برای ${formatNumber(res.data.updated_count, settings.persian_digits)} محصول انجام شد.`,
        'success',
      );
      setBulkOpen(false);
      setBulkError(null);
      setSelectedIds([]);
    },
    onError: (err) => {
      setBulkError(err instanceof Error ? err.message : 'خطا در به‌روزرسانی گروهی محصولات');
    },
  });

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rowIds);
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const openBulkModal = (focus: 'price' | 'stock' | 'both') => {
    setBulkError(null);
    setPriceEnabled(focus === 'price' || focus === 'both');
    setStockEnabled(focus === 'stock' || focus === 'both');
    setBulkOpen(true);
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBulkError(null);

    if (selectedIds.length === 0) {
      setBulkError('هیچ محصولی انتخاب نشده است.');
      return;
    }
    if (!priceEnabled && !stockEnabled) {
      setBulkError('حداقل یکی از بخش‌های تغییر قیمت یا وضعیت موجودی را فعال کنید.');
      return;
    }

    const payload: Record<string, unknown> = { product_ids: selectedIds };

    if (priceEnabled) {
      if (priceMode === 'percent_adjust') {
        const pct = Number(toAsciiDigits(percentInput.trim()));
        if (!Number.isFinite(pct) || pct === 0 || pct < -90 || pct > 1000) {
          setBulkError('درصد تغییر قیمت باید عددی غیرصفر بین ۹۰- تا ۱۰۰۰+ باشد.');
          return;
        }
        payload.price_update = {
          mode: 'percent_adjust',
          percent: pct,
          sale_mode: saleMode,
          ...(saleMode === 'set_fixed'
            ? { sale_price_rial: displayAmountToRial(fixedSaleDisplay, settings.currency_display) }
            : {}),
          apply_to_variations: applyPriceToVariations,
        };
      } else {
        const cleanReg = toAsciiDigits(fixedRegularDisplay.trim()).replace(/[^\d]/g, '');
        if (!cleanReg) {
          setBulkError(`مبلغ قیمت اصلی جدید به ${currencyLabel} را وارد کنید.`);
          return;
        }
        const regularRial = displayAmountToRial(cleanReg, settings.currency_display);
        let saleRial: number | undefined;
        if (saleMode === 'set_fixed') {
          const cleanSale = toAsciiDigits(fixedSaleDisplay.trim()).replace(/[^\d]/g, '');
          if (!cleanSale) {
            setBulkError(`مبلغ قیمت فروش ویژه به ${currencyLabel} را وارد کنید.`);
            return;
          }
          saleRial = displayAmountToRial(cleanSale, settings.currency_display);
          if (saleRial > regularRial) {
            setBulkError('قیمت فروش ویژه نمی‌تواند از قیمت اصلی بیشتر باشد.');
            return;
          }
        }
        payload.price_update = {
          mode: 'set_fixed',
          regular_price_rial: regularRial,
          sale_mode: saleMode,
          ...(saleMode === 'set_fixed' ? { sale_price_rial: saleRial } : {}),
          apply_to_variations: applyPriceToVariations,
        };
      }
    }

    if (stockEnabled) {
      if (stockMode === 'out_of_stock' || stockMode === 'unlimited') {
        payload.stock_update = { mode: stockMode };
      } else if (stockMode === 'set_qty') {
        const qty = Number(toAsciiDigits(stockQtyInput.trim()));
        if (!Number.isInteger(qty) || qty < 0) {
          setBulkError('تعداد موجودی جدید باید عدد صحیح صفر یا بیشتر باشد.');
          return;
        }
        payload.stock_update = { mode: 'set_qty', stock_qty: qty };
      } else {
        const delta = Number(toAsciiDigits(stockDeltaInput.trim()));
        if (!Number.isInteger(delta) || delta === 0) {
          setBulkError('مقدار تغییر موجودی باید عدد صحیح غیرصفر (مثلاً ۵ یا ۵-) باشد.');
          return;
        }
        payload.stock_update = { mode: 'adjust_delta', delta };
      }
    }

    bulkMut.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">محصولات فروشگاه</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">مدیریت کالاهای ساده و متغیر، قیمت‌گذاری و موجودی</p>
        </div>
        {canCreate && (
          <Button onClick={() => navigate('/products/new')}>
            <Plus className="w-4 h-4" />
            افزودن محصول
          </Button>
        )}
      </div>

      <Surface className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="جستجو نام، SKU یا اسلاگ..."
              className="pr-9"
            />
          </div>
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">همه وضعیت‌ها</option>
            <option value="published">منتشرشده</option>
            <option value="draft">پیش‌نویس</option>
            <option value="archived">بایگانی</option>
          </Select>
          <Select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">همه دسته‌بندی‌ها</option>
            {(catsQuery.data?.data || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </Surface>

      {canUpdate && selectedIds.length > 0 && (
        <Surface
          className="px-4 py-3 border-teal-300 dark:border-teal-700/70 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-3"
          aria-live="polite"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium text-teal-900 dark:text-teal-200">
            <CheckSquare className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>{formatNumber(selectedIds.length, settings.persian_digits)} محصول انتخاب شده</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => openBulkModal('price')}>
              <Tag className="w-4 h-4" />
              به‌روزرسانی قیمت
            </Button>
            <Button variant="secondary" size="sm" onClick={() => openBulkModal('stock')}>
              <Boxes className="w-4 h-4" />
              تغییر وضعیت موجودی
            </Button>
            <Button size="sm" onClick={() => openBulkModal('both')}>
              <SlidersHorizontal className="w-4 h-4" />
              ویرایش سریع هردو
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
            <SkeletonRows rows={6} cols={canUpdate ? 7 : 6} />
          ) : !rows.length ? (
            <EmptyState
              title="محصولی یافت نشد"
              description="هنوز محصولی با این فیلتر ثبت نشده است."
              action={
                canCreate ? (
                  <Button onClick={() => navigate('/products/new')}>
                    <Plus className="w-4 h-4" />
                    ایجاد اولین محصول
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
                      {canUpdate && (
                        <th className="py-3 px-4 w-10">
                          <input
                            ref={selectAllRef}
                            type="checkbox"
                            checked={allOnPageSelected}
                            onChange={toggleSelectAll}
                            aria-label="انتخاب همه محصولات این صفحه"
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-500 focus:ring-teal-700 dark:focus:ring-teal-400 cursor-pointer accent-teal-700"
                          />
                        </th>
                      )}
                      <th className="py-3 px-4 font-medium">محصول</th>
                      <th className="py-3 px-4 font-medium">نوع / کد کالا</th>
                      <th className="py-3 px-4 font-medium">قیمت فروش</th>
                      <th className="py-3 px-4 font-medium">موجودی</th>
                      <th className="py-3 px-4 font-medium">وضعیت</th>
                      <th className="py-3 px-4 font-medium text-left">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((p) => {
                      const st = STATUS_META[p.status];
                      const isSelected = selectedSet.has(p.id);
                      const totalVarStock = p.variations.reduce((acc, v) => acc + v.stock_qty, 0);
                      const stockQty = p.product_type === 'variable' ? totalVarStock : p.stock_qty;
                      const isUnlimited =
                        (p.product_type === 'simple' && p.manage_stock === 0) ||
                        (p.product_type === 'variable' &&
                          p.manage_stock === 0 &&
                          (p.variations.length === 0 || p.variations.every((v) => v.manage_stock === 0)));

                      return (
                        <tr
                          key={p.id}
                          className={`transition-colors ${
                            isSelected
                              ? 'bg-teal-50/50 dark:bg-teal-950/25 hover:bg-teal-50/80 dark:hover:bg-teal-950/40'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          {canUpdate && (
                            <td className="py-3 px-4">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleRow(p.id)}
                                aria-label={`انتخاب ${p.name}`}
                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-500 focus:ring-teal-700 dark:focus:ring-teal-400 cursor-pointer accent-teal-700"
                              />
                            </td>
                          )}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                                {p.featured_url ? (
                                  <img src={p.featured_url} alt={p.name} className="w-full h-full object-cover" />
                                ) : (
                                  <Package className="w-5 h-5 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <Link
                                  to={`/products/${p.id}`}
                                  className="font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 block truncate"
                                >
                                  {p.name}
                                </Link>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {p.categories.map((c) => c.name).join('، ') || 'بدون دسته‌بندی'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <div>
                              {p.product_type === 'variable'
                                ? `متغیر (${formatNumber(p.variations.length, settings.persian_digits)} تنوع)`
                                : 'ساده'}
                            </div>
                            {p.sku && (
                              <div dir="ltr" className="text-slate-500 dark:text-slate-400 text-right">
                                {p.sku}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatMoneyRial(p.effective_price_rial, settings.currency_display, settings.persian_digits)}
                            </div>
                            {p.is_on_sale && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 line-through">
                                {formatMoneyRial(p.regular_price_rial, settings.currency_display, settings.persian_digits)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                            {isUnlimited ? (
                              <span className="text-xs text-slate-500 dark:text-slate-400">نامحدود</span>
                            ) : (
                              <StatusText
                                tone={stockQty <= 0 ? 'danger' : stockQty <= p.low_stock_threshold ? 'warning' : 'success'}
                                label={stockQty <= 0 ? 'ناموجود (۰)' : `${formatNumber(stockQty, settings.persian_digits)} عدد`}
                              />
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <StatusText tone={st.tone} label={st.label} />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {canUpdate && (
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/products/${p.id}`)}>
                                  <Edit2 className="w-4 h-4" />
                                  ویرایش
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                                  onClick={() => setDeleteTarget(p)}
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

      {/* Bulk Price & Stock Quick-Update Modal */}
      <Modal
        open={bulkOpen}
        title={`به‌روزرسانی گروهی (${formatNumber(selectedIds.length, settings.persian_digits)} محصول)`}
        onClose={() => {
          if (!bulkMut.isPending) {
            setBulkOpen(false);
            setBulkError(null);
          }
        }}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleBulkSubmit} className="space-y-5">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              محصولات انتخاب‌شده:{' '}
              <span className="text-slate-600 dark:text-slate-300 font-normal">
                {selectedRows
                  .slice(0, 3)
                  .map((r) => r.name)
                  .join('، ')}
                {selectedRows.length > 3
                  ? ` و ${formatNumber(selectedRows.length - 3, settings.persian_digits)} محصول دیگر`
                  : ''}
              </span>
            </p>
            {hasVariableSelected && (
              <p className="text-xs text-teal-700 dark:text-teal-400">
                در محصولات متغیر، تغییرات وضعیت موجودی و قیمت (در صورت انتخاب) روی تنوع‌های فعال محصول نیز اعمال می‌شود.
              </p>
            )}
          </div>

          {bulkError && <ErrorBanner message={bulkError} />}

          {/* Section 1: Price Update */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-4">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={priceEnabled}
                  onChange={(e) => setPriceEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700 cursor-pointer"
                />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">تغییر سریع قیمت</span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">واحد فعلی: {currencyLabel}</span>
            </label>

            {priceEnabled && (
              <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                <Field label="روش تغییر قیمت اصلی">
                  <Select value={priceMode} onChange={(e) => setPriceMode(e.target.value as BulkPriceMode)}>
                    <option value="percent_adjust">افزایش یا کاهش درصدی نسبت به قیمت فعلی</option>
                    <option value="set_fixed">تعیین قیمت ثابت برای همه موارد انتخاب‌شده</option>
                  </Select>
                </Field>

                {priceMode === 'percent_adjust' ? (
                  <div className="space-y-2">
                    <Field
                      label="درصد تغییر (٪)"
                      hint="برای افزایش عدد مثبت (مثلاً ۱۰) و برای کاهش عدد منفی (مثلاً ۱۵-) وارد کنید."
                    >
                      <Input
                        dir="ltr"
                        value={percentInput}
                        onChange={(e) => setPercentInput(e.target.value)}
                        placeholder="10"
                      />
                    </Field>
                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        { label: '+۱۰٪', val: '10' },
                        { label: '+۲۰٪', val: '20' },
                        { label: '-۱۰٪', val: '-10' },
                        { label: '-۲۰٪', val: '-20' },
                      ].map((preset) => (
                        <Button
                          key={preset.val}
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setPercentInput(preset.val)}
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <Field label={`قیمت اصلی جدید (${currencyLabel})`}>
                    <Input
                      dir="ltr"
                      value={fixedRegularDisplay}
                      onChange={(e) => setFixedRegularDisplay(e.target.value)}
                      placeholder={settings.currency_display === 'toman' ? '450000' : '4500000'}
                    />
                  </Field>
                )}

                <Field label="وضعیت قیمت فروش ویژه">
                  <Select value={saleMode} onChange={(e) => setSaleMode(e.target.value as BulkSaleMode)}>
                    <option value="keep">
                      {priceMode === 'percent_adjust' ? 'تغییر متناسب قیمت ویژه فعلی' : 'حفظ قیمت ویژه فعلی'}
                    </option>
                    <option value="clear">حذف قیمت‌های فروش ویژه</option>
                    <option value="set_fixed">تعیین قیمت فروش ویژه ثابت</option>
                  </Select>
                </Field>

                {saleMode === 'set_fixed' && (
                  <Field label={`قیمت فروش ویژه جدید (${currencyLabel})`}>
                    <Input
                      dir="ltr"
                      value={fixedSaleDisplay}
                      onChange={(e) => setFixedSaleDisplay(e.target.value)}
                      placeholder={settings.currency_display === 'toman' ? '390000' : '3900000'}
                    />
                  </Field>
                )}

                {hasVariableSelected && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={applyPriceToVariations}
                      onChange={(e) => setApplyPriceToVariations(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700 cursor-pointer"
                    />
                    <span>اعمال تغییر قیمت بر روی تمام تنوع‌های محصولات متغیر انتخاب‌شده</span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Stock Status Update */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-4">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={stockEnabled}
                  onChange={(e) => setStockEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700 cursor-pointer"
                />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">تغییر وضعیت موجودی</span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">ثبت خودکار در دفتر انبار</span>
            </label>

            {stockEnabled && (
              <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                <Field label="نوع به‌روزرسانی موجودی">
                  <Select value={stockMode} onChange={(e) => setStockMode(e.target.value as BulkStockMode)}>
                    <option value="set_qty">تنظیم تعداد موجودی مشخص</option>
                    <option value="out_of_stock">تغییر به ناموجود (موجودی صفر)</option>
                    <option value="unlimited">موجودی نامحدود (عدم کنترل انبار)</option>
                    <option value="adjust_delta">افزایش یا کاهش نسبت به موجودی فعلی (+/-)</option>
                  </Select>
                </Field>

                {stockMode === 'set_qty' && (
                  <Field label="تعداد موجودی جدید" hint="برای محصولات متغیر روی هر تنوع اعمال می‌شود.">
                    <Input
                      dir="ltr"
                      value={stockQtyInput}
                      onChange={(e) => setStockQtyInput(e.target.value)}
                      placeholder="10"
                    />
                  </Field>
                )}

                {stockMode === 'adjust_delta' && (
                  <Field label="مقدار تغییر تعداد" hint="مثال: ۵ برای افزایش یا ۵- برای کاهش موجودی.">
                    <Input
                      dir="ltr"
                      value={stockDeltaInput}
                      onChange={(e) => setStockDeltaInput(e.target.value)}
                      placeholder="5"
                    />
                  </Field>
                )}

                {stockMode === 'out_of_stock' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
                    موجودی تمام محصولات (و تنوع‌های) انتخاب‌شده به صفر تنظیم شده و امکان پیش‌سفارش برای آن‌ها بسته می‌شود.
                  </p>
                )}

                {stockMode === 'unlimited' && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    کنترل تعداد انبار برای محصولات انتخاب‌شده غیرفعال می‌شود و به‌صورت «نامحدود» نمایش داده خواهند شد.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setBulkOpen(false);
                setBulkError(null);
              }}
              disabled={bulkMut.isPending}
            >
              انصراف
            </Button>
            <Button type="submit" loading={bulkMut.isPending} disabled={!priceEnabled && !stockEnabled}>
              اعمال روی {formatNumber(selectedIds.length, settings.persian_digits)} محصول
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف محصول"
        description={`آیا از حذف محصول «${deleteTarget?.name || ''}» مطمئن هستید؟ در صورت وجود سابقه سفارش، اطلاعات مالی سفارش‌ها حفظ خواهد شد.`}
        confirmLabel="حذف محصول"
        danger
        loading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
}

