import type {
  AdminCoupon,
  AdminExtraFee,
  AdminFilament,
  AdminPrintedItem,
  AdminProviderControl,
  AppliedCoupon,
  AppliedExtraFee,
  InfillPattern,
  PerColorUsage,
  PricingConfig,
  PublicCatalogResponse,
  PublicFilament,
  PublicPrintedItem,
  PublicProviderControl,
  QuoteRequest,
  QuoteResponse,
  StockStatus,
  SupportLevel,
  WaivedFee,
} from './types';

export interface InfillPatternSpec {
  id: InfillPattern;
  label: string;
  labelZh: string;
  /** Relative plastic mass of the sparse infill region (1.0 = Grid/Gyroid baseline) */
  volumeFactor: number;
  /** Relative print duration of the sparse infill region (1.0 = Grid baseline) */
  timeFactor: number;
}

/**
 * Bambu Studio sparse infill patterns calibrated for Bambu Lab A1:
 *  - Gyroid: isotropic & non-crossing (A1 favorite), curved paths take ~12% longer than straight Grid
 *  - Cross Hatch: Bambu's fast non-crossing default, quieter & ~4% slower than Grid
 *  - Adaptive Cubic: sparse deep interior saves ~16% infill plastic & prints ~6% faster
 *  - Honeycomb / 3D Honeycomb: high compression strength, dense short corners (+8% plastic, +24% time)
 *  - Rectilinear: fast single-direction lines (-3% plastic, -5% time), best for high infill %
 *  - Lightning: internal tree support only under top surfaces (~65% less infill plastic, display-only)
 */
export const INFILL_PATTERN_SPECS: Record<InfillPattern, InfillPatternSpec> = {
  gyroid: {
    id: 'gyroid',
    label: 'Gyroid (Recommended · Non-crossing)',
    labelZh: '螺旋體 Gyroid（A1 推薦・不刮噴嘴）',
    volumeFactor: 1.0,
    timeFactor: 1.12,
  },
  crosshatch: {
    id: 'crosshatch',
    label: 'Cross Hatch (Fast & Quiet)',
    labelZh: '交叉影線 Cross Hatch（靜音高效）',
    volumeFactor: 0.98,
    timeFactor: 1.04,
  },
  grid: {
    id: 'grid',
    label: 'Grid (Standard)',
    labelZh: '網格 Grid（標準預設）',
    volumeFactor: 1.0,
    timeFactor: 1.0,
  },
  cubic: {
    id: 'cubic',
    label: 'Adaptive Cubic (Light & Strong)',
    labelZh: '自適應立方體 Cubic（省料高強度）',
    volumeFactor: 0.84,
    timeFactor: 0.94,
  },
  honeycomb: {
    id: 'honeycomb',
    label: '3D Honeycomb (High Strength · Slower)',
    labelZh: '3D 蜂巢 Honeycomb（高抗壓・較慢）',
    volumeFactor: 1.08,
    timeFactor: 1.24,
  },
  rectilinear: {
    id: 'rectilinear',
    label: 'Aligned Rectilinear (Fast / High Infill)',
    labelZh: '直線 Rectilinear（高速・高填充適用）',
    volumeFactor: 0.97,
    timeFactor: 0.95,
  },
  lightning: {
    id: 'lightning',
    label: 'Lightning (Display Only · Minimal Plastic)',
    labelZh: '閃電 Lightning（純擺設・極致省料）',
    volumeFactor: 0.35,
    timeFactor: 0.82,
  },
};

export const INFILL_PATTERN_LIST: InfillPatternSpec[] = [
  INFILL_PATTERN_SPECS.gyroid,
  INFILL_PATTERN_SPECS.crosshatch,
  INFILL_PATTERN_SPECS.grid,
  INFILL_PATTERN_SPECS.cubic,
  INFILL_PATTERN_SPECS.honeycomb,
  INFILL_PATTERN_SPECS.rectilinear,
  INFILL_PATTERN_SPECS.lightning,
];

function resolveInfillPattern(raw?: string): InfillPatternSpec {
  if (raw && raw in INFILL_PATTERN_SPECS) {
    return INFILL_PATTERN_SPECS[raw as InfillPattern];
  }
  return INFILL_PATTERN_SPECS.gyroid;
}

export function deriveStockStatus(filament: {
  remainingGrams: number;
  lowStockThresholdGrams: number;
  active: boolean;
}): StockStatus {
  if (!filament.active || filament.remainingGrams <= 0) return 'out_of_stock';
  if (filament.remainingGrams <= filament.lowStockThresholdGrams) return 'low_stock';
  return 'in_stock';
}

export function toPublicFilament(f: AdminFilament): PublicFilament {
  return {
    id: f.id,
    name: f.name,
    nameZh: f.nameZh,
    brand: f.brand,
    material: f.material,
    finish: f.finish,
    colorHex: f.colorHex,
    densityGPerCm3: f.densityGPerCm3,
    stockStatus: deriveStockStatus(f),
    active: f.active,
    amsSlot: f.amsSlot ?? null,
    tags: f.tags ?? [],
  };
}

export function toPublicPrintedItem(item: AdminPrintedItem): PublicPrintedItem {
  return {
    id: item.id,
    name: item.name,
    nameZh: item.nameZh,
    description: item.description,
    descriptionZh: item.descriptionZh,
    category: item.category,
    material: item.material,
    colorHexes: item.colorHexes || [],
    dimensionsText: item.dimensionsText,
    priceTwd: item.priceTwd,
    quantity: item.quantity,
    imageUrl: item.imageUrl || undefined,
    active: item.active,
  };
}

export function toPublicProviderControl(
  c: AdminProviderControl
): PublicProviderControl {
  return {
    id: c.id,
    type: c.type,
    name: c.name,
    nameZh: c.nameZh,
    description: c.description,
    descriptionZh: c.descriptionZh,
    showPriceBadge: c.showPriceBadge,
    defaultOptionId: c.defaultOptionId,
    options: (c.options || []).map((opt) => ({
      id: opt.id,
      label: opt.label,
      labelZh: opt.labelZh,
      ...(c.showPriceBadge ? { mode: opt.mode, amount: opt.amount } : {}),
    })),
    ...(c.type === 'toggle' && c.showPriceBadge
      ? { toggleMode: c.toggleMode || 'fixed', toggleAmount: c.toggleAmount || 0 }
      : {}),
  };
}

export function buildPublicCatalog(
  filaments: AdminFilament[],
  pricing: PricingConfig,
  extraFees: AdminExtraFee[],
  providerControls: AdminProviderControl[] = [],
  printedItems: AdminPrintedItem[] = []
): PublicCatalogResponse {
  return {
    printer: {
      name: pricing.printerName,
      xMm: pricing.buildVolumeX,
      yMm: pricing.buildVolumeY,
      zMm: pricing.buildVolumeZ,
    },
    filaments: filaments.filter((f) => f.active).map(toPublicFilament),
    selectableFees: extraFees
      .filter((fee) => fee.enabled && fee.trigger === 'selectable')
      .map((fee) => ({
        id: fee.id,
        name: fee.publicLabel || fee.name,
        nameZh: fee.publicLabelZh || fee.nameZh,
        description: fee.description,
        descriptionZh: fee.descriptionZh,
        trigger: 'selectable' as const,
        mode: fee.mode,
        amount: fee.amount,
      })),
    providerControls: [...providerControls]
      .filter((c) => c.enabled)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(toPublicProviderControl),
    printedItems: printedItems
      .filter((item) => item.active)
      .map(toPublicPrintedItem),
    showDetailedBreakdown: pricing.showDetailedBreakdown,
    currency: pricing.currency,
  };
}

function roundMoney(value: number): number {
  return Math.round(value);
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function hexToRgb01(hex: string): [number, number, number] {
  const cleaned = (hex || '').replace('#', '');
  const n = parseInt(/^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned : '888888', 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb01(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Official Bambu Studio / Bambu Lab A1 (0.4 mm nozzle) plate-packing and prime-tower constants.
 * Sources: Bambu Studio `Bambu Lab A1 0.4 nozzle.json` and `0.20mm Standard @BBL` process profile.
 */
export const BAMBU_A1_LIMITS = {
  /** Safe edge margin on left/right/back of the 256×256 bed (mm) */
  bedEdgeMarginMm: 5,
  /** Front keep-out strip on Bambu Lab A1 for the startup prime/flow-calibration line (mm) */
  bedFrontMarginMm: 8,
  /** Default Auto-Arrange object spacing in By Layer mode (Bambu default ≈ 3.81–4 mm) */
  byLayerSpacingMm: 4,
  /** Extra XY spacing when supports/brim are enabled */
  supportExtraSpacingMm: 4,
  /** Bambu A1 `extruder_clearance_max_radius` for By Object sequential printing (mm) */
  byObjectClearanceRadiusMm: 73,
  /** Bambu A1 `extruder_clearance_height_to_rod` — X-axis gantry rail clearance (mm) */
  byObjectHeightToRodMm: 25,
  /** Bambu Studio default `prime_tower_width` (mm) */
  primeTowerWidthMm: 35,
  /** Bambu Studio default `prime_tower_brim_width` (mm) on each side */
  primeTowerBrimMm: 3,
  /** Bambu Studio default `prime_volume` extruded on the prime tower per tool change (mm³) */
  primeVolumeMm3PerSwap: 45,
} as const;

/**
 * Official Bambu Lab A1 (0.4 mm nozzle) kinematics & process speeds sourced directly from
 * `bambulab/BambuStudio`:
 *  - `resources/profiles/BBL/machine/Bambu Lab A1 0.4 nozzle.json`
 *  - `resources/profiles/BBL/process/0.20mm Standard @BBL A1.json`
 *  - `resources/profiles/BBL/filament/Bambu PLA Basic @BBL A1.json`
 *  - `src/libslic3r/GCode/GCodeProcessor.cpp` & `GCode.cpp`
 */
export const BAMBU_A1_KINEMATICS = {
  /** `machine_unload_filament_time` (s) */
  unloadFilamentSeconds: 29,
  /** `machine_load_filament_time` (s) — A1 overrides default 29 s to 25 s */
  loadFilamentSeconds: 25,
  /** Cut, park, M400 S3 dwell, and nozzle wipe moves per AMS swap (s) */
  cutWipeSeconds: 7,
  /** `machine_prepare_compensation_time` (260 s) + homing/heating/purge-line */
  prepareCompensationSeconds: 260,
  /** `slow_down_layer_time` (s) for Bambu PLA Basic @BBL A1 */
  slowDownLayerTimeSeconds: 6,
  /** Official A1 0.20 mm Standard speeds (mm/s) */
  outerWallSpeedMmS: 200,
  innerWallSpeedMmS: 300,
  sparseInfillSpeedMmS: 270,
  internalSolidSpeedMmS: 250,
  topSurfaceSpeedMmS: 200,
  initialLayerSpeedMmS: 70,
  overhangAvgSpeedMmS: 36,
  supportSpeedMmS: 150,
  supportInterfaceSpeedMmS: 80,
  primeTowerMaxSpeedMmS: 90,
  /** Official A1 accelerations (mm/s²) */
  defaultAccelMmS2: 6000,
  outerWallAccelMmS2: 5000,
  topSurfaceAccelMmS2: 2000,
  initialLayerAccelMmS2: 500,
  /** Official A1 XY junction jerk (mm/s) */
  jerkXyMmS: 9,
  /** 1.75 mm filament cross-section area (mm²) */
  filamentAreaMm2: Math.PI * 0.875 * 0.875,
  /** Slow pulse feedrate in Bambu A1 `change_filament_gcode` (`F50` = 0.833 mm/s × 2.405 mm²) */
  flushSlowPulseMm3PerSec: (50 / 60) * Math.PI * 0.875 * 0.875,
} as const;

/**
 * Closed-form equivalent of Bambu Studio's `GCodeProcessor::TimeBlock::calculate_trapezoid()`.
 * Returns the true average velocity (mm/s) over a segment of length `runLenMm` starting and
 * ending at corner junction speed `vJunction` under acceleration `accelMmS2`.
 */
export function trapezoidalEffectiveSpeed(
  nominalSpeedMmS: number,
  accelMmS2: number,
  vJunctionMmS: number,
  runLenMm: number
): number {
  const v = Math.max(5, nominalSpeedMmS);
  const vj = Math.min(v * 0.95, Math.max(5, vJunctionMmS));
  const a = Math.max(200, accelMmS2);
  const L = Math.max(0.5, runLenMm);
  const dRamp = (v * v - vj * vj) / a;
  if (L >= dRamp) {
    const tRamp = (2 * (v - vj)) / a;
    const tCruise = (L - dRamp) / v;
    return L / (tRamp + tCruise);
  }
  // Triangle velocity profile: segment too short to reach nominal speed
  const vPeak = Math.sqrt(vj * vj + a * L);
  const t = (2 * (vPeak - vj)) / a;
  return L / Math.max(1e-5, t);
}

/**
 * Bambu Studio A1 pulsatile flushing volumetric rate (mm³/s).
 * In `Bambu Lab A1 0.4 nozzle.json` `change_filament_gcode` & `GCode.cpp` L996:
 * 90% of flush volume extrudes at `filament_max_volumetric_speed` and 10% pulses at `F50` (~2.0 mm³/s).
 */
export function computeBambuA1FlushRateMm3PerSec(maxVolumetricFlowMm3PerSec: number): number {
  const qFast = Math.max(4, maxVolumetricFlowMm3PerSec || 18);
  const qSlow = BAMBU_A1_KINEMATICS.flushSlowPulseMm3PerSec;
  return 1 / (0.9 / qFast + 0.1 / qSlow);
}

export interface BambuA1ProfileEstimate {
  /** Total plastic volume including shells, top/bottom solid layers, sparse infill & supports (cm³) */
  plasticCm3: number;
  /** Uncooled kinematic extrusion + travel/retraction time for 1 copy (seconds) */
  rawExtrusionSeconds: number;
  /** Layer count for Z height / layerHeight */
  totalLayers: number;
  /** Effective average volumetric flow of this geometry (mm³/s) */
  avgVolumetricFlowMm3PerSec: number;
}

/**
 * Bambu Studio–faithful multi-feature kinematic estimator for Bambu Lab A1 (0.4 mm nozzle).
 * Decomposes any 3D mesh into Initial Layer, Outer Wall (with overhang slowdown), Inner Walls,
 * Top/Bottom Solid Shells (5 top + 3 bottom + sloped internal skin), Sparse Infill (pattern-aware),
 * Supports (+ slow support interface), and per-layer travel/retraction overhead, applying
 * trapezoidal acceleration lookahead (`6000 mm/s²` default, `5000 mm/s²` outer wall, `9 mm/s` jerk).
 */
export function estimateBambuA1Profile(params: {
  volumeCm3: number;
  surfaceAreaCm2: number;
  heightMm: number;
  layerHeightMm: number;
  infillPercent: number;
  infillPattern: InfillPatternSpec;
  wallLoops: number;
  supports: SupportLevel;
  maxVolumetricFlowMm3PerSec: number;
}): BambuA1ProfileEstimate {
  const volCm3 = Math.max(0.05, params.volumeCm3);
  const areaCm2 = Math.max(0.5, params.surfaceAreaCm2);
  const h = Math.max(0.08, Math.min(0.36, params.layerHeightMm || 0.2));
  const safeZ = Math.max(h, params.heightMm > 0 ? params.heightMm : Math.cbrt(volCm3 * 1000));
  const totalLayers = Math.max(1, Math.ceil(safeZ / h));
  const maxVolFlow = Math.max(4, params.maxVolumetricFlowMm3PerSec || 18);
  const wallLoops = Math.max(1, Math.min(8, Math.round(params.wallLoops || 2)));
  const infillPct = Math.max(0, Math.min(100, params.infillPercent ?? 15));
  const pattern = params.infillPattern;

  const avgCrossSecMm2 = (volCm3 * 1000) / safeZ;
  const horizAreaCm2 = Math.max(
    areaCm2 * 0.16,
    Math.min(areaCm2 * 0.65, (avgCrossSecMm2 * 2.2) / 100)
  );
  const vertAreaCm2 = Math.max(areaCm2 * 0.35, areaCm2 - horizAreaCm2);

  // Dimensionless shape complexity ψ = A / (6·V^(2/3)): ~1.0 for cube, ~2.3+ for Benchy / figurines
  const psi = Math.max(0.8, Math.min(6.0, areaCm2 / Math.max(0.5, 6 * Math.pow(volCm3, 2 / 3))));
  const avgPerimMm = (vertAreaCm2 * 100) / safeZ;
  const sqPerimMm = 4 * Math.sqrt(Math.max(4, avgCrossSecMm2));
  const outlineComplexity = Math.max(0.9, Math.min(5.5, avgPerimMm / Math.max(4, sqPerimMm)));

  // Characteristic straight-run segment length between direction changes (mm)
  const runLenMm = Math.max(
    1.8,
    Math.min(55, Math.sqrt(Math.max(4, avgCrossSecMm2)) / (outlineComplexity * 1.55))
  );

  // Shell plastic decomposition matching Bambu 0.20mm Standard @BBL A1:
  // Outer wall (0.42 mm) + Inner walls (0.45 mm) + 5 top (min 1.0 mm) & 3 bottom (min 0.6 mm) shells
  const outerWallCm3Raw = vertAreaCm2 * (0.42 / 10);
  const innerWallCm3Raw = vertAreaCm2 * ((Math.max(0, wallLoops - 1) * 0.45) / 10) * 0.92;
  const topThickMm = Math.max(1.0, 5 * h);
  const botThickMm = Math.max(0.6, 3 * h);
  const slopeSkinBonus = 1 + Math.min(0.45, Math.max(0, psi - 1.0) * 0.28);
  const horizShellCm3Raw =
    (horizAreaCm2 / 2) * ((topThickMm + botThickMm) / 10) * 0.95 * slopeSkinBonus;

  const rawShellTotal = outerWallCm3Raw + innerWallCm3Raw + horizShellCm3Raw;
  const shellCap = Math.min(volCm3, rawShellTotal);
  const shellScale = rawShellTotal > 0 ? shellCap / rawShellTotal : 0;

  const outerWallCm3 = outerWallCm3Raw * shellScale;
  const innerWallCm3 = innerWallCm3Raw * shellScale;
  const horizShellCm3 = horizShellCm3Raw * shellScale;

  const horizLayers = Math.max(2, Math.round((topThickMm + botThickMm) / h));
  const initLayerFrac = Math.min(0.4, 1 / horizLayers);
  const topSurfFrac = Math.min(0.4, 1 / horizLayers);
  const solidInfillFrac = Math.max(0, 1 - initLayerFrac - topSurfFrac);

  const initLayerCm3 = horizShellCm3 * initLayerFrac + (outerWallCm3 + innerWallCm3) / totalLayers;
  const topSurfCm3 = horizShellCm3 * topSurfFrac;
  const solidInfillCm3 = horizShellCm3 * solidInfillFrac;
  const bodyOuterCm3 = Math.max(0, outerWallCm3 * (1 - 1 / totalLayers));
  const bodyInnerCm3 = Math.max(0, innerWallCm3 * (1 - 1 / totalLayers));

  const interiorCm3 = Math.max(0, volCm3 - shellCap);
  const isSolidInfill = infillPct >= 99;
  const effInfillFrac = isSolidInfill
    ? 1.0
    : Math.min(1.0, (infillPct / 100) * pattern.volumeFactor);
  const sparseInfillCm3 = interiorCm3 * effInfillFrac;
  const basePlasticCm3 = Math.max(0.05, shellCap + sparseInfillCm3);
  const supMul = params.supports === 'heavy' ? 1.24 : params.supports === 'light' ? 1.1 : 1.0;
  const supportCm3 = basePlasticCm3 * (supMul - 1);
  const totalPlasticCm3 = basePlasticCm3 + supportCm3;

  const featureSec = (
    cm3: number,
    lineWidthMm: number,
    nomSpeedMmS: number,
    accelMmS2: number,
    vJuncMmS: number,
    segLenMm: number
  ) => {
    if (cm3 <= 0) return 0;
    const crossSec = lineWidthMm * h;
    const pathLenMm = (cm3 * 1000) / crossSec;
    const flowCappedSpeed = Math.min(nomSpeedMmS, maxVolFlow / crossSec);
    const vEff = trapezoidalEffectiveSpeed(flowCappedSpeed, accelMmS2, vJuncMmS, segLenMm);
    return pathLenMm / vEff;
  };

  const K = BAMBU_A1_KINEMATICS;
  const overhangFrac = Math.max(0.03, Math.min(0.28, (psi - 1.1) * 0.16));
  const outerWallSec =
    featureSec(
      bodyOuterCm3 * (1 - overhangFrac),
      0.42,
      K.outerWallSpeedMmS,
      K.outerWallAccelMmS2,
      K.jerkXyMmS,
      runLenMm
    ) +
    featureSec(
      bodyOuterCm3 * overhangFrac,
      0.42,
      K.overhangAvgSpeedMmS,
      3000,
      7,
      runLenMm * 0.6
    );
  const innerWallSec = featureSec(
    bodyInnerCm3,
    0.45,
    K.innerWallSpeedMmS,
    K.defaultAccelMmS2,
    K.jerkXyMmS + 1,
    runLenMm * 1.05
  );
  const initLayerSec = featureSec(
    initLayerCm3,
    0.5,
    K.initialLayerSpeedMmS,
    K.initialLayerAccelMmS2,
    7,
    runLenMm * 0.8
  );
  const topSurfSec = featureSec(
    topSurfCm3,
    0.42,
    K.topSurfaceSpeedMmS,
    K.topSurfaceAccelMmS2,
    K.jerkXyMmS,
    runLenMm * 0.9
  );
  const solidInfillSec = featureSec(
    solidInfillCm3,
    0.42,
    K.internalSolidSpeedMmS,
    K.defaultAccelMmS2,
    K.jerkXyMmS + 1,
    runLenMm
  );

  // Bambu Studio automatically converts >= 99% sparse infill into continuous rectilinear solid infill;
  // above 50% infill, long passes also lengthen average straight segments smoothly.
  let sparseInfillSec = 0;
  if (sparseInfillCm3 > 0) {
    if (isSolidInfill) {
      // 100% rectilinear still reverses 180° at walls with overlap & corner decel (~12–13 mm³/s avg on A1)
      sparseInfillSec =
        featureSec(
          sparseInfillCm3,
          0.42,
          K.internalSolidSpeedMmS,
          K.defaultAccelMmS2,
          K.jerkXyMmS,
          Math.min(runLenMm, 12)
        ) * 1.12;
    } else {
      const highInfillBlend = Math.max(0, Math.min(1, (infillPct - 50) / 50));
      const basePatternRunLen = Math.min(
        runLenMm * 1.15,
        7.5 / Math.pow(Math.max(0.7, pattern.timeFactor), 1.4)
      );
      const infillRunLen =
        basePatternRunLen +
        (Math.min(runLenMm, 12) - basePatternRunLen) * highInfillBlend * 0.65;
      const effPatternTimeFactor = 1 + (pattern.timeFactor - 1) * (1 - highInfillBlend * 0.55);
      sparseInfillSec =
        featureSec(
          sparseInfillCm3,
          0.45,
          K.sparseInfillSpeedMmS,
          K.defaultAccelMmS2,
          K.jerkXyMmS,
          infillRunLen
        ) * effPatternTimeFactor;
    }
  }

  const supportSec =
    featureSec(
      supportCm3 * 0.8,
      0.42,
      K.supportSpeedMmS,
      K.defaultAccelMmS2,
      K.jerkXyMmS,
      Math.min(runLenMm, 7)
    ) +
    featureSec(
      supportCm3 * 0.2,
      0.42,
      K.supportInterfaceSpeedMmS,
      3000,
      7,
      Math.min(runLenMm, 4.5)
    );

  // Per-layer non-extrusion moves: travels (700 mm/s, short-move accel 250 mm/s²),
  // retractions (0.8 mm @ 30 mm/s), Z-hop, and seam/gap transitions
  const retractsPerLayer =
    2.4 +
    outlineComplexity * 2.1 +
    (sparseInfillCm3 > 0 ? 1.8 : 0) +
    (supportCm3 > 0 ? 3.0 : 0);
  const travelAndRetractSec = totalLayers * (0.26 + retractsPerLayer * 0.36);

  const rawExtrusionSeconds = Math.max(
    1,
    outerWallSec +
      innerWallSec +
      initLayerSec +
      topSurfSec +
      solidInfillSec +
      sparseInfillSec +
      supportSec +
      travelAndRetractSec
  );

  return {
    plasticCm3: totalPlasticCm3,
    rawExtrusionSeconds,
    totalLayers,
    avgVolumetricFlowMm3PerSec: (totalPlasticCm3 * 1000) / rawExtrusionSeconds,
  };
}

/**
 * Applies Bambu PLA `slow_down_layer_time` (6 s/layer) cooling floor at the plate level.
 * Smoothly lifts narrow/tapered layers without over-penalizing chunky parts, and disappears
 * naturally when multiple copies share a plate and fill each layer beyond 6 s.
 */
function applyBambuCoolingFloorSeconds(
  plateRawExtrusionSeconds: number,
  totalLayers: number
): number {
  if (totalLayers <= 0) return plateRawExtrusionSeconds;
  const minLayerSec = BAMBU_A1_KINEMATICS.slowDownLayerTimeSeconds;
  const avgLayerSec = plateRawExtrusionSeconds / totalLayers;
  if (avgLayerSec >= 14) return plateRawExtrusionSeconds;
  const cooledLayerSec = Math.max(
    minLayerSec,
    avgLayerSec + minLayerSec * Math.exp(-avgLayerSec / 4.2) * 0.6
  );
  return cooledLayerSec * totalLayers;
}

/**
 * Relative flush multiplier for one AMS swap FROM → TO (1.0 ≈ an "average" swap ≈ 280–350 mm³).
 * Mirrors Bambu Studio's flushing-volume matrix:
 *  - dark → light (e.g. black → white) needs the most flushing (~1.8–2.2×)
 *  - light → dark is cheap (~0.45–0.65×), since the dark color hides residue
 *  - near-identical colors need the minimum flush (~0.3–0.4×)
 */
export function flushFactor(fromHex: string, toHex: string): number {
  const lumFrom = Math.sqrt(relativeLuminance(fromHex));
  const lumTo = Math.sqrt(relativeLuminance(toHex));
  const [r1, g1, b1] = hexToRgb01(fromHex);
  const [r2, g2, b2] = hexToRgb01(toHex);
  const colorDist = Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2) / Math.sqrt(3);
  const factor = 0.3 + 1.15 * Math.max(0, lumTo - lumFrom) + 0.25 * colorDist;
  return Math.max(0.25, Math.min(1.75, factor));
}

/**
 * Estimate the XY footprint (mm) of Bambu Studio's prime tower including its 3 mm brim.
 * Default width = 35 mm + 2×3 mm brim = 41 mm; depth scales with max swaps per layer.
 */
export function estimatePrimeTowerFootprintMm(
  colorCount: number,
  layerHeightMm: number,
  swapsPerPlate: number,
  towerHeightMm: number
): { x: number; y: number } {
  const brim = BAMBU_A1_LIMITS.primeTowerBrimMm * 2;
  const widthMm = BAMBU_A1_LIMITS.primeTowerWidthMm + brim; // 41 mm
  const lh = Math.max(0.08, layerHeightMm || 0.2);
  const estLayers = Math.max(1, Math.ceil(Math.max(lh, towerHeightMm) / lh));
  const maxSwapsInLayer = Math.max(
    1,
    Math.min(Math.max(1, colorCount - 1), Math.ceil(swapsPerPlate / estLayers))
  );
  // Active band depth = prime_volume / (width * layer_height * packing) + sparse base + brim
  const activeDepthMm =
    (maxSwapsInLayer * BAMBU_A1_LIMITS.primeVolumeMm3PerSwap) /
    (BAMBU_A1_LIMITS.primeTowerWidthMm * lh * 0.85);
  const depthMm = Math.round(Math.max(26, Math.min(56, 14 + activeDepthMm + brim)));
  return { x: widthMm, y: depthMm };
}

/**
 * Estimate the plastic mass (g) of ONE Bambu Studio prime tower on a plate.
 *  - Active priming extrusion: swapsPerPlate × 45 mm³ (Bambu `prime_volume` default)
 *  - Sparse hollow shell on non-swap layers up to the last color-change height
 *  - 3 mm brim base (~0.45 cm³)
 * Scaled linearly by `configPrimeTowerGrams / 12` so admin tuning (or 0 = off) is respected.
 */
export function estimatePrimeTowerGrams(
  swapsPerPlate: number,
  towerHeightMm: number,
  layerHeightMm: number,
  avgDensityGPerCm3: number,
  configPrimeTowerGrams: number
): number {
  if (configPrimeTowerGrams <= 0 || swapsPerPlate <= 0) return 0;
  const lh = Math.max(0.08, layerHeightMm || 0.2);
  const height = Math.max(lh, towerHeightMm || 10);
  const towerLayers = Math.max(1, Math.ceil(height / lh));
  const activeLayers = Math.min(towerLayers, swapsPerPlate);
  const sparseLayers = Math.max(0, towerLayers - activeLayers);

  const activeCm3 = (swapsPerPlate * BAMBU_A1_LIMITS.primeVolumeMm3PerSwap) / 1000;
  // Non-swap layers still build sparse support walls (~35 mm² cross-section) up to the last swap
  const sparseCm3 = sparseLayers * lh * 0.035;
  const brimCm3 = 0.45;
  const scaleFactor = configPrimeTowerGrams / 12;
  return Math.max(0.5, (activeCm3 + sparseCm3 + brimCm3) * avgDensityGPerCm3 * scaleFactor);
}

export interface PlatePackingOptions {
  printSequence: 'by_layer' | 'by_object';
  supports: 'none' | 'light' | 'heavy';
  primeTowerMm?: { x: number; y: number };
}

/**
 * Exact 2D grid packing for identical copies on one Bambu Lab A1 build plate.
 *  - Tries 0° and 90° object rotations.
 *  - By Layer: 4 mm spacing (+4 mm if supports) and reserves the prime tower corner (trying
 *    both tower orientations) by excluding only grid cells that collide with the tower box.
 *  - By Object: 73 mm toolhead clearance (`extruder_clearance_max_radius`), no prime tower;
 *    if height > 25 mm (`extruder_clearance_height_to_rod`), restricts to 1 object per Y lane
 *    so the X-axis gantry rail never hits a finished copy.
 */
export function calculateCopiesPerPlate(
  footprintMm: { x: number; y: number },
  heightMm: number,
  bedMm: { x: number; y: number; z: number },
  options: PlatePackingOptions
): number {
  const fx = footprintMm.x;
  const fy = footprintMm.y;
  if (!(fx > 0 && fy > 0)) return 1;
  if (heightMm > bedMm.z) return 1;

  const fitsBedRaw =
    (fx <= bedMm.x && fy <= bedMm.y) || (fy <= bedMm.x && fx <= bedMm.y);
  if (!fitsBedRaw) return 1;

  const usableX = Math.max(1, bedMm.x - BAMBU_A1_LIMITS.bedEdgeMarginMm * 2);
  const usableY = Math.max(
    1,
    bedMm.y - BAMBU_A1_LIMITS.bedFrontMarginMm - BAMBU_A1_LIMITS.bedEdgeMarginMm
  );

  const orientations: Array<[number, number]> =
    Math.abs(fx - fy) < 0.01 ? [[fx, fy]] : [[fx, fy], [fy, fx]];

  if (options.printSequence === 'by_object') {
    const gap = BAMBU_A1_LIMITS.byObjectClearanceRadiusMm;
    let best = 1;
    for (const [w, d] of orientations) {
      if (w > usableX || d > usableY) continue;
      if (heightMm <= BAMBU_A1_LIMITS.byObjectHeightToRodMm) {
        const cols = Math.floor((usableX + gap) / (w + gap));
        const rows = Math.floor((usableY + gap) / (d + gap));
        best = Math.max(best, cols * rows);
      } else {
        // Taller than A1 gantry rod (25 mm): at most 1 object per front-to-back Y lane
        const rows = Math.floor((usableY + gap) / (d + gap));
        best = Math.max(best, rows);
      }
    }
    return Math.max(1, best);
  }

  const gap =
    BAMBU_A1_LIMITS.byLayerSpacingMm +
    (options.supports !== 'none' ? BAMBU_A1_LIMITS.supportExtraSpacingMm : 0);
  const tower = options.primeTowerMm;
  const towerOrientations: Array<[number, number]> = tower
    ? Math.abs(tower.x - tower.y) < 0.01
      ? [[tower.x, tower.y]]
      : [[tower.x, tower.y], [tower.y, tower.x]]
    : [];

  let best = 1;
  for (const [w, d] of orientations) {
    if (w > usableX || d > usableY) continue;
    const cols = Math.floor((usableX + gap) / (w + gap));
    const rows = Math.floor((usableY + gap) / (d + gap));
    if (!tower) {
      best = Math.max(best, cols * rows);
      continue;
    }
    for (const [tw, td] of towerOrientations) {
      if (tw > usableX || td > usableY) continue;
      const limitX = usableX - tw - gap;
      const limitY = usableY - td - gap;
      let count = 0;
      for (let c = 0; c < cols; c++) {
        const cellMaxX = c * (w + gap) + w;
        for (let r = 0; r < rows; r++) {
          const cellMaxY = r * (d + gap) + d;
          // Cell fits as long as it stays outside the back-right prime tower exclusion box
          if (cellMaxX <= limitX || cellMaxY <= limitY) {
            count++;
          }
        }
      }
      best = Math.max(best, count);
    }
  }
  return Math.max(1, best);
}

/**
 * 2D shelf bin-packing for heterogeneous sets of objects across Bambu A1 build plates.
 * Mirrors Bambu Studio's Auto-Arrange (largest footprint first, 0°/90° rotation, optional
 * prime-tower corner reservation in By Layer, and 73 mm clearance + 25 mm rod height limit
 * in By Object where at most 1 tall object may print last in each Y lane).
 */
export function packObjectsOntoPlates(
  objects: Array<{ x: number; y: number; z?: number }>,
  bedMm: { x: number; y: number; z: number },
  options: PlatePackingOptions
): number {
  if (objects.length === 0) return 1;

  const usableX = Math.max(1, bedMm.x - BAMBU_A1_LIMITS.bedEdgeMarginMm * 2);
  const usableY = Math.max(
    1,
    bedMm.y - BAMBU_A1_LIMITS.bedFrontMarginMm - BAMBU_A1_LIMITS.bedEdgeMarginMm
  );
  const isByObject = options.printSequence === 'by_object';
  const gap = isByObject
    ? BAMBU_A1_LIMITS.byObjectClearanceRadiusMm
    : BAMBU_A1_LIMITS.byLayerSpacingMm +
      (options.supports !== 'none' ? BAMBU_A1_LIMITS.supportExtraSpacingMm : 0);
  const tower = isByObject ? undefined : options.primeTowerMm;
  const tw = tower ? Math.min(tower.x, tower.y) : 0;
  const td = tower ? Math.max(tower.x, tower.y) : 0;
  const limitX = tower ? usableX - tw - gap : usableX;
  const limitY = tower ? usableY - td - gap : usableY;

  let oversizedPlates = 0;
  const packable: Array<{ x: number; y: number; z: number }> = [];
  for (const obj of objects) {
    const ox = Math.max(0.1, obj.x);
    const oy = Math.max(0.1, obj.y);
    const oz = Math.max(0.1, obj.z ?? 10);
    const fitsRaw =
      oz <= bedMm.z &&
      ((ox <= usableX && oy <= usableY) || (oy <= usableX && ox <= usableY));
    if (!fitsRaw) {
      oversizedPlates++;
    } else {
      packable.push({ x: ox, y: oy, z: oz });
    }
  }
  if (packable.length === 0) return Math.max(1, oversizedPlates);

  // Largest footprint first (matches libnest2d descending-size heuristic)
  packable.sort((a, b) => Math.max(b.x, b.y) - Math.max(a.x, a.y) || b.x * b.y - a.x * a.y);

  interface Shelf {
    y: number;
    depth: number;
    usedX: number;
    hasTallObject: boolean;
  }
  const plates: Array<{ shelves: Shelf[] }> = [];

  const shelfMaxX = (yBottom: number, rowDepth: number) =>
    tower && yBottom + rowDepth > limitY ? limitX : usableX;

  for (const item of packable) {
    const isTall = isByObject && item.z > BAMBU_A1_LIMITS.byObjectHeightToRodMm;
    const candidates: Array<[number, number]> =
      Math.abs(item.x - item.y) < 0.01
        ? [[item.x, item.y]]
        : [
            [Math.max(item.x, item.y), Math.min(item.x, item.y)],
            [Math.min(item.x, item.y), Math.max(item.x, item.y)],
          ];

    let placed = false;

    for (const plate of plates) {
      // 1) Try an existing shelf
      for (const shelf of plate.shelves) {
        if (isTall && shelf.hasTallObject) continue;
        for (const [w, d] of candidates) {
          const newDepth = Math.max(shelf.depth, d);
          if (shelf.y + newDepth > usableY) continue;
          const nextX = shelf.usedX + gap + w;
          if (nextX <= shelfMaxX(shelf.y, newDepth)) {
            shelf.usedX = nextX;
            shelf.depth = newDepth;
            if (isTall) shelf.hasTallObject = true;
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (placed) break;

      // 2) Try starting a new shelf on this plate
      const last = plate.shelves[plate.shelves.length - 1];
      const nextY = last ? last.y + last.depth + gap : 0;
      for (const [w, d] of candidates) {
        if (nextY + d <= usableY && w <= shelfMaxX(nextY, d)) {
          plate.shelves.push({ y: nextY, depth: d, usedX: w, hasTallObject: isTall });
          placed = true;
          break;
        }
      }
      if (placed) break;
    }

    if (!placed) {
      // Open a fresh plate; pick the shallower orientation to leave Y room for more shelves
      const [w, d] =
        candidates.find(([cw, cd]) => cw <= usableX && cd <= usableY) || candidates[0];
      plates.push({
        shelves: [{ y: 0, depth: d, usedX: w, hasTallObject: isTall }],
      });
    }
  }

  return Math.max(1, oversizedPlates + plates.length);
}

export interface PlateLayoutRect {
  x: number;
  y: number;
  w: number;
  d: number;
  label: string;
}

export interface PlateLayoutPreview {
  bedX: number;
  bedY: number;
  marginMm: number;
  frontMarginMm: number;
  gapMm: number;
  printSequence: 'by_layer' | 'by_object';
  rodHeightRestricted: boolean;
  placed: PlateLayoutRect[];
  primeTower?: { x: number; y: number; w: number; d: number };
  copiesOnPlate1: number;
  maxCopiesPerPlate: number;
}

function rectsCollideWithTower(
  rects: Array<{ x: number; y: number; w: number; d: number }>,
  tower: { x: number; y: number; w: number; d: number } | undefined,
  gap: number
): boolean {
  if (!tower) return false;
  const tx1 = tower.x - gap + 0.01;
  const ty1 = tower.y - gap + 0.01;
  const tx2 = tower.x + tower.w + gap - 0.01;
  const ty2 = tower.y + tower.d + gap - 0.01;
  return rects.some(
    (r) => r.x < tx2 && r.x + r.w > tx1 && r.y < ty2 && r.y + r.d > ty1
  );
}

function rectsWithinZone(
  rects: Array<{ x: number; y: number; w: number; d: number }>,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): boolean {
  return rects.every(
    (r) =>
      r.x >= minX - 0.01 &&
      r.x + r.w <= maxX + 0.01 &&
      r.y >= minY - 0.01 &&
      r.y + r.d <= maxY + 0.01
  );
}

/**
 * Centers a placed cluster inside the printable zone [minX..maxX, minY..maxY] like
 * Bambu Studio Auto-Arrange on the A1, while guaranteeing zero overlap with the prime tower.
 */
function centerRectsInPrintableZone<T extends { x: number; y: number; w: number; d: number }>(
  rects: T[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  gap: number,
  tower?: { x: number; y: number; w: number; d: number }
): T[] {
  if (rects.length === 0) return rects;
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;
  for (const r of rects) {
    if (r.x < bMinX) bMinX = r.x;
    if (r.x + r.w > bMaxX) bMaxX = r.x + r.w;
    if (r.y < bMinY) bMinY = r.y;
    if (r.y + r.d > bMaxY) bMaxY = r.y + r.d;
  }

  const targetCx = (minX + maxX) / 2;
  const targetCy = (minY + maxY) / 2;
  const curCx = (bMinX + bMaxX) / 2;
  const curCy = (bMinY + bMaxY) / 2;

  const clampShift = (dx: number, dy: number): [number, number] => {
    const cdx = Math.max(minX - bMinX, Math.min(maxX - bMaxX, dx));
    const cdy = Math.max(minY - bMinY, Math.min(maxY - bMaxY, dy));
    return [cdx, cdy];
  };

  const applyShift = (dx: number, dy: number): T[] =>
    rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy }));

  const ideal = clampShift(targetCx - curCx, targetCy - curCy);
  const candidates: Array<[number, number]> = [ideal];

  if (tower) {
    // If pure centering hits the prime tower (back-left on Bambu A1), try minimal right/left or forward nudges
    const rightClearDx = tower.x + tower.w + gap - bMinX;
    const leftClearDx = tower.x - gap - bMaxX;
    const frontClearDy = tower.y - gap - bMaxY;
    candidates.push(
      clampShift(Math.max(ideal[0], rightClearDx), ideal[1]),
      clampShift(Math.min(ideal[0], leftClearDx), ideal[1]),
      clampShift(ideal[0], Math.min(ideal[1], frontClearDy)),
      clampShift(Math.max(ideal[0], rightClearDx), Math.min(ideal[1], frontClearDy)),
      clampShift(Math.min(ideal[0], leftClearDx), Math.min(ideal[1], frontClearDy))
    );
  }
  candidates.push([0, 0]);

  let bestShift: [number, number] | null = null;
  let bestDist = Infinity;
  for (const [dx, dy] of candidates) {
    const shifted = applyShift(dx, dy);
    if (!rectsWithinZone(shifted, minX, maxX, minY, maxY)) continue;
    if (rectsCollideWithTower(shifted, tower, gap)) continue;
    const dist = Math.hypot(curCx + dx - targetCx, curCy + dy - targetCy);
    if (dist < bestDist) {
      bestDist = dist;
      bestShift = [dx, dy];
    }
  }
  return bestShift ? applyShift(bestShift[0], bestShift[1]) : rects;
}

/**
 * Generates realistic Bambu Studio–style centered 2D coordinates on Plate 1 for the Build Plate
 * Mini-Map SVG, respecting A1 side/back safe margins (5 mm), front purge-line strip (8 mm),
 * back-left prime tower corner, and By-Object clearances while matching capacity identically.
 */
export function computePlateLayoutPreview(
  footprintMm: { x: number; y: number; z: number },
  quantity: number,
  bedMm: { x: number; y: number; z: number },
  options: PlatePackingOptions,
  objectFootprintsMm?: Array<{ x: number; y: number; z: number }>
): PlateLayoutPreview {
  const margin = BAMBU_A1_LIMITS.bedEdgeMarginMm;
  const frontMargin = BAMBU_A1_LIMITS.bedFrontMarginMm;
  const minX = margin;
  const maxX = Math.max(minX + 1, bedMm.x - margin);
  const minY = frontMargin;
  const maxY = Math.max(minY + 1, bedMm.y - margin);
  const usableX = maxX - minX;
  const usableY = maxY - minY;
  const isByObject = options.printSequence === 'by_object';
  const gap = isByObject
    ? BAMBU_A1_LIMITS.byObjectClearanceRadiusMm
    : BAMBU_A1_LIMITS.byLayerSpacingMm +
      (options.supports !== 'none' ? BAMBU_A1_LIMITS.supportExtraSpacingMm : 0);
  const rodHeightRestricted =
    isByObject && footprintMm.z > BAMBU_A1_LIMITS.byObjectHeightToRodMm;

  const validMulti = (objectFootprintsMm || []).filter((o) => o && o.x > 0 && o.y > 0);
  if (validMulti.length > 1) {
    const tower = isByObject ? undefined : options.primeTowerMm;
    const tw = tower ? Math.min(tower.x, tower.y) : 0;
    const td = tower ? Math.max(tower.x, tower.y) : 0;
    const towerBox = tower ? { x: minX, y: maxY - td, w: tw, d: td } : undefined;
    const towerClearX = tower ? tw + gap : 0;
    const limitY = tower ? usableY - td - gap : usableY;
    const shelfStartX = (yBottom: number, rowDepth: number) =>
      tower && yBottom + rowDepth > limitY ? towerClearX : 0;

    interface Shelf {
      y: number;
      depth: number;
      usedX: number;
      hasTallObject: boolean;
    }
    const shelves: Shelf[] = [];
    const placedRaw: PlateLayoutRect[] = [];
    let copiesPlaced = 0;

    // Place full copies onto Plate 1 until Plate 1 is full (up to quantity)
    const maxToTry = Math.min(Math.max(1, quantity), 32);
    for (let copy = 1; copy <= maxToTry; copy++) {
      const trialShelves = shelves.map((s) => ({ ...s }));
      const trialPlaced: PlateLayoutRect[] = [];
      let allFit = true;
      const sorted = validMulti
        .map((o, idx) => ({ ...o, idx }))
        .sort((a, b) => Math.max(b.x, b.y) - Math.max(a.x, a.y));

      for (const item of sorted) {
        const isTall = isByObject && item.z > BAMBU_A1_LIMITS.byObjectHeightToRodMm;
        const candidates: Array<[number, number]> =
          Math.abs(item.x - item.y) < 0.01
            ? [[item.x, item.y]]
            : [
                [Math.max(item.x, item.y), Math.min(item.x, item.y)],
                [Math.min(item.x, item.y), Math.max(item.x, item.y)],
              ];
        let fitThis = false;
        for (const shelf of trialShelves) {
          if (isTall && shelf.hasTallObject) continue;
          for (const [w, d] of candidates) {
            const newDepth = Math.max(shelf.depth, d);
            if (shelf.y + newDepth > usableY) continue;
            // Don't let an existing front-left shelf grow upward into the top-left prime tower
            if (tower && shelf.y + shelf.depth <= limitY && shelf.y + newDepth > limitY) continue;
            const xPos = shelf.usedX + gap;
            if (xPos + w <= usableX) {
              trialPlaced.push({
                x: minX + xPos,
                y: minY + shelf.y,
                w,
                d,
                label: `#${copy}`,
              });
              shelf.usedX = xPos + w;
              shelf.depth = newDepth;
              if (isTall) shelf.hasTallObject = true;
              fitThis = true;
              break;
            }
          }
          if (fitThis) break;
        }
        if (!fitThis) {
          const last = trialShelves[trialShelves.length - 1];
          const nextY = last ? last.y + last.depth + gap : 0;
          for (const [w, d] of candidates) {
            const startX = shelfStartX(nextY, d);
            if (nextY + d <= usableY && startX + w <= usableX) {
              trialShelves.push({
                y: nextY,
                depth: d,
                usedX: startX + w,
                hasTallObject: isTall,
              });
              trialPlaced.push({
                x: minX + startX,
                y: minY + nextY,
                w,
                d,
                label: `#${copy}`,
              });
              fitThis = true;
              break;
            }
          }
        }
        if (!fitThis) {
          allFit = false;
          break;
        }
      }
      if (!allFit) break;
      shelves.splice(0, shelves.length, ...trialShelves);
      placedRaw.push(...trialPlaced);
      copiesPlaced++;
    }

    const centered = centerRectsInPrintableZone(
      placedRaw,
      minX,
      maxX,
      minY,
      maxY,
      gap,
      towerBox
    );

    return {
      bedX: bedMm.x,
      bedY: bedMm.y,
      marginMm: margin,
      frontMarginMm: frontMargin,
      gapMm: gap,
      printSequence: options.printSequence,
      rodHeightRestricted:
        isByObject && validMulti.some((o) => o.z > BAMBU_A1_LIMITS.byObjectHeightToRodMm),
      placed: centered,
      ...(towerBox ? { primeTower: towerBox } : {}),
      copiesOnPlate1: Math.max(1, copiesPlaced),
      maxCopiesPerPlate: Math.max(1, copiesPlaced),
    };
  }

  // Single-object identical grid packing (matches calculateCopiesPerPlate capacity)
  const fx = Math.max(1, footprintMm.x);
  const fy = Math.max(1, footprintMm.y);
  const orientations: Array<[number, number]> =
    Math.abs(fx - fy) < 0.01 ? [[fx, fy]] : [[fx, fy], [fy, fx]];
  const tower = isByObject ? undefined : options.primeTowerMm;
  const towerOrientations: Array<[number, number]> = tower
    ? Math.abs(tower.x - tower.y) < 0.01
      ? [[tower.x, tower.y]]
      : [[tower.x, tower.y], [tower.y, tower.x]]
    : [];

  let bestCells: Array<{ x: number; y: number; w: number; d: number }> = [];
  let bestTower: { x: number; y: number; w: number; d: number } | undefined;
  let bestOrient: [number, number] = [fx, fy];
  let bestGridMax: { cols: number; rows: number } = { cols: 1, rows: 1 };

  for (const [w, d] of orientations) {
    if (w > usableX || d > usableY) continue;
    if (isByObject) {
      const cols = rodHeightRestricted ? 1 : Math.floor((usableX + gap) / (w + gap));
      const rows = Math.floor((usableY + gap) / (d + gap));
      const cells: Array<{ x: number; y: number; w: number; d: number }> = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          cells.push({ x: minX + c * (w + gap), y: minY + r * (d + gap), w, d });
        }
      }
      if (cells.length > bestCells.length) {
        bestCells = cells;
        bestTower = undefined;
        bestOrient = [w, d];
        bestGridMax = { cols, rows };
      }
      continue;
    }

    const cols = Math.floor((usableX + gap) / (w + gap));
    const rows = Math.floor((usableY + gap) / (d + gap));
    if (!tower) {
      const cells: Array<{ x: number; y: number; w: number; d: number }> = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          cells.push({ x: minX + c * (w + gap), y: minY + r * (d + gap), w, d });
        }
      }
      if (cells.length > bestCells.length) {
        bestCells = cells;
        bestTower = undefined;
        bestOrient = [w, d];
        bestGridMax = { cols, rows };
      }
      continue;
    }

    for (const [tw, td] of towerOrientations) {
      if (tw > usableX || td > usableY) continue;
      // Align columns from the right edge so the back-left prime tower corner stays cleanly open
      const totalGridW = cols * w + (cols - 1) * gap;
      const rightStartX = usableX - totalGridW;
      const towerClearX = tw + gap;
      const limitY = usableY - td - gap;
      const cells: Array<{ x: number; y: number; w: number; d: number }> = [];
      for (let r = 0; r < rows; r++) {
        const cellMaxY = r * (d + gap) + d;
        for (let c = 0; c < cols; c++) {
          const cellMinX = rightStartX + c * (w + gap);
          if (cellMinX >= towerClearX - 0.01 || cellMaxY <= limitY + 0.01) {
            cells.push({ x: minX + cellMinX, y: minY + r * (d + gap), w, d });
          }
        }
      }
      if (cells.length > bestCells.length) {
        bestCells = cells;
        bestTower = { x: minX, y: maxY - td, w: tw, d: td };
        bestOrient = [w, d];
        bestGridMax = { cols, rows };
      }
    }
  }

  if (bestCells.length === 0) {
    // Oversized or tight single copy centered on full build plate
    const cw = Math.min(bedMm.x, fx);
    const cd = Math.min(bedMm.y, fy);
    bestCells = [{ x: (bedMm.x - cw) / 2, y: (bedMm.y - cd) / 2, w: cw, d: cd }];
    if (tower) {
      bestTower = {
        x: minX,
        y: Math.max(minY, maxY - tower.y),
        w: tower.x,
        d: tower.y,
      };
    }
    return {
      bedX: bedMm.x,
      bedY: bedMm.y,
      marginMm: margin,
      frontMarginMm: frontMargin,
      gapMm: gap,
      printSequence: options.printSequence,
      rodHeightRestricted,
      placed: [{ ...bestCells[0], label: '#1' }],
      ...(bestTower ? { primeTower: bestTower } : {}),
      copiesOnPlate1: 1,
      maxCopiesPerPlate: 1,
    };
  }

  const maxCopiesPerPlate = Math.max(1, bestCells.length);
  const showCount = Math.min(Math.max(1, quantity), maxCopiesPerPlate);

  // Build a compact, balanced, centered Bambu Studio–style cluster for `showCount` copies
  let chosenCells: Array<{ x: number; y: number; w: number; d: number }> | null = null;
  let chosenTower = bestTower;

  const orientChoices: Array<[number, number]> =
    showCount === 1
      ? [[fx, fy]]
      : orientations.filter(([w, d]) => w <= usableX && d <= usableY);
  const towerChoices: Array<{ x: number; y: number; w: number; d: number } | undefined> =
    tower && !isByObject
      ? towerOrientations
          .filter(([tw, td]) => tw <= usableX && td <= usableY)
          .map(([tw, td]) => ({ x: minX, y: maxY - td, w: tw, d: td }))
      : [undefined];

  let bestScore = Infinity;
  const zoneCx = (minX + maxX) / 2;
  const zoneCy = (minY + maxY) / 2;

  for (const [w, d] of orientChoices.length > 0 ? orientChoices : [bestOrient]) {
    const maxCols = isByObject && rodHeightRestricted
      ? 1
      : Math.max(1, Math.floor((usableX + gap) / (w + gap)));
    const maxRows = Math.max(1, Math.floor((usableY + gap) / (d + gap)));

    for (let useCols = 1; useCols <= Math.min(maxCols, showCount); useCols++) {
      const useRows = Math.ceil(showCount / useCols);
      if (useRows > maxRows) continue;

      const groupW = useCols * w + (useCols - 1) * gap;
      const groupD = useRows * d + (useRows - 1) * gap;
      if (groupW > usableX + 0.01 || groupD > usableY + 0.01) continue;

      const rawGrid: Array<{ x: number; y: number; w: number; d: number }> = [];
      let remaining = showCount;
      for (let r = 0; r < useRows; r++) {
        const countInRow = Math.min(useCols, remaining);
        remaining -= countInRow;
        const rowW = countInRow * w + (countInRow - 1) * gap;
        const rowOffsetX = (groupW - rowW) / 2;
        for (let c = 0; c < countInRow; c++) {
          rawGrid.push({
            x: minX + rowOffsetX + c * (w + gap),
            y: minY + r * (d + gap),
            w,
            d,
          });
        }
      }

      for (const twBox of towerChoices) {
        const centered = centerRectsInPrintableZone(
          rawGrid,
          minX,
          maxX,
          minY,
          maxY,
          gap,
          twBox
        );
        if (!rectsWithinZone(centered, minX, maxX, minY, maxY)) continue;
        if (rectsCollideWithTower(centered, twBox, gap)) continue;

        let cx = 0;
        let cy = 0;
        for (const r of centered) {
          cx += r.x + r.w / 2;
          cy += r.y + r.d / 2;
        }
        cx /= centered.length;
        cy /= centered.length;
        const centerDist = Math.hypot(cx - zoneCx, cy - zoneCy);
        // Prefer compact, near-square arrangements centered cleanly on the build plate
        const score =
          Math.max(groupW, groupD) + 0.35 * Math.abs(groupW - groupD) + 0.6 * centerDist;
        if (score < bestScore) {
          bestScore = score;
          chosenCells = centered;
          chosenTower = twBox;
        }
      }
    }
  }

  // Fallback for L-shaped full-plate fills wrapping around the prime tower
  if (!chosenCells) {
    const picked = bestCells.slice(0, showCount);
    chosenCells = centerRectsInPrintableZone(
      picked,
      minX,
      maxX,
      minY,
      maxY,
      gap,
      bestTower
    );
    chosenTower = bestTower;
  }

  void bestGridMax;
  return {
    bedX: bedMm.x,
    bedY: bedMm.y,
    marginMm: margin,
    frontMarginMm: frontMargin,
    gapMm: gap,
    printSequence: options.printSequence,
    rodHeightRestricted,
    placed: chosenCells.map((cell, idx) => ({
      ...cell,
      label: `#${idx + 1}`,
    })),
    ...(chosenTower ? { primeTower: chosenTower } : {}),
    copiesOnPlate1: showCount,
    maxCopiesPerPlate,
  };
}

export function calculateServerQuote(
  req: QuoteRequest,
  filaments: AdminFilament[],
  pricing: PricingConfig,
  extraFees: AdminExtraFee[],
  providerControls: AdminProviderControl[] = [],
  coupons: AdminCoupon[] = []
): QuoteResponse {
  const scale = Math.max(0.1, Math.min(5, (req.scalePercent || 100) / 100));
  const quantity = Math.max(1, Math.min(200, Math.round(req.quantity || 1)));
  const layerHeight = Math.max(0.08, Math.min(0.36, req.layerHeightMm || 0.2));
  const infillPct = Math.max(0, Math.min(100, req.infillPercent ?? 15));
  const wallLoops = Math.max(1, Math.min(8, Math.round(req.wallLoops || 3)));
  const printSequence: 'by_layer' | 'by_object' =
    req.printSequence === 'by_object' ? 'by_object' : 'by_layer';

  const direct = req.directMetrics;
  const useDirectMetrics = Boolean(
    direct && direct.weightGrams > 0 && direct.printHours > 0
  );

  // Scaled geometry (only checked when 3D mesh dimensions are present)
  const scaledDimensionsMm = {
    x: roundOneDecimal(req.dimensionsMm.x * scale),
    y: roundOneDecimal(req.dimensionsMm.y * scale),
    z: roundOneDecimal(req.dimensionsMm.z * scale),
  };

  const bedMm = {
    x: pricing.buildVolumeX,
    y: pricing.buildVolumeY,
    z: pricing.buildVolumeZ,
  };

  const fitsBuildPlate = useDirectMetrics
    ? true
    : scaledDimensionsMm.z <= bedMm.z &&
      ((scaledDimensionsMm.x <= bedMm.x && scaledDimensionsMm.y <= bedMm.y) ||
        (scaledDimensionsMm.y <= bedMm.x && scaledDimensionsMm.x <= bedMm.y));

  // Volume scales by s^3, surface area scales by s^2
  const scaledVolumeCm3 = Math.max(0.05, req.volumeCm3 * scale * scale * scale);
  const scaledSurfaceAreaCm2 = Math.max(0.5, req.surfaceAreaCm2 * scale * scale);

  // Unified Bambu Lab A1 shell + infill + kinematic time model
  const infillPatternSpec = resolveInfillPattern(req.infillPattern);
  const currentProfile = estimateBambuA1Profile({
    volumeCm3: scaledVolumeCm3,
    surfaceAreaCm2: scaledSurfaceAreaCm2,
    heightMm: scaledDimensionsMm.z,
    layerHeightMm: layerHeight,
    infillPercent: infillPct,
    infillPattern: infillPatternSpec,
    wallLoops,
    supports: req.supports,
    maxVolumetricFlowMm3PerSec: pricing.volumetricFlowMm3PerSec,
  });
  const singlePartPlasticCm3 = currentProfile.plasticCm3;

  // For sliced .3mf / MakerWorld direct metrics: if the user adjusts infill %, infill pattern,
  // wall loops, layer height, or supports away from the file's baseline settings, scale the
  // model plastic weight and extrusion time using the exact Bambu A1 kinematic ratio!
  let directPlasticRatio = 1;
  let directExtrusionTimeRatio = 1;
  if (useDirectMetrics) {
    const bs = direct!.baselineSettings;
    const baseLayerH = Math.max(0.08, Math.min(0.36, bs?.layerHeightMm ?? 0.2));
    const baseInfillPct = Math.max(0, Math.min(100, bs?.infillPercent ?? 15));
    const basePatternSpec = resolveInfillPattern(bs?.infillPattern ?? 'grid');
    const baseWallLoops = Math.max(1, Math.min(8, Math.round(bs?.wallLoops ?? 2)));
    const baseSupports: SupportLevel = bs?.supports ?? 'none';

    const settingsChanged =
      Math.abs(infillPct - baseInfillPct) > 0.5 ||
      infillPatternSpec.id !== basePatternSpec.id ||
      wallLoops !== baseWallLoops ||
      Math.abs(layerHeight - baseLayerH) > 0.005 ||
      req.supports !== baseSupports;

    if (settingsChanged) {
      const hasRawMesh = req.volumeCm3 > 0 && req.surfaceAreaCm2 > 0;
      const refVol = hasRawMesh ? Math.max(0.05, req.volumeCm3) : 50;
      const refArea = hasRawMesh ? Math.max(0.5, req.surfaceAreaCm2) : 110;
      const refHeight = hasRawMesh && req.dimensionsMm.z > 0 ? req.dimensionsMm.z : 50;

      const curUnscaled = estimateBambuA1Profile({
        volumeCm3: refVol,
        surfaceAreaCm2: refArea,
        heightMm: refHeight,
        layerHeightMm: layerHeight,
        infillPercent: infillPct,
        infillPattern: infillPatternSpec,
        wallLoops,
        supports: req.supports,
        maxVolumetricFlowMm3PerSec: pricing.volumetricFlowMm3PerSec,
      });
      const baseUnscaled = estimateBambuA1Profile({
        volumeCm3: refVol,
        surfaceAreaCm2: refArea,
        heightMm: refHeight,
        layerHeightMm: baseLayerH,
        infillPercent: baseInfillPct,
        infillPattern: basePatternSpec,
        wallLoops: baseWallLoops,
        supports: baseSupports,
        maxVolumetricFlowMm3PerSec: pricing.volumetricFlowMm3PerSec,
      });

      directPlasticRatio = Math.max(
        0.35,
        Math.min(4.0, curUnscaled.plasticCm3 / Math.max(0.05, baseUnscaled.plasticCm3))
      );
      directExtrusionTimeRatio = Math.max(
        0.3,
        Math.min(
          6.0,
          curUnscaled.rawExtrusionSeconds / Math.max(1, baseUnscaled.rawExtrusionSeconds)
        )
      );
    }
  }

  // Resolve colors and normalize shares
  const filamentMap = new Map(filaments.map((f) => [f.id, f]));

  // Exact per-filament grams from a sliced Bambu .3mf (used_g per AMS slot already includes flush + prime tower)
  const slicerPerFilament = useDirectMetrics
    ? (direct!.perFilamentGrams || [])
        .map((g) => ({ filament: filamentMap.get(g.filamentId), grams: Math.max(0, g.grams || 0) }))
        .filter((g): g is { filament: AdminFilament; grams: number } =>
          Boolean(g.filament) && g.grams > 0
        )
    : [];
  const useSlicerExact = slicerPerFilament.length > 0;

  const requestedColors = useSlicerExact
    ? slicerPerFilament.map((g) => ({ filament: g.filament, sharePercent: g.grams }))
    : (req.colors || [])
        .map((c) => ({
          filament: filamentMap.get(c.filamentId),
          sharePercent: Math.max(1, c.sharePercent || 0),
        }))
        .filter((entry): entry is { filament: AdminFilament; sharePercent: number } =>
          Boolean(entry.filament)
        );

  const activeColors =
    requestedColors.length > 0
      ? requestedColors
      : filaments.length > 0
      ? [{ filament: filaments[0], sharePercent: 100 }]
      : [];

  const totalShare = activeColors.reduce((sum, c) => sum + c.sharePercent, 0) || 100;
  const avgDensity =
    activeColors.reduce((sum, c) => sum + c.filament.densityGPerCm3 * c.sharePercent, 0) /
      totalShare || 1.24;
  const isMulticolor = activeColors.length > 1;
  const effectiveSwaps = isMulticolor
    ? Math.max(activeColors.length - 1, Math.min(2000, Math.round(req.colorChanges || 0)))
    : 0;

  // ---- Weighted AMS flush & prime tower model (per plate) ----
  // Every swap flushes the INCOMING filament through the nozzle, so purge grams are charged
  // to the incoming filament at its own price. Dark → light needs far more flushing than
  // light → dark (Bambu Studio flushing-volume matrix behavior).
  const activeIds = activeColors.map((c) => c.filament.id);
  const activeIdSet = new Set(activeIds);
  const baselineTransitions: Array<{ from: AdminFilament; to: AdminFilament; count: number }> = [];

  const providedTransitions = (req.swapTransitions || []).slice(0, 64).filter(
    (tr) =>
      tr.count > 0 &&
      tr.fromFilamentId !== tr.toFilamentId &&
      activeIdSet.has(tr.fromFilamentId) &&
      activeIdSet.has(tr.toFilamentId)
  );

  if (isMulticolor) {
    if (providedTransitions.length > 0) {
      for (const tr of providedTransitions) {
        baselineTransitions.push({
          from: filamentMap.get(tr.fromFilamentId)!,
          to: filamentMap.get(tr.toFilamentId)!,
          count: Math.min(2000, Math.round(tr.count)),
        });
      }
    } else {
      // No exact list: assume AMS cycles through the colors in order (A→B→C→A→…)
      const pairCounts = new Map<string, number>();
      for (let k = 0; k < effectiveSwaps; k++) {
        const fromIdx = k % activeIds.length;
        const toIdx = (k + 1) % activeIds.length;
        const key = `${fromIdx}>${toIdx}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
      }
      for (const [key, count] of pairCounts.entries()) {
        const [fromIdx, toIdx] = key.split('>').map(Number);
        baselineTransitions.push({
          from: activeColors[fromIdx].filament,
          to: activeColors[toIdx].filament,
          count,
        });
      }
    }
  }

  const baselineSwapsPerPlate = baselineTransitions.reduce((sum, tr) => sum + tr.count, 0);

  // Bambu Studio rules:
  //  - By Object mode disables the prime tower automatically (it can only grow upward with the plate).
  //  - Pure single-switch height-range splits with 1 swap per color also skip the tower.
  const needsPrimeTower =
    printSequence !== 'by_object' &&
    isMulticolor &&
    pricing.amsPrimeTowerGrams > 0 &&
    baselineSwapsPerPlate > activeColors.length - 1;

  const towerHeightMm =
    req.primeTowerHeightMm && req.primeTowerHeightMm > 0
      ? scaledDimensionsMm.z > 0
        ? Math.min(scaledDimensionsMm.z, req.primeTowerHeightMm)
        : req.primeTowerHeightMm
      : scaledDimensionsMm.z > 0
      ? scaledDimensionsMm.z
      : Math.max(10, baselineSwapsPerPlate * layerHeight);

  const primeTowerFootprintMm = needsPrimeTower
    ? estimatePrimeTowerFootprintMm(
        activeColors.length,
        layerHeight,
        baselineSwapsPerPlate,
        towerHeightMm
      )
    : undefined;

  const primeTowerGramsPerPlate = needsPrimeTower
    ? estimatePrimeTowerGrams(
        baselineSwapsPerPlate,
        towerHeightMm,
        layerHeight,
        avgDensity,
        pricing.amsPrimeTowerGrams
      )
    : 0;

  // ---- Bambu A1 plate planning (respects spacing, prime tower corner, and By-Object clearances) ----
  const originalPlates = useDirectMetrics
    ? Math.max(1, Math.round(direct!.originalPlates || 1))
    : 1;
  const targetPlates = useDirectMetrics
    ? Math.max(1, Math.min(originalPlates, Math.round(direct!.targetPlates || originalPlates)))
    : 1;
  const isConsolidatedMerge = useDirectMetrics && targetPlates < originalPlates;

  const packingOptions: PlatePackingOptions = {
    printSequence,
    supports: req.supports,
    primeTowerMm: primeTowerFootprintMm,
  };

  const validObjFootprints = (req.objectFootprintsMm || []).filter(
    (o) => o && o.x > 0 && o.y > 0
  );

  let copiesPerPlate = 1;
  let batchPlates = 1;

  if (useDirectMetrics) {
    if (targetPlates === 1) {
      if (validObjFootprints.length > 1) {
        // Replicate the full multi-object set `k` times to see how many full copies share 1 plate
        const maxProbe = Math.min(64, Math.max(quantity, 16));
        let fit = 1;
        for (let k = 2; k <= maxProbe; k++) {
          const batch: Array<{ x: number; y: number; z: number }> = [];
          for (let i = 0; i < k; i++) batch.push(...validObjFootprints);
          if (packObjectsOntoPlates(batch, bedMm, packingOptions) === 1) {
            fit = k;
          } else {
            break;
          }
        }
        copiesPerPlate = fit;
        if (quantity <= copiesPerPlate) {
          batchPlates = 1;
        } else {
          const allCopies: Array<{ x: number; y: number; z: number }> = [];
          for (let i = 0; i < quantity; i++) allCopies.push(...validObjFootprints);
          batchPlates = packObjectsOntoPlates(allCopies, bedMm, packingOptions);
        }
      } else {
        const fp =
          direct!.footprintMm && direct!.footprintMm.x > 0 && direct!.footprintMm.y > 0
            ? direct!.footprintMm
            : scaledDimensionsMm.x > 0 && scaledDimensionsMm.y > 0
            ? { x: scaledDimensionsMm.x, y: scaledDimensionsMm.y }
            : undefined;
        if (fp) {
          copiesPerPlate = calculateCopiesPerPlate(
            fp,
            scaledDimensionsMm.z > 0 ? scaledDimensionsMm.z : 20,
            bedMm,
            packingOptions
          );
        }
        batchPlates = Math.ceil(quantity / copiesPerPlate);
      }
    } else {
      copiesPerPlate = 1;
      batchPlates = quantity * targetPlates;
    }
  } else {
    // Mesh mode
    if (validObjFootprints.length > 1) {
      const maxProbe = Math.min(64, Math.max(quantity, 16));
      let fit = 1;
      for (let k = 2; k <= maxProbe; k++) {
        const batch: Array<{ x: number; y: number; z: number }> = [];
        for (let i = 0; i < k; i++) batch.push(...validObjFootprints);
        if (packObjectsOntoPlates(batch, bedMm, packingOptions) === 1) {
          fit = k;
        } else {
          break;
        }
      }
      copiesPerPlate = fit;
      if (quantity <= copiesPerPlate) {
        batchPlates = 1;
      } else {
        const allCopies: Array<{ x: number; y: number; z: number }> = [];
        for (let i = 0; i < quantity; i++) allCopies.push(...validObjFootprints);
        batchPlates = packObjectsOntoPlates(allCopies, bedMm, packingOptions);
      }
    } else {
      copiesPerPlate = calculateCopiesPerPlate(
        { x: scaledDimensionsMm.x, y: scaledDimensionsMm.y },
        scaledDimensionsMm.z,
        bedMm,
        packingOptions
      );
      batchPlates = Math.ceil(quantity / copiesPerPlate);
    }
  }

  // Compute per-plate flush grams, prime tower split, and flush-weighted swap duration
  const hasMeshGeometry = req.volumeCm3 > 0 && req.surfaceAreaCm2 > 0;
  const meshModelGramsOneCopy = hasMeshGeometry ? singlePartPlasticCm3 * avgDensity : 0;

  // Prefer exact prime tower mass from plate_*.gcode when available on an unconsolidated sliced .3mf
  const effectivePrimeTowerGramsPerPlate =
    useDirectMetrics &&
    !isConsolidatedMerge &&
    direct!.slicerPrimeTowerGrams &&
    direct!.slicerPrimeTowerGrams > 0
      ? direct!.slicerPrimeTowerGrams / originalPlates
      : primeTowerGramsPerPlate;

  const rawPurgePerPlateById = new Map<string, number>();
  const swapInCountById = new Map<string, number>();
  let rawSwapSecondsPerPlate = 0;
  const flushMultiplier = Math.max(
    0.2,
    Math.min(2.5, Number(pricing.amsFlushMultiplier ?? 1.0) || 1.0)
  );

  const flushRateMm3PerSec = computeBambuA1FlushRateMm3PerSec(pricing.volumetricFlowMm3PerSec);
  // Official Bambu A1 mechanical cycle: unload (29s) + load (25s) + cut/wipe/M400 S3 (7s) = 61s,
  // scaled proportionally if admin customizes pricing.amsSwapSeconds away from 75s default.
  const baseMechSwapSec =
    (BAMBU_A1_KINEMATICS.unloadFilamentSeconds +
      BAMBU_A1_KINEMATICS.loadFilamentSeconds +
      BAMBU_A1_KINEMATICS.cutWipeSeconds) *
    (Math.max(20, pricing.amsSwapSeconds || 75) / 75);

  for (const tr of baselineTransitions) {
    const factor = flushFactor(tr.from.colorHex, tr.to.colorHex);
    const grams = pricing.amsPurgeGramsPerSwap * factor * flushMultiplier;
    rawPurgePerPlateById.set(
      tr.to.id,
      (rawPurgePerPlateById.get(tr.to.id) || 0) + grams * tr.count
    );
    swapInCountById.set(tr.to.id, (swapInCountById.get(tr.to.id) || 0) + tr.count);
    const flushMm3 = (grams / Math.max(0.8, tr.to.densityGPerCm3 || avgDensity)) * 1000;
    const flushExtrudeSec = flushMm3 / flushRateMm3PerSec;
    rawSwapSecondsPerPlate += (baseMechSwapSec + flushExtrudeSec) * tr.count;
  }
  if (needsPrimeTower && effectivePrimeTowerGramsPerPlate > 0) {
    const towerShare = effectivePrimeTowerGramsPerPlate / activeColors.length;
    for (const id of activeIds) {
      rawPurgePerPlateById.set(id, (rawPurgePerPlateById.get(id) || 0) + towerShare);
    }
  }

  // Identical copies on 1 plate share the SAME filament swaps, flush, and prime tower (Bambu rule).
  // For sliced .3mf (where used_g already contains 1-job purge), always split out confirmed
  // embedded flush + prime tower (zero double-charging: netModel + embeddedPurge === used_g)
  // so AMS purge is transparently itemized even at quantity = 1 AND scales per-plate on batches.
  const savedPurgePlates = Math.max(0, quantity * originalPlates - batchPlates);
  const gcodeOneJobPurge =
    useDirectMetrics && !isConsolidatedMerge
      ? (direct!.slicerFlushGrams || 0) + (direct!.slicerPrimeTowerGrams || 0)
      : 0;
  const hasConfirmedEmbeddedPurge =
    gcodeOneJobPurge > 0 || originalPlates === 1 || savedPurgePlates > 0;
  const slicerExactCarveOut =
    useSlicerExact && !isConsolidatedMerge && isMulticolor && hasConfirmedEmbeddedPurge;
  const slicerExactAddMergePurge =
    useSlicerExact && isConsolidatedMerge && isMulticolor && baselineTransitions.length > 0;

  const slicerGramsTotal = slicerPerFilament.reduce((s, g) => s + g.grams, 0) || 1;
  const singleJobDirectGrams = useDirectMetrics ? Math.max(0.5, direct!.weightGrams) : 0;

  // Cross-check embedded 1-job purge against:
  //  1) exact plate_*.gcode flush + prime tower grams (highest authority)
  //  2) known swap transitions / swap count (paint_color, part Z-overlap, or explicit layer split)
  //  3) conservative mesh excess only when no exact G-code or transition data exists
  const rawPurgePerPlateSum = Array.from(rawPurgePerPlateById.values()).reduce((s, g) => s + g, 0);
  const rawPurgeOneJob = rawPurgePerPlateSum * originalPlates;
  const hasKnownPurgeTransitions =
    Boolean(useDirectMetrics && direct!.slicerSwapCount && direct!.slicerSwapCount > 0) ||
    providedTransitions.length > 0;
  // Account for supports, top/bottom solid shells & brim (~1.55× rough shell+infill estimate)
  const meshImpliedOneJobPurge =
    useDirectMetrics &&
    !isConsolidatedMerge &&
    isMulticolor &&
    hasMeshGeometry &&
    !hasKnownPurgeTransitions
      ? Math.max(0, singleJobDirectGrams - meshModelGramsOneCopy * 1.55)
      : 0;

  // Scale factor to align per-color purge shares with exact gcode / swap-based purge total
  let slicerPurgeScale = 1;
  if (slicerExactCarveOut && rawPurgeOneJob > 0) {
    let targetOneJobPurge: number;
    if (gcodeOneJobPurge > 0) {
      // Exact flush + tower parsed directly from plate_*.gcode
      targetOneJobPurge = Math.min(singleJobDirectGrams * 0.85, gcodeOneJobPurge);
    } else if (hasKnownPurgeTransitions) {
      // No G-code flush bytes: keep estimated purge <= 45% of sliced weight so model weight isn't starved
      targetOneJobPurge = Math.min(singleJobDirectGrams * 0.45, rawPurgeOneJob);
    } else {
      const conservativeMeshPurge = Math.min(
        singleJobDirectGrams * 0.45,
        rawPurgeOneJob * 1.8,
        meshImpliedOneJobPurge
      );
      targetOneJobPurge = Math.min(
        singleJobDirectGrams * 0.45,
        Math.max(rawPurgeOneJob, conservativeMeshPurge)
      );
    }
    slicerPurgeScale = targetOneJobPurge / rawPurgeOneJob;
  }

  // MakerWorld direct weight already includes 1-job purge → carve out from ONE job,
  // then scale net model weight × quantity and purge × batchPlates.
  let mwPurgeScale = 1;
  let mwSingleCopyModelGrams = singleJobDirectGrams;
  if (useDirectMetrics && !useSlicerExact) {
    const targetOneJobPurge = Math.min(singleJobDirectGrams * 0.45, rawPurgeOneJob);
    if (rawPurgeOneJob > 0) {
      mwPurgeScale = targetOneJobPurge / rawPurgeOneJob;
    }
    const carvedPurgeOneJob = rawPurgeOneJob * mwPurgeScale;
    mwSingleCopyModelGrams = Math.max(0, singleJobDirectGrams - carvedPurgeOneJob);
  }

  const wasteMultiplier = 1 + Math.max(0, pricing.wasteFactorPercent) / 100;
  const directModelVolumeScale =
    (Math.abs(scale - 1) > 0.005 ? scale * scale * scale : 1) * directPlasticRatio;

  let totalModelGrams = 0;
  let totalPurgeGrams = 0;
  let materialCostRaw = 0;
  let purgeWasteCostRaw = 0;
  let overallStockStatus: 'ok' | 'low' | 'insufficient' = 'ok';

  const perColorUsage: PerColorUsage[] = activeColors.map(({ filament, sharePercent }) => {
    const share = sharePercent / totalShare;
    let modelGrams: number;
    let purgeGrams: number;

    if (useSlicerExact) {
      const slotOneCopyGrams = (sharePercent / slicerGramsTotal) * singleJobDirectGrams;
      if (slicerExactCarveOut) {
        // Carve out embedded 1-plate flush + prime tower so only net model grams multiply by quantity
        const estPurgePerPlate =
          rawPurgeOneJob > 0
            ? (rawPurgePerPlateById.get(filament.id) || 0) * slicerPurgeScale
            : (Math.max(gcodeOneJobPurge, meshImpliedOneJobPurge) * share) / originalPlates;
        const maxPurgeRatio = gcodeOneJobPurge > 0 ? 0.9 : 0.65;
        const embeddedPerPlate = Math.min(
          (slotOneCopyGrams * maxPurgeRatio) / originalPlates,
          estPurgePerPlate
        );
        const netModelOneCopy = Math.max(0, slotOneCopyGrams - embeddedPerPlate * originalPlates);
        modelGrams = netModelOneCopy * directModelVolumeScale * quantity;
        purgeGrams = embeddedPerPlate * batchPlates;
      } else if (slicerExactAddMergePurge) {
        // Original plates were separate; merging onto fewer plates adds new By-Layer swaps per plate
        modelGrams = slotOneCopyGrams * directModelVolumeScale * quantity;
        purgeGrams = (rawPurgePerPlateById.get(filament.id) || 0) * batchPlates;
      } else {
        // 1 copy (or 1 copy/plate): keep 100% exact sliced used_g (flush + tower already inside)
        modelGrams = slotOneCopyGrams * directModelVolumeScale * quantity;
        purgeGrams = 0;
      }
    } else if (useDirectMetrics) {
      modelGrams = mwSingleCopyModelGrams * share * directModelVolumeScale * quantity;
      purgeGrams = (rawPurgePerPlateById.get(filament.id) || 0) * mwPurgeScale * batchPlates;
    } else {
      modelGrams = singlePartPlasticCm3 * share * filament.densityGPerCm3 * quantity;
      purgeGrams = (rawPurgePerPlateById.get(filament.id) || 0) * batchPlates;
    }

    const wasteGrams = modelGrams * (wasteMultiplier - 1);
    const totalGrams = modelGrams + wasteGrams + purgeGrams;

    const costPerGram = filament.costPerKgTwd / 1000;
    const modelCost = (modelGrams + wasteGrams) * costPerGram;
    const purgeCost = purgeGrams * costPerGram;

    totalModelGrams += modelGrams + wasteGrams;
    totalPurgeGrams += purgeGrams;
    materialCostRaw += modelCost;
    purgeWasteCostRaw += purgeCost;

    let stockCheck: 'ok' | 'low' | 'insufficient' = 'ok';
    let shortageGrams: number | undefined;
    if (filament.remainingGrams < totalGrams) {
      stockCheck = 'insufficient';
      shortageGrams = roundOneDecimal(totalGrams - filament.remainingGrams);
      overallStockStatus = 'insufficient';
    } else if (
      filament.remainingGrams - totalGrams <=
      filament.lowStockThresholdGrams
    ) {
      stockCheck = 'low';
      if (overallStockStatus === 'ok') overallStockStatus = 'low';
    }

    const includeSwapCounts = !useSlicerExact || slicerExactCarveOut || slicerExactAddMergePurge;

    return {
      filamentId: filament.id,
      name: filament.name,
      nameZh: filament.nameZh,
      brand: filament.brand,
      material: filament.material,
      colorHex: filament.colorHex,
      modelGrams: roundOneDecimal(modelGrams + wasteGrams),
      purgeGrams: roundOneDecimal(purgeGrams),
      totalGrams: roundOneDecimal(totalGrams),
      materialCostTwd: roundMoney(modelCost + purgeCost),
      purgeCostTwd: roundMoney(purgeCost),
      swapInCount: includeSwapCounts ? (swapInCountById.get(filament.id) || 0) * batchPlates : 0,
      stockCheck,
      shortageGrams,
    };
  });

  // Resolve provider-controlled parameter time multipliers before computing print hours
  const selectedControlsMap = req.selectedControls || {};
  let controlTimeMultiplier = 1.0;

  interface PendingControlFee {
    id: string;
    name: string;
    nameZh: string;
    mode: 'fixed' | 'percent';
    amount: number;
  }
  const pendingControlFees: PendingControlFee[] = [];

  for (const ctrl of providerControls) {
    if (!ctrl.enabled) continue;
    const selectedVal = selectedControlsMap[ctrl.id];

    if (ctrl.type === 'select') {
      const chosenId =
        typeof selectedVal === 'string' && selectedVal
          ? selectedVal
          : ctrl.defaultOptionId || ctrl.options[0]?.id;
      const opt = ctrl.options.find((o) => o.id === chosenId) || ctrl.options[0];
      if (!opt) continue;

      if (opt.timeMultiplier && opt.timeMultiplier > 0) {
        controlTimeMultiplier *= opt.timeMultiplier;
      }
      if (opt.amount > 0) {
        pendingControlFees.push({
          id: `${ctrl.id}:${opt.id}`,
          name: `${ctrl.name}: ${opt.label}`,
          nameZh: `${ctrl.nameZh}：${opt.labelZh}`,
          mode: opt.mode,
          amount: opt.amount,
        });
      }
    } else if (ctrl.type === 'toggle') {
      const isChecked = selectedVal === true || selectedVal === 'true';
      if (!isChecked) continue;
      if (ctrl.toggleTimeMultiplier && ctrl.toggleTimeMultiplier > 0) {
        controlTimeMultiplier *= ctrl.toggleTimeMultiplier;
      }
      if ((ctrl.toggleAmount || 0) > 0) {
        pendingControlFees.push({
          id: ctrl.id,
          name: ctrl.name,
          nameZh: ctrl.nameZh,
          mode: ctrl.toggleMode || 'fixed',
          amount: ctrl.toggleAmount || 0,
        });
      }
    }
  }

  // Print time estimation (Bambu Studio A1 kinematic + exact plate_*.gcode model)
  // Prime tower prints at `prime_tower_max_speed = 90 mm/s` with 35 mm runs & line ironing overhead
  const primeTowerEffSpeedMmS = trapezoidalEffectiveSpeed(
    Math.min(
      BAMBU_A1_KINEMATICS.primeTowerMaxSpeedMmS,
      pricing.volumetricFlowMm3PerSec / (0.42 * layerHeight)
    ),
    BAMBU_A1_KINEMATICS.defaultAccelMmS2,
    BAMBU_A1_KINEMATICS.jerkXyMmS,
    BAMBU_A1_LIMITS.primeTowerWidthMm * 0.65
  );
  const primeTowerFlowMm3PerSec = Math.max(
    1.5,
    primeTowerEffSpeedMmS * 0.42 * layerHeight * 0.78
  );
  const primeTowerSecondsPerPlate =
    effectivePrimeTowerGramsPerPlate > 0
      ? ((effectivePrimeTowerGramsPerPlate / avgDensity) * 1000) / primeTowerFlowMm3PerSec
      : 0;

  // Physical 3D mesh uncooled extrusion + travel/retraction time for 1 copy
  const meshRawExtrusionOneCopySeconds = hasMeshGeometry
    ? currentProfile.rawExtrusionSeconds
    : 0;
  const totalLayersForCooling = hasMeshGeometry
    ? currentProfile.totalLayers
    : scaledDimensionsMm.z > 0
    ? Math.max(1, Math.ceil(scaledDimensionsMm.z / layerHeight))
    : 0;
  const meshCooledOneCopySeconds = hasMeshGeometry
    ? applyBambuCoolingFloorSeconds(meshRawExtrusionOneCopySeconds, totalLayersForCooling)
    : 0;
  const meshExtrusionOneCopyHours = meshCooledOneCopySeconds / 3600;
  const minCoolingFloorSecondsPerPlate =
    totalLayersForCooling * BAMBU_A1_KINEMATICS.slowDownLayerTimeSeconds;

  let estimatedPrintHours: number;
  if (useDirectMetrics) {
    // Prefer exact startup prepare time (`total - model printing time`) parsed from plate_*.gcode
    const exactPrepareHoursPerPlate =
      !isConsolidatedMerge &&
      direct!.slicerPrepareSeconds &&
      direct!.slicerPrepareSeconds > 0
        ? direct!.slicerPrepareSeconds / originalPlates / 3600
        : pricing.heatupMinutes / 60;
    const overheadHours = Math.max(0.03, Math.min(0.45, exactPrepareHoursPerPlate));
    const pureJobHours = Math.max(
      0.05,
      direct!.printHours - originalPlates * overheadHours
    );
    const directScaleTimeRatio =
      (Math.abs(scale - 1) > 0.005 ? Math.pow(scale, 2.35) : 1) * directExtrusionTimeRatio;

    // Exact swap + flush + prime tower time measured directly from plate_*.gcode when present
    const gcodeSwapAndTowerSeconds =
      !isConsolidatedMerge &&
      direct!.slicerSwapAndFlushSeconds &&
      direct!.slicerSwapAndFlushSeconds > 0
        ? direct!.slicerSwapAndFlushSeconds + (direct!.slicerPrimeTowerSeconds || 0)
        : 0;

    if (slicerExactAddMergePurge) {
      // Consolidated multi-plate job: extra swaps & prime tower added per resulting plate
      const extraMulticolorHours =
        ((rawSwapSecondsPerPlate + primeTowerSecondsPerPlate) * batchPlates) / 3600;
      estimatedPrintHours = roundTwoDecimals(
        Math.max(
          0.1,
          pureJobHours * directScaleTimeRatio * quantity * controlTimeMultiplier +
            batchPlates * overheadHours +
            extraMulticolorHours
        )
      );
    } else if (isMulticolor && (savedPurgePlates > 0 || Math.abs(directScaleTimeRatio - 1) > 0.01)) {
      // Split per-plate swap + prime-tower time from model extrusion time so:
      //  1) Same-plate copies share swaps & prime tower (only extrusion scales by quantity)
      //  2) Infill %, infill pattern, walls, layer height & scale adjustments only scale model extrusion!
      const swapBasedOneJobHours =
        gcodeSwapAndTowerSeconds > 0
          ? gcodeSwapAndTowerSeconds / 3600
          : ((rawSwapSecondsPerPlate + primeTowerSecondsPerPlate) * originalPlates) / 3600;
      // Only bypass the physics cross-check when we have EXACT G-code measurements (not partial paint_color)
      const hasExactGcodeSwaps = Boolean(
        gcodeSwapAndTowerSeconds > 0 ||
          (direct!.hasExactGcode && direct!.slicerSwapCount && direct!.slicerSwapCount > 0)
      );
      // Baseline (unadjusted) 1-copy model extrusion time for splitting pureJobHours
      const baselineNetModelGrams =
        totalModelGrams / (quantity * wasteMultiplier * Math.max(0.1, directModelVolumeScale));
      const baseMeshExtrusionHours =
        directScaleTimeRatio > 0
          ? meshExtrusionOneCopyHours / directScaleTimeRatio
          : meshExtrusionOneCopyHours;
      const representativeFlowMm3PerSec = hasMeshGeometry
        ? currentProfile.avgVolumetricFlowMm3PerSec
        : Math.max(2.0, pricing.volumetricFlowMm3PerSec * 0.38 * Math.pow(layerHeight / 0.2, 0.72));
      const baseGramExtrusionHours =
        baselineNetModelGrams > 0
          ? ((baselineNetModelGrams / avgDensity) * 1000) / representativeFlowMm3PerSec / 3600
          : 0;
      // Multicolor parts add ~12% internal color-boundary walls & extra retractions
      const estBaseExtrusionHours =
        (hasMeshGeometry
          ? Math.max(baseMeshExtrusionHours, baseGramExtrusionHours * 0.85)
          : baseGramExtrusionHours) * 1.12;

      let embeddedOneJobHours: number;
      if (hasExactGcodeSwaps) {
        embeddedOneJobHours = Math.min(pureJobHours * 0.9, swapBasedOneJobHours);
      } else if (estBaseExtrusionHours > 0) {
        const impliedSwapHours = Math.max(0, pureJobHours - estBaseExtrusionHours);
        embeddedOneJobHours = Math.min(
          pureJobHours * 0.86,
          Math.max(swapBasedOneJobHours, impliedSwapHours)
        );
      } else {
        embeddedOneJobHours = Math.min(pureJobHours * 0.82, swapBasedOneJobHours);
      }

      const pureExtrusionOneCopyHours =
        Math.max(0.05, pureJobHours - embeddedOneJobHours) * directScaleTimeRatio;
      const perPlateSwapAndTowerHours = embeddedOneJobHours / originalPlates;
      // Physical inter-object travel + retract jump on A1 (700 mm/s travel + retract/Z-hop ≈ 0.35 s per extra copy/layer)
      const interCopyLayers = totalLayersForCooling > 0 ? totalLayersForCooling : 200;
      const extraCopiesTotal = Math.max(0, quantity - batchPlates);
      const interCopyTravelHours = (extraCopiesTotal * interCopyLayers * 0.35) / 3600;
      estimatedPrintHours = roundTwoDecimals(
        Math.max(
          0.1,
          pureExtrusionOneCopyHours * quantity * controlTimeMultiplier +
            interCopyTravelHours +
            perPlateSwapAndTowerHours * batchPlates +
            batchPlates * overheadHours
        )
      );
    } else if (!isMulticolor && savedPurgePlates > 0 && hasMeshGeometry) {
      // Single-color same-plate batch: if 1 copy was slowed down by Bambu's 6 s/layer cooling floor,
      // batching copies on 1 plate removes that per-copy cooling wait!
      const minCoolingHours = minCoolingFloorSecondsPerPlate / 3600;
      const baseRawMeshH =
        directScaleTimeRatio > 0
          ? meshRawExtrusionOneCopySeconds / 3600 / directScaleTimeRatio
          : meshRawExtrusionOneCopySeconds / 3600;
      const coolingWaitOneCopy =
        minCoolingHours > baseRawMeshH * 1.1 && pureJobHours > baseRawMeshH * 1.2
          ? Math.min(pureJobHours - baseRawMeshH, minCoolingHours - baseRawMeshH)
          : 0;
      const realExtrusionOneCopy =
        Math.max(0.03, pureJobHours - coolingWaitOneCopy) * directScaleTimeRatio;
      let totalExtrusionHours = 0;
      let remaining = quantity;
      for (let p = 0; p < batchPlates; p++) {
        const copiesHere = Math.min(copiesPerPlate, remaining);
        remaining -= copiesHere;
        const interCopyTravelSec =
          copiesHere > 1 ? (copiesHere - 1) * totalLayersForCooling * 0.35 : 0;
        const plateRawSec =
          realExtrusionOneCopy * copiesHere * controlTimeMultiplier * 3600 + interCopyTravelSec;
        totalExtrusionHours +=
          applyBambuCoolingFloorSeconds(plateRawSec, totalLayersForCooling) / 3600;
      }
      estimatedPrintHours = roundTwoDecimals(
        Math.max(0.1, totalExtrusionHours + batchPlates * overheadHours)
      );
    } else {
      estimatedPrintHours = roundTwoDecimals(
        Math.max(
          0.1,
          pureJobHours * directScaleTimeRatio * quantity * controlTimeMultiplier +
            batchPlates * overheadHours
        )
      );
    }
  } else {
    // Mesh mode: Bambu A1 multi-feature kinematics + plate-level 6 s/layer cooling floor
    let extrusionSeconds = 0;
    let remaining = quantity;
    // Multicolor parts have extra internal color-boundary walls & retractions (~10%)
    const multicolorWallFactor = isMulticolor ? 1.1 : 1.0;
    const singleCopyRawSeconds =
      meshRawExtrusionOneCopySeconds * controlTimeMultiplier * multicolorWallFactor;
    for (let p = 0; p < batchPlates; p++) {
      const copiesHere = Math.min(copiesPerPlate, remaining);
      remaining -= copiesHere;
      const interCopyTravelSec =
        copiesHere > 1 ? (copiesHere - 1) * totalLayersForCooling * 0.35 : 0;
      const plateRawSec = singleCopyRawSeconds * copiesHere + interCopyTravelSec;
      extrusionSeconds +=
        !isMulticolor && totalLayersForCooling > 0
          ? applyBambuCoolingFloorSeconds(plateRawSec, totalLayersForCooling)
          : plateRawSec;
    }
    const swapSecondsTotal = rawSwapSecondsPerPlate * batchPlates;
    const primeTowerSecondsTotal = primeTowerSecondsPerPlate * batchPlates;
    const heatupSecondsTotal = pricing.heatupMinutes * 60 * batchPlates;
    estimatedPrintHours = roundTwoDecimals(
      Math.max(
        0.15,
        (extrusionSeconds + swapSecondsTotal + primeTowerSecondsTotal + heatupSecondsTotal) /
          3600
      )
    );
  }

  // Energy & machine depreciation
  const electricityCostRaw =
    (pricing.avgWattageW / 1000) *
    estimatedPrintHours *
    pricing.electricityRateTwdPerKwh;
  const machineCostRaw = estimatedPrintHours * pricing.machineRateTwdPerHour;
  const setupFeeRaw = pricing.setupFeeTwd;

  const baseProductionCost =
    materialCostRaw + purgeWasteCostRaw + electricityCostRaw + machineCostRaw + setupFeeRaw;

  // Evaluate DB-configured extra fees + provider-controlled parameter surcharges
  const selectedIds = new Set(req.selectedExtraFeeIds || []);
  const isLargePrint =
    estimatedPrintHours >= 8 || totalModelGrams + totalPurgeGrams >= 250;

  const appliedExtraFees: AppliedExtraFee[] = [];
  let extraFeesRaw = 0;

  for (const fee of extraFees) {
    if (!fee.enabled) continue;

    let applies = false;
    if (fee.trigger === 'always') applies = true;
    else if (fee.trigger === 'supports' && req.supports !== 'none') applies = true;
    else if (fee.trigger === 'multicolor' && isMulticolor) applies = true;
    else if (fee.trigger === 'large_print' && isLargePrint) applies = true;
    else if (fee.trigger === 'selectable' && selectedIds.has(fee.id)) applies = true;

    if (!applies) continue;

    const computed =
      fee.mode === 'percent'
        ? baseProductionCost * (fee.amount / 100)
        : fee.amount;
    if (computed <= 0) continue;

    extraFeesRaw += computed;
    appliedExtraFees.push({
      id: fee.id,
      name: fee.publicLabel || fee.name,
      nameZh: fee.publicLabelZh || fee.nameZh,
      trigger: fee.trigger,
      amountTwd: roundMoney(computed),
    });
  }

  for (const pf of pendingControlFees) {
    const computed =
      pf.mode === 'percent' ? baseProductionCost * (pf.amount / 100) : pf.amount;
    if (computed <= 0) continue;
    extraFeesRaw += computed;
    appliedExtraFees.push({
      id: pf.id,
      name: pf.name,
      nameZh: pf.nameZh,
      trigger: 'provider_control',
      amountTwd: roundMoney(computed),
    });
  }

  const productionWithExtras = baseProductionCost + extraFeesRaw;
  const failureBufferRaw =
    productionWithExtras * (Math.max(0, pricing.failureBufferPercent) / 100);
  const costWithBuffer = productionWithExtras + failureBufferRaw;
  const profitMarginRaw =
    costWithBuffer * (Math.max(0, pricing.profitMarginPercent) / 100);

  const subtotalBeforeMinTwd = roundMoney(costWithBuffer + profitMarginRaw);
  const minOrderApplied = subtotalBeforeMinTwd < pricing.minOrderPriceTwd;
  const totalBeforeDiscountTwd = minOrderApplied
    ? roundMoney(pricing.minOrderPriceTwd)
    : subtotalBeforeMinTwd;

  // Core cost components a coupon may waive (material & electricity are never waivable)
  const coreWaivables: WaivedFee[] = [
    { id: CORE_WAIVER_IDS.machine, name: 'Machine & Wear', nameZh: '機台折舊與工時費', amountTwd: roundMoney(machineCostRaw) },
    { id: CORE_WAIVER_IDS.setup, name: 'Prep & Setup Fee', nameZh: '切片整備與上機費', amountTwd: roundMoney(setupFeeRaw) },
    { id: CORE_WAIVER_IDS.failureBuffer, name: 'Failure-Rate Buffer', nameZh: '列印風險與良率緩衝', amountTwd: roundMoney(failureBufferRaw) },
    { id: CORE_WAIVER_IDS.profitMargin, name: 'Studio Margin', nameZh: '製作與技術服務利潤', amountTwd: roundMoney(profitMarginRaw) },
  ].filter((c) => c.amountTwd > 0);

  // Same pricing chain with the waived items removed (buffer & margin shrink accordingly)
  const totalWithout = (ids: Set<string>): number => {
    const waivedFeeRaw = appliedExtraFees
      .filter((f) => ids.has(f.id))
      .reduce((acc, f) => acc + f.amountTwd, 0);
    const prod =
      materialCostRaw +
      purgeWasteCostRaw +
      electricityCostRaw +
      (ids.has(CORE_WAIVER_IDS.machine) ? 0 : machineCostRaw) +
      (ids.has(CORE_WAIVER_IDS.setup) ? 0 : setupFeeRaw) +
      Math.max(0, extraFeesRaw - waivedFeeRaw);
    const buffer = ids.has(CORE_WAIVER_IDS.failureBuffer)
      ? 0
      : prod * (Math.max(0, pricing.failureBufferPercent) / 100);
    const margin = ids.has(CORE_WAIVER_IDS.profitMargin)
      ? 0
      : (prod + buffer) * (Math.max(0, pricing.profitMarginPercent) / 100);
    const sub = roundMoney(prod + buffer + margin);
    return sub < pricing.minOrderPriceTwd ? roundMoney(pricing.minOrderPriceTwd) : sub;
  };
  const couponResult = evaluateCoupon(
    req.couponCode,
    totalBeforeDiscountTwd,
    coupons,
    [...appliedExtraFees, ...coreWaivables],
    totalWithout
  );
  const waivedIdSet = new Set((couponResult.appliedCoupon?.waivedFees || []).map((w) => w.id));
  for (const fee of appliedExtraFees) {
    if (waivedIdSet.has(fee.id)) fee.waived = true;
  }
  const discountTwd = couponResult.appliedCoupon?.discountTwd ?? 0;
  const totalTwd = roundMoney(Math.max(0, totalBeforeDiscountTwd - discountTwd));
  const unitPriceTwd = roundMoney(totalTwd / quantity);

  return {
    fitsBuildPlate,
    scaledDimensionsMm,
    estimatedWeightGrams: roundOneDecimal(totalModelGrams + totalPurgeGrams),
    modelWeightGrams: roundOneDecimal(totalModelGrams),
    purgeWeightGrams: roundOneDecimal(totalPurgeGrams),
    purgeMethod: useSlicerExact
      ? 'slicer_exact'
      : baselineTransitions.length > 0
      ? 'weighted_transitions'
      : 'none',
    totalSwaps: baselineSwapsPerPlate * batchPlates,
    primeTowerUsed: needsPrimeTower,
    primeTowerGrams: needsPrimeTower
      ? roundOneDecimal(effectivePrimeTowerGramsPerPlate * batchPlates)
      : 0,
    ...(primeTowerFootprintMm ? { primeTowerFootprintMm } : {}),
    platePackingMode: printSequence,
    platesUsed: batchPlates,
    copiesPerPlate,
    estimatedPrintHours,
    perColorUsage,
    appliedExtraFees,
    breakdown: {
      materialCostTwd: roundMoney(materialCostRaw),
      purgeWasteCostTwd: roundMoney(purgeWasteCostRaw),
      electricityCostTwd:
        electricityCostRaw > 0 ? Math.max(1, roundMoney(electricityCostRaw)) : 0,
      machineCostTwd: roundMoney(machineCostRaw),
      setupFeeTwd: roundMoney(setupFeeRaw),
      extraFeesTwd: roundMoney(extraFeesRaw),
      failureBufferTwd: roundMoney(failureBufferRaw),
      profitMarginTwd: roundMoney(profitMarginRaw),
      subtotalBeforeMinTwd,
      minOrderApplied,
      ...(discountTwd > 0
        ? { subtotalBeforeDiscountTwd: totalBeforeDiscountTwd, discountTwd }
        : {}),
      totalTwd,
      unitPriceTwd,
    },
    ...couponResult.fields,
    showDetailedBreakdown: pricing.showDetailedBreakdown,
    overallStockStatus,
    currency: pricing.currency,
  };
}

function couponExpired(expiresAt: string | null | undefined, now: Date): boolean {
  if (!expiresAt) return false;
  const trimmed = expiresAt.trim();
  if (!trimmed) return false;
  // Date-only values are valid through the end of that day (UTC+8 / Taiwan time).
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T23:59:59+08:00` : trimmed;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && ts < now.getTime();
}

/** Waiver IDs for core cost components (material & electricity are intentionally not waivable) */
export const CORE_WAIVER_IDS = {
  machine: 'core:machine',
  setup: 'core:setup',
  failureBuffer: 'core:failure_buffer',
  profitMargin: 'core:profit_margin',
} as const;

/** True when a waiver ID matches an applied fee (provider select options are "ctrlId:optId"). */
function waiverMatches(waiverId: string, feeId: string): boolean {
  return feeId === waiverId || feeId.startsWith(`${waiverId}:`);
}

/**
 * Validate a coupon code against the private coupon list (case-insensitive).
 * Discount = waived add-ons (removed from the full pricing chain, so their failure-buffer and
 * margin share disappears too) + percent / fixed value applied to the remaining total.
 */
export function evaluateCoupon(
  code: string | undefined,
  totalTwd: number,
  coupons: AdminCoupon[],
  waivableItems: Array<{ id: string; name: string; nameZh: string; amountTwd: number }> = [],
  totalWithout?: (waivedIds: Set<string>) => number,
  now: Date = new Date()
): {
  appliedCoupon?: AppliedCoupon;
  fields: Pick<QuoteResponse, 'appliedCoupon' | 'couponStatus' | 'couponMinOrderTwd'>;
} {
  const normalized = (code || '').trim().toUpperCase();
  if (!normalized) return { fields: {} };
  const coupon = coupons.find((c) => c.enabled && c.code.trim().toUpperCase() === normalized);
  if (!coupon) return { fields: { couponStatus: 'invalid' } };
  if (couponExpired(coupon.expiresAt, now)) return { fields: { couponStatus: 'expired' } };
  const minOrder = Math.max(0, Number(coupon.minOrderTwd) || 0);
  if (totalTwd < minOrder) {
    return { fields: { couponStatus: 'min_order_not_met', couponMinOrderTwd: minOrder } };
  }

  // 1) Waived add-ons
  const waiverIds = (coupon.waivedFeeIds || []).map(String).filter(Boolean);
  const waivedFees: WaivedFee[] = waivableItems
    .filter((f) => waiverIds.some((w) => waiverMatches(w, f.id)))
    .map((f) => ({ id: f.id, name: f.name, nameZh: f.nameZh, amountTwd: f.amountTwd }));
  const waivedRaw = waivedFees.reduce((acc, f) => acc + f.amountTwd, 0);
  const totalAfterWaive =
    waivedRaw > 0 && totalWithout
      ? Math.min(totalTwd, totalWithout(new Set(waivedFees.map((f) => f.id))))
      : Math.max(0, totalTwd - waivedRaw);
  const waivedDiscount = roundMoney(Math.max(0, totalTwd - totalAfterWaive));

  // 2) Percent / fixed value on the remaining total
  const value = Math.max(0, Number(coupon.value) || 0);
  let valueDiscount =
    coupon.mode === 'percent' ? (totalAfterWaive * Math.min(100, value)) / 100 : value;
  if (coupon.mode === 'percent' && coupon.maxDiscountTwd != null && coupon.maxDiscountTwd > 0) {
    valueDiscount = Math.min(valueDiscount, coupon.maxDiscountTwd);
  }
  valueDiscount = Math.max(0, Math.min(totalAfterWaive, valueDiscount));

  const discount = roundMoney(Math.min(totalTwd, waivedDiscount + valueDiscount));
  if (discount <= 0) {
    return {
      fields: { couponStatus: waiverIds.length > 0 && value <= 0 ? 'not_applicable' : 'invalid' },
    };
  }
  const appliedCoupon: AppliedCoupon = {
    code: coupon.code.trim().toUpperCase(),
    label: coupon.label,
    labelZh: coupon.labelZh,
    discountTwd: discount,
    ...(waivedFees.length > 0 ? { waivedDiscountTwd: waivedDiscount, waivedFees } : {}),
  };
  return { appliedCoupon, fields: { appliedCoupon, couponStatus: 'applied' } };
}
