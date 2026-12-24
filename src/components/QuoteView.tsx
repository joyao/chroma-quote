import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Check,
  CheckCircle2,
  Copy,
  Palette,
  Plus,
  Printer,
  SlidersHorizontal,
  Trash2,
  Receipt,
} from 'lucide-react';
import type {
  ColorAllocationInput,
  PublicCatalogResponse,
  PublicFilament,
  QuoteResponse,
  SupportLevel,
} from '../../shared/types';
import type { ParsedModel } from '../lib/meshParser';
import { requestQuote } from '../lib/api';
import type { Locale } from '../i18n/translations';
import {
  formatDuration,
  formatTwd,
  TRANSLATIONS,
} from '../i18n/translations';
import { Viewport3D } from './Viewport3D';

interface QuoteViewProps {
  catalog: PublicCatalogResponse;
  model: ParsedModel | null;
  parsing: boolean;
  parseError: string | null;
  colors: ColorAllocationInput[];
  onChangeColors: (next: ColorAllocationInput[]) => void;
  locale: Locale;
  onFileSelected: (file: File) => void;
  onLoadSample: (kind: 'planter' | 'bracket') => void;
}

export const QuoteView: React.FC<QuoteViewProps> = ({
  catalog,
  model,
  parsing,
  parseError,
  colors,
  onChangeColors,
  locale,
  onFileSelected,
  onLoadSample,
}) => {
  const t = TRANSLATIONS[locale];

  const [scalePercent, setScalePercent] = useState(100);
  const [quantity, setQuantity] = useState(1);
  const [layerHeightMm, setLayerHeightMm] = useState(0.2);
  const [infillPercent, setInfillPercent] = useState(15);
  const [wallLoops, setWallLoops] = useState(3);
  const [supports, setSupports] = useState<SupportLevel>('none');
  const [colorChanges, setColorChanges] = useState(18);
  const [selectedExtraFeeIds, setSelectedExtraFeeIds] = useState<string[]>([]);
  const [selectedControls, setSelectedControls] = useState<
    Record<string, string | boolean>
  >({});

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

  const filamentById = useMemo(
    () => new Map(catalog.filaments.map((f) => [f.id, f])),
    [catalog.filaments]
  );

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

  // Auto-suggest reasonable AMS swap count when switching to multicolor or loading a new model
  useEffect(() => {
    if (model && colors.length > 1) {
      const scaledHeight = model.dimensionsMm.z * (scalePercent / 100);
      const layers = Math.max(10, Math.round(scaledHeight / layerHeightMm));
      const suggested = Math.max(
        colors.length * 2,
        Math.min(180, Math.round(layers * 0.14))
      );
      setColorChanges(suggested);
    }
  }, [model?.fileName, colors.length]);

  // Debounced server-side quote calculation
  useEffect(() => {
    if (!model) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      setQuoteError(null);
      try {
        const res = await requestQuote({
          fileName: model.fileName,
          volumeCm3: model.volumeCm3,
          surfaceAreaCm2: model.surfaceAreaCm2,
          dimensionsMm: model.dimensionsMm,
          scalePercent,
          quantity,
          layerHeightMm,
          infillPercent,
          wallLoops,
          supports,
          colors: resolvedSelectedFilaments.map((s) => ({
            filamentId: s.filament.id,
            sharePercent: s.sharePercent,
          })),
          colorChanges: resolvedSelectedFilaments.length > 1 ? colorChanges : 0,
          selectedExtraFeeIds,
          selectedControls: effectiveSelectedControls,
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
    model,
    scalePercent,
    quantity,
    layerHeightMm,
    infillPercent,
    wallLoops,
    supports,
    resolvedSelectedFilaments,
    colorChanges,
    selectedExtraFeeIds,
    effectiveSelectedControls,
  ]);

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
    if (!model || !quote) return;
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
                `  • ${locale === 'zh-TW' ? fee.nameZh : fee.name}: ${formatTwd(fee.amountTwd)}`
            )
            .join('\n')
        : '';

    const summary =
      locale === 'zh-TW'
        ? [
            `【ChromaQuote 3D 列印估價單】`,
            `模型檔案：${model.fileName}`,
            `尺寸：${quote.scaledDimensionsMm.x} × ${quote.scaledDimensionsMm.y} × ${quote.scaledDimensionsMm.z} mm（縮放 ${scalePercent}%）`,
            `數量：${quantity} 件｜層高 ${layerHeightMm}mm｜填充 ${infillPercent}%｜外牆 ${wallLoops} 層｜支撐：${
              supports === 'none' ? '無' : supports === 'light' ? '輕度' : '高度'
            }`,
            `使用線材（預估總重 ${quote.estimatedWeightGrams}g）：`,
            colorLines,
            `預估工時：${formatDuration(quote.estimatedPrintHours, locale)}`,
            extraLines ? `附加處理項目：\n${extraLines}` : null,
            `──────────────`,
            `預估總價：${formatTwd(quote.breakdown.totalTwd)}${
              quantity > 1 ? `（單件 ${formatTwd(quote.breakdown.unitPriceTwd)}）` : ''
            }`,
            `※ 實際價格以正式切片結果為準`,
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `[ChromaQuote 3D Print Estimate]`,
            `Model: ${model.fileName}`,
            `Size: ${quote.scaledDimensionsMm.x} × ${quote.scaledDimensionsMm.y} × ${quote.scaledDimensionsMm.z} mm (${scalePercent}% scale)`,
            `Qty: ${quantity} | Layer: ${layerHeightMm}mm | Infill: ${infillPercent}% | Walls: ${wallLoops} | Supports: ${supports}`,
            `Filaments (${quote.estimatedWeightGrams}g total):`,
            colorLines,
            `Est. Time: ${formatDuration(quote.estimatedPrintHours, locale)}`,
            extraLines ? `Extra Fees:\n${extraLines}` : null,
            `--------------`,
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
      // Fallback textarea copy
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
      {/* Left Sticky 3D Preview Stage */}
      <div className="viewport-column">
        <Viewport3D
          model={model}
          selectedFilaments={resolvedSelectedFilaments}
          scalePercent={scalePercent}
          printer={catalog.printer}
          fitsBuildPlate={quote ? quote.fitsBuildPlate : true}
          scaledDimensionsMm={quote?.scaledDimensionsMm || null}
          parsing={parsing}
          error={parseError}
          locale={locale}
          onFileSelected={onFileSelected}
          onLoadSample={onLoadSample}
        />

        {/* Quick Filament Swatch Strip right under the 3D viewport */}
        <div className="surface-card card-section no-print">
          <div className="section-heading" style={{ marginBottom: 6 }}>
            <span className="section-heading-left">
              <Palette size={15} />
              <span>
                {locale === 'zh-TW' ? '快速預覽主色質感' : 'Quick Preview Primary Swatch'}
              </span>
            </span>
            {resolvedSelectedFilaments[0] && (
              <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                {resolvedSelectedFilaments[0].filament.brand} ·{' '}
                {locale === 'zh-TW'
                  ? resolvedSelectedFilaments[0].filament.nameZh
                  : resolvedSelectedFilaments[0].filament.name}{' '}
                ({resolvedSelectedFilaments[0].filament.finish})
              </span>
            )}
          </div>
          <div className="quick-swatch-grid">
            {catalog.filaments.map((f) => {
              const isSelected = colors[0]?.filamentId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  title={`${f.brand} ${locale === 'zh-TW' ? f.nameZh : f.name} (${f.material} ${f.finish})`}
                  className={`quick-swatch-btn ${isSelected ? 'selected' : ''} ${
                    f.stockStatus === 'out_of_stock' ? 'out' : ''
                  }`}
                  onClick={() => handleChangeSlotFilament(0, f.id)}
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
      </div>

      {/* Right Column: Configuration + Live Quote Breakdown */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 1. Filaments & AMS Multicolor */}
        <div className="surface-card">
          <div className="card-section">
            <div className="section-heading">
              <span className="section-heading-left">
                <Palette size={15} />
                <span>{t.sectionColors}</span>
              </span>
              {colors.length < 4 && (
                <button
                  type="button"
                  id="btn-add-ams-color"
                  className="btn btn-secondary btn-sm"
                  onClick={handleAddAmsColor}
                >
                  <Plus size={13} />
                  <span>{t.addColor}</span>
                </button>
              )}
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--ink-muted)' }}>
              {t.amsHint}
            </p>

            <div className="ams-slots-list">
              {colors.map((slot, idx) => {
                const fil = filamentById.get(slot.filamentId) || catalog.filaments[0];
                const normalizedPct = Math.round(
                  (Math.max(1, slot.sharePercent) / totalShareSum) * 100
                );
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
              })}
            </div>

            {colors.length > 1 && (
              <div className="field" style={{ marginTop: 12 }}>
                <div className="field-label">
                  <span>{t.colorChanges}</span>
                  <span className="mono">{colorChanges} swaps</span>
                </div>
                <input
                  type="range"
                  min={colors.length - 1}
                  max={300}
                  value={colorChanges}
                  style={{ accentColor: 'var(--accent)' }}
                  onChange={(e) => setColorChanges(Number(e.target.value))}
                />
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                  {t.colorChangesHint}
                </span>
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
                  min={1}
                  max={100}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                  }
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

          {!model ? (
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
                    <span className="quote-kpi-value">
                      {quote.estimatedWeightGrams} g
                      {quote.purgeWeightGrams > 0 && (
                        <span style={{ fontSize: 11, fontWeight: 400, color: '#a1a1aa', marginLeft: 6 }}>
                          ({t.purgeIncluded} {quote.purgeWeightGrams}g)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="quote-kpi">
                    <span className="quote-kpi-label">{t.estTime}</span>
                    <span className="quote-kpi-value">
                      {formatDuration(quote.estimatedPrintHours, locale)}
                    </span>
                  </div>
                </div>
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono">{u.totalGrams} g</span>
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
                        <td>{t.materialCost}</td>
                        <td>{formatTwd(quote.breakdown.materialCostTwd)}</td>
                      </tr>
                      {quote.breakdown.purgeWasteCostTwd > 0 && (
                        <tr>
                          <td>{t.purgeCost}</td>
                          <td>{formatTwd(quote.breakdown.purgeWasteCostTwd)}</td>
                        </tr>
                      )}
                      <tr>
                        <td>{t.electricityCost}</td>
                        <td>{formatTwd(quote.breakdown.electricityCostTwd)}</td>
                      </tr>
                      <tr>
                        <td>{t.machineCost}</td>
                        <td>{formatTwd(quote.breakdown.machineCostTwd)}</td>
                      </tr>
                      <tr>
                        <td>{t.setupFee}</td>
                        <td>{formatTwd(quote.breakdown.setupFeeTwd)}</td>
                      </tr>
                      {quote.breakdown.extraFeesTwd > 0 && (
                        <>
                          <tr>
                            <td>{t.extraFees}</td>
                            <td>{formatTwd(quote.breakdown.extraFeesTwd)}</td>
                          </tr>
                          {quote.appliedExtraFees.map((fee) => (
                            <tr key={fee.id} className="breakdown-subrow">
                              <td>└ {locale === 'zh-TW' ? fee.nameZh : fee.name}</td>
                              <td>{formatTwd(fee.amountTwd)}</td>
                            </tr>
                          ))}
                        </>
                      )}
                      <tr>
                        <td>{t.failureBuffer}</td>
                        <td>{formatTwd(quote.breakdown.failureBufferTwd)}</td>
                      </tr>
                      <tr>
                        <td>{t.profitMargin}</td>
                        <td>{formatTwd(quote.breakdown.profitMarginTwd)}</td>
                      </tr>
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

      {/* Mobile Sticky Live Estimate Bar (visible on <= 768px when model is loaded) */}
      {model && quote && (
        <div className="mobile-quote-dock no-print" id="mobile-quote-dock">
          <div className="mobile-quote-dock-info">
            <span className="mobile-quote-dock-price mono">
              {formatTwd(quote.breakdown.totalTwd)}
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
