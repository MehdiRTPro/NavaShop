import { useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  JALALI_MONTH_NAMES,
  JALALI_WEEKDAYS_SHORT,
  formatJalaliDate,
  getCurrentTehranJalali,
  getJalaliMonthGrid,
  jalaliPartsToUtcIso,
} from '../../lib/jalali';
import { formatNumber } from '../../lib/money';

export function JalaliDatePicker({
  valueIso,
  onChangeIso,
  persianDigits = true,
  placeholder = 'انتخاب تاریخ جلالی',
}: {
  valueIso: string | null;
  onChangeIso: (nextIso: string | null) => void;
  persianDigits?: boolean;
  placeholder?: string;
}) {
  const current = getCurrentTehranJalali();
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(current.jy);
  const [viewMonth, setViewMonth] = useState(current.jm);

  const grid = getJalaliMonthGrid(viewYear, viewMonth);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2 hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer"
        >
          <span className={`tabular-nums ${valueIso ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}`}>
            {valueIso ? formatJalaliDate(valueIso, persianDigits) : placeholder}
          </span>
          <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
        </button>
        {valueIso && (
          <button
            type="button"
            onClick={() => onChangeIso(null)}
            title="پاک کردن تاریخ"
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 mt-1.5 z-40 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-lg dark:shadow-black/50">
          <div className="flex items-center justify-between mb-3">
            <button type="button" onClick={prevMonth} className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="ماه قبل">
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {JALALI_MONTH_NAMES[viewMonth - 1]} {formatNumber(viewYear, persianDigits)}
            </span>
            <button type="button" onClick={nextMonth} className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="ماه بعد">
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            {JALALI_WEEKDAYS_SHORT.map((d) => (
              <div key={d} className="py-1 font-medium">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: grid.startWeekdaySat0 }).map((_, idx) => (
              <div key={`empty-${idx}`} />
            ))}
            {Array.from({ length: grid.daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = jalaliPartsToUtcIso(viewYear, viewMonth, day, 12, 0);
              const isSelected = valueIso && formatJalaliDate(valueIso, false) === formatJalaliDate(iso, false);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    onChangeIso(iso);
                    setOpen(false);
                  }}
                  className={`py-1.5 text-xs rounded-lg tabular-nums transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-teal-700 dark:bg-teal-600 text-white font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {formatNumber(day, persianDigits)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
