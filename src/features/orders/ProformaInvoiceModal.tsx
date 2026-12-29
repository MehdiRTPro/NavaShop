import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy, FileDown, PenLine, Printer, Send, Stamp, Trash2, Upload } from 'lucide-react';
import type { PublicStoreSettings } from '../../app/auth-context';
import { Button, Field, Input, Modal, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyRial } from '../../lib/money';
import { exportElementToPdf } from '../../lib/pdf';
import { OrderInvoiceSheet, type ProformaSheetMeta } from './OrderInvoiceSheet';
import type { OrderDetail } from './types';

const ALLOWED_SEAL_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_SEAL_BYTES = 500 * 1024; // 500 KB

export interface ProformaInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  order: OrderDetail;
  settings: PublicStoreSettings;
  canManageSettings: boolean;
  onIssued: (meta: ProformaSheetMeta) => void;
  onPrintProforma: (meta: ProformaSheetMeta) => void;
  onSettingsUpdated?: () => Promise<void>;
}

interface SendProformaResponse {
  data: {
    proforma: {
      proforma_number: string;
      recipient_email: string;
      validity_days: number;
      issued_at: string;
      valid_until: string;
      include_stamp: boolean;
      include_signature: boolean;
      note: string;
      delivery_mode: string;
      smtp_configured: boolean;
    };
    order: OrderDetail;
  };
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_SEAL_MIMES.has(file.type)) {
      reject(new Error('فقط فایل‌های تصویری PNG، JPEG یا WEBP برای مهر و امضا مجاز هستند.'));
      return;
    }
    if (file.size > MAX_SEAL_BYTES) {
      reject(new Error('حجم تصویر مهر یا امضا نباید بیشتر از ۵۰۰ کیلوبایت باشد.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خطا در خواندن فایل تصویر.'));
    reader.readAsDataURL(file);
  });
}

export function ProformaInvoiceModal({
  open,
  onClose,
  order,
  settings,
  canManageSettings,
  onIssued,
  onPrintProforma,
  onSettingsUpdated,
}: ProformaInvoiceModalProps) {
  const { notify } = useToast();
  const pdfRef = useRef<HTMLDivElement>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);
  const signInputRef = useRef<HTMLInputElement>(null);

  const [proformaNumber, setProformaNumber] = useState(`PF-${order.order_number}`);
  const [recipientEmail, setRecipientEmail] = useState(order.customer?.email || '');
  const [validityDays, setValidityDays] = useState(7);
  const [note, setNote] = useState('این پیش‌فاکتور جهت بررسی و پرداخت صادر شده است. قیمت‌های مندرج تا پایان مهلت اعتبار محفوظ خواهد بود.');
  const [includeStamp, setIncludeStamp] = useState(true);
  const [includeSignature, setIncludeSignature] = useState(true);
  const [stampUrl, setStampUrl] = useState(settings.store_stamp_url || '');
  const [signatureUrl, setSignatureUrl] = useState(settings.store_signature_url || '');
  const [signerName, setSignerName] = useState(settings.proforma_signer_name || '');
  const [pdfExporting, setPdfExporting] = useState(false);
  const [savingSeal, setSavingSeal] = useState(false);
  const [issuedAtIso, setIssuedAtIso] = useState(() => new Date().toISOString());

  useEffect(() => {
    if (open) {
      setProformaNumber(`PF-${order.order_number}`);
      setRecipientEmail(order.customer?.email || '');
      setValidityDays(7);
      setStampUrl(settings.store_stamp_url || '');
      setSignatureUrl(settings.store_signature_url || '');
      setSignerName(settings.proforma_signer_name || '');
      setIssuedAtIso(new Date().toISOString());
    }
  }, [open, order.order_number, order.customer?.email, settings.store_stamp_url, settings.store_signature_url, settings.proforma_signer_name]);

  const validUntilIso = useMemo(() => {
    const days = Number.isInteger(validityDays) && validityDays >= 1 && validityDays <= 90 ? validityDays : 7;
    return new Date(new Date(issuedAtIso).getTime() + days * 86400 * 1000).toISOString();
  }, [issuedAtIso, validityDays]);

  const currentMeta: ProformaSheetMeta = useMemo(
    () => ({
      proforma_number: proformaNumber.trim() || `PF-${order.order_number}`,
      valid_until_iso: validUntilIso,
      validity_days: validityDays,
      note: note.trim(),
      include_stamp: includeStamp,
      include_signature: includeSignature,
      stamp_url: stampUrl,
      signature_url: signatureUrl,
      signer_name: signerName.trim(),
      seller_legal_name: settings.store_legal_name || '',
      seller_economic_code: settings.store_economic_code || '',
      seller_phone: settings.store_phone || '',
      seller_address: settings.store_address || '',
    }),
    [proformaNumber, order.order_number, validUntilIso, validityDays, note, includeStamp, includeSignature, stampUrl, signatureUrl, signerName, settings],
  );

  const persistSealIfAllowed = async (patch: Record<string, string>) => {
    if (!canManageSettings) return;
    setSavingSeal(true);
    try {
      await apiFetch('/api/v1/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await onSettingsUpdated?.();
      notify('تصویر مهر و امضای پیش‌فرض فروشگاه ذخیره شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ذخیره مهر یا امضای دیجیتال', 'error');
    } finally {
      setSavingSeal(false);
    }
  };

  const handleUploadSeal = async (kind: 'stamp' | 'signature', file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      if (kind === 'stamp') {
        setStampUrl(dataUrl);
        setIncludeStamp(true);
        await persistSealIfAllowed({ store_stamp_url: dataUrl });
      } else {
        setSignatureUrl(dataUrl);
        setIncludeSignature(true);
        await persistSealIfAllowed({ store_signature_url: dataUrl });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در بارگذاری تصویر', 'error');
    }
  };

  const handleClearSeal = async (kind: 'stamp' | 'signature') => {
    if (kind === 'stamp') {
      setStampUrl('');
      await persistSealIfAllowed({ store_stamp_url: '' });
    } else {
      setSignatureUrl('');
      await persistSealIfAllowed({ store_signature_url: '' });
    }
  };

  const sendMut = useMutation({
    mutationFn: () =>
      apiFetch<SendProformaResponse>(`/api/v1/admin/orders/${order.id}/proforma/send`, {
        method: 'POST',
        body: JSON.stringify({
          recipient_email: recipientEmail.trim(),
          validity_days: validityDays,
          proforma_number: proformaNumber.trim() || `PF-${order.order_number}`,
          include_stamp: includeStamp,
          include_signature: includeSignature,
          note: note.trim(),
        }),
      }),
    onSuccess: (res) => {
      onIssued(currentMeta);
      const { smtp_configured, recipient_email, proforma_number } = res.data.proforma;
      if (smtp_configured) {
        notify(`پیش‌فاکتور رسمی ${proforma_number} برای ${recipient_email} صادر و در صف ارسال ایمیل قرار گرفت.`, 'success');
      } else {
        notify(
          `پیش‌فاکتور رسمی ${proforma_number} برای ${recipient_email} صادر و در تاریخچه سفارش ثبت شد. می‌توانید نسخه PDF را دانلود یا چاپ و برای مشتری ارسال کنید.`,
          'success',
        );
      }
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در صدور پیش‌فاکتور رسمی', 'error'),
  });

  const handleDownloadPdf = async () => {
    if (!pdfRef.current || pdfExporting) return;
    setPdfExporting(true);
    try {
      await exportElementToPdf(pdfRef.current, `proforma-${currentMeta.proforma_number}.pdf`);
      notify(`فایل PDF پیش‌فاکتور ${currentMeta.proforma_number} دانلود شد.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تولید فایل PDF پیش‌فاکتور', 'error');
    } finally {
      setPdfExporting(false);
    }
  };

  const handleCopySummary = async () => {
    const validLabel = formatJalaliDateTime(validUntilIso, settings.persian_digits).split(' ')[0];
    const totalLabel = formatMoneyRial(order.total_rial, settings.currency_display, settings.persian_digits);
    const lines = [
      `پیش‌فاکتور رسمی شماره: ${currentMeta.proforma_number}`,
      `سفارش مرجع: ${order.order_number}`,
      `فروشنده: ${settings.store_legal_name || settings.store_name}`,
      `مبلغ کل: ${totalLabel}`,
      `اعتبار تا تاریخ: ${validLabel}`,
      note.trim() ? `توضیحات: ${note.trim()}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify('متن خلاصه پیش‌فاکتور کپی شد.', 'success');
    } catch {
      notify('امکان کپی خودکار در این مرورگر وجود ندارد.', 'error');
    }
  };

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim());

  return (
    <Modal
      open={open}
      title={`صدور و ارسال پیش‌فاکتور رسمی سفارش ${order.order_number}`}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Controls Panel */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
          <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="شماره پیش‌فاکتور" required>
              <Input
                dir="ltr"
                className="text-left tabular-nums"
                value={proformaNumber}
                onChange={(e) => setProformaNumber(e.target.value)}
              />
            </Field>
            <Field label="ایمیل گیرنده (مشتری)" required>
              <Input
                type="email"
                dir="ltr"
                className="text-left"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="customer@example.ir"
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="مدت اعتبار (روز)">
                <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                  <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    {[3, 7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setValidityDays(d)}
                        className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                          validityDays === d
                            ? 'bg-teal-700 text-white shadow-xs dark:bg-teal-600'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {d} روز
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">دلخواه:</span>
                    <div className="w-20">
                      <Input
                        type="number"
                        min={1}
                        max={90}
                        dir="ltr"
                        aria-label="مدت اعتبار دلخواه به روز"
                        className="text-center tabular-nums"
                        value={validityDays}
                        onChange={(e) => setValidityDays(Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 7))))}
                      />
                    </div>
                    <span className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">روز</span>
                  </div>
                </div>
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="نام / سمت امضاکننده">
                <Input
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder={`مدیریت فروش ${settings.store_name}`}
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="شرایط پرداخت و توضیحات پیش‌فاکتور">
                <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          </div>

          {/* Digital Stamp & Signature Controls */}
          <div className="md:col-span-5 flex flex-col justify-between gap-3 md:border-r md:border-slate-200 md:dark:border-slate-700 md:pr-4">
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="accent-teal-700 dark:accent-teal-400"
                      checked={includeStamp}
                      onChange={(e) => setIncludeStamp(e.target.checked)}
                    />
                    <Stamp className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    درج مهر دیجیتال فروشگاه
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      ref={stampInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadSeal('stamp', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={savingSeal}
                      onClick={() => stampInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      آپلود مهر
                    </button>
                    {stampUrl && (
                      <button
                        type="button"
                        disabled={savingSeal}
                        aria-label="حذف تصویر مهر"
                        onClick={() => void handleClearSeal('stamp')}
                        className="p-1 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {stampUrl
                    ? 'تصویر مهر بارگذاری‌شده فروشگاه روی پیش‌فاکتور درج می‌شود.'
                    : 'در صورت نبود تصویر آپلودشده، مهر رسمی دیجیتال فروشگاه به‌صورت خودکار تولید و درج می‌شود.'}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="accent-teal-700 dark:accent-teal-400"
                      checked={includeSignature}
                      onChange={(e) => setIncludeSignature(e.target.checked)}
                    />
                    <PenLine className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    درج امضای دیجیتال
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      ref={signInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadSeal('signature', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={savingSeal}
                      onClick={() => signInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      آپلود امضا
                    </button>
                    {signatureUrl && (
                      <button
                        type="button"
                        disabled={savingSeal}
                        aria-label="حذف تصویر امضا"
                        onClick={() => void handleClearSeal('signature')}
                        className="p-1 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {signatureUrl
                    ? 'تصویر امضای بارگذاری‌شده روی پیش‌فاکتور درج می‌شود.'
                    : 'امضای دیجیتال با نام و تاریخ صدور به‌صورت خودکار درج می‌گردد (PNG/JPG/WEBP حداکثر ۵۰۰KB).'}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              با کلیک روی «صدور و ارسال به مشتری»، این پیش‌فاکتور در تاریخچه سفارش ثبت شده و آماده چاپ یا ارسال PDF برای مشتری است.
            </p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onPrintProforma(currentMeta)}>
              <Printer className="w-4 h-4" />
              چاپ پیش‌فاکتور
            </Button>
            <Button variant="secondary" size="sm" loading={pdfExporting} onClick={handleDownloadPdf}>
              <FileDown className="w-4 h-4" />
              دانلود PDF
            </Button>
            <Button variant="ghost" size="sm" onClick={handleCopySummary}>
              <Copy className="w-4 h-4" />
              کپی متن خلاصه
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              بستن
            </Button>
            <Button
              size="sm"
              loading={sendMut.isPending}
              disabled={!isEmailValid || proformaNumber.trim().length < 2}
              onClick={() => sendMut.mutate()}
            >
              <Send className="w-4 h-4" />
              صدور و ارسال به مشتری
            </Button>
          </div>
        </div>

        {/* Live A4 Preview */}
        <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <div ref={pdfRef} className="max-w-[794px] mx-auto bg-white">
            <OrderInvoiceSheet
              order={order}
              settings={settings}
              printedAtIso={issuedAtIso}
              documentType="proforma"
              proformaMeta={currentMeta}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
