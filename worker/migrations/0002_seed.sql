-- Initial seed data for ChromaQuote private D1 database

INSERT OR IGNORE INTO pricing_config (
  id, printer_name, build_volume_x, build_volume_y, build_volume_z,
  avg_wattage_w, electricity_rate_twd_per_kwh, machine_rate_twd_per_hour,
  setup_fee_twd, waste_factor_percent, failure_buffer_percent,
  profit_margin_percent, min_order_price_twd, volumetric_flow_mm3_per_sec,
  heatup_minutes, ams_purge_grams_per_swap, ams_swap_seconds,
  ams_prime_tower_grams, show_detailed_breakdown, currency
) VALUES (
  1, 'Bambu Lab P1S / X1C (AMS)', 256, 256, 256,
  135, 4.5, 35,
  60, 6, 10,
  25, 150, 16,
  7, 0.8, 45,
  12, 1, 'TWD'
);

INSERT OR IGNORE INTO filaments (
  id, name, name_zh, brand, material, finish, color_hex,
  density_g_per_cm3, cost_per_kg_twd, total_grams, remaining_grams,
  low_stock_threshold_grams, active, ams_slot, tags_json, notes
) VALUES
  ('bambu-pla-matte-charcoal', 'Matte Charcoal', '霧面炭黑', 'Bambu Lab', 'PLA', 'Matte', '#252629', 1.24, 680, 1000, 840, 180, 1, 1, '["AMS Slot 1","Popular"]', 'Main prototype matte black spool'),
  ('bambu-pla-matte-ivory', 'Matte Ivory White', '霧面象牙白', 'Bambu Lab', 'PLA', 'Matte', '#EFECE6', 1.24, 680, 1000, 720, 180, 1, 2, '["AMS Slot 2","Clean"]', ''),
  ('bambu-pla-matte-terracotta', 'Matte Terracotta', '霧面赤陶橘', 'Bambu Lab', 'PLA', 'Matte', '#C75B39', 1.24, 700, 1000, 610, 180, 1, 3, '["AMS Slot 3","Studio"]', ''),
  ('bambu-pla-matte-sage', 'Matte Matcha Sage', '霧面抹茶灰綠', 'Bambu Lab', 'PLA', 'Matte', '#7A917E', 1.24, 700, 1000, 490, 180, 1, 4, '["AMS Slot 4"]', ''),
  ('bambu-pla-silk-champagne', 'Silk Champagne Gold', '絲綢香檳金', 'Bambu Lab', 'PLA', 'Silk', '#D1B37A', 1.25, 890, 1000, 540, 180, 1, NULL, '["Metallic Sheen"]', ''),
  ('esun-pla-silk-cobalt', 'Silk Cobalt Blue', '絲綢鈷藍', 'eSUN', 'PLA', 'Silk', '#2B5EA7', 1.25, 760, 1000, 145, 180, 1, NULL, '["Low Stock"]', ''),
  ('bambu-petg-hf-slate', 'PETG-HF Slate Grey', '高速 PETG 岩灰', 'Bambu Lab', 'PETG', 'Glossy', '#59636E', 1.27, 720, 1000, 910, 180, 1, NULL, '["Heat Resistant","Functional"]', ''),
  ('bambu-petg-translucent-ice', 'PETG Translucent Ice', '半透明冰藍 PETG', 'Bambu Lab', 'PETG', 'Translucent', '#93C5DF', 1.27, 820, 1000, 670, 180, 1, NULL, '["Light Diffusing"]', ''),
  ('polymaker-abs-signal-red', 'ABS Signal Red', '高強度訊號紅 ABS', 'Polymaker', 'ABS', 'Glossy', '#B8332A', 1.04, 780, 1000, 760, 180, 1, NULL, '["High Temp","Mechanical"]', ''),
  ('esun-tpu-95a-obsidian', 'TPU 95A Flexible Black', '彈性黑 TPU 95A', 'eSUN', 'TPU', 'Matte', '#34373D', 1.21, 920, 1000, 410, 150, 1, NULL, '["Flexible","No AMS"]', ''),
  ('bambu-pla-sparkle-crimson', 'Sparkle Obsidian', '星空閃粉黑', 'Bambu Lab', 'PLA', 'Sparkle', '#333642', 1.24, 880, 1000, 0, 180, 1, NULL, '["Restocking"]', '');

INSERT OR IGNORE INTO extra_fees (
  id, name, name_zh, description, description_zh,
  trigger, mode, amount, enabled, public_label, public_label_zh
) VALUES
  ('fee-support-removal', 'Support Removal & Cleanup', '支撐拆除與表面整理', 'Manual removal of print supports and touch-up', '手動拆除支撐結構並清理殘留痕跡', 'supports', 'fixed', 45, 1, '', ''),
  ('fee-ams-calibration', 'AMS Multicolor Handling', 'AMS 多色換料監控費', 'Extra calibration & flush chute monitoring for multi-color prints', '多色切換調校與廢料槽監控處理費', 'multicolor', 'fixed', 50, 1, '', ''),
  ('fee-large-print-risk', 'Long-Run Print Supervision', '長時程大件列印加給', 'Applied automatically to prints over 8 hours or 250g', '超過 8 小時或 250g 的大型模型自動加計', 'large_print', 'percent', 8, 1, '', ''),
  ('fee-rush-priority', 'Priority Queue (24h Rush)', '急件優先排程（24h）', 'Jump to the front of the print queue', '優先插單排程列印，縮短等待時間', 'selectable', 'percent', 20, 1, '', ''),
  ('fee-post-sanding', 'Fine Sanding & Finishing', '細部打磨後處理', 'Hand-sanded seam and overhang smoothing', '接縫線與懸垂面手工細磨修整', 'selectable', 'fixed', 120, 1, '', '');
