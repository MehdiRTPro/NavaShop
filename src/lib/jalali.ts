import { isValidJalaaliDate, jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js';
import { toPersianDigits } from './money';

export const JALALI_MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

export const JALALI_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

function getTehranDateComponents(isoOrDate: string | Date) {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return null;
  // Asia/Tehran is fixed UTC+03:30
  const tehran = new Date(d.getTime() + 210 * 60 * 1000);
  const gy = tehran.getUTCFullYear();
  const gm = tehran.getUTCMonth() + 1;
  const gd = tehran.getUTCDate();
  const hh = tehran.getUTCHours();
  const mm = tehran.getUTCMinutes();
  const j = toJalaali(gy, gm, gd);
  return { ...j, hh, mm };
}

export function formatJalaliDate(isoOrDate: string | Date | null | undefined, persianDigits = true): string {
  if (!isoOrDate) return '—';
  const parts = getTehranDateComponents(isoOrDate);
  if (!parts) return '—';
  const str = `${parts.jy}/${String(parts.jm).padStart(2, '0')}/${String(parts.jd).padStart(2, '0')}`;
  return persianDigits ? toPersianDigits(str) : str;
}

export function formatJalaliDateTime(isoOrDate: string | Date | null | undefined, persianDigits = true): string {
  if (!isoOrDate) return '—';
  const parts = getTehranDateComponents(isoOrDate);
  if (!parts) return '—';
  const str = `${parts.jy}/${String(parts.jm).padStart(2, '0')}/${String(parts.jd).padStart(2, '0')} — ${String(parts.hh).padStart(2, '0')}:${String(parts.mm).padStart(2, '0')}`;
  return persianDigits ? toPersianDigits(str) : str;
}

export function jalaliPartsToUtcIso(jy: number, jm: number, jd: number, hh = 12, mm = 0): string {
  if (!isValidJalaaliDate(jy, jm, jd)) {
    throw new Error('تاریخ جلالی نامعتبر است.');
  }
  const g = toGregorian(jy, jm, jd);
  // Convert Tehran local time (UTC+03:30) to UTC ISO
  const utcMs = Date.UTC(g.gy, g.gm - 1, g.gd, hh, mm, 0) - 210 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

export function getJalaliMonthGrid(jy: number, jm: number): { daysInMonth: number; startWeekdaySat0: number } {
  const daysInMonth = jalaaliMonthLength(jy, jm);
  const g = toGregorian(jy, jm, 1);
  const jsDay = new Date(Date.UTC(g.gy, g.gm - 1, g.gd)).getUTCDay(); // 0=Sun..6=Sat
  const startWeekdaySat0 = (jsDay + 1) % 7; // 0=Sat..6=Fri
  return { daysInMonth, startWeekdaySat0 };
}

export function getCurrentTehranJalali() {
  return getTehranDateComponents(new Date())!;
}
