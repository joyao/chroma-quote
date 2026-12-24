import type {
  AdminExtraFee,
  AdminFilament,
  AppliedExtraFee,
  PerColorUsage,
  PricingConfig,
  PublicCatalogResponse,
  PublicFilament,
  QuoteRequest,
  QuoteResponse,
  StockStatus,
} from './types';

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

export function buildPublicCatalog(
  filaments: AdminFilament[],
  pricing: PricingConfig,
  extraFees: AdminExtraFee[]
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

export function calculateServerQuote(
  req: QuoteRequest,
  filaments: AdminFilament[],
  pricing: PricingConfig,
  extraFees: AdminExtraFee[]
): QuoteResponse {
  const scale = Math.max(0.1, Math.min(5, (req.scalePercent || 100) / 100));
  const quantity = Math.max(1, Math.min(200, Math.round(req.quantity || 1)));
  const layerHeight = Math.max(0.08, Math.min(0.36, req.layerHeightMm || 0.2));
  const infillPct = Math.max(0, Math.min(100, req.infillPercent ?? 15));
  const wallLoops = Math.max(1, Math.min(8, Math.round(req.wallLoops || 3)));

  // Scaled geometry
  const scaledDimensionsMm = {
    x: roundOneDecimal(req.dimensionsMm.x * scale),
    y: roundOneDecimal(req.dimensionsMm.y * scale),
    z: roundOneDecimal(req.dimensionsMm.z * scale),
  };

  const fitsBuildPlate =
    scaledDimensionsMm.x <= pricing.buildVolumeX &&
    scaledDimensionsMm.y <= pricing.buildVolumeY &&
    scaledDimensionsMm.z <= pricing.buildVolumeZ;

  // Volume scales by s^3, surface area scales by s^2
  const scaledVolumeCm3 = Math.max(0.05, req.volumeCm3 * scale * scale * scale);
  const scaledSurfaceAreaCm2 = Math.max(0.5, req.surfaceAreaCm2 * scale * scale);

  // Shell + infill plastic volume model
  // Typical 0.4mm nozzle line width is 0.42mm; top/bottom shells also contribute
  const wallThicknessCm = (wallLoops * 0.42) / 10;
  // 0.82 geometric correction accounts for corner/edge overlap
  const shellVolumeCm3 = Math.min(
    scaledVolumeCm3,
    scaledSurfaceAreaCm2 * wallThicknessCm * 0.82
  );
  const interiorVolumeCm3 = Math.max(0, scaledVolumeCm3 - shellVolumeCm3);
  const basePlasticVolumeCm3 =
    shellVolumeCm3 + interiorVolumeCm3 * (infillPct / 100);

  // Support material volume factor
  const supportMultiplier =
    req.supports === 'heavy' ? 1.24 : req.supports === 'light' ? 1.1 : 1.0;

  const singlePartPlasticCm3 = basePlasticVolumeCm3 * supportMultiplier;

  // Resolve colors and normalize shares
  const filamentMap = new Map(filaments.map((f) => [f.id, f]));
  const requestedColors = (req.colors || [])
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
  const isMulticolor = activeColors.length > 1;
  const effectiveSwaps = isMulticolor
    ? Math.max(activeColors.length - 1, Math.min(2000, Math.round(req.colorChanges || 0)))
    : 0;

  // AMS purge & prime tower: shared per plate batch (with slight scaling for multiple parts)
  const batchPlates = Math.max(
    1,
    Math.ceil(
      (quantity * Math.max(1, scaledDimensionsMm.x * scaledDimensionsMm.y)) /
        (pricing.buildVolumeX * pricing.buildVolumeY * 0.65)
    )
  );

  const totalPurgeGramsAllColors = isMulticolor
    ? (effectiveSwaps * pricing.amsPurgeGramsPerSwap + pricing.amsPrimeTowerGrams) *
      batchPlates
    : 0;

  const wasteMultiplier = 1 + Math.max(0, pricing.wasteFactorPercent) / 100;

  let totalModelGrams = 0;
  let totalPurgeGrams = 0;
  let materialCostRaw = 0;
  let purgeWasteCostRaw = 0;
  let overallStockStatus: 'ok' | 'low' | 'insufficient' = 'ok';

  const perColorUsage: PerColorUsage[] = activeColors.map(({ filament, sharePercent }) => {
    const share = sharePercent / totalShare;
    const modelGrams =
      singlePartPlasticCm3 * share * filament.densityGPerCm3 * quantity;
    const purgeGrams = isMulticolor
      ? totalPurgeGramsAllColors / activeColors.length
      : 0;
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
      stockCheck,
      shortageGrams,
    };
  });

  // Print time estimation
  // Effective volumetric speed drops at finer layer heights and increases slightly at draft heights
  const layerFactor = Math.pow(layerHeight / 0.2, 0.72);
  const supportTimeFactor =
    req.supports === 'heavy' ? 1.18 : req.supports === 'light' ? 1.07 : 1.0;
  // Real prints spend time on travels, retractions, accelerations -> ~62% of peak flow
  const effectiveFlowMm3PerSec = Math.max(
    1.5,
    pricing.volumetricFlowMm3PerSec * 0.62 * layerFactor
  );
  const totalExtrudedMm3 = singlePartPlasticCm3 * 1000 * quantity;
  const extrusionSeconds = (totalExtrudedMm3 / effectiveFlowMm3PerSec) * supportTimeFactor;
  const swapSecondsTotal = effectiveSwaps * pricing.amsSwapSeconds * batchPlates;
  const heatupSecondsTotal = pricing.heatupMinutes * 60 * batchPlates;
  const estimatedPrintHours = roundTwoDecimals(
    Math.max(0.15, (extrusionSeconds + swapSecondsTotal + heatupSecondsTotal) / 3600)
  );

  // Energy & machine depreciation
  const electricityCostRaw =
    (pricing.avgWattageW / 1000) *
    estimatedPrintHours *
    pricing.electricityRateTwdPerKwh;
  const machineCostRaw = estimatedPrintHours * pricing.machineRateTwdPerHour;
  const setupFeeRaw = pricing.setupFeeTwd;

  // Base production cost before extra fees, failure buffer, margin
  const baseProductionCost =
    materialCostRaw + purgeWasteCostRaw + electricityCostRaw + machineCostRaw + setupFeeRaw;

  // Evaluate DB-configured extra fees (private rules + customer-selected add-ons)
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

  const productionWithExtras = baseProductionCost + extraFeesRaw;
  const failureBufferRaw =
    productionWithExtras * (Math.max(0, pricing.failureBufferPercent) / 100);
  const costWithBuffer = productionWithExtras + failureBufferRaw;
  const profitMarginRaw =
    costWithBuffer * (Math.max(0, pricing.profitMarginPercent) / 100);

  const subtotalBeforeMinTwd = roundMoney(costWithBuffer + profitMarginRaw);
  const minOrderApplied = subtotalBeforeMinTwd < pricing.minOrderPriceTwd;
  const totalTwd = minOrderApplied
    ? roundMoney(pricing.minOrderPriceTwd)
    : subtotalBeforeMinTwd;
  const unitPriceTwd = roundMoney(totalTwd / quantity);

  return {
    fitsBuildPlate,
    scaledDimensionsMm,
    estimatedWeightGrams: roundOneDecimal(totalModelGrams + totalPurgeGrams),
    modelWeightGrams: roundOneDecimal(totalModelGrams),
    purgeWeightGrams: roundOneDecimal(totalPurgeGrams),
    estimatedPrintHours,
    perColorUsage,
    appliedExtraFees,
    breakdown: {
      materialCostTwd: roundMoney(materialCostRaw),
      purgeWasteCostTwd: roundMoney(purgeWasteCostRaw),
      electricityCostTwd: roundMoney(electricityCostRaw),
      machineCostTwd: roundMoney(machineCostRaw),
      setupFeeTwd: roundMoney(setupFeeRaw),
      extraFeesTwd: roundMoney(extraFeesRaw),
      failureBufferTwd: roundMoney(failureBufferRaw),
      profitMarginTwd: roundMoney(profitMarginRaw),
      subtotalBeforeMinTwd,
      minOrderApplied,
      totalTwd,
      unitPriceTwd,
    },
    showDetailedBreakdown: pricing.showDetailedBreakdown,
    overallStockStatus,
    currency: pricing.currency,
  };
}
