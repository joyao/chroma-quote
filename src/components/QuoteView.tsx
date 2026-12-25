import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Bookmark,
  Box,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Link2,
  Palette,
  Plus,
  Printer,
  Share2,
  Tag,
  SlidersHorizontal,
  Trash2,
  Receipt,
  Upload,
  X,
} from 'lucide-react';
import type {
  ColorAllocationInput,
  InfillPattern,
  MakerWorldInspectResponse,
  PublicCatalogResponse,
  PublicFilament,
  QuoteResponse,
  SupportLevel,
} from '../../shared/types';
import {
  parseMakerWorldSmartText,
  parseMakerWorldUrl,
} from '../../shared/makerworld';
import {
  estimatePrimeTowerFootprintMm,
  INFILL_PATTERN_LIST,
  INFILL_PATTERN_SPECS,
} from '../../shared/pricing';
import {
  estimatePartLayerSwaps,
  estimatePlatesNeeded,
  type ParsedModel,
} from '../lib/meshParser';
import { inspectMakerWorldLink, requestQuote } from '../lib/api';
import {
  buildMakerWorldBookmarklet,
  buildShareableMakerWorldQuoteUrl,
} from '../lib/bookmarklet';
import type { Locale } from '../i18n/translations';
import {
  formatDuration,
  formatTwd,
  TRANSLATIONS,
} from '../i18n/translations';
import { Viewport3D } from './Viewport3D';
import { PlateLayoutMiniMap } from './PlateLayoutMiniMap';

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '');
  const n = parseInt(cleaned.length === 6 ? cleaned : '888888', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function matchClosestFilament(
  targetHex: string,
  targetMaterial: string,
  catalogFilaments: PublicFilament[],
  usedIds: Set<string>
): PublicFilament | null {
  if (catalogFilaments.length === 0) return null;
  const [tr, tg, tb] = hexToRgb(targetHex);
  const normMat = targetMaterial.toUpperCase();

  let best: PublicFilament | null = null;
  let bestScore = Infinity;

  for (const f of catalogFilaments) {
    if (usedIds.has(f.id)) continue;
    const [fr, fg, fb] = hexToRgb(f.colorHex);
    const colorDist = Math.sqrt(
      (tr - fr) ** 2 + (tg - fg) ** 2 + (tb - fb) ** 2
    );
    const wantsGlow = /GLOW|夜光|螢光/.test(normMat);
    const isGlowFil = f.material === 'PLA Glow' || f.finish === 'Glow';
    const matMatch = wantsGlow
      ? isGlowFil
      : !isGlowFil && normMat.includes(f.material.toUpperCase());
    const matPenalty = matMatch ? 0 : 90;
    const stockPenalty = f.stockStatus === 'out_of_stock' ? 140 : 0;
    const score = colorDist + matPenalty + stockPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return best || catalogFilaments[0];
}

interface QuoteViewProps {
  catalog: PublicCatalogResponse;
  model: ParsedModel | null;
  parsing: boolean;
  parseError: string | null;
  colors: ColorAllocationInput[];
  onChangeColors: (next: ColorAllocationInput[]) => void;
  locale: Locale;
  onFilesSelected: (files: File[]) => void;
  onAppendFiles: (files: File[]) => void;
  onLoadSample: (kind: 'planter' | 'bracket') => void;
  onSelectZipPart: (partId: string) => void;
  onSplitToParts: () => void;
  onSplitToObjects: () => void;
  onMergeToSingle: () => void;
}

export const QuoteView: React.FC<QuoteViewProps> = ({
  catalog,
  model,
  parsing,
  parseError,
  colors,
  onChangeColors,
  locale,
  onFilesSelected,
  onAppendFiles,
  onLoadSample,
  onSelectZipPart,
  onSplitToParts,
  onSplitToObjects,
  onMergeToSingle,
}) => {
  const t = TRANSLATIONS[locale];
  const mwFileInputRef = useRef<HTMLInputElement | null>(null);
  const appendFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastMatched3mfRef = useRef<string | null>(null);

  const [sourceMode, setSourceMode] = useState<'file' | 'makerworld'>('file');
  const [mwUrlInput, setMwUrlInput] = useState('');
  const [mwInspecting, setMwInspecting] = useState(false);
  const [mwError, setMwError] = useState<string | null>(null);
  const [mwData, setMwData] = useState<MakerWorldInspectResponse | null>(null);
  const [mwSelectedProfileId, setMwSelectedProfileId] = useState<string>('');
  const [mwWeightGrams, setMwWeightGrams] = useState<number>(65);
  const [mwWeightDraft, setMwWeightDraft] = useState<string | null>(null);
  const [mwHours, setMwHours] = useState<number>(2);
  const [mwHoursDraft, setMwHoursDraft] = useState<string | null>(null);
  const [mwMins, setMwMins] = useState<number>(15);
  const [mwMinsDraft, setMwMinsDraft] = useState<string | null>(null);
  const [useExact3mfData, setUseExact3mfData] = useState(true);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const [scalePercent, setScalePercent] = useState(100);
  const [quantity, setQuantity] = useState(1);
  const [quantityDraft, setQuantityDraft] = useState<string | null>(null);
  const [layerHeightMm, setLayerHeightMm] = useState(0.2);
  const [infillPercent, setInfillPercent] = useState(15);
  const [infillPattern, setInfillPattern] = useState<InfillPattern>('gyroid');
  const [wallLoops, setWallLoops] = useState(3);
  const [supports, setSupports] = useState<SupportLevel>('none');
  const [multicolorMode, setMulticolorMode] = useState<'component' | 'layer' | 'painted'>('component');
  const [printByObjectSequential, setPrintByObjectSequential] = useState(false);
  const [consolidatePlates, setConsolidatePlates] = useState(true);
  const [mwDragOver, setMwDragOver] = useState(false);
  const [componentColorMap, setComponentColorMap] = useState<Record<string, string>>({});
  const [activeComponentId, setActiveComponentId] = useState<string | null>(null);
  const [colorChanges, setColorChanges] = useState(18);
  const [selectedExtraFeeIds, setSelectedExtraFeeIds] = useState<string[]>([]);
  const [selectedControls, setSelectedControls] = useState<
    Record<string, string | boolean>
  >({});

  // Read URL query params (?mw=...&title=...&g=...&m=...&img=...) from Bookmarklet or shared link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mwParam = params.get('mw');
    if (!mwParam) return;
    const parsed = parseMakerWorldUrl(mwParam);
    if (!parsed) return;

    const titleParam = params.get('title')?.trim();
    const gParam = parseFloat(params.get('g') || '');
    const mParam = parseInt(params.get('m') || '', 10);
    const imgParam = params.get('img')?.trim();
    const hasStats =
      Number.isFinite(gParam) && gParam > 0 && Number.isFinite(mParam) && mParam > 0;

    setSourceMode('makerworld');
    setMwUrlInput(parsed.canonicalUrl);
    setMwData({
      valid: true,
      canonicalUrl: parsed.canonicalUrl,
      modelId: parsed.modelId,
      profileId: parsed.profileId,
      title: titleParam || parsed.slugTitle,
      coverImage: imgParam && /^https?:\/\//i.test(imgParam) ? imgParam : undefined,
      fetchedMetadata: hasStats,
      profiles: [],
    });

    if (Number.isFinite(gParam) && gParam > 0) {
      setMwWeightGrams(Math.round(gParam * 10) / 10);
    }
    if (Number.isFinite(mParam) && mParam > 0) {
      setMwHours(Math.floor(mParam / 60));
      setMwMins(mParam % 60);
    }
  }, []);

  // Map every AMS slot color saved in a Bambu / MakerWorld .3mf to the closest catalog filament.
  // Sources: slice_info.config (sliced, with grams) → falls back to project_settings filament_colour.
  const slotFilamentInfo = useMemo(() => {
    if (!model || catalog.filaments.length === 0) return null;
    const meta = model.slicerMetadata;
    const project = model.projectFilaments || [];
    const slots = new Map<number, { colorHex: string; type: string; usedGrams: number }>();

    if (meta && meta.filaments.length > 0) {
      for (const sf of meta.filaments) {
        const idx = parseInt(sf.slotId, 10) - 1;
        if (!Number.isFinite(idx) || idx < 0) continue;
        const prev = slots.get(idx);
        slots.set(idx, {
          colorHex: sf.colorHex,
          type: sf.type,
          usedGrams: (prev?.usedGrams || 0) + sf.usedGrams,
        });
      }
    }
    if (slots.size === 0 && project.length > 0) {
      // Not sliced: only slots actually referenced by objects/parts/paint (or slot 1)
      const referenced = new Set<number>(
        (model.components || [])
          .map((c) => c.defaultSlotIndex)
          .filter((v): v is number => v !== undefined)
      );
      for (const s of model.paintedSwaps?.activeSlots || []) {
        referenced.add(s);
      }
      if (referenced.size === 0) referenced.add(0);
      for (const p of project) {
        if (referenced.has(p.slotIndex)) {
          slots.set(p.slotIndex, { colorHex: p.colorHex, type: p.type, usedGrams: 0 });
        }
      }
    }
    if (slots.size === 0) return null;

    const map: Record<number, string> = {};
    const byHex = new Map<string, string>();
    const usedIds = new Set<string>();
    // Match heavier slots first so the main color gets the best catalog match
    const ordered = Array.from(slots.entries()).sort((a, b) => b[1].usedGrams - a[1].usedGrams);
    for (const [idx, s] of ordered) {
      const hexKey = s.colorHex.toUpperCase();
      const existing = byHex.get(hexKey);
      if (existing) {
        map[idx] = existing;
        continue;
      }
      const match = matchClosestFilament(s.colorHex, s.type, catalog.filaments, usedIds);
      if (match) {
        usedIds.add(match.id);
        byHex.set(hexKey, match.id);
        map[idx] = match.id;
      }
    }
    return { map, slots: ordered };
  }, [model, catalog.filaments]);

  const slotMapKey = slotFilamentInfo ? JSON.stringify(slotFilamentInfo.map) : '';

  const applyFileSlotColors = () => {
    if (!slotFilamentInfo) return;
    const grams = new Map<string, number>();
    for (const [idx, s] of slotFilamentInfo.slots) {
      const fid = slotFilamentInfo.map[idx];
      if (fid) grams.set(fid, (grams.get(fid) || 0) + Math.max(1, s.usedGrams));
    }
    const total = Array.from(grams.values()).reduce((a, b) => a + b, 0) || 1;
    const next: ColorAllocationInput[] = Array.from(grams.entries())
      .slice(0, 4)
      .map(([filamentId, g]) => ({
        filamentId,
        sharePercent: Math.max(5, Math.round((g / total) * 100)),
      }));
    if (next.length > 0) onChangeColors(next);

    if (model?.components && model.components.length > 1) {
      setComponentColorMap((prev) => {
        const updated = { ...prev };
        for (const comp of model.components!) {
          const fid = slotFilamentInfo.map[comp.defaultSlotIndex ?? 0];
          if (fid) updated[comp.id] = fid;
        }
        return updated;
      });
    }
  };

  // Use the .3mf's own filament colors & print settings as defaults when a file is loaded
  useEffect(() => {
    if (!model || !slotFilamentInfo) return;
    const meta = model.slicerMetadata;
    const signature = `${model.fileName}:${meta?.totalWeightGrams ?? ''}:${slotMapKey}`;
    if (lastMatched3mfRef.current === signature) return;
    lastMatched3mfRef.current = signature;
    if (meta) setUseExact3mfData(true);
    const ps = model.projectPrintSettings;
    if (ps) {
      if (ps.layerHeightMm) {
        const allowed = [0.12, 0.16, 0.2, 0.28];
        const closest = allowed.reduce((a, b) =>
          Math.abs(b - ps.layerHeightMm!) < Math.abs(a - ps.layerHeightMm!) ? b : a
        );
        setLayerHeightMm(closest);
      }
      if (ps.infillPercent !== undefined) setInfillPercent(ps.infillPercent);
      // Keep studio default sparse infill pattern as Gyroid (螺旋體) even if the .3mf used Grid;
      // baselineSettings still records ps.infillPattern so time/weight delta stays accurate.
      if (ps.wallLoops !== undefined) setWallLoops(Math.max(1, Math.min(8, ps.wallLoops)));
      if (ps.supports !== undefined) setSupports(ps.supports ? 'light' : 'none');
    }
    applyFileSlotColors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model?.fileName, slotMapKey]);

  const selectControls = useMemo(
    () => (catalog.providerControls || []).filter((c) => c.type === 'select'),
    [catalog.providerControls]
  );
  const toggleControls = useMemo(
    () => (catalog.providerControls || []).filter((c) => c.type === 'toggle'),
    [catalog.providerControls]
  );

  // Merge defaults for any newly loaded provider controls
  const effectiveSelectedControls = useMemo(() => {
    const merged: Record<string, string | boolean> = { ...selectedControls };
    for (const ctrl of catalog.providerControls || []) {
      if (merged[ctrl.id] === undefined) {
        if (ctrl.type === 'select') {
          merged[ctrl.id] = ctrl.defaultOptionId || ctrl.options[0]?.id || '';
        } else {
          merged[ctrl.id] = false;
        }
      }
    }
    return merged;
  }, [catalog.providerControls, selectedControls]);

  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');

  const filamentById = useMemo(
    () => new Map(catalog.filaments.map((f) => [f.id, f])),
    [catalog.filaments]
  );

  const hasComponents = Boolean(model?.components && model.components.length > 1);
  const hierarchy = model?.componentHierarchy || (hasComponents ? 'parts' : 'single');
  const isSeparateObjects = hierarchy === 'objects' && hasComponents;
  const isSingleObjectParts = hierarchy === 'parts' && hasComponents;
  const canSplitShells = Boolean(
    model?.detectedShells && model.detectedShells.length > 1
  );
  const isComponentColorMode = Boolean(model && multicolorMode === 'component');

  // Auto-initialize per-component filament assignments when components change
  useEffect(() => {
    if (!model?.components || model.components.length <= 1) {
      setActiveComponentId(null);
      return;
    }

    const available = catalog.filaments.filter(
      (f) => f.stockStatus !== 'out_of_stock'
    );
    const pool = available.length > 0 ? available : catalog.filaments;
    if (pool.length === 0) return;

    const primaryId = colors[0]?.filamentId || pool[0].id;
    const paletteIds: string[] = [primaryId];
    for (const f of pool) {
      if (!paletteIds.includes(f.id)) {
        paletteIds.push(f.id);
      }
      if (paletteIds.length >= 4) break;
    }

    const nextMap: Record<string, string> = {};
    model.components.forEach((comp, idx) => {
      // Prefer the color saved in the .3mf for this object/part's AMS slot
      const fromFile = slotFilamentInfo?.map[comp.defaultSlotIndex ?? 0];
      if (fromFile) {
        nextMap[comp.id] = fromFile;
        return;
      }
      const slot =
        comp.defaultSlotIndex !== undefined
          ? comp.defaultSlotIndex
          : idx;
      nextMap[comp.id] = paletteIds[slot % paletteIds.length];
    });
    setComponentColorMap(nextMap);
    setActiveComponentId(model.components[0].id);
    setMulticolorMode('component');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model?.fileName, model?.componentHierarchy, model?.components?.length, slotMapKey]);

  const resolvedSelectedFilaments = useMemo(() => {
    const resolved: Array<{ filament: PublicFilament; sharePercent: number }> = [];
    for (const c of colors) {
      const f = filamentById.get(c.filamentId);
      if (f) resolved.push({ filament: f, sharePercent: c.sharePercent });
    }
    if (resolved.length === 0 && catalog.filaments[0]) {
      resolved.push({ filament: catalog.filaments[0], sharePercent: 100 });
    }
    return resolved;
  }, [colors, filamentById, catalog.filaments]);

  const resolvedComponentFilaments = useMemo(() => {
    const map: Record<string, PublicFilament> = {};
    if (!model?.components) return map;
    const fallback = resolvedSelectedFilaments[0]?.filament || catalog.filaments[0];
    for (const comp of model.components) {
      const filId = componentColorMap[comp.id];
      const fil = (filId ? filamentById.get(filId) : undefined) || fallback;
      if (fil) map[comp.id] = fil;
    }
    return map;
  }, [model?.components, componentColorMap, filamentById, resolvedSelectedFilaments, catalog.filaments]);

  const effectiveFilamentsForQuote = useMemo(() => {
    if (!isComponentColorMode || !model?.components || model.components.length <= 1) {
      return resolvedSelectedFilaments;
    }
    const volByFilament = new Map<string, { filament: PublicFilament; vol: number }>();
    let totalVol = 0;
    for (const comp of model.components) {
      const fil = resolvedComponentFilaments[comp.id];
      if (!fil) continue;
      const v = Math.max(0.1, comp.volumeCm3);
      totalVol += v;
      const prev = volByFilament.get(fil.id);
      if (prev) {
        prev.vol += v;
      } else {
        volByFilament.set(fil.id, { filament: fil, vol: v });
      }
    }
    const entries = Array.from(volByFilament.values());
    if (entries.length === 0) return resolvedSelectedFilaments;
    const safeTotal = totalVol > 0 ? totalVol : entries.length;
    return entries.map((e) => ({
      filament: e.filament,
      sharePercent: Math.max(1, Math.round((e.vol / safeTotal) * 100)),
    }));
  }, [isComponentColorMode, model?.components, resolvedComponentFilaments, resolvedSelectedFilaments]);

  const [zoomedThumbUrl, setZoomedThumbUrl] = useState<string | null>(null);

  // Bambu Lab A1 + AMS lite hardware guardrail warnings (TPU, Glow/夜光 + ≥0.4mm nozzle, ABS/ASA, mixed polymers)
  const a1HardwareWarnings = useMemo(() => {
    const selectedFils = effectiveFilamentsForQuote.map((e) => e.filament);
    if (selectedFils.length === 0) return [];
    const isMulti = selectedFils.length > 1;
    const isGlow = (f: PublicFilament) =>
      f.material === 'PLA Glow' ||
      f.finish === 'Glow' ||
      /glow|夜光|螢光/i.test(`${f.name} ${f.nameZh} ${(f.tags || []).join(' ')}`);

    const hasTpu = selectedFils.some((f) => f.material === 'TPU');
    const hasGlow = selectedFils.some(isGlow);
    const hasAbsAsa = selectedFils.some((f) => f.material === 'ABS' || f.material === 'ASA');

    // Check if customer selected a 0.2 mm nozzle in studio print controls
    const nozzleVal = String(effectiveSelectedControls['ctrl-nozzle'] || '');
    const is02Nozzle = /02|0\.2/i.test(nozzleVal);

    const warnings: Array<{ id: string; severity: 'danger' | 'warn'; zh: string; en: string }> = [];

    if (hasTpu) {
      warnings.push(
        isMulti
          ? {
              id: 'tpu-ams',
              severity: 'danger',
              zh: 'TPU 彈性線材不可進入 AMS lite（易卡料捲管），請改為單色並使用外部料架進料。',
              en: 'Flexible TPU cannot be fed through AMS lite (risk of tangles/jams). Switch to single-color external spool.',
            }
          : {
              id: 'tpu-ext',
              severity: 'warn',
              zh: '提醒：TPU 不可進 AMS lite，實印時將由外部料架單色進料。',
              en: 'Note: TPU is incompatible with AMS lite and will be printed single-color from the external spool.',
            }
      );
    }

    if (hasGlow) {
      if (isMulti) {
        warnings.push({
          id: 'glow-ams',
          severity: 'danger',
          zh: '夜光（PLA Glow）含高磨損螢光顆粒，不可進入 AMS lite（會磨損進料齒輪與鐵氟龍管），請改為單色外部料架列印，並須使用 ≥ 0.4 mm 硬化鋼噴頭。',
          en: 'PLA Glow filament is abrasive and cannot be used in AMS lite (wears gears & PTFE tubes). Print single-color from the external spool with a ≥ 0.4 mm hardened steel nozzle.',
        });
      } else {
        warnings.push({
          id: 'glow-ext',
          severity: 'warn',
          zh: '提醒：夜光（PLA Glow）不可進 AMS lite（須由外部料架進料），且須使用 ≥ 0.4 mm 硬化鋼噴頭。',
          en: 'Note: PLA Glow cannot use AMS lite (external spool only) and requires a ≥ 0.4 mm hardened steel nozzle.',
        });
      }
      if (is02Nozzle) {
        warnings.push({
          id: 'glow-nozzle',
          severity: 'danger',
          zh: '夜光（PLA Glow）不可搭配 0.2 mm 噴嘴（螢光顆粒極易堵頭），請改選 0.4 mm 或 0.6 mm 硬化鋼噴頭！',
          en: 'PLA Glow clogs 0.2 mm nozzles immediately — switch to a 0.4 mm or 0.6 mm hardened steel nozzle.',
        });
      }
    }

    if (hasAbsAsa) {
      warnings.push({
        id: 'abs-open-frame',
        severity: 'warn',
        zh: 'Bambu Lab A1 為開放式無封箱機身，列印 ABS / ASA 容易翹邊或層裂，建議優先改選 PETG 或 PLA。',
        en: 'Bambu Lab A1 is an open-frame printer — ABS/ASA is prone to warping and layer cracking. PETG or PLA is strongly recommended.',
      });
    }

    if (isMulti) {
      const basePolymer = (m: PublicFilament['material']) => (m === 'PLA Glow' ? 'PLA' : m);
      const distinctMats = Array.from(new Set(selectedFils.map((f) => basePolymer(f.material))));
      if (distinctMats.length > 1) {
        const list = distinctMats.join(' + ');
        warnings.push({
          id: 'mixed-materials',
          severity: 'warn',
          zh: `偵測到不同材質混印（${list}），列印溫度與層間黏合性不同，僅建議作為異材質支撐介面使用。`,
          en: `Mixed materials selected (${list}). Different print temperatures & poor interlayer bonding — recommended for support interfaces only.`,
        });
      }
    }

    return warnings;
  }, [effectiveFilamentsForQuote, effectiveSelectedControls]);

  // Bambu Studio accurate swap simulation (explicit from→to transitions so purge can be weighted)
  //  - Parts inside ONE Object: always By Layer, using each Part's real Z range
  //  - Separate Objects: By Layer from Z=0 (default) or By Object (one switch per color group)
  const partLayerSwapInfo = useMemo(() => {
    if (
      !isComponentColorMode ||
      !hasComponents ||
      !model?.components ||
      effectiveFilamentsForQuote.length <= 1
    ) {
      return null;
    }
    const idMap: Record<string, string> = {};
    for (const comp of model.components) {
      idMap[comp.id] = resolvedComponentFilaments[comp.id]?.id || '';
    }
    if (isSeparateObjects && printByObjectSequential) {
      // Print objects grouped by color: A A A → B B → C (N-1 switches, no prime tower)
      const order: string[] = [];
      for (const comp of model.components) {
        const fid = idMap[comp.id];
        if (fid && !order.includes(fid)) order.push(fid);
      }
      const transitions = order.slice(1).map((toId, i) => ({
        fromFilamentId: order[i],
        toFilamentId: toId,
        count: 1,
      }));
      return {
        totalSwaps: transitions.length,
        overlappingLayers: 0,
        totalLayers: 0,
        lastSwapHeightMm: 0,
        transitions,
      };
    }
    return estimatePartLayerSwaps(model.components, idMap, scalePercent, layerHeightMm, {
      groundAll: isSeparateObjects,
    });
  }, [
    isComponentColorMode,
    hasComponents,
    isSeparateObjects,
    printByObjectSequential,
    model?.components,
    resolvedComponentFilaments,
    effectiveFilamentsForQuote.length,
    scalePercent,
    layerHeightMm,
  ]);

  const mwTotalPrintHours = Math.max(0.05, mwHours + mwMins / 60);
  const usingMakerWorldSpecs = Boolean(
    sourceMode === 'makerworld' && mwData && mwWeightGrams > 0 && mwTotalPrintHours > 0
  );
  const using3mfSlicerSpecs = Boolean(
    sourceMode === 'file' &&
      model?.slicerMetadata &&
      useExact3mfData &&
      model.slicerMetadata.totalWeightGrams > 0 &&
      model.slicerMetadata.totalPrintSeconds > 0
  );

  // Multi-plate sliced .3mf: can its objects be re-packed onto fewer A1 plates?
  const plateConsolidation = useMemo(() => {
    const meta = model?.slicerMetadata;
    if (!using3mfSlicerSpecs || !meta || !model) return null;
    const footprints =
      isSeparateObjects && model.components
        ? model.components.map((c) => ({
            x: (c.dimensionsMm?.x ?? 0) * (scalePercent / 100),
            y: (c.dimensionsMm?.y ?? 0) * (scalePercent / 100),
            z: (c.dimensionsMm?.z ?? 10) * (scalePercent / 100),
          }))
        : [];
    const originalPlates = Math.max(1, meta.plateCount);
    const seq: 'by_layer' | 'by_object' =
      isSeparateObjects && printByObjectSequential ? 'by_object' : 'by_layer';
    const isMulti = effectiveFilamentsForQuote.length > 1;
    const primeTowerMm =
      seq === 'by_layer' && isMulti
        ? estimatePrimeTowerFootprintMm(
            effectiveFilamentsForQuote.length,
            layerHeightMm,
            partLayerSwapInfo?.totalSwaps || colorChanges || 20,
            partLayerSwapInfo?.lastSwapHeightMm || model.dimensionsMm.z * (scalePercent / 100)
          )
        : undefined;
    const minPlates =
      footprints.length > 0
        ? Math.min(
            originalPlates,
            estimatePlatesNeeded(
              footprints,
              catalog.printer.xMm,
              catalog.printer.yMm,
              catalog.printer.zMm,
              { printSequence: seq, supports, primeTowerMm }
            )
          )
        : originalPlates;
    // Footprint of ONE copy of the whole job (only meaningful when it all fits on one plate)
    let footprintMm: { x: number; y: number } | undefined;
    if (footprints.length === 1) {
      footprintMm = {
        x: Math.round(footprints[0].x),
        y: Math.round(footprints[0].y),
      };
    } else if (footprints.length === 0 && originalPlates === 1) {
      footprintMm = {
        x: Math.round(model.dimensionsMm.x * (scalePercent / 100)),
        y: Math.round(model.dimensionsMm.y * (scalePercent / 100)),
      };
    }
    return {
      originalPlates,
      minPlates,
      canConsolidate: minPlates < originalPlates,
      footprintMm,
      objectFootprintsMm: footprints.length > 1 ? footprints : undefined,
    };
  }, [
    using3mfSlicerSpecs,
    model,
    isSeparateObjects,
    printByObjectSequential,
    effectiveFilamentsForQuote.length,
    layerHeightMm,
    partLayerSwapInfo,
    colorChanges,
    supports,
    scalePercent,
    catalog.printer,
  ]);

  const consolidationActive = Boolean(
    plateConsolidation?.canConsolidate && consolidatePlates
  );
  const hasQuoteSource = Boolean(usingMakerWorldSpecs || model);

  const bookmarkletHref = useMemo(() => {
    if (typeof window === 'undefined') return '#';
    return buildMakerWorldBookmarklet(
      `${window.location.origin}${window.location.pathname}`
    );
  }, []);

  // Auto-suggest reasonable AMS swap count when switching to multicolor or loading a new model
  useEffect(() => {
    if (model && effectiveFilamentsForQuote.length > 1) {
      const scaledHeight = model.dimensionsMm.z * (scalePercent / 100);
      const layers = Math.max(10, Math.round(scaledHeight / layerHeightMm));
      const suggested = Math.max(
        effectiveFilamentsForQuote.length * 2,
        Math.min(180, Math.round(layers * 0.12))
      );
      setColorChanges(suggested);
    }
  }, [model?.fileName, effectiveFilamentsForQuote.length]);

  const inspectMakerWorldInput = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    setMwInspecting(true);
    setMwError(null);

    const smart = parseMakerWorldSmartText(trimmed);
    const targetUrl = smart ? smart.url : trimmed;

    try {
      const data = await inspectMakerWorldLink(targetUrl);
      const hasSmartStats = Boolean(
        smart?.weightGrams &&
          (smart.hours !== undefined || smart.mins !== undefined)
      );

      setMwData({
        ...data,
        title:
          data.fetchedMetadata || !smart?.extractedTitle
            ? data.title
            : smart.extractedTitle,
        fetchedMetadata: data.fetchedMetadata || hasSmartStats,
      });

      if (data.profiles.length > 0) {
        const matched =
          data.profiles.find((p) => p.profileId === data.profileId) ||
          data.profiles[0];
        setMwSelectedProfileId(matched.profileId);
        if (matched.weightGrams > 0) setMwWeightGrams(matched.weightGrams);
        if (matched.printSeconds > 0) {
          const totalMins = Math.max(1, Math.round(matched.printSeconds / 60));
          setMwHours(Math.floor(totalMins / 60));
          setMwMins(totalMins % 60);
        }
      } else {
        setMwSelectedProfileId('');
        if (smart?.weightGrams) setMwWeightGrams(smart.weightGrams);
        if (smart?.hours !== undefined) setMwHours(smart.hours);
        if (smart?.mins !== undefined) setMwMins(smart.mins);
      }
    } catch (err) {
      setMwError(
        err instanceof Error
          ? err.message
          : 'Please paste a valid MakerWorld model URL.'
      );
    } finally {
      setMwInspecting(false);
    }
  };

  const handleInspectMakerWorld = async (e: React.FormEvent) => {
    e.preventDefault();
    await inspectMakerWorldInput(mwUrlInput);
  };

  const handlePasteMakerWorld = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        setMwUrlInput(clip.trim());
        await inspectMakerWorldInput(clip.trim());
      }
    } catch {
      setMwError(
        locale === 'zh-TW'
          ? '無法自動讀取剪貼簿，請直接長按輸入框貼上連結。'
          : 'Clipboard access denied — please paste directly into the field.'
      );
    }
  };

  const handleSelectMwProfile = (profileId: string) => {
    setMwSelectedProfileId(profileId);
    const prof = mwData?.profiles.find((p) => p.profileId === profileId);
    if (!prof) return;
    if (prof.weightGrams > 0) setMwWeightGrams(prof.weightGrams);
    if (prof.printSeconds > 0) {
      const totalMins = Math.max(1, Math.round(prof.printSeconds / 60));
      setMwHours(Math.floor(totalMins / 60));
      setMwMins(totalMins % 60);
    }
  };

  // Debounced server-side quote calculation
  useEffect(() => {
    if (!hasQuoteSource) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      setQuoteError(null);
      try {
        const activeMwProfile = mwData?.profiles.find(
          (p) => p.profileId === mwSelectedProfileId
        );

        // Map each sliced AMS slot (used_g already includes its flush) to the chosen catalog filament
        const buildSlicerPerFilament = () => {
          const meta = model?.slicerMetadata;
          if (!meta || meta.filaments.length === 0) return undefined;
          const grams = new Map<string, number>();
          meta.filaments.forEach((sf, idx) => {
            const slotIdx = parseInt(sf.slotId, 10) - 1;
            let filId: string | undefined;
            if (isComponentColorMode && model?.components && model.components.length > 1) {
              const comp = model.components.find((c) => c.defaultSlotIndex === slotIdx);
              if (comp) filId = resolvedComponentFilaments[comp.id]?.id;
            }
            if (!filId && slotFilamentInfo) {
              // Keep the file's slot→color default unless the customer swapped that color
              const fileFid = slotFilamentInfo.map[slotIdx];
              const distinctFileIds: string[] = [];
              for (const [i] of slotFilamentInfo.slots) {
                const f = slotFilamentInfo.map[i];
                if (f && !distinctFileIds.includes(f)) distinctFileIds.push(f);
              }
              if (fileFid && colors.some((c) => c.filamentId === fileFid)) filId = fileFid;
              else if (fileFid) filId = colors[distinctFileIds.indexOf(fileFid)]?.filamentId;
            }
            if (!filId) filId = colors[idx]?.filamentId || colors[0]?.filamentId;
            if (filId) grams.set(filId, (grams.get(filId) || 0) + sf.usedGrams);
          });
          return Array.from(grams.entries()).map(([filamentId, g]) => ({
            filamentId,
            grams: g,
          }));
        };

        const resolveSlotToFilamentId = (slotIdx: number, fallbackIdx = 0): string | undefined => {
          if (isComponentColorMode && model?.components && model.components.length > 1) {
            const comp = model.components.find((c) => c.defaultSlotIndex === slotIdx);
            if (comp) {
              const cid = resolvedComponentFilaments[comp.id]?.id;
              if (cid) return cid;
            }
          }
          if (slotFilamentInfo) {
            const fileFid = slotFilamentInfo.map[slotIdx];
            const distinctFileIds: string[] = [];
            for (const [i] of slotFilamentInfo.slots) {
              const f = slotFilamentInfo.map[i];
              if (f && !distinctFileIds.includes(f)) distinctFileIds.push(f);
            }
            if (fileFid && colors.some((c) => c.filamentId === fileFid)) return fileFid;
            if (fileFid) {
              const mapped = colors[distinctFileIds.indexOf(fileFid)]?.filamentId;
              if (mapped) return mapped;
            }
          }
          return colors[fallbackIdx]?.filamentId || colors[0]?.filamentId;
        };

        const mapSlotTransitions = (
          slotTrs: Array<{ fromSlot: number; toSlot: number; count: number }> | undefined
        ) => {
          if (!slotTrs || slotTrs.length === 0) return undefined;
          const acc = new Map<string, number>();
          for (const tr of slotTrs) {
            const fromId = resolveSlotToFilamentId(tr.fromSlot, tr.fromSlot);
            const toId = resolveSlotToFilamentId(tr.toSlot, tr.toSlot);
            if (!fromId || !toId || fromId === toId) continue;
            const key = `${fromId}\u0000${toId}`;
            acc.set(key, (acc.get(key) || 0) + tr.count);
          }
          const out: Array<{ fromFilamentId: string; toFilamentId: string; count: number }> = [];
          for (const [key, count] of acc.entries()) {
            const [fromFilamentId, toFilamentId] = key.split('\u0000');
            out.push({ fromFilamentId, toFilamentId, count });
          }
          return out.length > 0 ? out : undefined;
        };

        const basePs = model?.projectPrintSettings;
        const baselineLayerMm = basePs?.layerHeightMm
          ? [0.12, 0.16, 0.2, 0.28].reduce((a, b) =>
              Math.abs(b - basePs.layerHeightMm!) < Math.abs(a - basePs.layerHeightMm!) ? b : a
            )
          : 0.2;

        const directMetrics = usingMakerWorldSpecs
          ? {
              weightGrams: mwWeightGrams,
              printHours: mwTotalPrintHours,
              sourceUrl: mwData?.canonicalUrl,
              modelTitle: mwData?.title,
              profileName: activeMwProfile?.title,
              originalPlates: activeMwProfile?.plateCount || 1,
              baselineSettings: {
                layerHeightMm: 0.2,
                infillPercent: 15,
                infillPattern: 'gyroid' as InfillPattern,
                wallLoops: 3,
                supports: 'none' as SupportLevel,
              },
            }
          : using3mfSlicerSpecs && model?.slicerMetadata
          ? {
              weightGrams: model.slicerMetadata.totalWeightGrams,
              printHours: model.slicerMetadata.totalPrintSeconds / 3600,
              sourceUrl: mwData?.canonicalUrl,
              modelTitle: model.fileName,
              perFilamentGrams: buildSlicerPerFilament(),
              originalPlates: plateConsolidation?.originalPlates,
              targetPlates: consolidationActive
                ? plateConsolidation?.minPlates
                : plateConsolidation?.originalPlates,
              footprintMm:
                consolidationActive && plateConsolidation?.minPlates === 1
                  ? plateConsolidation.footprintMm
                  : plateConsolidation?.originalPlates === 1
                  ? plateConsolidation.footprintMm
                  : undefined,
              ...(model.slicerMetadata.gcodeFlushGrams
                ? { slicerFlushGrams: model.slicerMetadata.gcodeFlushGrams }
                : {}),
              ...(model.slicerMetadata.gcodePrimeTowerGrams
                ? { slicerPrimeTowerGrams: model.slicerMetadata.gcodePrimeTowerGrams }
                : {}),
              ...(model.slicerMetadata.gcodePrepareSeconds
                ? { slicerPrepareSeconds: model.slicerMetadata.gcodePrepareSeconds }
                : {}),
              ...(model.slicerMetadata.gcodeSwapAndFlushSeconds
                ? { slicerSwapAndFlushSeconds: model.slicerMetadata.gcodeSwapAndFlushSeconds }
                : {}),
              ...(model.slicerMetadata.gcodePrimeTowerSeconds
                ? { slicerPrimeTowerSeconds: model.slicerMetadata.gcodePrimeTowerSeconds }
                : {}),
              ...(model.slicerMetadata.gcodeSwapCount || model.paintedSwaps?.totalSwaps
                ? {
                    slicerSwapCount:
                      model.slicerMetadata.gcodeSwapCount || model.paintedSwaps?.totalSwaps,
                    hasExactGcode: Boolean(
                      model.slicerMetadata.gcodeSwapCount ||
                        model.slicerMetadata.gcodeModelPrintSeconds
                    ),
                  }
                : model.slicerMetadata.gcodeModelPrintSeconds
                ? { hasExactGcode: true }
                : {}),
              baselineSettings: {
                layerHeightMm: baselineLayerMm,
                infillPercent: basePs?.infillPercent ?? 15,
                infillPattern: basePs?.infillPattern ?? 'gyroid',
                wallLoops: basePs?.wallLoops ? Math.max(1, Math.min(8, basePs.wallLoops)) : 3,
                supports: (basePs?.supports ? 'light' : 'none') as SupportLevel,
              },
            }
          : undefined;

        const gcodeMappedTransitions =
          using3mfSlicerSpecs && !consolidationActive
            ? mapSlotTransitions(model?.slicerMetadata?.gcodeTransitions)
            : undefined;
        const paintedMappedTransitions = mapSlotTransitions(model?.paintedSwaps?.transitions);
        const resolvedTransitions =
          gcodeMappedTransitions ||
          (partLayerSwapInfo && partLayerSwapInfo.transitions.length > 0
            ? partLayerSwapInfo.transitions
            : undefined) ||
          paintedMappedTransitions;

        const computedSwaps =
          effectiveFilamentsForQuote.length <= 1
            ? 0
            : gcodeMappedTransitions && model?.slicerMetadata?.gcodeSwapCount
            ? model.slicerMetadata.gcodeSwapCount
            : multicolorMode === 'layer'
            ? effectiveFilamentsForQuote.length - 1
            : multicolorMode === 'component' && partLayerSwapInfo
            ? partLayerSwapInfo.totalSwaps
            : model?.paintedSwaps?.totalSwaps && multicolorMode === 'component'
            ? model.paintedSwaps.totalSwaps
            : colorChanges;

        const resolvedPrimeTowerHeightMm =
          (using3mfSlicerSpecs && !consolidationActive
            ? model?.slicerMetadata?.gcodeLastSwapHeightMm
            : undefined) ||
          (partLayerSwapInfo && partLayerSwapInfo.lastSwapHeightMm > 0
            ? partLayerSwapInfo.lastSwapHeightMm
            : undefined) ||
          (model?.paintedSwaps && model.paintedSwaps.lastSwapHeightMm > 0
            ? model.paintedSwaps.lastSwapHeightMm * (scalePercent / 100)
            : undefined);

        const printSequence: 'by_layer' | 'by_object' =
          isSeparateObjects && printByObjectSequential ? 'by_object' : 'by_layer';

        const objectFootprintsMm =
          !usingMakerWorldSpecs &&
          isSeparateObjects &&
          model?.components &&
          model.components.length > 1
            ? model.components.map((c) => ({
                x: Math.round((c.dimensionsMm?.x ?? 0) * (scalePercent / 100) * 10) / 10,
                y: Math.round((c.dimensionsMm?.y ?? 0) * (scalePercent / 100) * 10) / 10,
                z: Math.round((c.dimensionsMm?.z ?? 10) * (scalePercent / 100) * 10) / 10,
              }))
            : undefined;

        const res = await requestQuote({
          fileName: usingMakerWorldSpecs
            ? mwData?.title || 'MakerWorld Model'
            : model!.fileName,
          volumeCm3: model?.volumeCm3 ?? 0,
          surfaceAreaCm2: model?.surfaceAreaCm2 ?? 0,
          dimensionsMm: model?.dimensionsMm ?? { x: 0, y: 0, z: 0 },
          scalePercent,
          quantity,
          layerHeightMm,
          infillPercent,
          infillPattern,
          wallLoops,
          supports,
          colors: effectiveFilamentsForQuote.map((s) => ({
            filamentId: s.filament.id,
            sharePercent: s.sharePercent,
          })),
          colorChanges: computedSwaps,
          printSequence,
          ...(resolvedPrimeTowerHeightMm && resolvedPrimeTowerHeightMm > 0
            ? { primeTowerHeightMm: resolvedPrimeTowerHeightMm }
            : {}),
          ...(objectFootprintsMm ? { objectFootprintsMm } : {}),
          ...(resolvedTransitions ? { swapTransitions: resolvedTransitions } : {}),
          selectedExtraFeeIds,
          selectedControls: effectiveSelectedControls,
          ...(directMetrics ? { directMetrics } : {}),
          ...(appliedCouponCode ? { couponCode: appliedCouponCode } : {}),
        });
        if (!cancelled) setQuote(res);
      } catch (err) {
        if (!cancelled) {
          setQuoteError(err instanceof Error ? err.message : 'Quote failed');
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    hasQuoteSource,
    usingMakerWorldSpecs,
    using3mfSlicerSpecs,
    model,
    mwData,
    mwSelectedProfileId,
    mwWeightGrams,
    mwTotalPrintHours,
    scalePercent,
    quantity,
    layerHeightMm,
    infillPercent,
    infillPattern,
    wallLoops,
    supports,
    effectiveFilamentsForQuote,
    multicolorMode,
    isComponentColorMode,
    isSeparateObjects,
    printByObjectSequential,
    resolvedComponentFilaments,
    colors,
    plateConsolidation,
    consolidationActive,
    slotFilamentInfo,
    partLayerSwapInfo,
    colorChanges,
    selectedExtraFeeIds,
    effectiveSelectedControls,
    appliedCouponCode,
  ]);

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    setCouponInput(code);
    setAppliedCouponCode(code);
  };

  const handleRemoveCoupon = () => {
    setCouponInput('');
    setAppliedCouponCode('');
  };

  const isCoreWaived = (id: string) =>
    Boolean(quote?.appliedCoupon?.waivedFees?.some((w) => w.id === id));

  const couponStatusMessage = (() => {
    if (!quote || !appliedCouponCode || !quote.couponStatus) return null;
    switch (quote.couponStatus) {
      case 'applied':
        return quote.appliedCoupon
          ? t.couponApplied
              .replace('{label}', locale === 'zh-TW' ? quote.appliedCoupon.labelZh : quote.appliedCoupon.label)
              .replace('{amount}', formatTwd(quote.appliedCoupon.discountTwd)) +
              (quote.appliedCoupon.waivedFees && quote.appliedCoupon.waivedFees.length > 0
                ? `${t.couponWaivedSuffix}${quote.appliedCoupon.waivedFees
                    .map((w) => (locale === 'zh-TW' ? w.nameZh : w.name))
                    .join('、')}${locale === 'zh-TW' ? '）' : ')'}`
                : '')
          : null;
      case 'not_applicable':
        return t.couponNotApplicable;
      case 'expired':
        return t.couponExpired;
      case 'min_order_not_met':
        return t.couponMinOrder.replace('{amount}', formatTwd(quote.couponMinOrderTwd ?? 0));
      default:
        return t.couponInvalid;
    }
  })();

  const handleChangeComponentFilament = (componentId: string, filamentId: string) => {
    setComponentColorMap((prev) => ({ ...prev, [componentId]: filamentId }));
  };

  const handleMatchAllComponents = () => {
    if (!model?.components || model.components.length === 0) return;
    const primaryId =
      componentColorMap[model.components[0].id] ||
      colors[0]?.filamentId ||
      catalog.filaments[0]?.id;
    if (!primaryId) return;
    const next: Record<string, string> = {};
    for (const comp of model.components) {
      next[comp.id] = primaryId;
    }
    setComponentColorMap(next);
  };

  const handleAddAmsColor = () => {
    if (colors.length >= 4) return;
    const usedIds = new Set(colors.map((c) => c.filamentId));
    const nextCandidate =
      catalog.filaments.find(
        (f) => !usedIds.has(f.id) && f.stockStatus !== 'out_of_stock'
      ) || catalog.filaments[0];
    if (!nextCandidate) return;

    const nextCount = colors.length + 1;
    const evenShare = Math.round(100 / nextCount);
    const updated = [
      ...colors.map((c) => ({ ...c, sharePercent: evenShare })),
      { filamentId: nextCandidate.id, sharePercent: 100 - evenShare * colors.length },
    ];
    onChangeColors(updated);
  };

  const handleRemoveAmsColor = (idx: number) => {
    if (colors.length <= 1) return;
    const remaining = colors.filter((_, i) => i !== idx);
    const evenShare = Math.round(100 / remaining.length);
    onChangeColors(
      remaining.map((c, i) => ({
        ...c,
        sharePercent:
          i === remaining.length - 1
            ? 100 - evenShare * (remaining.length - 1)
            : evenShare,
      }))
    );
  };

  const handleChangeSlotFilament = (idx: number, filamentId: string) => {
    const next = colors.map((c, i) => (i === idx ? { ...c, filamentId } : c));
    onChangeColors(next);
  };

  const handleChangeSlotShare = (idx: number, sharePercent: number) => {
    const next = colors.map((c, i) => (i === idx ? { ...c, sharePercent } : c));
    onChangeColors(next);
  };

  const toggleExtraFee = (id: string) => {
    setSelectedExtraFeeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const totalShareSum =
    colors.reduce((acc, c) => acc + Math.max(1, c.sharePercent), 0) || 100;

  const handleCopySummary = async () => {
    if (!hasQuoteSource || !quote) return;
    const colorLines = quote.perColorUsage
      .map((u) => {
        const label = locale === 'zh-TW' ? `${u.brand} ${u.nameZh}` : `${u.brand} ${u.name}`;
        return `  • ${label} (${u.material}): ${u.totalGrams}g${
          u.purgeGrams > 0 ? ` (${t.purgeIncluded} ${u.purgeGrams}g)` : ''
        }`;
      })
      .join('\n');

    const extraLines =
      quote.appliedExtraFees.length > 0
        ? quote.appliedExtraFees
            .map(
              (fee) =>
                `  • ${locale === 'zh-TW' ? fee.nameZh : fee.name}: ${formatTwd(fee.amountTwd)}${
                  fee.waived ? ` (${t.couponWaivedBadge})` : ''
                }`
            )
            .join('\n')
        : '';

    const summary =
      locale === 'zh-TW'
        ? [
            `【ChromaQuote 3D 列印估價單】`,
            mwData ? `MakerWorld 連結：${mwData.canonicalUrl}` : null,
            `模型名稱：${usingMakerWorldSpecs ? mwData?.title : model?.fileName}`,
            !usingMakerWorldSpecs && model
              ? `尺寸：${quote.scaledDimensionsMm.x} × ${quote.scaledDimensionsMm.y} × ${quote.scaledDimensionsMm.z} mm（縮放 ${scalePercent}%）`
              : null,
            usingMakerWorldSpecs
              ? `數量：${quantity} 件｜依 MakerWorld 切片數據（${mwWeightGrams}g / ${mwHours}h${mwMins}m）｜填充 ${infillPercent}%（${INFILL_PATTERN_SPECS[infillPattern].labelZh.split('（')[0]}）`
              : `數量：${quantity} 件｜層高 ${layerHeightMm}mm｜填充 ${infillPercent}%（${INFILL_PATTERN_SPECS[infillPattern].labelZh.split('（')[0]}）｜外牆 ${wallLoops} 層｜支撐：${
                  supports === 'none' ? '無' : supports === 'light' ? '輕度' : '高度'
                }`,
            `使用線材（預估總重 ${quote.estimatedWeightGrams}g）：`,
            colorLines,
            `預估工時：${formatDuration(quote.estimatedPrintHours, locale)}`,
            extraLines ? `附加處理項目：\n${extraLines}` : null,
            `──────────────`,
            quote.appliedCoupon
              ? `原價：${formatTwd(quote.breakdown.subtotalBeforeDiscountTwd ?? quote.breakdown.totalTwd)}\n優惠碼 ${quote.appliedCoupon.code}（${quote.appliedCoupon.labelZh}）：-${formatTwd(quote.appliedCoupon.discountTwd)}`
              : null,
            `預估總價：${formatTwd(quote.breakdown.totalTwd)}${
              quantity > 1 ? `（單件 ${formatTwd(quote.breakdown.unitPriceTwd)}）` : ''
            }`,
            `※ 實際價格以正式切片結果為準`,
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `[ChromaQuote 3D Print Estimate]`,
            mwData ? `MakerWorld Link: ${mwData.canonicalUrl}` : null,
            `Model: ${usingMakerWorldSpecs ? mwData?.title : model?.fileName}`,
            !usingMakerWorldSpecs && model
              ? `Size: ${quote.scaledDimensionsMm.x} × ${quote.scaledDimensionsMm.y} × ${quote.scaledDimensionsMm.z} mm (${scalePercent}% scale)`
              : null,
            usingMakerWorldSpecs
              ? `Qty: ${quantity} | MakerWorld Slicer Specs (${mwWeightGrams}g / ${mwHours}h ${mwMins}m)`
              : `Qty: ${quantity} | Layer: ${layerHeightMm}mm | Infill: ${infillPercent}% | Walls: ${wallLoops} | Supports: ${supports}`,
            `Filaments (${quote.estimatedWeightGrams}g total):`,
            colorLines,
            `Est. Time: ${formatDuration(quote.estimatedPrintHours, locale)}`,
            extraLines ? `Extra Fees:\n${extraLines}` : null,
            `--------------`,
            quote.appliedCoupon
              ? `Subtotal: ${formatTwd(quote.breakdown.subtotalBeforeDiscountTwd ?? quote.breakdown.totalTwd)}\nPromo ${quote.appliedCoupon.code} (${quote.appliedCoupon.label}): -${formatTwd(quote.appliedCoupon.discountTwd)}`
              : null,
            `Estimated Total: ${formatTwd(quote.breakdown.totalTwd)}${
              quantity > 1 ? ` (${formatTwd(quote.breakdown.unitPriceTwd)} / ea)` : ''
            }`,
            `* Final quote subject to slicer verification.`,
          ]
            .filter(Boolean)
            .join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = summary;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div className="quote-layout">
      {/* Left Sticky Stage: Source Mode Switcher (3D File OR MakerWorld Link) */}
      <div className="viewport-column">
        <div className="source-mode-bar no-print" role="tablist">
          <button
            type="button"
            id="btn-source-file"
            role="tab"
            aria-selected={sourceMode === 'file'}
            className={`source-mode-btn ${sourceMode === 'file' ? 'active' : ''}`}
            onClick={() => setSourceMode('file')}
          >
            <Upload size={14} />
            <span>{t.sourceTabFile}</span>
          </button>
          <button
            type="button"
            id="btn-source-makerworld"
            role="tab"
            aria-selected={sourceMode === 'makerworld'}
            className={`source-mode-btn ${sourceMode === 'makerworld' ? 'active' : ''}`}
            onClick={() => setSourceMode('makerworld')}
          >
            <Link2 size={14} />
            <span>{t.sourceTabMakerWorld}</span>
          </button>
        </div>

        {sourceMode === 'makerworld' ? (
          <div className="surface-card card-section" id="makerworld-panel">
            <div className="section-heading">
              <span className="section-heading-left">
                <Link2 size={16} />
                <span>{t.mwTitle}</span>
              </span>
              <span className="badge badge-neutral mono">MakerWorld</span>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              {t.mwSubtitle}
            </p>

            <form className="mw-input-row" onSubmit={handleInspectMakerWorld}>
              <input
                id="input-makerworld-url"
                type="text"
                className="input"
                placeholder={t.mwPlaceholder}
                value={mwUrlInput}
                onChange={(e) => setMwUrlInput(e.target.value)}
                required
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  id="btn-paste-makerworld"
                  className="btn btn-secondary"
                  disabled={mwInspecting}
                  onClick={handlePasteMakerWorld}
                  title={locale === 'zh-TW' ? '從剪貼簿一鍵貼上' : 'Paste from clipboard'}
                >
                  <ClipboardPaste size={15} />
                  <span>{locale === 'zh-TW' ? '貼上' : 'Paste'}</span>
                </button>
                <button
                  type="submit"
                  id="btn-inspect-makerworld"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={mwInspecting}
                >
                  <span>{mwInspecting ? t.mwParsing : t.mwParseBtn}</span>
                </button>
              </div>
            </form>

            {mwError && (
              <div className="stock-banner insufficient" style={{ marginTop: 10 }}>
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>{mwError}</span>
              </div>
            )}

            {mwData && (
              <>
                {mwData.coverImage && (
                  <img
                    src={mwData.coverImage}
                    alt={mwData.title}
                    className="mw-cover-hero"
                    id="makerworld-cover-preview"
                  />
                )}

                <div className="mw-linked-card" id="makerworld-linked-card">
                  {!mwData.coverImage && (
                    <div className="mw-thumb-placeholder" aria-hidden="true">
                      <Box size={24} />
                    </div>
                  )}

                  <div className="mw-info">
                    <div className="mw-model-title">{mwData.title}</div>
                    <div className="mw-meta-links">
                      <span className="badge badge-neutral mono">
                        ID #{mwData.modelId}
                      </span>
                      {mwData.profileId && (
                        <span className="badge badge-neutral mono">
                          Profile #{mwData.profileId}
                        </span>
                      )}
                      <a
                        href={mwData.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mw-ext-link"
                      >
                        <span>{t.mwOpenLink}</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title={t.mwClearLink}
                    aria-label={t.mwClearLink}
                    onClick={() => {
                      setMwData(null);
                      setMwUrlInput('');
                      setMwError(null);
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>

                <div
                  className={`stock-banner ${mwData.fetchedMetadata ? 'ok' : 'low'}`}
                  style={{ marginTop: 10 }}
                >
                  {mwData.fetchedMetadata ? (
                    <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : (
                    <Link2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  )}
                  <span>
                    {mwData.fetchedMetadata ? t.mwAutoFetched : t.mwManualHint}
                  </span>
                </div>

                <div
                  id="mw-3mf-dropzone"
                  className={`mw-3mf-dropzone ${mwDragOver ? 'drag-over' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setMwDragOver(true);
                  }}
                  onDragLeave={() => setMwDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setMwDragOver(false);
                    const files = Array.from(e.dataTransfer.files || []);
                    if (files.length > 0) {
                      onFilesSelected(files);
                      setSourceMode('file');
                    }
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                    {t.mwExactTitle}
                  </div>
                  <ol className="mw-3mf-steps">
                    <li>{t.mwExactStep1}</li>
                    <li>{t.mwExactStep2}</li>
                  </ol>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a
                      id="btn-mw-open-download"
                      href={mwData.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      <ExternalLink size={13} />
                      <span>{t.mwExactOpenBtn}</span>
                    </a>
                    <button
                      type="button"
                      id="btn-mw-drop-3mf"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => mwFileInputRef.current?.click()}
                    >
                      <Upload size={13} />
                      <span>{t.mwExactUploadBtn}</span>
                    </button>
                  </div>
                </div>

                {mwData.profiles.length > 0 && (
                  <div className="field" style={{ marginTop: 12 }}>
                    <label className="field-label" htmlFor="select-mw-profile">
                      {t.mwSelectProfile}
                    </label>
                    <select
                      id="select-mw-profile"
                      className="select"
                      value={mwSelectedProfileId}
                      onChange={(e) => handleSelectMwProfile(e.target.value)}
                    >
                      {mwData.profiles.map((p) => (
                        <option key={p.profileId} value={p.profileId}>
                          {p.title} ({p.weightGrams}g · {formatDuration(p.printSeconds / 3600, locale)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="mw-specs-grid">
                  <div className="field">
                    <label className="field-label" htmlFor="input-mw-weight">
                      {t.mwWeightLabel}
                    </label>
                    <input
                      id="input-mw-weight"
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={10000}
                      step="1"
                      className="input mono"
                      value={mwWeightDraft ?? String(mwWeightGrams)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setMwWeightDraft(raw);
                        if (raw.trim() !== '') {
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed > 0) {
                            setMwWeightGrams(Math.min(10000, parsed));
                          }
                        }
                      }}
                      onBlur={() => {
                        if (mwWeightDraft !== null) {
                          const parsed = Number(mwWeightDraft);
                          setMwWeightGrams(
                            Number.isFinite(parsed) && parsed >= 1
                              ? Math.min(10000, parsed)
                              : 1
                          );
                          setMwWeightDraft(null);
                        }
                      }}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="input-mw-hours">
                      {t.mwHoursLabel}
                    </label>
                    <input
                      id="input-mw-hours"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={200}
                      className="input mono"
                      value={mwHoursDraft ?? String(mwHours)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setMwHoursDraft(raw);
                        if (raw.trim() !== '') {
                          const parsed = Math.floor(Number(raw));
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            setMwHours(Math.min(200, parsed));
                          }
                        }
                      }}
                      onBlur={() => {
                        if (mwHoursDraft !== null) {
                          const parsed = Math.floor(Number(mwHoursDraft));
                          setMwHours(
                            Number.isFinite(parsed) && parsed >= 0
                              ? Math.min(200, parsed)
                              : 0
                          );
                          setMwHoursDraft(null);
                        }
                      }}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="input-mw-mins">
                      {t.mwMinsLabel}
                    </label>
                    <input
                      id="input-mw-mins"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={59}
                      className="input mono"
                      value={mwMinsDraft ?? String(mwMins)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setMwMinsDraft(raw);
                        if (raw.trim() !== '') {
                          const parsed = Math.floor(Number(raw));
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            setMwMins(Math.min(59, parsed));
                          }
                        }
                      }}
                      onBlur={() => {
                        if (mwMinsDraft !== null) {
                          const parsed = Math.floor(Number(mwMinsDraft));
                          setMwMins(
                            Number.isFinite(parsed) && parsed >= 0
                              ? Math.min(59, parsed)
                              : 0
                          );
                          setMwMinsDraft(null);
                        }
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                  <input
                    ref={mwFileInputRef}
                    type="file"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) {
                        onFilesSelected(files);
                        setSourceMode('file');
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    id="btn-mw-upload-3mf"
                    className="btn btn-secondary btn-sm"
                    onClick={() => mwFileInputRef.current?.click()}
                  >
                    <Upload size={13} />
                    <span>{t.mwUpload3mfBtn}</span>
                  </button>
                  <button
                    type="button"
                    id="btn-mw-copy-share-link"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      const shareUrl = buildShareableMakerWorldQuoteUrl({
                        baseUrl: `${window.location.origin}${window.location.pathname}`,
                        mwUrl: mwData.canonicalUrl,
                        title: mwData.title,
                        weightGrams: mwWeightGrams,
                        totalMinutes: mwHours * 60 + mwMins,
                        coverImage: mwData.coverImage,
                      });
                      try {
                        await navigator.clipboard.writeText(shareUrl);
                      } catch {
                        // fallback ignored
                      }
                      setCopiedShareLink(true);
                      window.setTimeout(() => setCopiedShareLink(false), 2200);
                    }}
                  >
                    {copiedShareLink ? <Check size={13} /> : <Share2 size={13} />}
                    <span>
                      {copiedShareLink ? t.mwCopiedShareLink : t.mwCopyShareLink}
                    </span>
                  </button>
                </div>

                <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                  {t.mwSpecsNote}
                </p>
              </>
            )}

            {/* 1-Click Browser Bookmarklet Helper (Zero Scraping / Zero Bot Checks) */}
            <details className="mw-bookmarklet-box" open={!mwData}>
              <summary>
                <Bookmark size={14} />
                <span>{t.mwBookmarkletTitle}</span>
              </summary>
              <p style={{ margin: '8px 0 10px', fontSize: 12, color: 'var(--ink-secondary)' }}>
                {t.mwBookmarkletDesc}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <a
                  href={bookmarkletHref}
                  className="bookmarklet-pill"
                  id="link-mw-bookmarklet"
                  onClick={(e) => e.preventDefault()}
                  title="Drag this button to your bookmarks bar"
                >
                  {t.mwBookmarkletDrag}
                </a>
                <button
                  type="button"
                  id="btn-copy-bookmarklet"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(bookmarkletHref);
                    } catch {
                      // fallback ignored
                    }
                    setCopiedBookmarklet(true);
                    window.setTimeout(() => setCopiedBookmarklet(false), 2400);
                  }}
                >
                  {copiedBookmarklet ? <Check size={13} /> : <Copy size={13} />}
                  <span>
                    {copiedBookmarklet
                      ? t.mwBookmarkletCopied
                      : t.mwBookmarkletCopy}
                  </span>
                </button>
              </div>
            </details>
          </div>
        ) : (
          <>
            <Viewport3D
              model={model}
              selectedFilaments={resolvedSelectedFilaments}
              componentFilaments={resolvedComponentFilaments}
              colorByComponent={isComponentColorMode && hasComponents}
              activeComponentId={isComponentColorMode && hasComponents ? activeComponentId : null}
              onSelectComponent={setActiveComponentId}
              scalePercent={scalePercent}
              printer={catalog.printer}
              fitsBuildPlate={quote ? quote.fitsBuildPlate : true}
              scaledDimensionsMm={quote?.scaledDimensionsMm || null}
              parsing={parsing}
              error={parseError}
              locale={locale}
              onFilesSelected={onFilesSelected}
              onAppendFiles={onAppendFiles}
              onLoadSample={onLoadSample}
            />

            {model?.zipContext && model.zipContext.parts.length > 1 && (
              <div className="surface-card card-section no-print" id="zip-parts-selector-card">
                <div className="field">
                  <label className="field-label" htmlFor="select-zip-part">
                    <span>
                      {t.zipPartsLabel} ({model.zipContext.archiveName})
                    </span>
                    <span className="badge badge-neutral mono">ZIP</span>
                  </label>
                  <select
                    id="select-zip-part"
                    className="select"
                    value={model.zipContext.activePartId}
                    onChange={(e) => onSelectZipPart(e.target.value)}
                  >
                    {model.zipContext.parts.map((part) => (
                      <option key={part.id} value={part.id}>
                        {part.id === '__ALL__'
                          ? `${t.zipAllParts} (${model.zipContext!.parts.length - 1})`
                          : `${part.label} (${part.model.dimensionsMm.x}×${part.model.dimensionsMm.y}×${part.model.dimensionsMm.z} mm)`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {model?.slicerMetadata && (
              <div className="bambu-3mf-banner" id="bambu-3mf-metadata-banner">
                <div className="bambu-3mf-header">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={15} />
                    <span>{t.bambu3mfTitle}</span>
                  </span>
                  <span className="mono" style={{ fontSize: 12 }}>
                    {model.slicerMetadata.totalWeightGrams}g ·{' '}
                    {formatDuration(
                      model.slicerMetadata.totalPrintSeconds / 3600,
                      locale
                    )}{' '}
                    · {model.slicerMetadata.plateCount} {t.bambu3mfPlates}
                  </span>
                </div>

                {model.slicerMetadata.filaments.length > 0 && (
                  <div className="bambu-3mf-pills">
                    {model.slicerMetadata.filaments.map((f, idx) => (
                      <span
                        key={idx}
                        className="badge"
                        style={{
                          background: 'rgba(255,255,255,0.85)',
                          color: 'var(--ink-primary)',
                          border: '1px solid rgba(21,128,61,0.2)',
                        }}
                      >
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            backgroundColor: f.colorHex,
                            border: '1px solid rgba(0,0,0,0.2)',
                            display: 'inline-block',
                          }}
                        />
                        <span className="mono">
                          {f.type} {f.usedGrams}g
                        </span>
                        {(() => {
                          const fid = slotFilamentInfo?.map[parseInt(f.slotId, 10) - 1];
                          const fil = fid ? filamentById.get(fid) : undefined;
                          return fil ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <span>→</span>
                              <span
                                style={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: 3,
                                  backgroundColor: fil.colorHex,
                                  border: '1px solid rgba(0,0,0,0.2)',
                                  display: 'inline-block',
                                }}
                              />
                              <span>{locale === 'zh-TW' ? fil.nameZh : fil.name}</span>
                            </span>
                          ) : null;
                        })()}
                      </span>
                    ))}
                  </div>
                )}

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    id="checkbox-use-exact-3mf"
                    type="checkbox"
                    checked={useExact3mfData}
                    onChange={(e) => setUseExact3mfData(e.target.checked)}
                    style={{ accentColor: 'var(--ok)' }}
                  />
                  <span>{t.bambu3mfToggle}</span>
                </label>

                {plateConsolidation?.canConsolidate && (
                  <label
                    id="plate-consolidation-toggle"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 7,
                      fontSize: 12,
                      cursor: 'pointer',
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-md)',
                      background: 'rgba(255,255,255,0.75)',
                      border: '1px solid rgba(21,128,61,0.2)',
                    }}
                  >
                    <input
                      id="checkbox-consolidate-plates"
                      type="checkbox"
                      checked={consolidatePlates}
                      onChange={(e) => setConsolidatePlates(e.target.checked)}
                      style={{ accentColor: 'var(--ok)', marginTop: 2 }}
                    />
                    <span style={{ lineHeight: 1.45 }}>
                      <strong>
                        {locale === 'zh-TW'
                          ? `合併排盤重新估價：原檔 ${plateConsolidation.originalPlates} 盤 → ${plateConsolidation.minPlates} 盤`
                          : `Re-pack & re-quote: ${plateConsolidation.originalPlates} plates → ${plateConsolidation.minPlates}`}
                      </strong>
                      <br />
                      <span style={{ color: 'var(--ink-secondary)' }}>
                        {t.plateConsolidationHint}
                      </span>
                    </span>
                  </label>
                )}
              </div>
            )}

            {model?.plateThumbnails && model.plateThumbnails.length > 0 && (
              <div className="plate-thumb-card no-print" id="bambu-plate-thumbnails">
                <div className="plate-thumb-header">
                  <span>
                    {locale === 'zh-TW'
                      ? 'Bambu 原生切片縮圖（點擊放大檢視真實分色）'
                      : 'Native Bambu Studio Plate Preview (click to zoom)'}
                  </span>
                  <span className="badge badge-neutral mono">
                    {model.plateThumbnails.length} {t.bambu3mfPlates}
                  </span>
                </div>
                <div className="plate-thumb-strip">
                  {model.plateThumbnails.map((th) => (
                    <button
                      key={th.plateIndex}
                      type="button"
                      className="plate-thumb-btn"
                      onClick={() =>
                        setZoomedThumbUrl(zoomedThumbUrl === th.dataUrl ? null : th.dataUrl)
                      }
                      title={
                        locale === 'zh-TW'
                          ? `第 ${th.plateIndex} 盤縮圖`
                          : `Plate ${th.plateIndex} preview`
                      }
                    >
                      <img
                        src={th.dataUrl}
                        alt={`Plate ${th.plateIndex}`}
                        className="plate-thumb-img"
                      />
                      <span className="plate-thumb-label mono">
                        {locale === 'zh-TW' ? `第 ${th.plateIndex} 盤` : `Plate ${th.plateIndex}`}
                      </span>
                    </button>
                  ))}
                </div>
                {zoomedThumbUrl && (
                  <div className="plate-thumb-zoom" onClick={() => setZoomedThumbUrl(null)}>
                    <img src={zoomedThumbUrl} alt="Zoomed plate preview" />
                    <span className="plate-thumb-zoom-hint">
                      {locale === 'zh-TW' ? '點擊圖片收合預覽' : 'Click image to close'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Quick Filament Swatch Strip right under the 3D viewport / MakerWorld panel */}
        {(() => {
          const activeComp =
            isComponentColorMode && hasComponents && model?.components
              ? model.components.find((c) => c.id === activeComponentId) ||
                model.components[0]
              : null;
          const activeFil = activeComp
            ? resolvedComponentFilaments[activeComp.id] || effectiveFilamentsForQuote[0]?.filament
            : effectiveFilamentsForQuote[0]?.filament;

          return (
            <div className="surface-card card-section no-print">
              <div className="section-heading" style={{ marginBottom: 6 }}>
                <span className="section-heading-left">
                  <Palette size={15} />
                  <span>
                    {activeComp
                      ? locale === 'zh-TW'
                        ? `點色票上色：${activeComp.name}`
                        : `Paint ${activeComp.name}`
                      : locale === 'zh-TW'
                      ? '快速預覽主色質感'
                      : 'Quick Preview Primary Swatch'}
                  </span>
                </span>
                {activeFil && (
                  <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {activeFil.brand} ·{' '}
                    {locale === 'zh-TW' ? activeFil.nameZh : activeFil.name} ({activeFil.finish})
                  </span>
                )}
              </div>
              <div className="quick-swatch-grid">
                {catalog.filaments.map((f) => {
                  const isSelected = activeFil?.id === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      title={`${f.brand} ${locale === 'zh-TW' ? f.nameZh : f.name} (${f.material} ${f.finish})`}
                      className={`quick-swatch-btn ${isSelected ? 'selected' : ''} ${
                        f.stockStatus === 'out_of_stock' ? 'out' : ''
                      }`}
                      onClick={() => {
                        if (activeComp) {
                          handleChangeComponentFilament(activeComp.id, f.id);
                        } else {
                          handleChangeSlotFilament(0, f.id);
                        }
                      }}
                    >
                      <span
                        className={`swatch-chip finish-${f.finish}`}
                        style={{
                          backgroundColor: f.colorHex,
                          width: 28,
                          height: 28,
                          display: 'block',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Right Column: Configuration + Live Quote Breakdown */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 1. Filaments & Print by Object / AMS Multicolor */}
        <div className="surface-card no-print">
          <div className="card-section">
            <input
              ref={appendFileInputRef}
              id="input-append-plate-object"
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                if (files.length > 0) {
                  onAppendFiles(files);
                  e.target.value = '';
                }
              }}
            />

            <div className="section-heading">
              <span className="section-heading-left">
                <Palette size={15} />
                <span>{t.sectionColors}</span>
              </span>
              {isComponentColorMode && hasComponents ? (
                <button
                  type="button"
                  id="btn-match-all-components"
                  className="btn btn-secondary btn-sm"
                  onClick={handleMatchAllComponents}
                >
                  <span>{t.componentMatchAll}</span>
                </button>
              ) : (
                !isComponentColorMode &&
                colors.length < 4 && (
                  <button
                    type="button"
                    id="btn-add-ams-color"
                    className="btn btn-secondary btn-sm"
                    onClick={handleAddAmsColor}
                  >
                    <Plus size={13} />
                    <span>{t.addColor}</span>
                  </button>
                )
              )}
            </div>
            {slotFilamentInfo && (
              <button
                type="button"
                id="btn-apply-3mf-colors"
                className="btn btn-secondary btn-sm"
                style={{ marginBottom: 10 }}
                onClick={applyFileSlotColors}
              >
                <Palette size={13} />
                <span>{t.apply3mfColorsBtn}</span>
              </button>
            )}
            <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--ink-muted)' }}>
              {isComponentColorMode
                ? hasComponents
                  ? t.componentColorHint
                  : t.componentSingleHint
                : t.amsHint}
            </p>

            {(model || colors.length > 1) && (
              <div className="field" style={{ marginBottom: 12 }}>
                <span className="field-label">{t.multicolorModeLabel}</span>
                <div className="segmented" role="group" aria-label={t.multicolorModeLabel}>
                  {model && (
                    <button
                      type="button"
                      id="btn-multicolor-component"
                      className={`segmented-btn ${multicolorMode === 'component' ? 'active' : ''}`}
                      onClick={() => setMulticolorMode('component')}
                    >
                      {t.multicolorModeComponent}
                      {hasComponents ? ` (${model.components!.length})` : ''}
                    </button>
                  )}
                  <button
                    type="button"
                    id="btn-multicolor-layer"
                    className={`segmented-btn ${multicolorMode === 'layer' ? 'active' : ''}`}
                    onClick={() => {
                      setMulticolorMode('layer');
                      if (colors.length < 2) handleAddAmsColor();
                    }}
                  >
                    {t.multicolorModeLayer}
                  </button>
                  <button
                    type="button"
                    id="btn-multicolor-painted"
                    className={`segmented-btn ${multicolorMode === 'painted' ? 'active' : ''}`}
                    onClick={() => {
                      setMulticolorMode('painted');
                      if (colors.length < 2) handleAddAmsColor();
                    }}
                  >
                    {t.multicolorModePainted}
                  </button>
                </div>
              </div>
            )}

            {isComponentColorMode && model ? (
              <div className="ams-slots-list" id="component-color-list">
                {canSplitShells && (
                  <div
                    id="bambu-split-toolbar"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      <span>
                        {hierarchy === 'single'
                          ? locale === 'zh-TW'
                            ? `偵測到 ${model.detectedShells!.length} 個可拆分外殼`
                            : `${model.detectedShells!.length} separable shells detected`
                          : hierarchy === 'parts'
                          ? locale === 'zh-TW'
                            ? `同一物件（${model.components?.length} 個零件 · 逐層列印）`
                            : `Single Object (${model.components?.length} Parts · By Layer)`
                          : locale === 'zh-TW'
                          ? `${model.components?.length} 個獨立物件（已落底排盤 · 可逐件列印）`
                          : `${model.components?.length} Separate Objects (On Bed · By Object OK)`}
                      </span>
                      <span
                        className={`badge ${
                          hierarchy === 'objects'
                            ? 'badge-ok'
                            : hierarchy === 'parts'
                            ? 'badge-warn'
                            : 'badge-neutral'
                        }`}
                      >
                        {hierarchy === 'objects'
                          ? 'Objects'
                          : hierarchy === 'parts'
                          ? 'Parts'
                          : '1 Object'}
                      </span>
                    </div>

                    <div className="split-actions-row">
                      {hierarchy !== 'parts' && (
                        <button
                          type="button"
                          id="btn-split-to-parts"
                          className="btn btn-secondary btn-sm"
                          onClick={onSplitToParts}
                        >
                          <span>{t.splitToPartsBtn}</span>
                        </button>
                      )}
                      {hierarchy !== 'objects' && (
                        <button
                          type="button"
                          id="btn-split-to-objects"
                          className="btn btn-primary btn-sm"
                          onClick={onSplitToObjects}
                        >
                          <span>{t.splitToObjectsBtn}</span>
                        </button>
                      )}
                      {hierarchy !== 'single' && (
                        <button
                          type="button"
                          id="btn-merge-single"
                          className="btn btn-ghost btn-sm"
                          onClick={onMergeToSingle}
                        >
                          <span>{t.mergeSingleBtn}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {hasComponents && model.components ? (
                  (() => {
                    const totalCompVol =
                      model.components.reduce(
                        (sum, c) => sum + Math.max(0.1, c.volumeCm3),
                        0
                      ) || 1;
                    return model.components.map((comp, idx) => {
                      const fil =
                        resolvedComponentFilaments[comp.id] || catalog.filaments[0];
                      const volPct = Math.max(
                        1,
                        Math.round(
                          (Math.max(0.1, comp.volumeCm3) / totalCompVol) * 100
                        )
                      );
                      const isActive = activeComponentId === comp.id;
                      return (
                        <div
                          key={comp.id}
                          className="ams-slot-row"
                          onClick={() => setActiveComponentId(comp.id)}
                          style={{
                            cursor: 'pointer',
                            borderColor: isActive ? 'var(--accent)' : undefined,
                            background: isActive ? 'var(--bg-surface)' : undefined,
                            boxShadow: isActive ? '0 0 0 2px var(--accent-soft)' : undefined,
                          }}
                        >
                          <span
                            className={`swatch-chip finish-${fil?.finish || 'Matte'}`}
                            style={{
                              backgroundColor: fil?.colorHex || '#888',
                              width: 34,
                              height: 34,
                            }}
                          />

                          <div className="ams-slot-controls">
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                fontSize: 12,
                                fontWeight: 600,
                                color: 'var(--ink-primary)',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span>{comp.name}</span>
                              <span
                                className="mono"
                                style={{ fontSize: 11, color: 'var(--ink-muted)' }}
                              >
                                {comp.dimensionsMm
                                  ? `${comp.dimensionsMm.x}×${comp.dimensionsMm.y}×${comp.dimensionsMm.z}mm · `
                                  : ''}
                                {volPct}%
                              </span>
                            </div>
                            <select
                              id={`select-component-color-${idx}`}
                              aria-label={comp.name}
                              className="select"
                              value={fil?.id || ''}
                              onFocus={() => setActiveComponentId(comp.id)}
                              onChange={(e) =>
                                handleChangeComponentFilament(comp.id, e.target.value)
                              }
                            >
                              {catalog.filaments.map((f) => (
                                <option key={f.id} value={f.id}>
                                  [{f.material}] {f.brand} —{' '}
                                  {locale === 'zh-TW' ? f.nameZh : f.name} ({f.finish})
                                  {f.stockStatus === 'out_of_stock'
                                    ? ` [${t.stockOut}]`
                                    : f.stockStatus === 'low_stock'
                                    ? ` [${t.stockLow}]`
                                    : ''}
                                </option>
                              ))}
                            </select>
                          </div>

                          <span
                            className={`badge mono ${isActive ? 'badge-warn' : 'badge-neutral'}`}
                          >
                            #{idx + 1}
                          </span>
                        </div>
                      );
                    });
                  })()
                ) : (
                  (() => {
                    const fil =
                      resolvedSelectedFilaments[0]?.filament || catalog.filaments[0];
                    return (
                      <div className="ams-slot-row">
                        <span
                          className={`swatch-chip finish-${fil?.finish || 'Matte'}`}
                          style={{
                            backgroundColor: fil?.colorHex || '#888',
                            width: 34,
                            height: 34,
                          }}
                        />
                        <div className="ams-slot-controls">
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--ink-primary)',
                            }}
                          >
                            <span className="chip-text-truncate">
                              {model.fileName.replace(/\.(stl|3mf|obj)$/i, '')}
                            </span>
                            <span
                              className="mono"
                              style={{ fontSize: 11, color: 'var(--ink-muted)' }}
                            >
                              100% · {model.volumeCm3.toFixed(1)} cm³
                            </span>
                          </div>
                          <select
                            id="select-component-color-0"
                            aria-label={model.fileName}
                            className="select"
                            value={fil?.id || ''}
                            onChange={(e) =>
                              handleChangeSlotFilament(0, e.target.value)
                            }
                          >
                            {catalog.filaments.map((f) => (
                              <option key={f.id} value={f.id}>
                                [{f.material}] {f.brand} —{' '}
                                {locale === 'zh-TW' ? f.nameZh : f.name} ({f.finish})
                                {f.stockStatus === 'out_of_stock'
                                  ? ` [${t.stockOut}]`
                                  : f.stockStatus === 'low_stock'
                                  ? ` [${t.stockLow}]`
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <span className="badge badge-neutral mono">#1</span>
                      </div>
                    );
                  })()
                )}

                <button
                  type="button"
                  id="btn-add-plate-object"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%' }}
                  disabled={parsing}
                  onClick={() => appendFileInputRef.current?.click()}
                >
                  <Plus size={14} />
                  <span>{t.componentAddFileBtn}</span>
                </button>
              </div>
            ) : (
              <div className="ams-slots-list">
                {(() => {
                  const scaledZ = model
                    ? model.dimensionsMm.z * (scalePercent / 100)
                    : 0;
                  const totalLayers =
                    scaledZ > 0 ? Math.max(1, Math.round(scaledZ / layerHeightMm)) : 0;
                  let accumShare = 0;
                  let prevEndLayer = 0;

                  return colors.map((slot, idx) => {
                    const fil = filamentById.get(slot.filamentId) || catalog.filaments[0];
                    const shareFrac = Math.max(1, slot.sharePercent) / totalShareSum;
                    const startFrac = accumShare;
                    const endFrac =
                      idx === colors.length - 1
                        ? 1
                        : Math.min(1, accumShare + shareFrac);
                    accumShare = endFrac;

                    const normalizedPct = Math.round(shareFrac * 100);
                    const startMm = (startFrac * scaledZ).toFixed(1);
                    const endMm = (endFrac * scaledZ).toFixed(1);
                    const startLayer =
                      totalLayers > 0
                        ? Math.min(totalLayers, prevEndLayer + 1)
                        : 0;
                    const endLayer =
                      totalLayers > 0
                        ? idx === colors.length - 1
                          ? totalLayers
                          : Math.max(startLayer, Math.round(endFrac * totalLayers))
                        : 0;
                    prevEndLayer = endLayer;

                    return (
                      <div key={idx} className="ams-slot-row">
                        <span
                          className={`swatch-chip finish-${fil?.finish || 'Matte'}`}
                          style={{
                            backgroundColor: fil?.colorHex || '#888',
                            width: 34,
                            height: 34,
                          }}
                        />

                        <div className="ams-slot-controls">
                          <select
                            aria-label={`${t.colorSlot} ${idx + 1}`}
                            className="select"
                            value={slot.filamentId}
                            onChange={(e) => handleChangeSlotFilament(idx, e.target.value)}
                          >
                            {catalog.filaments.map((f) => (
                              <option key={f.id} value={f.id}>
                                [{f.material}] {f.brand} —{' '}
                                {locale === 'zh-TW' ? f.nameZh : f.name} ({f.finish})
                                {f.stockStatus === 'out_of_stock'
                                  ? ` [${t.stockOut}]`
                                  : f.stockStatus === 'low_stock'
                                  ? ` [${t.stockLow}]`
                                  : ''}
                              </option>
                            ))}
                          </select>

                          {colors.length > 1 && (
                            <>
                              <div className="ams-share-row">
                                <span>
                                  {t.colorShare} {idx + 1}
                                </span>
                                <input
                                  type="range"
                                  min={5}
                                  max={90}
                                  value={slot.sharePercent}
                                  onChange={(e) =>
                                    handleChangeSlotShare(idx, Number(e.target.value))
                                  }
                                />
                                <span className="mono" style={{ minWidth: 36, textAlign: 'right' }}>
                                  {normalizedPct}%
                                </span>
                              </div>

                              {totalLayers > 0 && multicolorMode === 'layer' && (
                                <div
                                  className="mono"
                                  style={{ fontSize: 11, color: 'var(--ink-muted)' }}
                                >
                                  Layer {startLayer}–{endLayer} · {startMm}–{endMm} mm
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {colors.length > 1 ? (
                          <button
                            type="button"
                            className="btn btn-danger-ghost"
                            aria-label="Remove color"
                            onClick={() => handleRemoveAmsColor(idx)}
                          >
                            <Trash2 size={14} />
                          </button>
                        ) : (
                          <span className="badge badge-neutral">{t.primaryColor}</span>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            )}

            {effectiveFilamentsForQuote.length > 1 &&
              (isComponentColorMode ? (
                using3mfSlicerSpecs && !consolidationActive ? (
                  <div
                    id="slicer-3mf-sequence-notice"
                    className="stock-banner ok"
                    style={{ marginTop: 12, flexDirection: 'column', gap: 6 }}
                  >
                    <strong style={{ fontSize: 12 }}>
                      {locale === 'zh-TW'
                        ? `列印順序：依 .3mf 原始設定（${
                            model?.slicerMetadata?.printSequence === 'by_object'
                              ? '逐件列印'
                              : '逐層列印'
                          }）`
                        : `Print sequence: from the .3mf (${
                            model?.slicerMetadata?.printSequence === 'by_object'
                              ? 'By object'
                              : 'By layer'
                          })`}
                    </strong>
                    <span style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                      {t.slicerPurgeIncludedNotice}
                    </span>
                  </div>
                ) : isSeparateObjects ? (
                  <div style={{ marginTop: 12 }}>
                    <label
                      className={`addon-item ${printByObjectSequential ? 'checked' : ''}`}
                      style={{ alignItems: 'center' }}
                    >
                      <div className="addon-left">
                        <input
                          id="checkbox-print-by-object-seq"
                          type="checkbox"
                          checked={printByObjectSequential}
                          onChange={(e) => setPrintByObjectSequential(e.target.checked)}
                        />
                        <div>
                          <div className="addon-name" style={{ fontSize: 12.5 }}>
                            {t.printByObjectSeqLabel}
                          </div>
                        </div>
                      </div>
                      <span className="badge badge-ok mono">
                        {printByObjectSequential
                          ? `${partLayerSwapInfo?.totalSwaps ?? effectiveFilamentsForQuote.length - 1} swaps · ${t.printByObjectSeqBadge}`
                          : `${partLayerSwapInfo?.totalSwaps ?? colorChanges} swaps`}
                      </span>
                    </label>

                    {!printByObjectSequential && partLayerSwapInfo && (
                      <div
                        id="objects-by-layer-notice"
                        className="stock-banner low"
                        style={{ marginTop: 10, flexDirection: 'column', gap: 6 }}
                      >
                        <strong style={{ fontSize: 12 }}>
                          {locale === 'zh-TW'
                            ? `列印順序：逐層列印（預設）· 共同高度 ${partLayerSwapInfo.overlappingLayers} 層需換色`
                            : `Print sequence: By layer (default) · ${partLayerSwapInfo.overlappingLayers} shared layers need swaps`}
                        </strong>
                        <span style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                          {t.objectsByLayerNotice}
                        </span>
                      </div>
                    )}
                  </div>
                ) : isSingleObjectParts && partLayerSwapInfo ? (
                  <div
                    id="parts-by-layer-notice"
                    className="stock-banner low"
                    style={{ marginTop: 12, flexDirection: 'column', gap: 6 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 12 }}>
                        {locale === 'zh-TW'
                          ? '列印順序：逐層列印（By layer · 同物件不可逐件）'
                          : 'Print Sequence: By Layer (Single Object cannot Print by Object)'}
                      </strong>
                      <span className="badge badge-warn mono">
                        {partLayerSwapInfo.totalSwaps} swaps
                        {partLayerSwapInfo.overlappingLayers > 0
                          ? locale === 'zh-TW'
                            ? ` · 重疊 ${partLayerSwapInfo.overlappingLayers} 層`
                            : ` · ${partLayerSwapInfo.overlappingLayers} overlap layers`
                          : ''}
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                      {t.partsByLayerNotice}
                    </span>
                  </div>
                ) : null
              ) : multicolorMode === 'layer' ? (
                <div
                  className="field-label"
                  style={{
                    marginTop: 10,
                    fontSize: 11.5,
                    fontWeight: 500,
                    color: 'var(--ink-muted)',
                  }}
                >
                  <span>{t.layerSplitHint}</span>
                  <span className="mono">{effectiveFilamentsForQuote.length - 1} swaps</span>
                </div>
              ) : (
                <div className="field" style={{ marginTop: 12 }}>
                  <div className="field-label">
                    <span>{t.colorChanges}</span>
                    <span className="mono">{colorChanges} swaps</span>
                  </div>
                  <input
                    type="range"
                    min={effectiveFilamentsForQuote.length - 1}
                    max={Math.max(600, colorChanges)}
                    value={colorChanges}
                    style={{ accentColor: 'var(--accent)' }}
                    onChange={(e) => setColorChanges(Number(e.target.value))}
                  />
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {t.colorChangesHint}
                  </span>
                </div>
              ))}

            {a1HardwareWarnings.length > 0 && (
              <div className="a1-hardware-warnings" id="a1-hardware-warnings">
                {a1HardwareWarnings.map((w) => (
                  <div
                    key={w.id}
                    className={`stock-banner ${w.severity === 'danger' ? 'insufficient' : 'low'}`}
                    style={{ marginTop: 8 }}
                  >
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span style={{ fontSize: 12, lineHeight: 1.45 }}>
                      {locale === 'zh-TW' ? w.zh : w.en}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Print Settings & Optional Add-ons */}
          <div className="card-section">
            <h2 className="section-heading">
              <span className="section-heading-left">
                <SlidersHorizontal size={15} />
                <span>{t.sectionParams}</span>
              </span>
            </h2>

            <div className="form-grid-2">
              <div className="field">
                <div className="field-label">
                  <label htmlFor="input-scale">{t.scale}</label>
                  <span className="mono">{scalePercent}%</span>
                </div>
                <input
                  id="input-scale"
                  type="range"
                  min={25}
                  max={250}
                  step={5}
                  value={scalePercent}
                  style={{ accentColor: 'var(--accent)' }}
                  onChange={(e) => setScalePercent(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="input-qty">
                  {t.quantity}
                </label>
                <input
                  id="input-qty"
                  className="input mono"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  value={quantityDraft ?? String(quantity)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setQuantityDraft(raw);
                    if (raw.trim() !== '') {
                      const parsed = Math.floor(Number(raw));
                      if (Number.isFinite(parsed) && parsed >= 1) {
                        setQuantity(Math.min(100, parsed));
                      }
                    }
                  }}
                  onBlur={() => {
                    if (quantityDraft !== null) {
                      const parsed = Math.floor(Number(quantityDraft));
                      setQuantity(
                        Number.isFinite(parsed) && parsed >= 1
                          ? Math.min(100, parsed)
                          : 1
                      );
                      setQuantityDraft(null);
                    }
                  }}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="select-layer-height">
                  {t.layerHeight}
                </label>
                <select
                  id="select-layer-height"
                  className="select"
                  value={layerHeightMm}
                  onChange={(e) => setLayerHeightMm(Number(e.target.value))}
                >
                  <option value={0.12}>{t.layerFine}</option>
                  <option value={0.16}>{t.layerOptimal}</option>
                  <option value={0.2}>{t.layerStandard}</option>
                  <option value={0.28}>{t.layerDraft}</option>
                </select>
              </div>

              <div className="field">
                <div className="field-label">
                  <label htmlFor="input-infill">{t.infill}</label>
                  <span className="mono">{infillPercent}%</span>
                </div>
                <input
                  id="input-infill"
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={infillPercent}
                  style={{ accentColor: 'var(--accent)' }}
                  onChange={(e) => setInfillPercent(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="select-infill-pattern">
                  {t.infillPattern}
                </label>
                <select
                  id="select-infill-pattern"
                  className="select"
                  value={infillPattern}
                  onChange={(e) => setInfillPattern(e.target.value as InfillPattern)}
                >
                  {INFILL_PATTERN_LIST.map((pat) => (
                    <option key={pat.id} value={pat.id}>
                      {locale === 'zh-TW' ? pat.labelZh : pat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="select-walls">
                  {t.wallLoops}
                </label>
                <select
                  id="select-walls"
                  className="select mono"
                  value={wallLoops}
                  onChange={(e) => setWallLoops(Number(e.target.value))}
                >
                  <option value={2}>2 loops (~0.84mm)</option>
                  <option value={3}>3 loops (~1.26mm)</option>
                  <option value={4}>4 loops (~1.68mm)</option>
                  <option value={5}>5 loops (~2.10mm)</option>
                </select>
              </div>

              <div className="field">
                <span className="field-label">{t.supports}</span>
                <div className="segmented" role="group" aria-label={t.supports}>
                  {(['none', 'light', 'heavy'] as SupportLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`segmented-btn ${supports === lvl ? 'active' : ''}`}
                      onClick={() => setSupports(lvl)}
                    >
                      {lvl === 'none'
                        ? t.supportNone
                        : lvl === 'light'
                        ? t.supportLight
                        : t.supportHeavy}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Provider-Controlled Print Parameter Selectors */}
            {selectControls.length > 0 && (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="field-label" style={{ marginBottom: 8 }}>
                  <span>{t.providerParamsLabel}</span>
                </div>
                <div className="form-grid-2">
                  {selectControls.map((ctrl) => {
                    const currentVal = String(
                      effectiveSelectedControls[ctrl.id] ??
                        ctrl.defaultOptionId ??
                        ctrl.options[0]?.id ??
                        ''
                    );
                    return (
                      <div key={ctrl.id} className="field">
                        <label
                          className="field-label"
                          htmlFor={`ctrl-select-${ctrl.id}`}
                        >
                          <span>{locale === 'zh-TW' ? ctrl.nameZh : ctrl.name}</span>
                        </label>
                        <select
                          id={`ctrl-select-${ctrl.id}`}
                          className="select"
                          value={currentVal}
                          onChange={(e) =>
                            setSelectedControls((prev) => ({
                              ...prev,
                              [ctrl.id]: e.target.value,
                            }))
                          }
                        >
                          {ctrl.options.map((opt) => {
                            const priceSuffix =
                              ctrl.showPriceBadge && opt.amount && opt.amount > 0
                                ? opt.mode === 'percent'
                                  ? ` (+${opt.amount}%)`
                                  : ` (+${formatTwd(opt.amount)})`
                                : '';
                            return (
                              <option key={opt.id} value={opt.id}>
                                {(locale === 'zh-TW' ? opt.labelZh : opt.label) +
                                  priceSuffix}
                              </option>
                            );
                          })}
                        </select>
                        {(ctrl.descriptionZh || ctrl.description) && (
                          <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                            {locale === 'zh-TW' ? ctrl.descriptionZh : ctrl.description}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(catalog.selectableFees.length > 0 || toggleControls.length > 0) && (
              <div style={{ marginTop: 14 }}>
                <div className="field-label" style={{ marginBottom: 7 }}>
                  <span>{t.optionalAddons}</span>
                </div>
                <div className="addon-list">
                  {toggleControls.map((ctrl) => {
                    const checked = Boolean(effectiveSelectedControls[ctrl.id]);
                    return (
                      <label
                        key={ctrl.id}
                        className={`addon-item ${checked ? 'checked' : ''}`}
                      >
                        <div className="addon-left">
                          <input
                            id={`ctrl-toggle-${ctrl.id}`}
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedControls((prev) => ({
                                ...prev,
                                [ctrl.id]: e.target.checked,
                              }))
                            }
                          />
                          <div>
                            <div className="addon-name">
                              {locale === 'zh-TW' ? ctrl.nameZh : ctrl.name}
                            </div>
                            <div className="addon-desc">
                              {locale === 'zh-TW' ? ctrl.descriptionZh : ctrl.description}
                            </div>
                          </div>
                        </div>
                        {ctrl.showPriceBadge && (ctrl.toggleAmount || 0) > 0 && (
                          <span className="addon-price">
                            {ctrl.toggleMode === 'percent'
                              ? `+${ctrl.toggleAmount}%`
                              : `+${formatTwd(ctrl.toggleAmount || 0)}`}
                          </span>
                        )}
                      </label>
                    );
                  })}

                  {catalog.selectableFees.map((fee) => {
                    const checked = selectedExtraFeeIds.includes(fee.id);
                    return (
                      <label
                        key={fee.id}
                        className={`addon-item ${checked ? 'checked' : ''}`}
                      >
                        <div className="addon-left">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleExtraFee(fee.id)}
                          />
                          <div>
                            <div className="addon-name">
                              {locale === 'zh-TW' ? fee.nameZh : fee.name}
                            </div>
                            <div className="addon-desc">
                              {locale === 'zh-TW' ? fee.descriptionZh : fee.description}
                            </div>
                          </div>
                        </div>
                        <span className="addon-price">
                          {fee.mode === 'percent'
                            ? `+${fee.amount}%`
                            : `+${formatTwd(fee.amount)}`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Live Quote & Transparent Breakdown */}
        <div id="quote-breakdown-card" className="surface-card card-section">
          {quote && (
            <div className="print-quote-header">
              <div>
                <div className="print-quote-brand">
                  {locale === 'zh-TW'
                    ? 'ChromaQuote · 3D 列印估價單'
                    : 'ChromaQuote · 3D Print Quote'}
                </div>
                <div className="print-quote-meta">
                  <div>
                    <strong>
                      {usingMakerWorldSpecs ? mwData?.title || 'MakerWorld Model' : model?.fileName}
                    </strong>
                    {!usingMakerWorldSpecs && model && (
                      <span>
                        {' '}
                        · {quote.scaledDimensionsMm.x}×{quote.scaledDimensionsMm.y}×
                        {quote.scaledDimensionsMm.z} mm ({scalePercent}%)
                      </span>
                    )}
                  </div>
                  <div>
                    {catalog.printer.name} ·{' '}
                    {locale === 'zh-TW'
                      ? `數量 ${quantity} 件｜層高 ${layerHeightMm}mm｜填充 ${infillPercent}%（${INFILL_PATTERN_SPECS[infillPattern].labelZh.split('（')[0]}）｜外牆 ${wallLoops} 層｜支撐：${
                          supports === 'none' ? '無' : supports === 'light' ? '輕度' : '高度'
                        }`
                      : `Qty ${quantity} | ${layerHeightMm}mm | ${infillPercent}% ${INFILL_PATTERN_SPECS[infillPattern].label.split(' (')[0]} | ${wallLoops} walls | Supports: ${supports}`}
                  </div>
                  {mwData?.canonicalUrl && (
                    <div className="mono" style={{ fontSize: 10 }}>
                      {mwData.canonicalUrl}
                    </div>
                  )}
                </div>
              </div>
              {model?.plateThumbnails && model.plateThumbnails[0] && (
                <img
                  src={model.plateThumbnails[0].dataUrl}
                  alt="Plate preview"
                  className="print-quote-thumb"
                />
              )}
            </div>
          )}

          <div className="section-heading">
            <span className="section-heading-left">
              <Receipt size={15} />
              <span>{t.sectionQuote}</span>
            </span>
            {quoting && (
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {t.calculating}
              </span>
            )}
          </div>

          {!hasQuoteSource ? (
            <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 13 }}>
              {t.uploadPromptQuote}
            </p>
          ) : quoteError ? (
            <div className="stock-banner insufficient">
              <AlertTriangle size={15} />
              <span>{quoteError}</span>
            </div>
          ) : quote ? (
            <>
              <div className="quote-hero">
                <div className="quote-hero-top">
                  <div>
                    <div className="quote-total-label">{t.totalEstimate}</div>
                    {quote.appliedCoupon && quote.breakdown.subtotalBeforeDiscountTwd != null && (
                      <div className="quote-original-price mono" id="quote-original-price">
                        {formatTwd(quote.breakdown.subtotalBeforeDiscountTwd)}
                      </div>
                    )}
                    <div className="quote-total-price mono" id="quote-total-price">
                      {formatTwd(quote.breakdown.totalTwd)}
                    </div>
                  </div>
                  <div className="quote-unit-meta">
                    {quantity > 1 && (
                      <div className="mono">
                        {t.unitPrice}: {formatTwd(quote.breakdown.unitPriceTwd)} × {quantity}
                      </div>
                    )}
                    {quote.breakdown.minOrderApplied && (
                      <div style={{ color: '#fbbf24', marginTop: 3 }}>
                        {t.minOrderNotice}
                      </div>
                    )}
                  </div>
                </div>

                <div className="quote-kpi-row">
                  <div className="quote-kpi">
                    <span className="quote-kpi-label">{t.estWeight}</span>
                    <span className="quote-kpi-value">{quote.estimatedWeightGrams} g</span>
                    {quote.purgeWeightGrams > 0 && (
                      <span className="quote-kpi-sub mono">
                        {t.purgeIncluded} {quote.purgeWeightGrams}g
                      </span>
                    )}
                  </div>
                  <div className="quote-kpi">
                    <span className="quote-kpi-label">{t.estTime}</span>
                    <span className="quote-kpi-value">
                      {formatDuration(quote.estimatedPrintHours, locale)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Promo / Coupon Code */}
              <div className="coupon-box no-print" id="coupon-box">
                <label className="field-label" htmlFor="input-coupon-code" style={{ marginBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Tag size={13} />
                    {t.couponLabel}
                  </span>
                </label>
                <div className="coupon-row">
                  <input
                    id="input-coupon-code"
                    className="input mono"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={32}
                    placeholder={t.couponPlaceholder}
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (couponInput.trim()) handleApplyCoupon();
                      }
                    }}
                  />
                  {appliedCouponCode && appliedCouponCode === couponInput.trim() ? (
                    <button
                      type="button"
                      id="btn-remove-coupon"
                      className="btn btn-secondary"
                      onClick={handleRemoveCoupon}
                    >
                      <X size={14} />
                      <span>{t.couponRemove}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      id="btn-apply-coupon"
                      className="btn btn-dark"
                      disabled={!couponInput.trim() || quoting}
                      onClick={handleApplyCoupon}
                    >
                      <span>{t.couponApply}</span>
                    </button>
                  )}
                </div>
                {couponStatusMessage && (
                  <div
                    id="coupon-status"
                    className={`coupon-status ${quote.couponStatus === 'applied' ? 'ok' : 'error'}`}
                  >
                    {quote.couponStatus === 'applied' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                    <span>{couponStatusMessage}</span>
                  </div>
                )}
              </div>

              {/* Spool Stock Check Banner */}
              <div className={`stock-banner ${quote.overallStockStatus}`}>
                {quote.overallStockStatus === 'ok' ? (
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                ) : (
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                )}
                <span>
                  {quote.overallStockStatus === 'ok'
                    ? t.stockAllOk
                    : quote.overallStockStatus === 'low'
                    ? t.stockWarningLow
                    : t.stockWarningInsufficient}
                </span>
              </div>

              {/* Per-Color Spool Breakdown */}
              <div className="color-usage-list">
                {quote.perColorUsage.map((u) => (
                  <div key={u.filamentId} className="color-usage-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        className="swatch-chip"
                        style={{
                          backgroundColor: u.colorHex,
                          width: 16,
                          height: 16,
                          borderRadius: 4,
                        }}
                      />
                      <span style={{ fontWeight: 500 }}>
                        {u.brand} {locale === 'zh-TW' ? u.nameZh : u.name}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <span className="mono">{u.totalGrams} g</span>
                      {u.purgeGrams > 0 && (
                        <span
                          className="badge badge-neutral mono"
                          title={t.purgePerColorTitle}
                          style={{ fontSize: 10.5 }}
                        >
                          {locale === 'zh-TW' ? '沖洗' : 'purge'} {u.purgeGrams}g
                          {u.swapInCount ? ` · ${u.swapInCount}×` : ''}
                          {u.purgeCostTwd ? ` · ${formatTwd(u.purgeCostTwd)}` : ''}
                        </span>
                      )}
                      {u.stockCheck === 'insufficient' && (
                        <span className="badge badge-danger">
                          {t.shortBy} {u.shortageGrams}g
                        </span>
                      )}
                      {u.stockCheck === 'low' && (
                        <span className="badge badge-warn">{t.stockLow}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {(quote.purgeMethod === 'weighted_transitions' ||
                quote.purgeMethod === 'slicer_exact' ||
                quote.primeTowerUsed ||
                quantity > 1 ||
                (quote.platesUsed ?? 1) > 1 ||
                (quote.copiesPerPlate ?? 1) > 1) && (
                <div
                  id="purge-method-note"
                  style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 6, lineHeight: 1.5 }}
                >
                  {quote.purgeMethod === 'slicer_exact'
                    ? t.purgeMethodSlicer
                    : quote.purgeMethod === 'weighted_transitions'
                    ? t.purgeMethodWeighted
                    : ''}
                  {quote.primeTowerUsed && (
                    <span>
                      {' '}
                      {locale === 'zh-TW'
                        ? `含擦拭塔${quote.primeTowerFootprintMm ? `（佔位 ${quote.primeTowerFootprintMm.x}×${quote.primeTowerFootprintMm.y} mm` : ''}${quote.primeTowerGrams ? `${quote.primeTowerFootprintMm ? '、' : '（'}約 ${quote.primeTowerGrams}g` : ''}${quote.primeTowerFootprintMm || quote.primeTowerGrams ? '）' : ''}，由各色均攤。`
                        : `Prime tower${quote.primeTowerFootprintMm ? ` (${quote.primeTowerFootprintMm.x}×${quote.primeTowerFootprintMm.y} mm` : ''}${quote.primeTowerGrams ? `${quote.primeTowerFootprintMm ? ', ' : ' ('}~${quote.primeTowerGrams}g` : ''}${quote.primeTowerFootprintMm || quote.primeTowerGrams ? ')' : ''} split across colors.`}
                    </span>
                  )}
                  {(quantity > 1 || (quote.platesUsed ?? 1) > 1 || (quote.copiesPerPlate ?? 1) > 1) && (
                    <span>
                      {' '}
                      {locale === 'zh-TW'
                        ? `數量 ${quantity} → 每盤可放 ${quote.copiesPerPlate ?? 1} 份，共 ${quote.platesUsed ?? 1} 盤${(quote.copiesPerPlate ?? 1) > 1 && quantity > 1 ? '（同盤換色、沖洗與擦拭塔以每盤計算）' : ''}${quote.platePackingMode === 'by_object' ? '〔逐件模式：安全間距 73 mm、橫樑限高 25 mm、無擦拭塔〕' : ''}。`
                        : `Qty ${quantity} → ${quote.copiesPerPlate ?? 1}/plate across ${quote.platesUsed ?? 1} plate(s)${(quote.copiesPerPlate ?? 1) > 1 && quantity > 1 ? ' (swaps, flush & prime tower shared per plate)' : ''}${quote.platePackingMode === 'by_object' ? ' [By Object: 73 mm clearance, 25 mm rod height limit, no prime tower]' : ''}.`}
                    </span>
                  )}
                </div>
              )}

              {!usingMakerWorldSpecs &&
                quote.scaledDimensionsMm.x > 0 &&
                quote.scaledDimensionsMm.y > 0 && (
                  <PlateLayoutMiniMap
                    footprintMm={
                      plateConsolidation?.footprintMm
                        ? {
                            x: plateConsolidation.footprintMm.x,
                            y: plateConsolidation.footprintMm.y,
                            z: quote.scaledDimensionsMm.z || 20,
                          }
                        : quote.scaledDimensionsMm
                    }
                    objectFootprintsMm={
                      isSeparateObjects && model?.components && model.components.length > 1
                        ? model.components.map((c) => ({
                            x: Math.round((c.dimensionsMm?.x ?? 0) * (scalePercent / 100) * 10) / 10,
                            y: Math.round((c.dimensionsMm?.y ?? 0) * (scalePercent / 100) * 10) / 10,
                            z: Math.round((c.dimensionsMm?.z ?? 10) * (scalePercent / 100) * 10) / 10,
                          }))
                        : undefined
                    }
                    quantity={quantity}
                    platesUsed={quote.platesUsed ?? 1}
                    copiesPerPlate={quote.copiesPerPlate ?? 1}
                    bedMm={{
                      x: catalog.printer.xMm,
                      y: catalog.printer.yMm,
                      z: catalog.printer.zMm,
                    }}
                    printSequence={quote.platePackingMode || 'by_layer'}
                    supports={supports}
                    primeTowerFootprintMm={
                      quote.primeTowerUsed ? quote.primeTowerFootprintMm : undefined
                    }
                    primeTowerGrams={quote.primeTowerGrams}
                    accentColorHex={effectiveFilamentsForQuote[0]?.filament.colorHex || '#d44d27'}
                    locale={locale}
                  />
                )}

              {/* Transparent Cost Breakdown Table */}
              {quote.showDetailedBreakdown && (
                <>
                  <div
                    className="field-label"
                    style={{ marginTop: 16, marginBottom: 4 }}
                  >
                    <span>{t.breakdownTitle}</span>
                    <span className="mono">TWD (NT$)</span>
                  </div>

                  <table className="breakdown-table">
                    <tbody>
                      <tr>
                        <td>
                          {t.materialCost}
                          {quote.modelWeightGrams > 0 ? ` (${quote.modelWeightGrams}g)` : ''}
                        </td>
                        <td>{formatTwd(quote.breakdown.materialCostTwd)}</td>
                      </tr>
                      {(quote.breakdown.purgeWasteCostTwd > 0 || quote.purgeWeightGrams > 0) && (
                        <tr>
                          <td>
                            {t.purgeCost}
                            {quote.purgeWeightGrams > 0 ? ` (${quote.purgeWeightGrams}g)` : ''}
                          </td>
                          <td>{formatTwd(quote.breakdown.purgeWasteCostTwd)}</td>
                        </tr>
                      )}
                      <tr>
                        <td>{t.electricityCost}</td>
                        <td>{formatTwd(quote.breakdown.electricityCostTwd)}</td>
                      </tr>
                      <tr>
                        <td>
                          {t.machineCost}
                          {isCoreWaived('core:machine') && <span className="fee-waived-badge">{t.couponWaivedBadge}</span>}
                        </td>
                        <td className={isCoreWaived('core:machine') ? 'core-waived' : undefined}>
                          {formatTwd(quote.breakdown.machineCostTwd)}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          {t.setupFee}
                          {isCoreWaived('core:setup') && <span className="fee-waived-badge">{t.couponWaivedBadge}</span>}
                        </td>
                        <td className={isCoreWaived('core:setup') ? 'core-waived' : undefined}>
                          {formatTwd(quote.breakdown.setupFeeTwd)}
                        </td>
                      </tr>
                      {quote.breakdown.extraFeesTwd > 0 && (
                        <>
                          <tr>
                            <td>{t.extraFees}</td>
                            <td>{formatTwd(quote.breakdown.extraFeesTwd)}</td>
                          </tr>
                          {quote.appliedExtraFees.map((fee) => (
                            <tr key={fee.id} className={`breakdown-subrow ${fee.waived ? 'fee-waived' : ''}`}>
                              <td>
                                └ {locale === 'zh-TW' ? fee.nameZh : fee.name}
                                {fee.waived && <span className="fee-waived-badge">{t.couponWaivedBadge}</span>}
                              </td>
                              <td>{formatTwd(fee.amountTwd)}</td>
                            </tr>
                          ))}
                        </>
                      )}
                      <tr>
                        <td>
                          {t.failureBuffer}
                          {isCoreWaived('core:failure_buffer') && <span className="fee-waived-badge">{t.couponWaivedBadge}</span>}
                        </td>
                        <td className={isCoreWaived('core:failure_buffer') ? 'core-waived' : undefined}>
                          {formatTwd(quote.breakdown.failureBufferTwd)}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          {t.profitMargin}
                          {isCoreWaived('core:profit_margin') && <span className="fee-waived-badge">{t.couponWaivedBadge}</span>}
                        </td>
                        <td className={isCoreWaived('core:profit_margin') ? 'core-waived' : undefined}>
                          {formatTwd(quote.breakdown.profitMarginTwd)}
                        </td>
                      </tr>
                      {quote.appliedCoupon && (
                        <tr className="breakdown-discount-row" id="breakdown-discount-row">
                          <td>
                            {t.couponDiscountRow} · {quote.appliedCoupon.code}
                          </td>
                          <td>-{formatTwd(quote.appliedCoupon.discountTwd)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </>
              )}

              <div className="quote-actions-row">
                <button
                  type="button"
                  id="btn-copy-quote"
                  className="btn btn-dark"
                  onClick={handleCopySummary}
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copied ? t.copiedQuote : t.copyQuote}</span>
                </button>
                <button
                  type="button"
                  id="btn-print-quote"
                  className="btn btn-secondary"
                  onClick={() => window.print()}
                >
                  <Printer size={15} />
                  <span>{t.printQuote}</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Mobile Sticky Live Estimate Bar (visible on <= 768px when model or MakerWorld link is loaded) */}
      {hasQuoteSource && quote && (
        <div className="mobile-quote-dock no-print" id="mobile-quote-dock">
          <div className="mobile-quote-dock-info">
            <span className="mobile-quote-dock-price mono">
              {formatTwd(quote.breakdown.totalTwd)}
              {quote.appliedCoupon && (
                <span className="mobile-quote-dock-discount">
                  {' '}-{formatTwd(quote.appliedCoupon.discountTwd)}
                </span>
              )}
            </span>
            <span className="mobile-quote-dock-meta mono">
              {quote.estimatedWeightGrams}g · {formatDuration(quote.estimatedPrintHours, locale)}
            </span>
          </div>
          <div className="mobile-quote-dock-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopySummary}
              aria-label={t.copyQuote}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                document
                  .getElementById('quote-breakdown-card')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              <span>{locale === 'zh-TW' ? '看明細' : 'Breakdown'}</span>
              <ArrowDown size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
