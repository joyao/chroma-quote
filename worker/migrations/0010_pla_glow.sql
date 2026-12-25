-- Seed Bambu Lab PLA Glow spools (external spool only, >= 0.4 mm hardened steel nozzle)
INSERT OR IGNORE INTO filaments (
  id, name, name_zh, brand, material, finish, color_hex,
  density_g_per_cm3, cost_per_kg_twd, total_grams, remaining_grams,
  low_stock_threshold_grams, active, ams_slot, tags_json, notes
) VALUES
  (
    'bambu-pla-glow-green',
    'PLA Glow Green',
    '夜光綠 PLA Glow',
    'Bambu Lab',
    'PLA Glow',
    'Glow',
    '#A1FFAC',
    1.29,
    980,
    1000,
    680,
    180,
    1,
    NULL,
    '["Glow","No AMS","≥0.4mm Hardened"]',
    'Abrasive glow-in-the-dark phosphor; external spool only, >=0.4mm hardened steel nozzle'
  ),
  (
    'bambu-pla-glow-blue',
    'PLA Glow Blue',
    '夜光冰藍 PLA Glow',
    'Bambu Lab',
    'PLA Glow',
    'Glow',
    '#7AC0E9',
    1.29,
    980,
    1000,
    540,
    180,
    1,
    NULL,
    '["Glow","No AMS","≥0.4mm Hardened"]',
    'Abrasive glow-in-the-dark phosphor; external spool only, >=0.4mm hardened steel nozzle'
  );
