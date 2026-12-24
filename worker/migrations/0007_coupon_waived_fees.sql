-- Coupons can waive (remove) selected add-ons: extra fee IDs and/or provider control IDs
ALTER TABLE coupons ADD COLUMN waived_fee_ids_json TEXT NOT NULL DEFAULT '[]';

-- Demo: waive-only coupon (free sanding / finishing + free packaging upgrade)
INSERT OR IGNORE INTO coupons (
  id, code, label, label_zh, mode, value, min_order_twd, max_discount_twd, expires_at, enabled, notes, waived_fee_ids_json
) VALUES (
  'coupon-freefinish', 'FREEFINISH', 'Free Sanding & Packaging', '免費打磨＋包裝升級', 'fixed', 0, 0, NULL, NULL, 1,
  'Waives the sanding/finishing service and packaging surcharge when selected',
  '["fee-post-sanding","ctrl-packaging"]'
);
