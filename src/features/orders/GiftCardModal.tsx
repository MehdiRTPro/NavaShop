import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FileDown, Gift, Printer, Sparkles } from 'lucide-react';
import type { PublicStoreSettings } from '../../app/auth-context';
import { Button, Field, Input, Modal, Textarea } from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import { apiFetch } from '../../lib/api';
import { displayAmountToRial, rialToDisplayAmount } from '../../lib/money';
import { exportElementToPdf } from '../../lib/pdf';
import { GiftCardSheet, type GiftCardSheetData } from './GiftCardSheet';
import {
  GIFT_CARD_THEME_META,
  type GiftCardTheme,
  type OrderDetail,
  type OrderGiftCardRecord,
} from './types';

const MESSAGE_PRESETS = [
  {
    label: 'تولد',
    text: 'تولدت مبارک! برایت سالی سرشار از سلامتی، لبخند و لحظه‌های به‌یادماندنی آرزو می‌کنم.',
  },
  {
    label: 'تشکر',
    text: 'از همراهی و محبت همیشگی تو صمیمانه سپاسگزارم. این هدیه کوچک تقدیم به قلب مهربانت.',
  },
  {
    label: 'مبارکباد',
    text: 'با آرزوی بهترین‌ها برای این آغاز تازه و روزهای درخشان پیش‌رو. مبارک باشد!',
  },
  {
    label: 'عید و نوروز',
    text: 'فرارسیدن سال نو مبارک! برای شما و خانواده محترمتان سالی پر از برکت و شادی آرزومندیم.',
  },
];

export interface GiftCardModalProps {
  open: boolean;
  onClose: () => void;
  order: OrderDetail;
  settings: PublicStoreSettings;
  onIssued: (card: OrderGiftCardRecord) => void;
  onPrintCard: (data: GiftCardSheetData) => void;
}

export function GiftCardModal({
  open,
  onClose,
  order,
  settings,
  onIssued,
  onPrintCard,
}: GiftCardModalProps) {
  const { notify } = useToast();
  const pdfRef = useRef<HTMLDivElement>(null);
  const currency = settings.currency_display;
  const currencyLabel = currency === 'toman' ? 'تومان' : 'ریال';

  const [recipientName, setRecipientName] = useState('');
  const [senderName, setSenderName] = useState('');
  const [message, setMessage] = useState('');
  const [theme, setTheme] = useState<GiftCardTheme>('emerald');
  const [showAmount, setShowAmount] = useState(false);
  const [amountDisplay, setAmountDisplay] = useState('');
  const [showOrderNumber, setShowOrderNumber] = useState(true);
  const [issuedAtIso, setIssuedAtIso] = useState(() => new Date().toISOString());
  const [pdfExporting, setPdfExporting] = useState(false);
  const [lastIssuedCode, setLastIssuedCode] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    setRecipientName(order.shipping_address?.recipient_name || order.customer?.full_name || '');
    setSenderName(order.customer?.full_name || '');
    setMessage(order.customer_note?.trim() || '');
    setTheme('emerald');
    setShowAmount(false);
    setAmountDisplay(String(rialToDisplayAmount(order.total_rial, currency)));
    setShowOrderNumber(true);
    setIssuedAtIso(new Date().toISOString());
    setLastIssuedCode(undefined);
  }, [open, order, currency]);

  const parsedAmountRial = useMemo(() => {
    if (!showAmount) return null;
    const val = displayAmountToRial(amountDisplay, currency);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  }, [amountDisplay, currency, showAmount]);

  const sheetData: GiftCardSheetData = useMemo(
    () => ({
      card_code: lastIssuedCode,
      order_number: order.order_number,
      store_name: settings.store_legal_name || settings.store_name,
      recipient_name: recipientName.trim(),
      sender_name: senderName.trim(),
      message: message.trim(),
      theme,
      amount_rial: parsedAmountRial,
      show_amount: showAmount,
      show_order_number: showOrderNumber,
      issued_at_iso: issuedAtIso,
      currency,
      persian_digits: settings.persian_digits,
    }),
    [
      lastIssuedCode,
      order.order_number,
      settings.store_legal_name,
      settings.store_name,
      settings.persian_digits,
      recipientName,
      senderName,
      message,
      theme,
      parsedAmountRial,
      showAmount,
      showOrderNumber,
      issuedAtIso,
      currency,
    ],
  );

  const issueMut = useMutation({
    mutationFn: () =>
      apiFetch<{ data: { gift_card: OrderGiftCardRecord; order: OrderDetail } }>(
        `/api/v1/admin/orders/${order.id}/gift-cards`,
        {
          method: 'POST',
          body: JSON.stringify({
            recipient_name: recipientName.trim(),
            sender_name: senderName.trim(),
            message: message.trim(),
            theme,
            amount_rial: parsedAmountRial,
            show_amount: showAmount,
            show_order_number: showOrderNumber,
          }),
        },
      ),
    onSuccess: (res) => {
      const card = res.data.gift_card;
      if (card) {
        setLastIssuedCode(card.card_code);
        onIssued(card);
        notify(`کارت هدیه ${card.card_code} صادر و در سفارش ثبت شد.`, 'success');
      }
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در صدور کارت هدیه', 'error'),
  });

  const handleDownloadPdf = async () => {
    if (!pdfRef.current || pdfExporting) return;
    setPdfExporting(true);
    try {
      const code = lastIssuedCode || `draft-${order.order_number}`;
      await exportElementToPdf(pdfRef.current, `gift-card-${code}.pdf`);
      notify('فایل PDF کارت هدیه دانلود شد.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تولید فایل PDF کارت هدیه', 'error');
    } finally {
      setPdfExporting(false);
    }
  };

  const canIssue = recipientName.trim().length >= 2 && message.trim().length >= 3;

  return (
    <Modal
      open={open}
      title={`صدور و چاپ کارت هدیه — سفارش ${order.order_number}`}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        {/* Form Controls */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="نام گیرنده هدیه" required>
              <Input
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="مثلاً: سارا محمدی"
              />
            </Field>
            <Field label="نام فرستنده (اختیاری)">
              <Input
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="مثلاً: از طرف خانواده رضایی"
              />
            </Field>
          </div>

          <div className="space-y-2">
            <Field label="متن پیام یا یادداشت سفارشی مشتری" required>
              <Textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="پیام تبریک یا یادداشت دلخواه مشتری برای چاپ روی کارت هدیه..."
              />
            </Field>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 me-1">
                <Sparkles className="w-3 h-3" />
                متن‌های آماده:
              </span>
              {MESSAGE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setMessage(p.text)}
                  className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-500 transition-colors cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Theme Selector */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">قالب طراحی کارت هدیه</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(GIFT_CARD_THEME_META) as GiftCardTheme[]).map((t) => {
                const meta = GIFT_CARD_THEME_META[t];
                const active = theme === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 ring-2 ring-teal-500/20'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded-full border ${meta.swatchClass}`} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Visibility Toggles */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOrderNumber}
                onChange={(e) => setShowOrderNumber(e.target.checked)}
                className="accent-teal-700 dark:accent-teal-400 rounded"
              />
              نمایش شماره سفارش روی کارت
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showAmount}
                onChange={(e) => setShowAmount(e.target.checked)}
                className="accent-teal-700 dark:accent-teal-400 rounded"
              />
              نمایش مبلغ هدیه روی کارت
            </label>

            {showAmount && (
              <div className="inline-flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400">مبلغ ({currencyLabel}):</span>
                <div className="w-36">
                  <Input
                    dir="ltr"
                    className="text-left tabular-nums py-1.5"
                    value={amountDisplay}
                    onChange={(e) => setAmountDisplay(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onPrintCard(sheetData)}>
              <Printer className="w-4 h-4" />
              چاپ کارت هدیه
            </Button>
            <Button variant="secondary" size="sm" loading={pdfExporting} onClick={handleDownloadPdf}>
              <FileDown className="w-4 h-4" />
              دانلود PDF
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              بستن
            </Button>
            <Button
              size="sm"
              loading={issueMut.isPending}
              disabled={!canIssue}
              onClick={() => issueMut.mutate()}
            >
              <Gift className="w-4 h-4" />
              ذخیره و صدور کارت هدیه
            </Button>
          </div>
        </div>

        {/* Live Preview */}
        <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <div ref={pdfRef} className="max-w-[740px] mx-auto bg-white">
            <GiftCardSheet data={sheetData} />
          </div>
        </div>
      </div>
    </Modal>
  );
}
