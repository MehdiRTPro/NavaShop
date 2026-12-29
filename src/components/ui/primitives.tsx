import React, { useCallback, useRef, useState } from 'react';
import { Loader2, Mic } from 'lucide-react';
import { formatNumber } from '../../lib/money';
import { insertTranscriptText } from '../../lib/tinyasr/transcript';
import type { TranscriptInsertMode } from '../../lib/tinyasr/types';
import { VoiceInputModal } from '../voice/VoiceInputModal';
import { LoadingStatusHeader, TableShimmerBody } from './loading';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizeCls = size === 'sm' ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'px-4 py-2 text-sm min-h-[40px]';
  const varCls =
    variant === 'primary'
      ? 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
      : variant === 'danger'
        ? 'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500'
        : variant === 'ghost'
          ? 'bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80';

  return (
    <button disabled={disabled || loading} className={`${base} ${sizeCls} ${varCls} ${className}`} {...rest}>
      {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Surface({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ${className}`}>{children}</div>;
}

export function Field({
  label,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
        {required && <span className="text-red-600 dark:text-red-400 mr-1">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{hint}</p>}
      {error && <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed" role="alert">{error}</p>}
    </div>
  );
}

export const inputBaseClass =
  'w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-700 dark:focus:border-teal-400 focus:ring-1 focus:ring-teal-700 dark:focus:ring-teal-400 disabled:bg-slate-100 dark:disabled:bg-slate-800/70 dark:disabled:text-slate-400';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...props }, ref) => <input ref={ref} className={`${inputBaseClass} ${className}`} {...props} />,
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className = '', children, ...props }, ref) => (
    <select ref={ref} className={`${inputBaseClass} ${className}`} {...props}>
      {children}
    </select>
  ),
);
Select.displayName = 'Select';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  enableVoice?: boolean;
  voiceButtonClassName?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = '', enableVoice = true, voiceButtonClassName = '', disabled, readOnly, ...props }, ref) => {
    const internalRef = useRef<HTMLTextAreaElement | null>(null);
    const [voiceOpen, setVoiceOpen] = useState(false);
    const [snapshotText, setSnapshotText] = useState('');

    const showVoiceButton = enableVoice !== false && !disabled && !readOnly;

    const assignRef = useCallback(
      (node: HTMLTextAreaElement | null) => {
        internalRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref],
    );

    const handleOpenVoice = useCallback(() => {
      const currentValue = internalRef.current?.value ?? (typeof props.value === 'string' ? props.value : '');
      setSnapshotText(currentValue);
      setVoiceOpen(true);
    }, [props.value]);

    const handleConfirmVoice = useCallback((recognizedText: string, mode: TranscriptInsertMode) => {
      setVoiceOpen(false);
      const el = internalRef.current;
      if (!el) return;

      const nextValue = insertTranscriptText(el.value, recognizedText, mode);
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      if (valueSetter) {
        valueSetter.call(el, nextValue);
      } else {
        el.value = nextValue;
      }

      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.focus();
    }, []);

    return (
      <div className="relative w-full">
        <textarea
          ref={assignRef}
          disabled={disabled}
          readOnly={readOnly}
          className={`w-full px-3 py-2 text-sm leading-relaxed bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-700 dark:focus:border-teal-400 focus:ring-1 focus:ring-teal-700 dark:focus:ring-teal-400 disabled:bg-slate-100 dark:disabled:bg-slate-800/70 dark:disabled:text-slate-400 ${className} ${showVoiceButton ? 'pl-11' : ''}`}
          {...props}
        />
        {showVoiceButton && (
          <button
            type="button"
            onClick={handleOpenVoice}
            aria-label="تایپ صوتی فارسی (آفلاین)"
            title="تایپ صوتی فارسی (آفلاین)"
            className={`absolute bottom-2 left-2 inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 text-slate-500 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-teal-50/70 dark:hover:bg-teal-950/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 transition-colors cursor-pointer no-print ${voiceButtonClassName}`}
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        {voiceOpen && (
          <VoiceInputModal
            open={voiceOpen}
            existingText={snapshotText}
            onConfirm={handleConfirmVoice}
            onClose={() => setVoiceOpen(false)}
          />
        )}
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';

export function StatusText({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
}) {
  const color =
    tone === 'success'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : tone === 'danger'
          ? 'text-red-700 dark:text-red-400'
          : tone === 'info'
            ? 'text-teal-700 dark:text-teal-400'
            : 'text-slate-600 dark:text-slate-300';
  return <span className={`text-xs font-medium whitespace-nowrap ${color}`}>{label}</span>;
}

export function SkeletonRows({
  rows = 5,
  cols = 5,
  label = 'در حال دریافت اطلاعات...',
  showHeader = true,
}: {
  rows?: number;
  cols?: number;
  label?: string;
  showHeader?: boolean;
}) {
  return (
    <div aria-busy="true">
      {showHeader && <LoadingStatusHeader title={label} compact />}
      <TableShimmerBody rows={rows} cols={cols} />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-14 px-6 text-center space-y-3">
      <p className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</p>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">{description}</p>
      {action && <div className="pt-2 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="p-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-xl flex items-center justify-between gap-4">
      <p className="text-sm text-red-800 dark:text-red-200 leading-relaxed">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          تلاش مجدد
        </Button>
      )}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  maxWidthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 dark:bg-black/70 no-print" role="dialog" aria-modal="true">
      <div className={`w-full ${maxWidthClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col`}>
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 px-2 py-1 rounded cursor-pointer"
          >
            بستن
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'تایید',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidthClass="max-w-md">
      <div className="space-y-5">
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-3">
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            انصراف
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  persianDigits = true,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  persianDigits?: boolean;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1 && total === 0) return null;
  return (
    <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-300">
      <span className="tabular-nums">
        مجموع {formatNumber(total, persianDigits)} مورد · صفحه {formatNumber(page, persianDigits)} از {formatNumber(totalPages, persianDigits)}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          قبلی
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          بعدی
        </Button>
      </div>
    </div>
  );
}
