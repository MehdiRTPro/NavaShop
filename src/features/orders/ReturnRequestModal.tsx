import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PackageX, RotateCcw } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  displayAmountToRial,
  formatMoneyRial,
  formatNumber,
  rialToDisplayAmount,
} from '../../lib/money';
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';
import {
  RETURN_REFUND_METHOD_LABELS,
  RETURN_RESOLUTION_LABELS,
  type OrderDetail,
  type OrderReturnRefundMethod,
  type OrderReturnResolution,
} from './types';

const PRESET_REASONS = [
  'کالای معیوب یا آسیب‌دیده',
  'مغایرت با مشخصات سفارش',
  'انصراف مشتری از خرید',
  'عدم تطابق سایز یا رنگ',
  'ارسال اشتباه کالا',
];

export interface ReturnRequestModalProps {
  open: boolean;
  onClose: () => void;
  order: OrderDetail;
  currency: 'toman' | 'rial';
  persianDigits: boolean;
  canRefund: boolean;
  onSuccess: () => void;
}

export function ReturnRequestModal({
  open,
  onClose,
  order,
  currency,
  persianDigits,
  canRefund,
  onSuccess,
}: ReturnRequestModalProps) {
  const { notify } = useToast();
  const currencyLabel = currency === 'toman' ? 'تومان' : 'ریال';
  const remainingRefundableRial = Math.max(0, order.total_rial - order.refunded_rial);

  const returnableMap = useMemo(() => {
    const already = new Map<string, number>();
    for (const r of order.returns || []) {
      if (r.status === 'rejected') continue;
      for (const it of r.items) {
        already.set(it.order_item_id, (already.get(it.order_item_id) || 0) + it.qty);
      }
    }
    const map = new Map<string, { already: number; remaining: number }>();
    for (const it of order.items) {
      const prev = already.get(it.id) || 0;
      map.set(it.id, { already: prev, remaining: Math.max(0, it.qty - prev) });
    }
    return map;
  }, [order.items, order.returns]);

  const taxIncludedInTotal = useMemo(
    () => order.subtotal_rial + order.shipping_rial - order.discount_rial === order.total_rial,
    [order.discount_rial, order.shipping_rial, order.subtotal_rial, order.total_rial],
  );

  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState<OrderReturnResolution>('refund');
  const [refundMethod, setRefundMethod] = useState<OrderReturnRefundMethod>('bank_transfer');
  const [refundAmountDisplay, setRefundAmountDisplay] = useState('');
  const [amountEditedManually, setAmountEditedManually] = useState(false);
  const [restockItems, setRestockItems] = useState(true);
  const [staffNote, setStaffNote] = useState('');
  const [processRefundNow, setProcessRefundNow] = useState(false);
  const [refundReference, setRefundReference] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelectedQty({});
    setReason('');
    setResolution('refund');
    setRefundMethod('bank_transfer');
    setRefundAmountDisplay('');
    setAmountEditedManually(false);
    setRestockItems(true);
    setStaffNote('');
    setProcessRefundNow(false);
    setRefundReference('');
  }, [open, order.id]);

  const calculatedRefundRial = useMemo(() => {
    let sum = 0;
    for (const it of order.items) {
      const qty = selectedQty[it.id] || 0;
      if (qty <= 0) continue;
      const baseLine = it.line_total_rial + (taxIncludedInTotal ? 0 : it.tax_amount_rial);
      sum += Math.round((baseLine * qty) / it.qty);
    }
    return Math.min(sum, remainingRefundableRial);
  }, [order.items, remainingRefundableRial, selectedQty, taxIncludedInTotal]);

  useEffect(() => {
    if (!open || amountEditedManually) return;
    setRefundAmountDisplay(
      calculatedRefundRial > 0 ? String(rialToDisplayAmount(calculatedRefundRial, currency)) : '0',
    );
  }, [amountEditedManually, calculatedRefundRial, currency, open]);

  const selectedItems = useMemo(
    () =>
      Object.entries(selectedQty)
        .filter(([, qty]) => qty > 0)
        .map(([order_item_id, qty]) => ({ order_item_id, qty })),
    [selectedQty],
  );

  const anyReturnable = useMemo(
    () => order.items.some((it) => (returnableMap.get(it.id)?.remaining || 0) > 0),
    [order.items, returnableMap],
  );

  const effectiveRefundRial = amountEditedManually
    ? displayAmountToRial(refundAmountDisplay, currency)
    : calculatedRefundRial;

  const submitMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/admin/orders/${order.id}/returns`, {
        method: 'POST',
        body: JSON.stringify({
          items: selectedItems,
          reason: reason.trim(),
          resolution,
          refund_method: refundMethod,
          refund_amount_rial: effectiveRefundRial,
          refund_reference: processRefundNow ? refundReference.trim() : '',
          restock_items: restockItems,
          staff_note: staffNote.trim(),
          process_refund_now: canRefund && processRefundNow,
        }),
      }),
    onSuccess: () => {
      notify(
        canRefund && processRefundNow
          ? 'درخواست مرجوعی ثبت و استرداد وجه با موفقیت انجام شد.'
          : 'درخواست مرجوعی کالا با موفقیت ثبت شد.',
        'success',
      );
      onSuccess();
      onClose();
    },
    onError: (err) =>
      notify(err instanceof Error ? err.message : 'خطا در ثبت درخواست مرجوعی کالا', 'error'),
  });

  const handleToggleItem = (itemId: string, remaining: number, checked: boolean) => {
    setSelectedQty((prev) => {
      const next = { ...prev };
      if (checked && remaining > 0) {
        next[itemId] = remaining;
      } else {
        delete next[itemId];
      }
      return next;
    });
  };

  const handleQtyChange = (itemId: string, remaining: number, raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setSelectedQty((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }
    const clamped = Math.min(remaining, Math.max(1, parsed));
    setSelectedQty((prev) => ({ ...prev, [itemId]: clamped }));
  };

  const handleSelectAll = () => {
    const next: Record<string, number> = {};
    for (const it of order.items) {
      const rem = returnableMap.get(it.id)?.remaining || 0;
      if (rem > 0) next[it.id] = rem;
    }
    setSelectedQty(next);
  };

  const canSubmit =
    selectedItems.length > 0 &&
    reason.trim().length >= 3 &&
    (!processRefundNow || (effectiveRefundRial > 0 && effectiveRefundRial <= remainingRefundableRial)) &&
    effectiveRefundRial <= remainingRefundableRial;

  return (
    <Modal
      open={open}
      title={`ثبت درخواست مرجوعی و استرداد — سفارش ${order.order_number}`}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSubmit) return;
          submitMut.mutate();
        }}
      >
        {/* Selectable Order Items */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              انتخاب اقلام مرجوعی
            </p>
            {anyReturnable && (
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                انتخاب همه اقلام قابل مرجوعی
              </button>
            )}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-2.5 px-3 font-medium w-10">انتخاب</th>
                    <th className="py-2.5 px-3 font-medium">کالا</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">قابل مرجوعی</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">تعداد مرجوعی</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">ارزش واحد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {order.items.map((it) => {
                    const info = returnableMap.get(it.id) || { already: 0, remaining: it.qty };
                    const checked = (selectedQty[it.id] || 0) > 0;
                    const disabled = info.remaining <= 0;

                    return (
                      <tr
                        key={it.id}
                        className={disabled ? 'opacity-50 bg-slate-50/50 dark:bg-slate-900/40' : ''}
                      >
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            aria-label={`انتخاب ${it.product_name}`}
                            disabled={disabled}
                            checked={checked}
                            onChange={(e) => handleToggleItem(it.id, info.remaining, e.target.checked)}
                            className="accent-teal-700 dark:accent-teal-400 rounded cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{it.product_name}</p>
                          {it.sku && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              SKU: {it.sku}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {formatNumber(info.remaining, persianDigits)} از {formatNumber(it.qty, persianDigits)}
                          {info.already > 0 && (
                            <span className="block text-[11px] text-amber-700 dark:text-amber-400">
                              ({formatNumber(info.already, persianDigits)} ثبت‌شده)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="w-20">
                            <Input
                              type="number"
                              min={1}
                              max={info.remaining}
                              dir="ltr"
                              aria-label={`تعداد مرجوعی ${it.product_name}`}
                              disabled={!checked || disabled}
                              value={checked ? String(selectedQty[it.id]) : ''}
                              onChange={(e) => handleQtyChange(it.id, info.remaining, e.target.value)}
                              className="text-center tabular-nums py-1.5"
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {formatMoneyRial(it.unit_price_rial, currency, persianDigits)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {!anyReturnable && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/70 text-xs text-amber-800 dark:text-amber-200">
              <PackageX className="w-4 h-4 shrink-0" />
              تمام اقلام این سفارش قبلاً در درخواست‌های مرجوعی ثبت شده‌اند.
            </div>
          )}
        </div>

        {/* Reason & Preset Chips */}
        <div className="space-y-2">
          <Field label="دلیل مرجوعی کالا" required>
            <Textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="علت درخواست مرجوعی و وضعیت ظاهری کالا را بنویسید..."
            />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* Resolution, Refund Method & Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="نوع تسویه">
            <Select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as OrderReturnResolution)}
            >
              {Object.entries(RETURN_RESOLUTION_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="روش استرداد وجه">
            <Select
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value as OrderReturnRefundMethod)}
            >
              {Object.entries(RETURN_REFUND_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={`مبلغ استرداد (${currencyLabel})`}
            hint={`حداکثر قابل استرداد: ${formatMoneyRial(remainingRefundableRial, currency, persianDigits)}`}
          >
            <Input
              dir="ltr"
              className="text-left tabular-nums"
              value={refundAmountDisplay}
              onChange={(e) => {
                setAmountEditedManually(true);
                setRefundAmountDisplay(e.target.value);
              }}
            />
          </Field>
        </div>

        {/* Restock & Immediate Refund Options */}
        <div className="space-y-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={restockItems}
              onChange={(e) => setRestockItems(e.target.checked)}
              className="accent-teal-700 dark:accent-teal-400 rounded"
            />
            <span>بازگرداندن اقلام مرجوعی به موجودی انبار پس از تایید استرداد</span>
          </label>

          {canRefund && remainingRefundableRial > 0 && (
            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700 space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium text-teal-800 dark:text-teal-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={processRefundNow}
                  onChange={(e) => setProcessRefundNow(e.target.checked)}
                  className="accent-teal-700 dark:accent-teal-400 rounded"
                />
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>تکمیل و استرداد فوری وجه هم‌زمان با ثبت درخواست</span>
              </label>

              {processRefundNow && (
                <Field label="کد پیگیری / شماره مرجع استرداد (اختیاری)">
                  <Input
                    dir="ltr"
                    className="text-left"
                    value={refundReference}
                    onChange={(e) => setRefundReference(e.target.value)}
                    placeholder="REF-1404-001"
                  />
                </Field>
              )}
            </div>
          )}
        </div>

        <Field label="یادداشت داخلی پشتیبانی (اختیاری)">
          <Input
            value={staffNote}
            onChange={(e) => setStaffNote(e.target.value)}
            placeholder="توضیحات تکمیلی برای تیم مالی یا انبار..."
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            اقلام انتخابی: <strong className="text-slate-900 dark:text-slate-100">{formatNumber(selectedItems.reduce((s, i) => s + i.qty, 0), persianDigits)}</strong> عدد · مبلغ پیشنهادی:{' '}
            <strong className="text-slate-900 dark:text-slate-100">{formatMoneyRial(effectiveRefundRial, currency, persianDigits)}</strong>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" loading={submitMut.isPending} disabled={!canSubmit}>
              {canRefund && processRefundNow ? 'ثبت مرجوعی و استرداد وجه' : 'ثبت درخواست مرجوعی'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
