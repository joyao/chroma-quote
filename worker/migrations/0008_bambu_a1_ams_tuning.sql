-- Calibrate Bambu Lab A1 + AMS lite hardware defaults (only if untouched from initial defaults)
-- - ams_purge_grams_per_swap: 0.45 g baseline (~280-350 mm³ average; dark→light ~0.82 g, light→dark ~0.28 g)
-- - ams_swap_seconds: 75 s average A1 AMS lite filament swap (60-99 s depending on flush volume)
-- - volumetric_flow_mm3_per_sec: 18 mm³/s (A1 PLA max ~21 mm³/s; effective flow ~11.2 mm³/s)
-- - heatup_minutes: 7 min (A1 startup calibration, auto bed leveling, nozzle & bed heating)

UPDATE pricing_config
SET volumetric_flow_mm3_per_sec = 18,
    heatup_minutes = 7,
    ams_purge_grams_per_swap = 0.45,
    ams_swap_seconds = 75,
    updated_at = datetime('now')
WHERE id = 1
  AND ams_purge_grams_per_swap = 0.8
  AND ams_swap_seconds = 45;
