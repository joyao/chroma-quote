-- Add configurable Bambu Studio Flushing Volumes Multiplier (default 1.0; 0.6-0.8 for flush-to-infill/tuned setups)
ALTER TABLE pricing_config ADD COLUMN ams_flush_multiplier REAL NOT NULL DEFAULT 1.0;
