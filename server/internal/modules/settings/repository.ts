import type { AppDatabase } from '../../platform/db.ts';

export interface StoreSettings {
  store_name: string;
  currency_display: 'toman' | 'rial';
  persian_digits: boolean;
  timezone: string;
  allow_guest_comments: boolean;
  require_comment_approval: boolean;
  low_stock_threshold: number;
  order_hold_minutes: number;
  prices_include_tax: boolean;
  tax_rounding_mode: 'half_up' | 'floor' | 'ceil';
  seo_title: string;
  seo_description: string;
  store_legal_name: string;
  store_economic_code: string;
  store_phone: string;
  store_address: string;
  store_stamp_url: string;
  store_signature_url: string;
  proforma_signer_name: string;
}

export class SettingsRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  getAllRaw(): Record<string, string> {
    const rows = this.db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
    const out: Record<string, string> = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  upsertMany(entries: [string, string][], nowIso: string): void {
    this.db.withTx(() => {
      for (const [k, v] of entries) {
        this.db.run(
          `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          k,
          v,
          nowIso,
        );
      }
    });
  }
}
