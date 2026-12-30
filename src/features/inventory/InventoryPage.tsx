import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  History,
  PackageX,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';
import {
  Button,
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

interface StockItem {
  product_id: string;
  variation_id: string | null;
  name: string;
  sku: string | null;
  attributes_json?: string;
  manage_stock: number;
  stock_qty: number;
  low_stock_threshold: number;
}

interface MovementRow {
  id: string;
  product_id?: string;
  product_name: string;
  variation_sku: string | null;
  delta: number;
  before_qty: number;
  after_qty: number;
  reason: string;
  actor_type: string;
  created_at: string;
}

type StockStatusFilter = 'all' | 'in_stock' | 'low' | 'out';
type StockSortKey = 'qty_asc' | 'qty_desc' | 'name_asc';
type LedgerDirection = 'all' | 'in' | 'out';
type ActiveTab = 'stock' | 'ledger';

const STOCK_PAGE_SIZE = 12;
const LEDGER_PAGE_SIZE = 15;

const QUICK_DELTAS = [10, 5, 1, -1, -5];
const QUICK_REASONS = ['شمارش انبارگردانی', 'ورود موجودی جدید', 'اصلاح خطای ثبت', 'آسیب‌دیدگی کالا'];

const ACTOR_LABELS: Record<string, string> = {
  staff: 'ادمین',
  customer: 'مشتری',
  system: 'سیستم',
};

function parseAttrs(raw?: string): string[] {
  if (!raw) return [];
  try {
    const obj = JSON.parse(raw) as Record<string, string>;
    return Object.values(obj).filter(Boolean);
  } catch {
    return [];
  }
}

function getStockStatus(item: StockItem): 'out' | 'low' | 'in_stock' {
  if (item.stock_qty <= 0) return 'out';
  if (item.manage_stock === 1 && item.stock_qty <= item.low_stock_threshold) return 'low';
  return 'in_stock';
}

export function InventoryPage() {
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const canAdjust = hasPermission('inventory.adjust');
  const canViewProducts = hasPermission('products.view');
  const persianDigits = settings.persian_digits;

  const [activeTab, setActiveTab] = useState<ActiveTab>('stock');

  // Stock filters & pagination
  const [stockSearch, setStockSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>('all');
  const [sortBy, setSortBy] = useState<StockSortKey>('qty_asc');
  const [stockPage, setStockPage] = useState(1);

  // Ledger filters & pagination
  const [movPage, setMovPage] = useState(1);
  const [movSearch, setMovSearch] = useState('');
  const [movDirection, setMovDirection] = useState<LedgerDirection>('all');
  const [movProductFilter, setMovProductFilter] = useState<{ id: string; name: string } | null>(null);

  // Adjustment modal
  const [adjustItem, setAdjustItem] = useState<StockItem | null>(null);
  const [delta, setDelta] = useState('0');
  const [reason, setReason] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['admin-inventory-summary', false],
    queryFn: () => apiFetch<{ data: StockItem[] }>('/api/v1/admin/inventory?low_stock=false'),
  });

  const movementsQuery = useQuery({
    queryKey: ['admin-inventory-movements', movPage, movSearch, movDirection, movProductFilter?.id ?? ''],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(movPage),
        limit: String(LEDGER_PAGE_SIZE),
      });
      if (movSearch.trim()) qs.set('q', movSearch.trim());
      if (movDirection !== 'all') qs.set('direction', movDirection);
      if (movProductFilter?.id) qs.set('product_id', movProductFilter.id);
      return apiFetch<PaginatedResult<MovementRow>>(`/api/v1/admin/inventory/movements?${qs.toString()}`);
    },
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          product_id: adjustItem?.product_id,
          variation_id: adjustItem?.variation_id,
          delta: Number(delta),
          reason,
        }),
      }),
    onSuccess: () => {
      setAdjustItem(null);
      setDelta('0');
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin-inventory-summary'] });
      qc.invalidateQueries({ queryKey: ['admin-inventory-movements'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      notify('موجودی انبار با موفقیت تعدیل و در دفتر کل ثبت شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در تعدیل موجودی', 'error'),
  });

  const allItems = summaryQuery.data?.data ?? [];

  const kpis = useMemo(() => {
    let inStock = 0;
    let low = 0;
    let out = 0;
    let totalUnits = 0;
    for (const item of allItems) {
      totalUnits += Math.max(0, Number(item.stock_qty) || 0);
      const st = getStockStatus(item);
      if (st === 'out') out += 1;
      else if (st === 'low') low += 1;
      else inStock += 1;
    }
    return { total: allItems.length, inStock, low, out, totalUnits };
  }, [allItems]);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    const subset = allItems.filter((item) => {
      if (statusFilter !== 'all' && getStockStatus(item) !== statusFilter) return false;
      if (!q) return true;
      const attrText = parseAttrs(item.attributes_json).join(' ').toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        attrText.includes(q)
      );
    });

    return [...subset].sort((a, b) => {
      if (sortBy === 'qty_desc') return b.stock_qty - a.stock_qty;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name, 'fa');
      return a.stock_qty - b.stock_qty;
    });
  }, [allItems, stockSearch, statusFilter, sortBy]);

  const totalStockPages = Math.max(1, Math.ceil(filteredStock.length / STOCK_PAGE_SIZE));
  const safeStockPage = Math.min(stockPage, totalStockPages);
  const pagedStock = filteredStock.slice((safeStockPage - 1) * STOCK_PAGE_SIZE, safeStockPage * STOCK_PAGE_SIZE);

  const openAdjustModal = (item: StockItem) => {
    setAdjustItem(item);
    setDelta('0');
    setReason('');
  };

  const openLedgerForProduct = (productId: string, productName: string) => {
    setMovProductFilter({ id: productId, name: productName });
    setMovPage(1);
    setActiveTab('ledger');
  };

  const deltaNum = Number(delta);
  const isDeltaValid = Number.isInteger(deltaNum) && deltaNum !== 0;
  const projectedQty = (adjustItem?.stock_qty ?? 0) + (Number.isFinite(deltaNum) ? deltaNum : 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">موجودی انبار و دفتر گردش کالا</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            جستجو و پایش سریع موجودی اقلام، تعدیل هدفمند و ردیابی کامل گردش کالا در انبار
          </p>
        </div>

        {/* Main View Switcher */}
        <div
          role="tablist"
          aria-label="بخش‌های مدیریت انبار"
          className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stock'}
            onClick={() => setActiveTab('stock')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'stock'
                ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>وضعیت موجودی</span>
            <span className="text-[11px] opacity-75 tabular-nums">({formatNumber(kpis.total, persianDigits)})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ledger'}
            onClick={() => setActiveTab('ledger')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'ledger'
                ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <History className="w-4 h-4" />
            <span>دفتر کل گردش</span>
            {movementsQuery.data?.meta?.total !== undefined && (
              <span className="text-[11px] opacity-75 tabular-nums">
                ({formatNumber(movementsQuery.data.meta.total, persianDigits)})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* KPI Quick-Filter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setStockPage(1);
            setActiveTab('stock');
          }}
          className={`text-right rounded-xl border p-4 transition-all cursor-pointer ${
            activeTab === 'stock' && statusFilter === 'all'
              ? 'border-teal-500/70 dark:border-teal-500/70 bg-teal-50/40 dark:bg-teal-950/30 ring-1 ring-teal-500/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">کل اقلام انبار</span>
            <Boxes className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatNumber(kpis.total, persianDigits)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            مجموع واحدها: {formatNumber(kpis.totalUnits, persianDigits)} عدد
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('in_stock');
            setStockPage(1);
            setActiveTab('stock');
          }}
          className={`text-right rounded-xl border p-4 transition-all cursor-pointer ${
            activeTab === 'stock' && statusFilter === 'in_stock'
              ? 'border-emerald-500/70 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-500/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">موجود و پایدار</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatNumber(kpis.inStock, persianDigits)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">بالاتر از آستانه هشدار</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('low');
            setStockPage(1);
            setActiveTab('stock');
          }}
          className={`text-right rounded-xl border p-4 transition-all cursor-pointer ${
            activeTab === 'stock' && statusFilter === 'low'
              ? 'border-amber-500/70 bg-amber-50/60 dark:bg-amber-950/30 ring-1 ring-amber-500/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">کم‌موجودی (هشدار)</span>
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatNumber(kpis.low, persianDigits)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">نیاز به تامین و شارژ</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('out');
            setStockPage(1);
            setActiveTab('stock');
          }}
          className={`text-right rounded-xl border p-4 transition-all cursor-pointer ${
            activeTab === 'stock' && statusFilter === 'out'
              ? 'border-red-500/70 bg-red-50/60 dark:bg-red-950/30 ring-1 ring-red-500/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">ناموجود</span>
            <PackageX className="w-4 h-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-700 dark:text-red-400 tabular-nums">
            {formatNumber(kpis.out, persianDigits)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">موجودی صفر یا کمتر</p>
        </button>
      </div>

      {/* Stock Summary Tab */}
      {activeTab === 'stock' && (
        <Surface className="overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-900/40">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                aria-label="جستجو در موجودی انبار"
                value={stockSearch}
                onChange={(e) => {
                  setStockSearch(e.target.value);
                  setStockPage(1);
                }}
                placeholder="جستجو بر اساس نام کالا، ویژگی یا SKU..."
                className="pr-9 pl-8"
              />
              {stockSearch && (
                <button
                  type="button"
                  aria-label="پاک کردن جستجو"
                  onClick={() => {
                    setStockSearch('');
                    setStockPage(1);
                  }}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                {(
                  [
                    { key: 'all', label: 'همه' },
                    { key: 'in_stock', label: 'موجود' },
                    { key: 'low', label: 'کم‌موجودی' },
                    { key: 'out', label: 'ناموجود' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.key);
                      setStockPage(1);
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === tab.key
                        ? 'bg-slate-900 dark:bg-teal-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="w-44">
                <Select
                  aria-label="مرتب‌سازی موجودی"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as StockSortKey);
                    setStockPage(1);
                  }}
                  className="min-h-[36px] py-1.5 text-xs"
                >
                  <option value="qty_asc">کم‌ترین موجودی اول</option>
                  <option value="qty_desc">بیش‌ترین موجودی اول</option>
                  <option value="name_asc">نام کالا (الف تا ی)</option>
                </Select>
              </div>
            </div>
          </div>

          {summaryQuery.isLoading ? (
            <SkeletonRows rows={6} cols={5} />
          ) : summaryQuery.isError ? (
            <ErrorBanner message={(summaryQuery.error as Error).message} onRetry={() => summaryQuery.refetch()} />
          ) : !filteredStock.length ? (
            <EmptyState
              title="کالایی با این فیلتر یافت نشد"
              description="عبارت جستجو را تغییر دهید یا فیلتر وضعیت موجودی را روی «همه» بگذارید."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-3 px-4 font-medium">نام کالا و مشخصات</th>
                      <th className="py-3 px-4 font-medium">SKU</th>
                      <th className="py-3 px-4 font-medium">وضعیت و میزان موجودی</th>
                      <th className="py-3 px-4 font-medium">آستانه هشدار</th>
                      <th className="py-3 px-4 font-medium text-left">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedStock.map((item) => {
                      const attrs = parseAttrs(item.attributes_json);
                      const status = getStockStatus(item);
                      const barDenom = Math.max(10, item.low_stock_threshold * 3, item.stock_qty);
                      const barPct =
                        item.stock_qty <= 0 ? 0 : Math.min(100, Math.round((item.stock_qty / barDenom) * 100));
                      const barColor =
                        status === 'out'
                          ? 'bg-red-500'
                          : status === 'low'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500';
                      const tone = status === 'out' ? 'danger' : status === 'low' ? 'warning' : 'success';

                      return (
                        <tr
                          key={`${item.product_id}-${item.variation_id || 'base'}`}
                          className={`transition-colors ${
                            status === 'out'
                              ? 'bg-red-50/20 dark:bg-red-950/10 hover:bg-red-50/40 dark:hover:bg-red-950/20'
                              : status === 'low'
                                ? 'bg-amber-50/20 dark:bg-amber-950/10 hover:bg-amber-50/40 dark:hover:bg-amber-950/20'
                                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-3.5 px-4">
                            <div className="space-y-1 min-w-0">
                              {canViewProducts ? (
                                <Link
                                  to={`/products/${item.product_id}`}
                                  className="font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 hover:underline inline-block"
                                >
                                  {item.name}
                                </Link>
                              ) : (
                                <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                              )}
                              {attrs.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {attrs.map((val, i) => (
                                    <span
                                      key={`${val}-${i}`}
                                      className="inline-block px-1.5 py-0.5 text-[11px] rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/70"
                                    >
                                      {val}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {item.sku ? (
                              <span
                                dir="ltr"
                                className="inline-block font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700"
                              >
                                {item.sku}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 min-w-[170px]">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 tabular-nums">
                                <StatusText
                                  tone={tone}
                                  label={`${formatNumber(item.stock_qty, persianDigits)} عدد`}
                                />
                                <span className="text-[11px] text-slate-400">
                                  {status === 'out' ? 'ناموجود' : status === 'low' ? 'نیاز به شارژ' : 'مناسب'}
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${barColor}`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {formatNumber(item.low_stock_threshold, persianDigits)} عدد
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`گردش کالا ${item.name}`}
                                onClick={() => openLedgerForProduct(item.product_id, item.name)}
                                title="مشاهده تاریخچه گردش این کالا"
                              >
                                <History className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">گردش</span>
                              </Button>
                              {canAdjust && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  aria-label={`تعدیل موجودی ${item.name}`}
                                  onClick={() => openAdjustModal(item)}
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  تعدیل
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
                page={safeStockPage}
                totalPages={totalStockPages}
                total={filteredStock.length}
                persianDigits={persianDigits}
                onPageChange={setStockPage}
              />
            </>
          )}
        </Surface>
      )}

      {/* Movements Ledger Tab */}
      {activeTab === 'ledger' && (
        <Surface className="overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-900/40">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  aria-label="جستجو در دفتر گردش انبار"
                  value={movSearch}
                  onChange={(e) => {
                    setMovSearch(e.target.value);
                    setMovPage(1);
                  }}
                  placeholder="جستجو در نام محصول، SKU یا دلیل..."
                  className="pr-9 pl-8"
                />
                {movSearch && (
                  <button
                    type="button"
                    aria-label="پاک کردن جستجوی گردش"
                    onClick={() => {
                      setMovSearch('');
                      setMovPage(1);
                    }}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {movProductFilter && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-xs text-teal-800 dark:text-teal-200">
                  <span>فیلتر کالا: {movProductFilter.name}</span>
                  <button
                    type="button"
                    aria-label="حذف فیلتر کالا"
                    onClick={() => {
                      setMovProductFilter(null);
                      setMovPage(1);
                    }}
                    className="hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 self-start lg:self-auto">
              {(
                [
                  { key: 'all', label: 'همه تراکنش‌ها' },
                  { key: 'in', label: 'ورود (+)' },
                  { key: 'out', label: 'خروج (−)' },
                ] as const
              ).map((dir) => (
                <button
                  key={dir.key}
                  type="button"
                  onClick={() => {
                    setMovDirection(dir.key);
                    setMovPage(1);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    movDirection === dir.key
                      ? 'bg-slate-900 dark:bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {dir.label}
                </button>
              ))}
            </div>
          </div>

          {movementsQuery.isLoading ? (
            <SkeletonRows rows={6} cols={6} />
          ) : movementsQuery.isError ? (
            <ErrorBanner message={(movementsQuery.error as Error).message} onRetry={() => movementsQuery.refetch()} />
          ) : !movementsQuery.data?.data.length ? (
            <EmptyState
              title="تراکنش انباری یافت نشد"
              description="تغییرات سفارش‌ها و تعدیل‌های دستی مطابق فیلتر انتخابی در این بخش ثبت می‌شوند."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-3 px-4 font-medium">محصول</th>
                      <th className="py-3 px-4 font-medium">نوع و مقدار تغییر</th>
                      <th className="py-3 px-4 font-medium">قبل ← بعد</th>
                      <th className="py-3 px-4 font-medium">دلیل تراکنش</th>
                      <th className="py-3 px-4 font-medium">ثبت‌کننده</th>
                      <th className="py-3 px-4 font-medium">زمان ثبت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {movementsQuery.data.data.map((m) => {
                      const isIn = m.delta > 0;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">{m.product_name}</p>
                            {m.variation_sku && (
                              <span
                                dir="ltr"
                                className="inline-block mt-0.5 font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                              >
                                {m.variation_sku}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold border ${
                                isIn
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80'
                                  : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/80'
                              }`}
                            >
                              {isIn ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isIn ? '+' : ''}
                                {formatNumber(m.delta, persianDigits)}
                              </span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80">
                              <span>{formatNumber(m.before_qty, persianDigits)}</span>
                              <span className="text-slate-400">←</span>
                              <strong className="text-slate-900 dark:text-slate-100">
                                {formatNumber(m.after_qty, persianDigits)}
                              </strong>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-200 max-w-xs">
                            {m.reason}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {ACTOR_LABELS[m.actor_type] || m.actor_type}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatJalaliDateTime(m.created_at, persianDigits)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={movementsQuery.data.meta.page}
                totalPages={movementsQuery.data.meta.total_pages}
                total={movementsQuery.data.meta.total}
                persianDigits={persianDigits}
                onPageChange={setMovPage}
              />
            </>
          )}
        </Surface>
      )}

      {/* Enhanced Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustItem)}
        title={`تعدیل موجودی: ${adjustItem?.name || ''}`}
        onClose={() => setAdjustItem(null)}
        maxWidthClass="max-w-lg"
      >
        {adjustItem && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              adjustMut.mutate();
            }}
          >
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {adjustItem.sku ? `SKU: ${adjustItem.sku}` : 'بدون کد SKU'}
                </p>
                {parseAttrs(adjustItem.attributes_json).length > 0 && (
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {parseAttrs(adjustItem.attributes_json).join(' / ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">موجودی فعلی</span>
                  <strong className="text-base text-slate-900 dark:text-slate-50">
                    {formatNumber(adjustItem.stock_qty, persianDigits)} عدد
                  </strong>
                </div>
                {isDeltaValid && (
                  <>
                    <span className="text-slate-400">←</span>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">موجودی جدید</span>
                      <strong
                        className={`text-base ${
                          projectedQty < 0
                            ? 'text-red-600 dark:text-red-400'
                            : projectedQty <= adjustItem.low_stock_threshold
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {formatNumber(projectedQty, persianDigits)} عدد
                      </strong>
                    </div>
                  </>
                )}
              </div>
            </div>

            <Field label="مقدار تغییر (مثبت برای افزایش، منفی برای کاهش)" required>
              <div className="space-y-2">
                <Input dir="ltr" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_DELTAS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDelta(String(preset))}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer transition-colors tabular-nums ${
                        deltaNum === preset
                          ? 'bg-teal-700 text-white border-teal-700'
                          : preset > 0
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                            : 'bg-red-50/70 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 hover:bg-red-100'
                      }`}
                    >
                      {preset > 0 ? `+${formatNumber(preset, persianDigits)}` : formatNumber(preset, persianDigits)}
                    </button>
                  ))}
                </div>
              </div>
            </Field>

            <Field label="دلیل تعدیل انبار" required>
              <div className="space-y-2">
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثلاً: شمارش انبارگردانی دوره پاییز"
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REASONS.map((txt) => (
                    <button
                      key={txt}
                      type="button"
                      onClick={() => setReason(txt)}
                      className="px-2.5 py-1 text-[11px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-teal-400 hover:text-teal-700 dark:hover:text-teal-300 transition-colors cursor-pointer"
                    >
                      {txt}
                    </button>
                  ))}
                </div>
              </div>
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdjustItem(null)}>
                انصراف
              </Button>
              <Button
                type="submit"
                loading={adjustMut.isPending}
                disabled={!isDeltaValid || reason.trim().length < 3}
              >
                ثبت تغییر موجودی
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
