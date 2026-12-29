export type CurrencyDisplay = 'toman' | 'rial';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function toAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function formatNumber(n: number, persianDigits = true): string {
  const formatted = Math.round(n).toLocaleString('en-US');
  return persianDigits ? toPersianDigits(formatted) : formatted;
}

/**
 * All backend prices are stored as integer Rials.
 * Conversion to Toman (÷ 10) happens ONLY here in the display layer.
 */
export function rialToDisplayAmount(rial: number, currency: CurrencyDisplay): number {
  if (currency === 'toman') {
    return Math.floor(rial / 10);
  }
  return Math.round(rial);
}

export function formatMoneyRial(
  rial: number,
  currency: CurrencyDisplay = 'toman',
  persianDigits = true,
): string {
  const val = rialToDisplayAmount(rial, currency);
  const formatted = formatNumber(val, persianDigits);
  const unit = currency === 'toman' ? 'تومان' : 'ریال';
  return `${formatted} ${unit}`;
}

export function displayAmountToRial(displayValue: string | number, currency: CurrencyDisplay): number {
  const clean = toAsciiDigits(String(displayValue || '0')).replace(/[^\d]/g, '');
  const num = Number(clean || 0);
  if (!Number.isFinite(num) || num < 0) return 0;
  return currency === 'toman' ? Math.round(num * 10) : Math.round(num);
}

const PERSIAN_ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const PERSIAN_TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const PERSIAN_TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const PERSIAN_HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const PERSIAN_SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

function threeDigitsToPersian(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h > 0) parts.push(PERSIAN_HUNDREDS[h]);
  if (rem >= 10 && rem < 20) {
    parts.push(PERSIAN_TEENS[rem - 10]);
  } else {
    const t = Math.floor(rem / 10);
    const o = rem % 10;
    if (t > 0) parts.push(PERSIAN_TENS[t]);
    if (o > 0) parts.push(PERSIAN_ONES[o]);
  }
  return parts.join(' و ');
}

export function numberToPersianWords(input: number): string {
  const num = Math.floor(Math.abs(Number.isFinite(input) ? input : 0));
  if (num === 0) return 'صفر';

  const groups: string[] = [];
  let remaining = num;
  let scaleIdx = 0;

  while (remaining > 0 && scaleIdx < PERSIAN_SCALES.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const words = threeDigitsToPersian(chunk);
      const scale = PERSIAN_SCALES[scaleIdx];
      groups.unshift(scale ? `${words} ${scale}` : words);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }

  return groups.join(' و ');
}

export function formatMoneyInWordsRial(rial: number, currency: CurrencyDisplay = 'toman'): string {
  const val = rialToDisplayAmount(rial, currency);
  const unit = currency === 'toman' ? 'تومان' : 'ریال';
  return `${numberToPersianWords(val)} ${unit}`;
}

