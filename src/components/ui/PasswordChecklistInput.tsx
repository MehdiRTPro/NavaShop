import React, { useState } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { toAsciiDigits } from '../../lib/money';
import { inputBaseClass } from './primitives';

export interface PasswordRuleResult {
  id: string;
  label: string;
  met: boolean;
}

export function evaluatePasswordRules(password: string): {
  rules: PasswordRuleResult[];
  allMet: boolean;
  tooLong: boolean;
} {
  const normalized = toAsciiDigits(password);
  const rules: PasswordRuleResult[] = [
    {
      id: 'min_length',
      label: 'حداقل ۸ کاراکتر',
      met: password.length >= 8,
    },
    {
      id: 'has_letter',
      label: 'حداقل ۱ حرف (فارسی یا انگلیسی)',
      met: /[a-zA-Z\u0600-\u06FF]/.test(password),
    },
    {
      id: 'has_digit',
      label: 'حداقل ۱ عدد',
      met: /\d/.test(normalized),
    },
  ];
  const tooLong = password.length > 128;
  return {
    rules,
    allMet: !tooLong && rules.every((r) => r.met),
    tooLong,
  };
}

interface PasswordWithRulesProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  required?: boolean;
  valueText: string;
  error?: string;
}

export const PasswordWithRulesField = React.forwardRef<HTMLInputElement, PasswordWithRulesProps>(
  ({ label, required, valueText, error, className = '', ...inputProps }, ref) => {
    const [visible, setVisible] = useState(false);
    const hasTyped = valueText.length > 0;
    const { rules, allMet, tooLong } = evaluatePasswordRules(valueText);

    const isInvalid = Boolean(error) || (hasTyped && !allMet);
    const isValid = hasTyped && allMet && !error;
    const showStatusIcon = isValid || isInvalid;

    const borderClass = isInvalid
      ? 'border-red-600 dark:border-red-500 focus:border-red-600 dark:focus:border-red-400 focus:ring-red-600 dark:focus:ring-red-400'
      : '';

    const statusAlertText =
      error ||
      (tooLong
        ? 'رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.'
        : hasTyped && !allMet
          ? 'رمز عبور شرایط امنیتی لازم را ندارد.'
          : null);

    return (
      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
          {label}
          {required && <span className="text-red-600 dark:text-red-400 mr-1">*</span>}
        </label>

        <div className="relative">
          <input
            ref={ref}
            type={visible ? 'text' : 'password'}
            dir="ltr"
            className={`${inputBaseClass} text-left pl-3 ${showStatusIcon ? 'pr-16' : 'pr-10'} ${borderClass} ${className}`}
            aria-invalid={isInvalid || undefined}
            {...inputProps}
          />
          <div className="absolute inset-y-0 right-2.5 flex items-center gap-1.5">
            {isValid && (
              <span
                className="w-5 h-5 rounded-full bg-emerald-700 dark:bg-emerald-500 text-white flex items-center justify-center shrink-0"
                aria-label="رمز عبور معتبر است"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              </span>
            )}
            {isInvalid && (
              <span
                className="w-5 h-5 rounded-full bg-red-600 dark:bg-red-500 text-white flex items-center justify-center shrink-0"
                aria-label="رمز عبور نامعتبر است"
              >
                <X className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              </span>
            )}
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={visible ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
              className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-teal-700 cursor-pointer"
            >
              {visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {statusAlertText && (
          <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed" role="alert">
            {statusAlertText}
          </p>
        )}

        <div className="pt-0.5 space-y-1.5">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">رمز عبور باید شامل موارد زیر باشد:</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5" aria-label="قوانین رمز عبور">
            {rules.map((rule) => {
              const colorClass = rule.met
                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                : hasTyped || Boolean(error)
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-500 dark:text-slate-400';

              return (
                <li key={rule.id} className={`inline-flex items-center gap-1.5 text-xs leading-relaxed ${colorClass}`}>
                  {rule.met ? (
                    <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" aria-hidden="true" />
                  ) : (
                    <X className="w-3.5 h-3.5 shrink-0 stroke-[2.2]" aria-hidden="true" />
                  )}
                  <span>{rule.label}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  },
);
PasswordWithRulesField.displayName = 'PasswordWithRulesField';

interface PasswordConfirmProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  required?: boolean;
  passwordText: string;
  confirmText: string;
  error?: string;
}

export const PasswordConfirmField = React.forwardRef<HTMLInputElement, PasswordConfirmProps>(
  ({ label, required, passwordText, confirmText, error, className = '', ...inputProps }, ref) => {
    const [visible, setVisible] = useState(false);
    const hasTyped = confirmText.length > 0;
    const matches = hasTyped && confirmText === passwordText;
    const isInvalid = Boolean(error) || (hasTyped && confirmText !== passwordText);
    const isValid = matches && !error;
    const showStatusIcon = isValid || isInvalid;

    const borderClass = isInvalid
      ? 'border-red-600 dark:border-red-500 focus:border-red-600 dark:focus:border-red-400 focus:ring-red-600 dark:focus:ring-red-400'
      : '';

    const mismatchMessage =
      error || (hasTyped && confirmText !== passwordText ? 'رمز عبور و تکرار آن یکسان نیستند.' : null);

    return (
      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
          {label}
          {required && <span className="text-red-600 dark:text-red-400 mr-1">*</span>}
        </label>

        <div className="relative">
          <input
            ref={ref}
            type={visible ? 'text' : 'password'}
            dir="ltr"
            className={`${inputBaseClass} text-left pl-3 ${showStatusIcon ? 'pr-16' : 'pr-10'} ${borderClass} ${className}`}
            aria-invalid={isInvalid || undefined}
            {...inputProps}
          />
          <div className="absolute inset-y-0 right-2.5 flex items-center gap-1.5">
            {isValid && (
              <span
                className="w-5 h-5 rounded-full bg-emerald-700 dark:bg-emerald-500 text-white flex items-center justify-center shrink-0"
                aria-label="تکرار رمز عبور مطابقت دارد"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              </span>
            )}
            {isInvalid && (
              <span
                className="w-5 h-5 rounded-full bg-red-600 dark:bg-red-500 text-white flex items-center justify-center shrink-0"
                aria-label="تکرار رمز عبور مطابقت ندارد"
              >
                <X className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              </span>
            )}
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={visible ? 'مخفی کردن تکرار رمز عبور' : 'نمایش تکرار رمز عبور'}
              className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-teal-700 cursor-pointer"
            >
              {visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mismatchMessage ? (
          <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed" role="alert">
            {mismatchMessage}
          </p>
        ) : (
          <div className="inline-flex items-center gap-1.5 text-xs leading-relaxed">
            {matches ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 stroke-[2.5]" aria-hidden="true" />
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">با رمز عبور واردشده یکسان است</span>
              </>
            ) : (
              <>
                <X className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 stroke-[2.2]" aria-hidden="true" />
                <span className="text-slate-500 dark:text-slate-400">باید با رمز عبور واردشده یکسان باشد</span>
              </>
            )}
          </div>
        )}
      </div>
    );
  },
);
PasswordConfirmField.displayName = 'PasswordConfirmField';
