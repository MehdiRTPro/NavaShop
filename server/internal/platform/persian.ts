const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizePersianText(input: string): string {
  if (!input) return '';
  let out = input
    .replace(/\u064a/g, '\u06cc') // Arabic Yeh -> Persian Yeh
    .replace(/\u0649/g, '\u06cc') // Alef Maksura -> Persian Yeh
    .replace(/\u0643/g, '\u06a9') // Arabic Kaf -> Persian Kaf
    .replace(/\u200c+/g, '\u200c') // collapse ZWNJ
    .trim();

  out = out.replace(/[۰-۹]/g, (ch) => String(PERSIAN_DIGITS.indexOf(ch)));
  out = out.replace(/[٠-٩]/g, (ch) => String(ARABIC_DIGITS.indexOf(ch)));
  return out;
}

export function slugifyPersian(input: string): string {
  const normalized = normalizePersianText(input)
    .toLowerCase()
    .replace(/\u200c/g, '-')
    .replace(/[^\p{L}\p{N}\-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || `item-${Date.now().toString(36)}`;
}

export function isValidPassword(password: string): { ok: boolean; message?: string } {
  if (password.length < 8) {
    return { ok: false, message: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' };
  }
  if (password.length > 128) {
    return { ok: false, message: 'رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.' };
  }
  const hasLetter = /[a-zA-Z\u0600-\u06FF]/.test(password);
  const hasDigit = /\d/.test(normalizePersianText(password));
  if (!hasLetter || !hasDigit) {
    return { ok: false, message: 'رمز عبور باید شامل حروف و حداقل یک عدد باشد.' };
  }
  return { ok: true };
}
