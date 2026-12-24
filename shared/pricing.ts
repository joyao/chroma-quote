import type {
  AdminCoupon,
  AdminExtraFee,
  AdminFilament,
  AdminPrintedItem,
  AdminProviderControl,
  AppliedCoupon,
  AppliedExtraFee,
  PerColorUsage,
  PricingConfig,
  PublicCatalogResponse,
  PublicFilament,
  PublicPrintedItem,
  PublicProviderControl,
  QuoteRequest,
  QuoteResponse,
  StockStatus,
  WaivedFee,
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
 * Relative flush multiplier for one AMS swap FROM → TO (1.0 ≈ an "average" swap).
 * Mirrors Bambu Studio's flushing-volume matrix behavior:
 *  - dark → light (e.g. black → white) needs the most flushing (up to 2.4×)
 *  - light → dark is cheap, since the dark color hides residue
 *  - near-identical colors need very little
 */
export function flushFactor(fromHex: string, toHex: string): number {
  const lumFrom = Math.sqrt(relativeLuminance(fromHex));
  const lumTo = Math.sqrt(relativeLuminance(toHex));
  const [r1, g1, b1] = hexToRgb01(fromHex);
  const [r2, g2, b2] = hexToRgb01(toHex);
  const colorDist = Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2) / Math.sqrt(3);
  const factor = 0.45 + 1.6 * Math.max(0, lumTo - lumFrom) + 0.55 * colorDist;
  return Math.max(0.35, Math.min(2.4, factor));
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

  const fitsBuildPlate = useDirectMetrics
    ? true
    : scaledDimensionsMm.x <= pricing.buildVolumeX &&
      scaledDimensionsMm.y <= pricing.buildVolumeY &&
      scaledDimensionsMm.z <= pricing.buildVolumeZ;

  // Volume scales by s^3, surface area scales by s^2
  const scaledVolumeCm3 = Math.max(0.05, req.volumeCm3 * scale * scale * scale);
  const scaledSurfaceAreaCm2 = Math.max(0.5, req.surfaceAreaCm2 * scale * scale);

  // Shell + infill plastic volume model
  const wallThicknessCm = (wallLoops * 0.42) / 10;
  const shellVolumeCm3 = Math.min(
    scaledVolumeCm3,
    scaledSurfaceAreaCm2 * wallThicknessCm * 0.82
  );
  const interiorVolumeCm3 = Math.max(0, scaledVolumeCm3 - shellVolumeCm3);
  const basePlasticVolumeCm3 =
    shellVolumeCm3 + interiorVolumeCm3 * (infillPct / 100);

  const supportMultiplier =
    req.supports === 'heavy' ? 1.24 : req.supports === 'light' ? 1.1 : 1.0;

  const singlePartPlasticCm3 = basePlasticVolumeCm3 * supportMultiplier;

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
  const isMulticolor = activeColors.length > 1;
  const effectiveSwaps = isMulticolor
    ? Math.max(activeColors.length - 1, Math.min(2000, Math.round(req.colorChanges || 0)))
    : 0;

  // ---- Plate planning ----
  // Direct metrics (sliced .3mf / MakerWorld): the sliced job may span several plates. If the
  // objects can be re-packed onto fewer A1 plates, and several copies fit on one plate, we save
  // per-plate overhead (heat-up, bed leveling, prime line) and multicolor purge per plate.
  const bedArea = pricing.buildVolumeX * pricing.buildVolumeY * 0.65;
  const originalPlates = useDirectMetrics
    ? Math.max(1, Math.round(direct!.originalPlates || 1))
    : 1;
  const targetPlates = useDirectMetrics
    ? Math.max(1, Math.min(originalPlates, Math.round(direct!.targetPlates || originalPlates)))
    : 1;
  const footprint = useDirectMetrics ? direct!.footprintMm : undefined;
  const copiesPerPlate =
    useDirectMetrics && targetPlates === 1 && footprint && footprint.x > 0 && footprint.y > 0 &&
    footprint.x <= pricing.buildVolumeX && footprint.y <= pricing.buildVolumeY
      ? Math.max(1, Math.floor(bedArea / ((footprint.x + 6) * (footprint.y + 6))))
      : 1;

  // Number of physical print runs. For direct metrics, purge/prime-tower is per RUN.
  const batchPlates = useDirectMetrics
    ? Math.ceil(quantity / copiesPerPlate) * targetPlates
    : Math.max(
        1,
        Math.ceil(
          (quantity * Math.max(1, scaledDimensionsMm.x * scaledDimensionsMm.y)) / bedArea
        )
      );

  // ---- Weighted AMS flush model (per plate) ----
  // Every swap flushes the INCOMING filament through the nozzle, so purge grams are charged
  // to the incoming filament at its own price. Dark → light needs far more flushing than
  // light → dark (same idea as Bambu Studio's flushing-volume matrix).
  const activeIds = activeColors.map((c) => c.filament.id);
  const activeIdSet = new Set(activeIds);
  const transitions: Array<{ from: AdminFilament; to: AdminFilament; count: number }> = [];

  const providedTransitions = (req.swapTransitions || []).slice(0, 64).filter(
    (tr) =>
      tr.count > 0 &&
      tr.fromFilamentId !== tr.toFilamentId &&
      activeIdSet.has(tr.fromFilamentId) &&
      activeIdSet.has(tr.toFilamentId)
  );

  // In slicer-exact mode, purge is already inside each slot's used_g. Only EXTRA swaps created by
  // merging differently-colored plates into one plate (sent explicitly by the client) are added.
  if (isMulticolor && (!useSlicerExact || providedTransitions.length > 0)) {
    if (providedTransitions.length > 0) {
      for (const tr of providedTransitions) {
        transitions.push({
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
        transitions.push({
          from: activeColors[fromIdx].filament,
          to: activeColors[toIdx].filament,
          count,
        });
      }
    }
  }

  const totalTransitionSwaps = transitions.reduce((sum, tr) => sum + tr.count, 0);
  // Sequential By-Object / pure layer-split only switches once per color → no prime tower
  const needsPrimeTower =
    isMulticolor && transitions.length > 0 && totalTransitionSwaps > activeColors.length - 1;

  const purgeGramsPerPlateById = new Map<string, number>();
  const swapInCountById = new Map<string, number>();
  for (const tr of transitions) {
    const grams = pricing.amsPurgeGramsPerSwap * flushFactor(tr.from.colorHex, tr.to.colorHex);
    purgeGramsPerPlateById.set(
      tr.to.id,
      (purgeGramsPerPlateById.get(tr.to.id) || 0) + grams * tr.count
    );
    swapInCountById.set(tr.to.id, (swapInCountById.get(tr.to.id) || 0) + tr.count);
  }
  if (needsPrimeTower) {
    // Every active color prints its own layers of the prime tower
    const towerShare = pricing.amsPrimeTowerGrams / activeColors.length;
    for (const id of activeIds) {
      purgeGramsPerPlateById.set(id, (purgeGramsPerPlateById.get(id) || 0) + towerShare);
    }
  }

  // MakerWorld page weight already INCLUDES purge → carve the estimate out (capped at 50%)
  const directTotalGrams = useDirectMetrics ? Math.max(0.5, direct!.weightGrams) * quantity : 0;
  let purgeScale = 1;
  if (useDirectMetrics && !useSlicerExact) {
    const rawPurgeTotal =
      Array.from(purgeGramsPerPlateById.values()).reduce((s, g) => s + g, 0) * batchPlates;
    const cap = directTotalGrams * 0.5;
    if (rawPurgeTotal > cap && rawPurgeTotal > 0) purgeScale = cap / rawPurgeTotal;
  }
  const directPurgeTotal = useDirectMetrics && !useSlicerExact
    ? Array.from(purgeGramsPerPlateById.values()).reduce((s, g) => s + g, 0) *
      batchPlates *
      purgeScale
    : 0;
  const slicerGramsTotal = slicerPerFilament.reduce((s, g) => s + g.grams, 0) || 1;

  const wasteMultiplier = 1 + Math.max(0, pricing.wasteFactorPercent) / 100;

  let totalModelGrams = 0;
  let totalPurgeGrams = 0;
  let materialCostRaw = 0;
  let purgeWasteCostRaw = 0;
  let overallStockStatus: 'ok' | 'low' | 'insufficient' = 'ok';

  const perColorUsage: PerColorUsage[] = activeColors.map(({ filament, sharePercent }) => {
    const share = sharePercent / totalShare;
    let modelGrams: number;
    if (useSlicerExact) {
      // Scale slot grams so they always sum to the sliced total weight
      modelGrams =
        (sharePercent / slicerGramsTotal) * Math.max(0.5, direct!.weightGrams) * quantity;
    } else if (useDirectMetrics) {
      modelGrams = Math.max(0, directTotalGrams - directPurgeTotal) * share;
    } else {
      modelGrams = singlePartPlasticCm3 * share * filament.densityGPerCm3 * quantity;
    }
    // Slicer-exact: only EXTRA purge from merging plates (base purge already inside used_g)
    const purgeGrams =
      (purgeGramsPerPlateById.get(filament.id) || 0) * batchPlates * purgeScale;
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
      purgeCostTwd: roundMoney(purgeCost),
      swapInCount: (swapInCountById.get(filament.id) || 0) * batchPlates,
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

  // Print time estimation
  let estimatedPrintHours: number;
  if (useDirectMetrics) {
    // Sliced time already contains one heat-up/leveling overhead per ORIGINAL plate.
    const overheadHours = pricing.heatupMinutes / 60;
    const pureJobHours = Math.max(
      0.05,
      direct!.printHours - originalPlates * overheadHours
    );
    const extraSwapHours =
      useSlicerExact && transitions.length > 0
        ? (totalTransitionSwaps * pricing.amsSwapSeconds * batchPlates) / 3600
        : 0;
    estimatedPrintHours = roundTwoDecimals(
      Math.max(
        0.1,
        pureJobHours * quantity * controlTimeMultiplier +
          batchPlates * overheadHours +
          extraSwapHours
      )
    );
  } else {
    const layerFactor = Math.pow(layerHeight / 0.2, 0.72);
    const supportTimeFactor =
      req.supports === 'heavy' ? 1.18 : req.supports === 'light' ? 1.07 : 1.0;
    const effectiveFlowMm3PerSec = Math.max(
      1.5,
      pricing.volumetricFlowMm3PerSec * 0.62 * layerFactor
    );
    const totalExtrudedMm3 = singlePartPlasticCm3 * 1000 * quantity;
    const extrusionSeconds =
      (totalExtrudedMm3 / effectiveFlowMm3PerSec) *
      supportTimeFactor *
      controlTimeMultiplier;
    const swapSecondsTotal =
      (transitions.length > 0 ? totalTransitionSwaps : effectiveSwaps) *
      pricing.amsSwapSeconds *
      batchPlates;
    const heatupSecondsTotal = pricing.heatupMinutes * 60 * batchPlates;
    estimatedPrintHours = roundTwoDecimals(
      Math.max(0.15, (extrusionSeconds + swapSecondsTotal + heatupSecondsTotal) / 3600)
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
      : transitions.length > 0
      ? 'weighted_transitions'
      : 'none',
    totalSwaps: totalTransitionSwaps * batchPlates,
    primeTowerUsed: needsPrimeTower,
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
