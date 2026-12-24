-- Coupons / Promo Codes (managed privately in Admin Studio, validated server-side in /api/quote)
CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  label_zh TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'percent',
  value REAL NOT NULL DEFAULT 10,
  min_order_twd REAL NOT NULL DEFAULT 0,
  max_discount_twd REAL,
  expires_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO coupons (
  id, code, label, label_zh, mode, value, min_order_twd, max_discount_twd, expires_at, enabled, notes
) VALUES
  ('coupon-welcome10', 'WELCOME10', 'New Customer 10% Off', '首購 9 折優惠', 'percent', 10, 150, 150, NULL, 1, 'Default public welcome promo (capped at NT$150)'),
  ('coupon-friend50', 'FRIEND50', 'Friend Referral NT$50 Off', '好友推薦現折 NT$50', 'fixed', 50, 250, NULL, NULL, 1, 'Fixed NT$50 discount for orders >= NT$250');
