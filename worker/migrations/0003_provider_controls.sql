-- Provider-controlled print parameters & paid add-ons + Bambu Lab A1 profile update

UPDATE pricing_config
SET printer_name = 'Bambu Lab A1 (AMS lite)',
    avg_wattage_w = 95,
    volumetric_flow_mm3_per_sec = 15,
    heatup_minutes = 6,
    updated_at = datetime('now')
WHERE id = 1 AND printer_name = 'Bambu Lab P1S / X1C (AMS)';

CREATE TABLE IF NOT EXISTS provider_controls (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'select',
  name TEXT NOT NULL,
  name_zh TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  description_zh TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  show_price_badge INTEGER NOT NULL DEFAULT 1,
  default_option_id TEXT DEFAULT '',
  options_json TEXT NOT NULL DEFAULT '[]',
  toggle_mode TEXT NOT NULL DEFAULT 'fixed',
  toggle_amount REAL NOT NULL DEFAULT 0,
  toggle_time_multiplier REAL NOT NULL DEFAULT 1.0,
  sort_order INTEGER NOT NULL DEFAULT 10,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO provider_controls (
  id, type, name, name_zh, description, description_zh,
  enabled, show_price_badge, default_option_id, options_json,
  toggle_mode, toggle_amount, toggle_time_multiplier, sort_order
) VALUES
  (
    'ctrl-nozzle',
    'select',
    'Nozzle Size',
    '噴嘴規格（A1 快拆噴嘴）',
    '0.2mm nozzle delivers ultra-fine miniatures & text detail',
    '0.2mm 噴嘴適合微縮模型與精細字體，工時與換嘴費較高',
    1,
    1,
    'nozzle-04',
    '[{"id":"nozzle-04","label":"0.4 mm Standard","labelZh":"0.4 mm 標準噴嘴","mode":"fixed","amount":0,"timeMultiplier":1.0},{"id":"nozzle-02","label":"0.2 mm Ultra Fine","labelZh":"0.2 mm 超精細噴嘴","mode":"fixed","amount":120,"timeMultiplier":1.75},{"id":"nozzle-06","label":"0.6 mm High Strength","labelZh":"0.6 mm 高強度快印","mode":"fixed","amount":30,"timeMultiplier":0.78}]',
    'fixed',
    0,
    1.0,
    1
  ),
  (
    'ctrl-build-plate',
    'select',
    'Build Plate Texture',
    '底板紋理效果',
    'Surface finish on the bottom face of your printed part',
    '影響模型接觸底板那一面的表面質感',
    1,
    1,
    'plate-textured',
    '[{"id":"plate-textured","label":"Textured PEI (Standard)","labelZh":"紋理 PEI（標準霧面顆粒）","mode":"fixed","amount":0,"timeMultiplier":1.0},{"id":"plate-smooth","label":"Smooth PEI (Flat Gloss)","labelZh":"光滑 PEI（平整鏡面底）","mode":"fixed","amount":40,"timeMultiplier":1.0},{"id":"plate-effect","label":"3D Effect Plate (Carbon / Starry)","labelZh":"3D 特效板（碳纖紋 / 星空紋）","mode":"fixed","amount":70,"timeMultiplier":1.0}]',
    'fixed',
    0,
    1.0,
    2
  ),
  (
    'ctrl-packaging',
    'select',
    'Packaging & Protection',
    '出貨包裝方式',
    'Choose extra box protection for fragile or multi-part orders',
    '精密或易碎模型建議選擇防撞紙盒加強保護',
    1,
    1,
    'pack-bubble',
    '[{"id":"pack-bubble","label":"Standard Bubble Wrap","labelZh":"標準氣泡袋包裝","mode":"fixed","amount":0},{"id":"pack-box","label":"Reinforced Box + Foam","labelZh":"防撞硬紙盒 + 緩衝泡棉","mode":"fixed","amount":60}]',
    'fixed',
    0,
    1.0,
    3
  ),
  (
    'ctrl-ironing',
    'toggle',
    'Top Surface Ironing',
    '頂面熨燙平滑處理（Ironing）',
    'Extra smoothing pass on top flat surfaces for a cleaner look',
    '對模型頂部平面進行額外熨燙平滑，減少層紋感',
    1,
    1,
    '',
    '[]',
    'fixed',
    45,
    1.12,
    4
  );
