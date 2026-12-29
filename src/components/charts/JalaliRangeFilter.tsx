import { useEffect, useState } from 'react';
import { CalendarRange, Check } from 'lucide-react';
import { JalaliDatePicker } from '../ui/JalaliDatePicker';
import { formatJalaliDate } from '../../lib/jalali';

export type JalaliRangePreset = 'today' | 'this_week' | 'this_month' | 'this_year' | 'custom';

export interface JalaliRangeValue {
  preset: JalaliRangePreset;
  fromIso: string | null;
  toIso: string | null;
}

export const JALALI_RANGE_PRESETS: Array<{ key: Exclude<JalaliRangePreset, 'custom'>; label: string }> = [
  { key: 'today', label: 'امروز' },
  { key: 'this_week', label: 'این هفته' },
  { key: 'this_month', label: 'این ماه' },
  { key: 'this_year', label: 'امسال' },
];

export const JALALI_RANGE_LABELS: Record<JalaliRangePreset, string> = {
  today: 'امروز',
  this_week: 'این هفته',
  this_month: 'این ماه',
  this_year: 'امسال',
  custom: 'بازه دلخواه',
};

export function appendJalaliRangeQuery(params: URLSearchParams, range: JalaliRangeValue): void {
  params.set('preset', range.preset);
  if (range.preset === 'custom' && range.fromIso && range.toIso) {
    params.set('from', range.fromIso);
    params.set('to', range.toIso);
  }
}

interface JalaliRangeFilterProps {
  value: JalaliRangeValue | null;
  onChange: (next: JalaliRangeValue) => void;
  persianDigits?: boolean;
  allowCustom?: boolean;
  activeRangeLabel?: string;
}

export function JalaliRangeFilter({
  value,
  onChange,
  persianDigits = true,
  allowCustom = true,
  activeRangeLabel,
}: JalaliRangeFilterProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState<string | null>(value?.fromIso ?? null);
  const [draftTo, setDraftTo] = useState<string | null>(value?.toIso ?? null);

  useEffect(() => {
    setDraftFrom(value?.fromIso ?? null);
    setDraftTo(value?.toIso ?? null);
  }, [value?.fromIso, value?.toIso]);

  const handlePresetClick = (preset: Exclude<JalaliRangePreset, 'custom'>) => {
    setCustomOpen(false);
    onChange({ preset, fromIso: null, toIso: null });
  };

  const handleApplyCustom = () => {
    if (!draftFrom || !draftTo) return;
    const fromDate = new Date(draftFrom);
    const toDate = new Date(draftTo);
    const normalizedFrom = fromDate <= toDate ? draftFrom : draftTo;
    const normalizedTo = fromDate <= toDate ? draftTo : draftFrom;
    onChange({ preset: 'custom', fromIso: normalizedFrom, toIso: normalizedTo });
    setCustomOpen(false);
  };

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
      active
        ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
        : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
    }`;

  const customSummary =
    value?.preset === 'custom' && value.fromIso && value.toIso
      ? `${formatJalaliDate(value.fromIso, persianDigits)} تا ${formatJalaliDate(value.toIso, persianDigits)}`
      : null;

  return (
    <div className="relative inline-flex flex-wrap items-center gap-2">
      <div
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
        role="group"
        aria-label="فیلتر بازه زمانی جلالی"
      >
        {JALALI_RANGE_PRESETS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            aria-pressed={value?.preset === opt.key}
            onClick={() => handlePresetClick(opt.key)}
            className={tabClass(value?.preset === opt.key)}
          >
            {opt.label}
          </button>
        ))}

        {allowCustom && (
          <button
            type="button"
            aria-pressed={value?.preset === 'custom'}
            aria-expanded={customOpen}
            onClick={() => setCustomOpen((o) => !o)}
            className={tabClass(value?.preset === 'custom' || customOpen)}
          >
            <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{customSummary ? 'بازه دلخواه' : 'دلخواه'}</span>
          </button>
        )}
      </div>

      {activeRangeLabel && (
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
          {activeRangeLabel}
        </span>
      )}

      {allowCustom && customOpen && (
        <div
          dir="rtl"
          className="absolute right-0 top-full mt-2 z-30 w-[min(92vw,340px)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-lg dark:shadow-black/50 space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">انتخاب بازه دلخواه جلالی</p>
            <button
              type="button"
              onClick={() => setCustomOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
            >
              بستن
            </button>
          </div>
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label className="text-xs text-slate-600 dark:text-slate-300">از تاریخ</label>
              <JalaliDatePicker
                valueIso={draftFrom}
                onChangeIso={setDraftFrom}
                persianDigits={persianDigits}
                placeholder="تاریخ شروع"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-600 dark:text-slate-300">تا تاریخ</label>
              <JalaliDatePicker
                valueIso={draftTo}
                onChangeIso={setDraftTo}
                persianDigits={persianDigits}
                placeholder="تاریخ پایان"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCustomOpen(false)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={!draftFrom || !draftTo}
              onClick={handleApplyCustom}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-teal-700 dark:bg-teal-600 text-white hover:bg-teal-800 dark:hover:bg-teal-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              اعمال بازه
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
