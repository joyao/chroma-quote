export type MaterialType = 'PLA' | 'PLA Glow' | 'PETG' | 'ABS' | 'TPU' | 'ASA';

export type FinishType =
  | 'Matte'
  | 'Glossy'
  | 'Silk'
  | 'Translucent'
  | 'Sparkle'
  | 'Glow';

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface PublicFilament {
  id: string;
  name: string;
  nameZh: string;
  brand: string;
  material: MaterialType;
  finish: FinishType;
  colorHex: string;
  densityGPerCm3: number;
  stockStatus: StockStatus;
  active: boolean;
  amsSlot?: number | null;
  tags?: string[];
}

export interface AdminFilament extends PublicFilament {
  costPerKgTwd: number;
  totalGrams: number;
  remainingGrams: number;
  lowStockThresholdGrams: number;
  notes?: string;
}

export interface PrinterBuildVolume {
  name: string;
  xMm: number;
  yMm: number;
  zMm: number;
}

export type ExtraFeeMode = 'fixed' | 'percent';

export type ExtraFeeTrigger =
  | 'always'
  | 'supports'
  | 'multicolor'
  | 'large_print'
  | 'selectable';

export interface PublicExtraFee {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  trigger: 'selectable';
  mode: ExtraFeeMode;
  amount: number;
}

export interface AdminExtraFee {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  trigger: ExtraFeeTrigger;
  mode: ExtraFeeMode;
  amount: number;
  enabled: boolean;
  publicLabel?: string;
  publicLabelZh?: string;
}

export type ProviderControlType = 'select' | 'toggle';

export interface ProviderControlOption {
  id: string;
  label: string;
  labelZh: string;
  mode: ExtraFeeMode;
  amount: number;
  timeMultiplier?: number;
}

export interface AdminProviderControl {
  id: string;
  type: ProviderControlType;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  enabled: boolean;
  showPriceBadge: boolean;
  defaultOptionId?: string;
  options: ProviderControlOption[];
  // Used when type === 'toggle'
  toggleMode?: ExtraFeeMode;
  toggleAmount?: number;
  toggleTimeMultiplier?: number;
  sortOrder: number;
}

export interface PublicProviderControlOption {
  id: string;
  label: string;
  labelZh: string;
  mode?: ExtraFeeMode;
  amount?: number;
}

export interface PublicProviderControl {
  id: string;
  type: ProviderControlType;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  showPriceBadge: boolean;
  defaultOptionId?: string;
  options: PublicProviderControlOption[];
  toggleMode?: ExtraFeeMode;
  toggleAmount?: number;
}

export interface PricingConfig {
  printerName: string;
  buildVolumeX: number;
  buildVolumeY: number;
  buildVolumeZ: number;
  avgWattageW: number;
  electricityRateTwdPerKwh: number;
  machineRateTwdPerHour: number;
  setupFeeTwd: number;
  wasteFactorPercent: number;
  failureBufferPercent: number;
  profitMarginPercent: number;
  minOrderPriceTwd: number;
  volumetricFlowMm3PerSec: number;
  heatupMinutes: number;
  amsPurgeGramsPerSwap: number;
  /** Bambu Studio Flushing Volumes Multiplier (default 1.0; 0.6–0.8 when Flush-into-Infill / tuned) */
  amsFlushMultiplier?: number;
  amsSwapSeconds: number;
  amsPrimeTowerGrams: number;
  showDetailedBreakdown: boolean;
  currency: 'TWD';
}

export interface PublicPrintedItem {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  category: string;
  material: MaterialType;
  colorHexes: string[];
  dimensionsText: string;
  priceTwd: number;
  quantity: number;
  imageUrl?: string;
  active: boolean;
}

export interface AdminPrintedItem extends PublicPrintedItem {
  costTwd: number;
  storageLocation: string;
  notes: string;
}

export interface PublicCatalogResponse {
  printer: PrinterBuildVolume;
  filaments: PublicFilament[];
  selectableFees: PublicExtraFee[];
  providerControls: PublicProviderControl[];
  printedItems: PublicPrintedItem[];
  showDetailedBreakdown: boolean;
  currency: 'TWD';
}

export type SupportLevel = 'none' | 'light' | 'heavy';

export interface ColorAllocationInput {
  filamentId: string;
  sharePercent: number;
}

export interface MakerWorldProfileSummary {
  profileId: string;
  title: string;
  weightGrams: number;
  printSeconds: number;
  plateCount: number;
  filamentCount: number;
}

export interface MakerWorldInspectResponse {
  valid: boolean;
  canonicalUrl: string;
  modelId: string;
  profileId?: string;
  title: string;
  coverImage?: string;
  fetchedMetadata: boolean;
  blockedByHost?: boolean;
  profiles: MakerWorldProfileSummary[];
}

export interface SlicerFilamentGrams {
  filamentId: string;
  /** Exact grams for this filament from the slicer (already includes its own flush/purge + prime tower share) */
  grams: number;
}

export interface DirectSlicerMetrics {
  weightGrams: number;
  printHours: number;
  sourceUrl?: string;
  modelTitle?: string;
  profileName?: string;
  /** Per-filament exact grams from a sliced Bambu .3mf (slice_info.config used_g per AMS slot) */
  perFilamentGrams?: SlicerFilamentGrams[];
  /** Plates in the original sliced project (e.g. a MakerWorld .3mf with 3 plates) */
  originalPlates?: number;
  /** Plates after re-packing objects together on the A1 bed (≤ originalPlates) */
  targetPlates?: number;
  /** Footprint of ONE copy of the whole job (used to fit multiple copies on one plate) */
  footprintMm?: { x: number; y: number };
  /** Exact flush waste grams parsed from Metadata/plate_*.gcode inside a sliced .3mf */
  slicerFlushGrams?: number;
  /** Exact prime tower grams parsed from Metadata/plate_*.gcode inside a sliced .3mf */
  slicerPrimeTowerGrams?: number;
  /** Exact filament change count parsed from .gcode or triangle paint_color in a .3mf */
  slicerSwapCount?: number;
  /** True only when slicerSwapCount/flush came from exact Metadata/plate_*.gcode (not partial paint_color) */
  hasExactGcode?: boolean;
  /** Exact machine preparation seconds (total - model printing time) parsed from plate_*.gcode header */
  slicerPrepareSeconds?: number;
  /** Exact AMS tool-change (unload+load+cut/wipe+pulsatile flush) seconds parsed from plate_*.gcode */
  slicerSwapAndFlushSeconds?: number;
  /** Exact prime tower extrusion seconds parsed from plate_*.gcode */
  slicerPrimeTowerSeconds?: number;
  /** Original slicer settings stored inside the .3mf / profile so user overrides (infill %, pattern, walls, layer height, supports) scale weight & time accurately */
  baselineSettings?: {
    layerHeightMm?: number;
    infillPercent?: number;
    infillPattern?: InfillPattern;
    wallLoops?: number;
    supports?: SupportLevel;
  };
}

export type InfillPattern =
  | 'gyroid'
  | 'grid'
  | 'crosshatch'
  | 'cubic'
  | 'honeycomb'
  | 'rectilinear'
  | 'lightning';

/** One AMS color change: the nozzle switches FROM one filament TO another (the incoming filament is flushed) */
export interface SwapTransitionInput {
  fromFilamentId: string;
  toFilamentId: string;
  count: number;
}

export type PurgeMethod = 'weighted_transitions' | 'slicer_exact' | 'none';

export interface QuoteRequest {
  fileName: string;
  volumeCm3: number;
  surfaceAreaCm2: number;
  dimensionsMm: {
    x: number;
    y: number;
    z: number;
  };
  scalePercent: number;
  quantity: number;
  layerHeightMm: number;
  infillPercent: number;
  infillPattern?: InfillPattern;
  wallLoops: number;
  supports: SupportLevel;
  colors: ColorAllocationInput[];
  colorChanges: number;
  /** Optional exact from→to swap list (e.g. simulated from part Z-overlap). Falls back to a cyclic AMS order. */
  swapTransitions?: SwapTransitionInput[];
  /** Bambu Studio print sequence: 'by_layer' (default, prime tower enabled) or 'by_object' (sequential, 73mm A1 clearance, 25mm rod height limit, no prime tower) */
  printSequence?: 'by_layer' | 'by_object';
  /** Exact Z height (mm) of the last color-change layer; prime tower stops growing above this height */
  primeTowerHeightMm?: number;
  /** Individual object bounding boxes (mm, already scaled) for accurate 2D multi-object plate packing */
  objectFootprintsMm?: Array<{ x: number; y: number; z: number }>;
  selectedExtraFeeIds: string[];
  selectedControls?: Record<string, string | boolean>;
  directMetrics?: DirectSlicerMetrics;
  /** Optional promo / coupon code; validated server-side only */
  couponCode?: string;
}

export type CouponDiscountMode = 'percent' | 'fixed';

/** Private coupon definition (admin only, never exposed in the public catalog) */
export interface AdminCoupon {
  id: string;
  code: string;
  label: string;
  labelZh: string;
  mode: CouponDiscountMode;
  /** percent: 0-100; fixed: NT$ amount off the order */
  value: number;
  minOrderTwd: number;
  maxDiscountTwd?: number | null;
  /** ISO date (YYYY-MM-DD or full ISO); null = never expires */
  expiresAt?: string | null;
  enabled: boolean;
  notes: string;
  /**
   * Extra fee IDs and/or provider control IDs this coupon waives (removes) when they are
   * applied to the quote — e.g. free sanding, free gift packaging, free 0.2mm nozzle upgrade.
   * Can be combined with a percent / fixed value (set value to 0 for a waive-only coupon).
   */
  waivedFeeIds?: string[];
}

export interface WaivedFee {
  id: string;
  name: string;
  nameZh: string;
  amountTwd: number;
}

export interface AppliedCoupon {
  code: string;
  label: string;
  labelZh: string;
  discountTwd: number;
  /** Portion of the discount coming from waived add-ons (incl. their buffer & margin share) */
  waivedDiscountTwd?: number;
  waivedFees?: WaivedFee[];
}

export type CouponStatus =
  | 'applied'
  | 'invalid'
  | 'min_order_not_met'
  | 'expired'
  /** Waive-only coupon, but none of its add-ons are selected in this quote */
  | 'not_applicable';

export interface PerColorUsage {
  filamentId: string;
  name: string;
  nameZh: string;
  brand: string;
  material: MaterialType;
  colorHex: string;
  modelGrams: number;
  purgeGrams: number;
  totalGrams: number;
  materialCostTwd: number;
  /** Purge cost portion for this filament (its own price per gram × its purge grams) */
  purgeCostTwd?: number;
  /** How many times this filament is swapped IN (flushed into the nozzle) */
  swapInCount?: number;
  stockCheck: 'ok' | 'low' | 'insufficient';
  shortageGrams?: number;
}

export interface AppliedExtraFee {
  id: string;
  name: string;
  nameZh: string;
  trigger: ExtraFeeTrigger | 'provider_control';
  amountTwd: number;
  /** True when the applied coupon removes this add-on */
  waived?: boolean;
}

export interface QuoteBreakdown {
  materialCostTwd: number;
  purgeWasteCostTwd: number;
  electricityCostTwd: number;
  machineCostTwd: number;
  setupFeeTwd: number;
  extraFeesTwd: number;
  failureBufferTwd: number;
  profitMarginTwd: number;
  subtotalBeforeMinTwd: number;
  minOrderApplied: boolean;
  /** Total before coupon discount (only set when a coupon is applied) */
  subtotalBeforeDiscountTwd?: number;
  discountTwd?: number;
  totalTwd: number;
  unitPriceTwd: number;
}

export interface QuoteResponse {
  fitsBuildPlate: boolean;
  scaledDimensionsMm: { x: number; y: number; z: number };
  estimatedWeightGrams: number;
  modelWeightGrams: number;
  purgeWeightGrams: number;
  purgeMethod?: PurgeMethod;
  totalSwaps?: number;
  primeTowerUsed?: boolean;
  /** Estimated total prime tower weight (g) across all plates (0 when disabled or By Object) */
  primeTowerGrams?: number;
  /** Reserved XY footprint (mm) of the prime tower incl. 3 mm brim on each plate */
  primeTowerFootprintMm?: { x: number; y: number };
  /** Packing rule used to fit copies onto the build plate */
  platePackingMode?: 'by_layer' | 'by_object';
  /** Number of print runs (plates) this quote assumes */
  platesUsed?: number;
  /** Copies of the job that fit on one plate */
  copiesPerPlate?: number;
  estimatedPrintHours: number;
  perColorUsage: PerColorUsage[];
  appliedExtraFees: AppliedExtraFee[];
  breakdown: QuoteBreakdown;
  appliedCoupon?: AppliedCoupon;
  couponStatus?: CouponStatus;
  /** Minimum order required by the coupon (when status is min_order_not_met) */
  couponMinOrderTwd?: number;
  showDetailedBreakdown: boolean;
  overallStockStatus: 'ok' | 'low' | 'insufficient';
  currency: 'TWD';
}

export interface AdminDataResponse {
  filaments: AdminFilament[];
  pricing: PricingConfig;
  extraFees: AdminExtraFee[];
  providerControls: AdminProviderControl[];
  printedItems: AdminPrintedItem[];
  coupons: AdminCoupon[];
}
