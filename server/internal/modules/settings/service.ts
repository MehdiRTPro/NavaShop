import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { SettingsRepository, StoreSettings } from './repository.ts';

const MAX_SEAL_DATA_URL_LENGTH = 750_000; // ~550 KB raw binary

function isValidSealImageUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return true;
  if (val.startsWith('/api/v1/public/media/') || val.startsWith('/uploads/')) {
    return !val.includes('..') && !/[\r\n"'<>]/.test(val);
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(val)) {
    return val.length <= MAX_SEAL_DATA_URL_LENGTH;
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export class SettingsService {
  private readonly repo: SettingsRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: SettingsRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  getSettings(): StoreSettings {
    const raw = this.repo.getAllRaw();
    return {
      store_name: raw.store_name || 'فروشگاه نواشاپ',
      currency_display: raw.currency_display === 'rial' ? 'rial' : 'toman',
      persian_digits: raw.persian_digits !== 'false',
      timezone: raw.timezone || 'Asia/Tehran',
      allow_guest_comments: raw.allow_guest_comments !== 'false',
      require_comment_approval: raw.require_comment_approval !== 'false',
      low_stock_threshold: Math.max(0, Number(raw.low_stock_threshold || 5)),
      order_hold_minutes: Math.max(5, Number(raw.order_hold_minutes || 60)),
      prices_include_tax: raw.prices_include_tax !== 'false',
      tax_rounding_mode:
        raw.tax_rounding_mode === 'floor' || raw.tax_rounding_mode === 'ceil' ? raw.tax_rounding_mode : 'half_up',
      seo_title: raw.seo_title || raw.store_name || 'فروشگاه نواشاپ',
      seo_description: raw.seo_description || '',
      store_legal_name: raw.store_legal_name || '',
      store_economic_code: raw.store_economic_code || '',
      store_phone: raw.store_phone || '',
      store_address: raw.store_address || '',
      store_stamp_url: raw.store_stamp_url || '',
      store_signature_url: raw.store_signature_url || '',
      proforma_signer_name: raw.proforma_signer_name || '',
    };
  }

  getPublicSettings() {
    const s = this.getSettings();
    return {
      store_name: s.store_name,
      currency_display: s.currency_display,
      persian_digits: s.persian_digits,
      timezone: s.timezone,
      allow_guest_comments: s.allow_guest_comments,
      prices_include_tax: s.prices_include_tax,
      seo_title: s.seo_title,
      seo_description: s.seo_description,
      store_legal_name: s.store_legal_name,
      store_economic_code: s.store_economic_code,
      store_phone: s.store_phone,
      store_address: s.store_address,
      store_stamp_url: s.store_stamp_url,
      store_signature_url: s.store_signature_url,
      proforma_signer_name: s.proforma_signer_name,
    };
  }

  updateSettings(
    input: Partial<StoreSettings>,
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ): StoreSettings {
    const before = this.getSettings();
    const entries: [string, string][] = [];

    if (input.store_name !== undefined) {
      const name = normalizePersianText(input.store_name);
      if (name.length < 2 || name.length > 100) throw Errors.validation('نام فروشگاه باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
      entries.push(['store_name', name]);
    }
    if (input.currency_display !== undefined) {
      if (input.currency_display !== 'toman' && input.currency_display !== 'rial') {
        throw Errors.validation('واحد نمایش پول باید toman یا rial باشد.');
      }
      entries.push(['currency_display', input.currency_display]);
    }
    if (input.persian_digits !== undefined) {
      entries.push(['persian_digits', String(Boolean(input.persian_digits))]);
    }
    if (input.timezone !== undefined) {
      entries.push(['timezone', String(input.timezone || 'Asia/Tehran')]);
    }
    if (input.allow_guest_comments !== undefined) {
      entries.push(['allow_guest_comments', String(Boolean(input.allow_guest_comments))]);
    }
    if (input.require_comment_approval !== undefined) {
      entries.push(['require_comment_approval', String(Boolean(input.require_comment_approval))]);
    }
    if (input.low_stock_threshold !== undefined) {
      const n = Number(input.low_stock_threshold);
      if (!Number.isInteger(n) || n < 0 || n > 10000) throw Errors.validation('آستانه هشدار موجودی باید عدد صحیح نامنفی باشد.');
      entries.push(['low_stock_threshold', String(n)]);
    }
    if (input.order_hold_minutes !== undefined) {
      const n = Number(input.order_hold_minutes);
      if (!Number.isInteger(n) || n < 5 || n > 10080) throw Errors.validation('زمان نگهداری سفارش باید بین ۵ تا ۱۰۰۸۰ دقیقه باشد.');
      entries.push(['order_hold_minutes', String(n)]);
    }
    if (input.prices_include_tax !== undefined) {
      entries.push(['prices_include_tax', String(Boolean(input.prices_include_tax))]);
    }
    if (input.tax_rounding_mode !== undefined) {
      if (!['half_up', 'floor', 'ceil'].includes(input.tax_rounding_mode)) {
        throw Errors.validation('روش گرد کردن مالیات نامعتبر است.');
      }
      entries.push(['tax_rounding_mode', input.tax_rounding_mode]);
    }
    if (input.seo_title !== undefined) {
      entries.push(['seo_title', normalizePersianText(input.seo_title)]);
    }
    if (input.seo_description !== undefined) {
      entries.push(['seo_description', normalizePersianText(input.seo_description)]);
    }
    if (input.store_legal_name !== undefined) {
      entries.push(['store_legal_name', normalizePersianText(input.store_legal_name).slice(0, 150)]);
    }
    if (input.store_economic_code !== undefined) {
      entries.push(['store_economic_code', normalizePersianText(input.store_economic_code).slice(0, 60)]);
    }
    if (input.store_phone !== undefined) {
      entries.push(['store_phone', normalizePersianText(input.store_phone).slice(0, 40)]);
    }
    if (input.store_address !== undefined) {
      entries.push(['store_address', normalizePersianText(input.store_address).slice(0, 300)]);
    }
    if (input.proforma_signer_name !== undefined) {
      entries.push(['proforma_signer_name', normalizePersianText(input.proforma_signer_name).slice(0, 100)]);
    }
    if (input.store_stamp_url !== undefined) {
      const val = String(input.store_stamp_url || '').trim();
      if (!isValidSealImageUrl(val)) {
        throw Errors.validation('فرمت یا حجم تصویر مهر دیجیتال معتبر نیست (PNG، JPEG یا WEBP مجاز است).');
      }
      entries.push(['store_stamp_url', val]);
    }
    if (input.store_signature_url !== undefined) {
      const val = String(input.store_signature_url || '').trim();
      if (!isValidSealImageUrl(val)) {
        throw Errors.validation('فرمت یا حجم تصویر امضای دیجیتال معتبر نیست (PNG، JPEG یا WEBP مجاز است).');
      }
      entries.push(['store_signature_url', val]);
    }

    if (entries.length > 0) {
      this.repo.upsertMany(entries, this.clock.nowIso());
      const after = this.getSettings();
      this.audit.record({
        actorType: 'staff',
        actorId: actor.userId,
        actorEmail: actor.email,
        action: 'settings.updated',
        resourceType: 'settings',
        resourceId: 'store',
        ip: actor.ip,
        requestId: actor.requestId,
        diff: {
          before: { ...before, store_stamp_url: before.store_stamp_url ? '[set]' : '', store_signature_url: before.store_signature_url ? '[set]' : '' },
          after: { ...after, store_stamp_url: after.store_stamp_url ? '[set]' : '', store_signature_url: after.store_signature_url ? '[set]' : '' },
        },
      });
    }

    return this.getSettings();
  }
}
