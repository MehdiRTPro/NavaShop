CREATE TABLE IF NOT EXISTS store_funnel_events (
  id TEXT PRIMARY KEY,
  session_key TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  stage TEXT NOT NULL CHECK(stage IN ('product_view', 'add_to_cart', 'checkout_started', 'payment_completed')),
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_funnel_events_stage_created
  ON store_funnel_events (stage, created_at);

CREATE INDEX IF NOT EXISTS idx_funnel_events_created
  ON store_funnel_events (created_at);
