-- ChromaQuote Private D1 Schema (SQLite)

CREATE TABLE IF NOT EXISTS filaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_zh TEXT NOT NULL,
  brand TEXT NOT NULL,
  material TEXT NOT NULL,
  finish TEXT NOT NULL,
  color_hex TEXT NOT NULL,
  density_g_per_cm3 REAL NOT NULL DEFAULT 1.24,
  cost_per_kg_twd REAL NOT NULL DEFAULT 700,
  total_grams REAL NOT NULL DEFAULT 1000,
  remaining_grams REAL NOT NULL DEFAULT 1000,
  low_stock_threshold_grams REAL NOT NULL DEFAULT 180,
  active INTEGER NOT NULL DEFAULT 1,
  ams_slot INTEGER,
  tags_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pricing_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  printer_name TEXT NOT NULL,
  build_volume_x REAL NOT NULL DEFAULT 256,
  build_volume_y REAL NOT NULL DEFAULT 256,
  build_volume_z REAL NOT NULL DEFAULT 256,
  avg_wattage_w REAL NOT NULL DEFAULT 135,
  electricity_rate_twd_per_kwh REAL NOT NULL DEFAULT 4.5,
  machine_rate_twd_per_hour REAL NOT NULL DEFAULT 35,
  setup_fee_twd REAL NOT NULL DEFAULT 60,
  waste_factor_percent REAL NOT NULL DEFAULT 6,
  failure_buffer_percent REAL NOT NULL DEFAULT 10,
  profit_margin_percent REAL NOT NULL DEFAULT 25,
  min_order_price_twd REAL NOT NULL DEFAULT 150,
  volumetric_flow_mm3_per_sec REAL NOT NULL DEFAULT 16,
  heatup_minutes REAL NOT NULL DEFAULT 7,
  ams_purge_grams_per_swap REAL NOT NULL DEFAULT 0.8,
  ams_swap_seconds REAL NOT NULL DEFAULT 45,
  ams_prime_tower_grams REAL NOT NULL DEFAULT 12,
  show_detailed_breakdown INTEGER NOT NULL DEFAULT 1,
  currency TEXT NOT NULL DEFAULT 'TWD',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS extra_fees (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_zh TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  description_zh TEXT NOT NULL DEFAULT '',
  trigger TEXT NOT NULL,
  mode TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  public_label TEXT DEFAULT '',
  public_label_zh TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
