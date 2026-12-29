import { Gift } from 'lucide-react';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatMoneyRial } from '../../lib/money';
import type { GiftCardTheme } from './types';

export interface GiftCardSheetData {
  card_code?: string;
  order_number: string;
  store_name: string;
  recipient_name: string;
  sender_name: string;
  message: string;
  theme: GiftCardTheme;
  amount_rial: number | null;
  show_amount: boolean;
  show_order_number: boolean;
  issued_at_iso: string;
  currency: 'toman' | 'rial';
  persian_digits: boolean;
}

const THEME_STYLES: Record<
  GiftCardTheme,
  {
    outerBg: string;
    outerBorder: string;
    innerBg: string;
    innerBorder: string;
    accentText: string;
    accentLine: string;
    badgeBg: string;
    iconBg: string;
    footerText: string;
  }
> = {
  emerald: {
    outerBg: 'bg-[#0f3d3e]',
    outerBorder: 'border-[#0b2e2f]',
    innerBg: 'bg-[#fdfbf7]',
    innerBorder: 'border-[#c5a467]',
    accentText: 'text-[#0f3d3e]',
    accentLine: 'bg-[#c5a467]',
    badgeBg: 'bg-[#0f3d3e] text-[#fdfbf7]',
    iconBg: 'bg-[#0f3d3e]/10 text-[#0f3d3e] border-[#c5a467]/60',
    footerText: 'text-[#e6dcc6]',
  },
  gold: {
    outerBg: 'bg-[#7c5c26]',
    outerBorder: 'border-[#5e4419]',
    innerBg: 'bg-[#fffdf8]',
    innerBorder: 'border-[#d4a94d]',
    accentText: 'text-[#6e4f1d]',
    accentLine: 'bg-[#d4a94d]',
    badgeBg: 'bg-[#7c5c26] text-[#fffdf8]',
    iconBg: 'bg-[#d4a94d]/15 text-[#6e4f1d] border-[#d4a94d]/70',
    footerText: 'text-[#f7e9cb]',
  },
  navy: {
    outerBg: 'bg-[#17253a]',
    outerBorder: 'border-[#0f1929]',
    innerBg: 'bg-[#f8fafc]',
    innerBorder: 'border-[#94a3b8]',
    accentText: 'text-[#17253a]',
    accentLine: 'bg-[#0f766e]',
    badgeBg: 'bg-[#17253a] text-white',
    iconBg: 'bg-[#17253a]/10 text-[#17253a] border-[#94a3b8]/70',
    footerText: 'text-[#cbd5e1]',
  },
  minimal: {
    outerBg: 'bg-[#faf8f4]',
    outerBorder: 'border-[#d6d3cd]',
    innerBg: 'bg-white',
    innerBorder: 'border-[#e7e5e4]',
    accentText: 'text-slate-900',
    accentLine: 'bg-slate-400',
    badgeBg: 'bg-slate-900 text-white',
    iconBg: 'bg-stone-100 text-slate-800 border-stone-300',
    footerText: 'text-slate-500',
  },
};

export function GiftCardSheet({ data }: { data: GiftCardSheetData }) {
  const st = THEME_STYLES[data.theme] || THEME_STYLES.emerald;
  const jalaliDate = formatJalaliDateTime(data.issued_at_iso, data.persian_digits).split(' ')[0];

  return (
    <div dir="rtl" className="print-invoice-root bg-white p-4 text-slate-900">
      {/* Subtle Print Cut Guide */}
      <div className="border border-dashed border-slate-300 rounded-2xl p-3 print-avoid-break">
        <div className="flex items-center justify-between px-1 pb-2 text-[10px] text-slate-400">
          <span>خط برش کارت هدیه</span>
          <span>✂</span>
        </div>

        {/* Gift Card Canvas */}
        <div className={`rounded-xl border p-5 sm:p-6 ${st.outerBg} ${st.outerBorder}`}>
          {/* Inner Ornamental Card */}
          <div className={`rounded-lg border-2 p-6 sm:p-8 ${st.innerBg} ${st.innerBorder} relative`}>
            {/* Top Corner Accents */}
            <div className="flex items-start justify-between gap-4 pb-5">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-full border flex items-center justify-center shrink-0 ${st.iconBg}`}>
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <p className={`text-xs font-medium opacity-75 ${st.accentText}`}>کارت هدیه و یادداشت اختصاصی</p>
                  <p className={`text-base font-bold tracking-tight ${st.accentText}`}>{data.store_name}</p>
                </div>
              </div>

              {data.show_amount && data.amount_rial !== null && data.amount_rial > 0 && (
                <div className={`px-3.5 py-2 rounded-lg text-left shrink-0 ${st.badgeBg}`}>
                  <p className="text-[10px] opacity-80">ارزش هدیه</p>
                  <p className="text-sm font-bold tabular-nums">
                    {formatMoneyRial(data.amount_rial, data.currency, data.persian_digits)}
                  </p>
                </div>
              )}
            </div>

            <div className={`h-px w-full opacity-50 mb-6 ${st.accentLine}`} />

            {/* Recipient Greeting */}
            <div className="space-y-4 text-center py-2">
              <p className="text-sm text-slate-600">
                تقدیم با احترام به{' '}
                <strong className={`text-lg font-bold ms-1 ${st.accentText}`}>
                  {data.recipient_name || 'دوست گرامی'}
                </strong>
              </p>

              {/* Custom Message */}
              <div className="max-w-xl mx-auto px-4 py-4">
                <p className="text-[15px] leading-8 text-slate-800 whitespace-pre-line font-medium">
                  «{data.message || 'این هدیه کوچک با بهترین آرزوها تقدیم شما می‌گردد.'}»
                </p>
              </div>

              {/* Sender Signature */}
              {data.sender_name && (
                <div className="pt-2">
                  <div className={`h-px w-24 mx-auto opacity-60 mb-2.5 ${st.accentLine}`} />
                  <p className="text-xs text-slate-500">
                    از طرف: <strong className="text-sm font-semibold text-slate-800 ms-1">{data.sender_name}</strong>
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Outer Footer Meta Strip */}
          <div className={`mt-4 px-1 flex flex-wrap items-center justify-between gap-2 text-[11px] ${st.footerText}`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="tabular-nums">
                کد کارت: <strong>{data.card_code || 'پیش‌نمایش'}</strong>
              </span>
              {data.show_order_number && (
                <span className="tabular-nums">
                  سفارش مرجع: <strong>{data.order_number}</strong>
                </span>
              )}
            </div>
            <span className="tabular-nums">تاریخ صدور: {jalaliDate}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
