-- 005_order_gift_cards.sql
-- Store issued printable gift cards and custom customer gift notes attached to orders.

CREATE TABLE IF NOT EXISTS order_gift_cards (
  id TEXT PRIMARY KEY,
  card_code TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL,
  sender_name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT 'emerald' CHECK (theme IN ('emerald', 'gold', 'navy', 'minimal')),
  amount_rial INTEGER CHECK (amount_rial IS NULL OR amount_rial >= 0),
  show_order_number INTEGER NOT NULL DEFAULT 1 CHECK (show_order_number IN (0, 1)),
  show_amount INTEGER NOT NULL DEFAULT 0 CHECK (show_amount IN (0, 1)),
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_gift_cards_order ON order_gift_cards(order_id, created_at DESC);
