import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, FileDown, FileSpreadsheet, Printer, Search, Send, Stamp, X } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiDownloadBlob, apiFetch, type PaginatedResult } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyRial, formatNumber } from '../../lib/money';
import { exportElementToPdf } from '../../lib/pdf';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  PaginationBar,
  SkeletonRows,
  StatusText,
  Surface,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { BulkProformaModal } from './BulkProformaModal';
import { OrderInvoiceSheet, type ProformaSheetMeta } from './OrderInvoiceSheet';
import { ORDER_STATUS_META, type OrderDetail, type OrderListItem, type OrderStatus } from './types';

export { ORDER_STATUS_META, type OrderStatus };

const STATUS_TABS: { key: string; label: string }[] = [
  { key: '', label: 'همه' },
  { key: 'pending_payment', label: 'در انتظار پرداخت' },
  { key: 'processing', label: 'در حال پردازش' },
  { key: 'on_hold', label: 'معلق' },
  { key: 'completed', label: 'تکمیل‌شده' },
  { key: 'cancelled', label: 'لغوشده' },
  { key: 'refunded', label: 'بازپرداخت' },
];

export function OrdersPage() {
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const canUpdate = hasPermission('orders.update');
  const canViewCustomers = hasPermission('customers.view');

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<OrderDetail | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [bulkOrders, setBulkOrders] = useState<OrderDetail[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkLoading, setBulkLoading] = useState<'print' | 'modal' | null>(null);
  const [printMode, setPrintMode] = useState<'single' | 'bulk_proforma'>('single');
  const [bulkPrintJobs, setBulkPrintJobs] = useState<
    Array<{ order: OrderDetail; meta: ProformaSheetMeta; issuedAtIso: string }>
  >([]);
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [csvExporting, setCsvExporting] = useState(false);
  const [xlsxExporting, setXlsxExporting] = useState(false);

  const pdfCaptureRef = useRef<HTMLDivElement>(null);

  const query = useQuery({
    queryKey: ['admin-orders', page, status, search],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (status) qs.set('status', status);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<PaginatedResult<OrderListItem>>(`/api/v1/admin/orders?${qs.toString()}`);
    },
  });

  const loadOrderDetail = async (orderId: string): Promise<OrderDetail> => {
    const res = await qc.fetchQuery({
      queryKey: ['admin-order', orderId],
      queryFn: () => apiFetch<{ data: OrderDetail }>(`/api/v1/admin/orders/${orderId}`),
    });
    return res.data;
  };

  const handleQuickPreview = async (orderId: string) => {
    setLoadingActionId(`print:${orderId}`);
    try {
      const detail = await loadOrderDetail(orderId);
      setActiveInvoiceOrder(detail);
      setPrintMode('single');
      setPreviewOpen(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در دریافت جزئیات سفارش', 'error');
    } finally {
      setLoadingActionId(null);
    }
  };

  const fetchSelectedOrderDetails = async (): Promise<OrderDetail[]> => {
    const res = await apiFetch<{ data: OrderDetail[] }>('/api/v1/admin/orders/proforma/bulk-details', {
      method: 'POST',
      body: JSON.stringify({ order_ids: selectedIds }),
    });
    return res.data;
  };

  const triggerBulkPrint = (
    orders: OrderDetail[],
    buildMeta: (order: OrderDetail) => ProformaSheetMeta,
    issuedAtIso: string,
  ) => {
    setBulkPrintJobs(orders.map((order) => ({ order, meta: buildMeta(order), issuedAtIso })));
    setPrintMode('bulk_proforma');
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const handleOpenBulkModal = async () => {
    if (selectedIds.length === 0 || bulkLoading) return;
    setBulkLoading('modal');
    try {
      const details = await fetchSelectedOrderDetails();
      setBulkOrders(details);
      setBulkModalOpen(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در دریافت جزئیات سفارش‌های انتخابی', 'error');
    } finally {
      setBulkLoading(null);
    }
  };

  const handleQuickBulkPrint = async () => {
    if (selectedIds.length === 0 || bulkLoading) return;
    setBulkLoading('print');
    try {
      const details = await fetchSelectedOrderDetails();
      const issuedAtIso = new Date().toISOString();
      const validUntilIso = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
      triggerBulkPrint(
        details,
        (order) => ({
          proforma_number: `PF-${order.order_number}`,
          valid_until_iso: validUntilIso,
          validity_days: 7,
          note: 'این پیش‌فاکتور جهت بررسی و پرداخت صادر شده است. قیمت‌های مندرج تا پایان مهلت اعتبار محفوظ خواهد بود.',
          include_stamp: true,
          include_signature: true,
          stamp_url: settings.store_stamp_url || '',
          signature_url: settings.store_signature_url || '',
          signer_name: settings.proforma_signer_name || '',
          seller_legal_name: settings.store_legal_name || '',
          seller_economic_code: settings.store_economic_code || '',
          seller_phone: settings.store_phone || '',
          seller_address: settings.store_address || '',
        }),
        issuedAtIso,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در آماده‌سازی چاپ دسته‌جمعی پیش‌فاکتورها', 'error');
    } finally {
      setBulkLoading(null);
    }
  };

  const visibleOrders = query.data?.data ?? [];
  const selectedSet = new Set(selectedIds);
  const allVisibleSelected = visibleOrders.length > 0 && visibleOrders.every((o) => selectedSet.has(o.id));
  const someVisibleSelected = visibleOrders.some((o) => selectedSet.has(o.id));

  const toggleSelectOrder = (orderId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      if (checked) {
        if (prev.includes(orderId)) return prev;
        if (prev.length >= 50) {
          notify('در هر عملیات دسته‌جمعی حداکثر ۵۰ سفارش قابل انتخاب است.', 'info');
          return prev;
        }
        return [...prev, orderId];
      }
      return prev.filter((id) => id !== orderId);
    });
  };

  const toggleSelectAllVisible = (checked: boolean) => {
    const visibleIds = visibleOrders.map((o) => o.id);
    setSelectedIds((prev) => {
      if (!checked) {
        return prev.filter((id) => !visibleIds.includes(id));
      }
      const next = [...prev];
      for (const id of visibleIds) {
        if (!next.includes(id) && next.length < 50) {
          next.push(id);
        }
      }
      return next;
    });
  };

  const handleQuickPdf = async (orderId: string) => {
    setLoadingActionId(`pdf:${orderId}`);
    setPdfExporting(true);
    try {
      const detail = await loadOrderDetail(orderId);
      setActiveInvoiceOrder(detail);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!pdfCaptureRef.current) {
        throw new Error('بوم آماده چاپ در دسترس نیست.');
      }
      await exportElementToPdf(pdfCaptureRef.current, `invoice-${detail.order_number}.pdf`);
      notify(`فایل PDF سفارش ${detail.order_number} دانلود شد.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تولید خروجی PDF سفارش', 'error');
    } finally {
      setPdfExporting(false);
      setLoadingActionId(null);
    }
  };

  const handleExportActivePdf = async () => {
    if (!activeInvoiceOrder || !pdfCaptureRef.current || pdfExporting) return;
    setPdfExporting(true);
    try {
      await exportElementToPdf(pdfCaptureRef.current, `invoice-${activeInvoiceOrder.order_number}.pdf`);
      notify(`فایل PDF سفارش ${activeInvoiceOrder.order_number} دانلود شد.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تولید خروجی PDF سفارش', 'error');
    } finally {
      setPdfExporting(false);
    }
  };

  const handleExportCsv = async () => {
    if (csvExporting) return;
    setCsvExporting(true);
    try {
      const qs = new URLSearchParams();
      if (status) qs.set('status', status);
      if (search.trim()) qs.set('q', search.trim());
      const queryStr = qs.toString();
      const url = `/api/v1/admin/orders/export.csv${queryStr ? `?${queryStr}` : ''}`;
      const fallback = `orders-list${status ? `-${status}` : ''}.csv`;
      await apiDownloadBlob(url, fallback);
      notify('گزارش CSV لیست سفارشات دانلود شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در دانلود گزارش CSV سفارشات', 'error');
    } finally {
      setCsvExporting(false);
    }
  };

  const handleExportXlsx = async () => {
    if (xlsxExporting) return;
    setXlsxExporting(true);
    try {
      const qs = new URLSearchParams();
      if (status) qs.set('status', status);
      if (search.trim()) qs.set('q', search.trim());
      const queryStr = qs.toString();
      const url = `/api/v1/admin/orders/export.xlsx${queryStr ? `?${queryStr}` : ''}`;
      const fallback = `orders-report${status ? `-${status}` : ''}.xlsx`;
      await apiDownloadBlob(url, fallback);
      notify('فایل اکسل (XLSX) گزارش سفارشات و اقلام فاکتور دانلود شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در دانلود خروجی اکسل سفارشات', 'error');
    } finally {
      setXlsxExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">سفارش‌های فروشگاه</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">پیگیری سفارش‌ها، تایید پرداخت دستی، تغییر وضعیت و صدور فاکتور چاپی یا PDF</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={csvExporting}
              onClick={handleExportCsv}
            >
              <Download className="w-4 h-4" />
              دانلود گزارش CSV
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={xlsxExporting}
              onClick={handleExportXlsx}
            >
              <FileSpreadsheet className="w-4 h-4" />
              خروجی اکسل (XLSX)
            </Button>
          </div>
        </div>

        <Surface className="p-4">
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
                placeholder="شماره سفارش، نام یا ایمیل..."
                className="pr-9"
              />
            </div>
          </div>
        </Surface>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/50">
            <div className="flex items-center gap-3 text-sm text-teal-900 dark:text-teal-100">
              <span className="font-semibold tabular-nums">
                {formatNumber(selectedIds.length, settings.persian_digits)} سفارش انتخاب شده
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="inline-flex items-center gap-1 text-xs text-teal-800 dark:text-teal-300 hover:underline cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                لغو انتخاب
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={bulkLoading === 'print'}
                onClick={handleQuickBulkPrint}
              >
                <Printer className="w-4 h-4" />
                چاپ پیش‌فاکتور دسته‌جمعی
              </Button>
              {canUpdate && (
                <Button
                  size="sm"
                  loading={bulkLoading === 'modal'}
                  onClick={handleOpenBulkModal}
                >
                  <Send className="w-4 h-4" />
                  صدور و ارسال دسته‌جمعی
                </Button>
              )}
              {!canUpdate && (
                <Button
                  size="sm"
                  loading={bulkLoading === 'modal'}
                  onClick={handleOpenBulkModal}
                >
                  <Stamp className="w-4 h-4" />
                  پیش‌نمایش دسته‌جمعی
                </Button>
              )}
            </div>
          </div>
        )}

        {query.isError ? (
          <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} />
        ) : (
          <Surface className="overflow-hidden">
            {query.isLoading ? (
              <SkeletonRows rows={6} cols={8} />
            ) : !query.data?.data.length ? (
              <EmptyState title="سفارشی یافت نشد" description="سفارشی با این فیلتر در سیستم ثبت نشده است." />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-3 px-4 w-10">
                          <input
                            type="checkbox"
                            aria-label="انتخاب همه سفارش‌های صفحه"
                            checked={allVisibleSelected}
                            ref={(el) => {
                              if (el) el.indeterminate = !allVisibleSelected && someVisibleSelected;
                            }}
                            onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                            className="accent-teal-700 dark:accent-teal-400 rounded cursor-pointer"
                          />
                        </th>
                        <th className="py-3 px-4 font-medium">شماره سفارش</th>
                        <th className="py-3 px-4 font-medium">مشتری</th>
                        <th className="py-3 px-4 font-medium">تعداد اقلام</th>
                        <th className="py-3 px-4 font-medium">مبلغ کل</th>
                        <th className="py-3 px-4 font-medium">وضعیت</th>
                        <th className="py-3 px-4 font-medium">تاریخ ثبت</th>
                        <th className="py-3 px-4 font-medium text-left">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {query.data.data.map((o) => {
                        const st = ORDER_STATUS_META[o.status] || { label: o.status, tone: 'neutral' as const };
                        const isSelected = selectedSet.has(o.id);
                        return (
                          <tr
                            key={o.id}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-teal-50/50 dark:bg-teal-950/25'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <td className="py-3.5 px-4">
                              <input
                                type="checkbox"
                                aria-label={`انتخاب سفارش ${o.order_number}`}
                                checked={isSelected}
                                onChange={(e) => toggleSelectOrder(o.id, e.target.checked)}
                                className="accent-teal-700 dark:accent-teal-400 rounded cursor-pointer"
                              />
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                              <Link to={`/orders/${o.id}`} className="hover:text-teal-700 dark:hover:text-teal-400">
                                {o.order_number}
                              </Link>
                            </td>
                            <td className="py-3.5 px-4">
                              {o.customer_id && canViewCustomers ? (
                                <Link
                                  to={`/customers/${o.customer_id}`}
                                  className="font-medium text-teal-700 dark:text-teal-400 hover:underline inline-block"
                                >
                                  {o.customer_name}
                                </Link>
                              ) : (
                                <p className="font-medium text-slate-900 dark:text-slate-100">{o.customer_name}</p>
                              )}
                              <p className="text-xs text-slate-500 dark:text-slate-400">{o.customer_email}</p>
                            </td>
                            <td className="py-3.5 px-4 tabular-nums text-slate-700 dark:text-slate-200">
                              {formatNumber(o.items_count, settings.persian_digits)} قلم
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                              {formatMoneyRial(o.total_rial, settings.currency_display, settings.persian_digits)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusText tone={st.tone} label={st.label} />
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                              {formatJalaliDateTime(o.created_at, settings.persian_digits)}
                            </td>
                            <td className="py-3.5 px-4 text-left">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`چاپ فاکتور ${o.order_number}`}
                                  loading={loadingActionId === `print:${o.id}`}
                                  onClick={() => handleQuickPreview(o.id)}
                                >
                                  <Printer className="w-4 h-4" />
                                  چاپ
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`خروجی PDF ${o.order_number}`}
                                  loading={loadingActionId === `pdf:${o.id}`}
                                  onClick={() => handleQuickPdf(o.id)}
                                >
                                  <FileDown className="w-4 h-4" />
                                  PDF
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/orders/${o.id}`)}>
                                  <Eye className="w-4 h-4" />
                                  جزئیات
                                </Button>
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
      </div>

      {/* Print-Only Active Invoice or Multi-Page Bulk Proformas */}
      <div className="hidden print:block print-only">
        {printMode === 'bulk_proforma' && bulkPrintJobs.length > 0 ? (
          bulkPrintJobs.map((job) => (
            <div key={job.order.id} className="print-page-break">
              <OrderInvoiceSheet
                order={job.order}
                settings={settings}
                printedAtIso={job.issuedAtIso}
                documentType="proforma"
                proformaMeta={job.meta}
              />
            </div>
          ))
        ) : activeInvoiceOrder ? (
          <OrderInvoiceSheet order={activeInvoiceOrder} settings={settings} />
        ) : null}
      </div>

      {/* Hidden Off-Screen A4 Capture Container */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{ position: 'fixed', left: '-99999px', top: 0, opacity: 0, pointerEvents: 'none' }}
      >
        <div ref={pdfCaptureRef} style={{ width: '794px', backgroundColor: '#ffffff', padding: '8px' }}>
          {activeInvoiceOrder && <OrderInvoiceSheet order={activeInvoiceOrder} settings={settings} />}
        </div>
      </div>

      {/* Quick Invoice Print Preview Modal */}
      <Modal
        open={previewOpen && Boolean(activeInvoiceOrder)}
        title={activeInvoiceOrder ? `پیش‌نمایش چاپ فاکتور ${activeInvoiceOrder.order_number}` : 'پیش‌نمایش فاکتور'}
        onClose={() => setPreviewOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        {activeInvoiceOrder && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                نمای استاندارد صفحه A4 برای چاپ یا ذخیره PDF با چیدمان راست‌به‌چپ
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (printMode === 'single') {
                      window.print();
                    } else {
                      setPrintMode('single');
                      requestAnimationFrame(() => window.print());
                    }
                  }}
                >
                  <Printer className="w-4 h-4" />
                  چاپ فاکتور
                </Button>
                <Button size="sm" loading={pdfExporting} onClick={handleExportActivePdf}>
                  <FileDown className="w-4 h-4" />
                  دانلود PDF
                </Button>
              </div>
            </div>

            <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
              <div className="max-w-[794px] mx-auto">
                <OrderInvoiceSheet order={activeInvoiceOrder} settings={settings} />
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Proforma Print & Send Modal */}
      <BulkProformaModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        orders={bulkOrders}
        settings={settings}
        canUpdate={canUpdate}
        onPrintBulk={triggerBulkPrint}
        onSent={(result) => {
          qc.invalidateQueries({ queryKey: ['admin-orders'] });
          for (const item of result.issued) {
            qc.invalidateQueries({ queryKey: ['admin-order', item.order_id] });
          }
          if (result.failed_count === 0) {
            setSelectedIds([]);
          }
        }}
      />
    </div>
  );
}

