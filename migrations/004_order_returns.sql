-- 004_order_returns.sql
-- Support item-level product return requests and tracked refunds with optional inventory restocking.

CREATE TABLE IF NOT EXISTS order_returns (
  id TEXT PRIMARY KEY,
  return_number TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('requested', 'approved', 'rejected', 'refunded')),
  reason TEXT NOT NULL,
  resolution TEXT NOT NULL DEFAULT 'refund' CHECK (resolution IN ('refund', 'exchange', 'store_credit')),
  restock_items INTEGER NOT NULL DEFAULT 1 CHECK (restock_items IN (0, 1)),
  refund_amount_rial INTEGER NOT NULL DEFAULT 0 CHECK (refund_amount_rial >= 0),
  refund_method TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (refund_method IN ('bank_transfer', 'card_to_card', 'original_payment', 'store_credit')),
  refund_reference TEXT NOT NULL DEFAULT '',
  staff_note TEXT NOT NULL DEFAULT '',
  requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  processed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  refunded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_returns_order ON order_returns(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_return_items (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES order_returns(id) ON DELETE CASCADE,
  order_item_id TEXT NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  variation_id TEXT,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_price_rial INTEGER NOT NULL CHECK (unit_price_rial >= 0),
  line_refund_rial INTEGER NOT NULL CHECK (line_refund_rial >= 0)
);
CREATE INDEX IF NOT EXISTS idx_order_return_items_return ON order_return_items(return_id);
CREATE INDEX IF NOT EXISTS idx_order_return_items_order_item ON order_return_items(order_item_id);
