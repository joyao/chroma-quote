import React, { useMemo } from 'react';
import {
  computePlateLayoutPreview,
  type PlatePackingOptions,
} from '../../shared/pricing';
import type { Locale } from '../i18n/translations';

interface PlateLayoutMiniMapProps {
  footprintMm: { x: number; y: number; z: number };
  objectFootprintsMm?: Array<{ x: number; y: number; z: number }>;
  quantity: number;
  platesUsed: number;
  copiesPerPlate: number;
  bedMm: { x: number; y: number; z: number };
  printSequence: 'by_layer' | 'by_object';
  supports: 'none' | 'light' | 'heavy';
  primeTowerFootprintMm?: { x: number; y: number };
  primeTowerGrams?: number;
  accentColorHex?: string;
  locale: Locale;
}

export const PlateLayoutMiniMap: React.FC<PlateLayoutMiniMapProps> = ({
  footprintMm,
  objectFootprintsMm,
  quantity,
  platesUsed,
  copiesPerPlate,
  bedMm,
  printSequence,
  supports,
  primeTowerFootprintMm,
  primeTowerGrams,
  accentColorHex = '#d44d27',
  locale,
}) => {
  const layout = useMemo(() => {
    const opts: PlatePackingOptions = {
      printSequence,
      supports,
      primeTowerMm: primeTowerFootprintMm,
    };
    return computePlateLayoutPreview(
      footprintMm,
      quantity,
      bedMm,
      opts,
      objectFootprintsMm
    );
  }, [
    footprintMm,
    objectFootprintsMm,
    quantity,
    bedMm,
    printSequence,
    supports,
    primeTowerFootprintMm,
  ]);

  const pad = 10;
  const vbW = layout.bedX + pad * 2;
  const vbH = layout.bedY + pad * 2 + 16;

  // Flip Y so y=0 is at the FRONT (bottom of SVG) and y=bedY is at the BACK (top of SVG, where Bambu puts the prime tower)
  const toSvgY = (bedYPos: number, height: number) =>
    pad + (layout.bedY - bedYPos - height);

  const isByObject = layout.printSequence === 'by_object';
  const gridStep = 32;
  const gridLines: number[] = [];
  for (let g = gridStep; g < layout.bedX; g += gridStep) gridLines.push(g);

  return (
    <div className="plate-minimap-card" id="plate-layout-minimap">
      <div className="plate-minimap-header">
        <span className="plate-minimap-title">
          {locale === 'zh-TW' ? 'A1 盤面 2D 排盤預覽（第 1 盤）' : 'A1 2D Build Plate Preview (Plate 1)'}
        </span>
        <span className="badge badge-neutral mono">
          {layout.bedX}×{layout.bedY} mm
        </span>
      </div>

      <div className="plate-minimap-body">
        <svg
          className="plate-minimap-svg"
          viewBox={`0 0 ${vbW} ${vbH}`}
          role="img"
          aria-label={
            locale === 'zh-TW'
              ? `第 1 盤排盤示意圖，放置 ${layout.copiesOnPlate1} 份`
              : `Plate 1 layout preview placing ${layout.copiesOnPlate1} copies`
          }
        >
          <defs>
            <pattern
              id="prime-tower-hatch"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="#fef3c7" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#d97706" strokeWidth="1.5" strokeOpacity="0.45" />
            </pattern>
          </defs>

          {/* Build plate base */}
          <rect
            x={pad}
            y={pad}
            width={layout.bedX}
            height={layout.bedY}
            rx={5}
            fill="#f7f6f2"
            stroke="#bdb8ae"
            strokeWidth={1.6}
          />

          {/* Subtle bed grid */}
          {gridLines.map((g) => (
            <React.Fragment key={g}>
              <line
                x1={pad + g}
                y1={pad}
                x2={pad + g}
                y2={pad + layout.bedY}
                stroke="#e7e4dc"
                strokeWidth={0.8}
              />
              <line
                x1={pad}
                y1={pad + g}
                x2={pad + layout.bedX}
                y2={pad + g}
                stroke="#e7e4dc"
                strokeWidth={0.8}
              />
            </React.Fragment>
          ))}

          {/* Usable margin boundary */}
          <rect
            x={pad + layout.marginMm}
            y={pad + layout.marginMm}
            width={layout.bedX - layout.marginMm * 2}
            height={layout.bedY - layout.marginMm * 2}
            fill="none"
            stroke="#d6d3cb"
            strokeWidth={0.8}
            strokeDasharray="3 3"
          />

          {/* By-Object toolhead clearance halos (half of 73mm = 36.5mm around each object) */}
          {isByObject &&
            layout.placed.map((item, idx) => {
              const halo = layout.gapMm / 2;
              const rx = Math.max(pad, pad + item.x - halo);
              const ry = Math.max(pad, toSvgY(item.y + item.d + halo, 0));
              const rx2 = Math.min(pad + layout.bedX, pad + item.x + item.w + halo);
              const ry2 = Math.min(pad + layout.bedY, toSvgY(item.y - halo, 0));
              return (
                <rect
                  key={`halo-${idx}`}
                  x={rx}
                  y={ry}
                  width={Math.max(1, rx2 - rx)}
                  height={Math.max(1, ry2 - ry)}
                  rx={12}
                  fill="rgba(21, 128, 61, 0.05)"
                  stroke="#15803d"
                  strokeOpacity={0.35}
                  strokeWidth={1}
                  strokeDasharray="4 3"
                />
              );
            })}

          {/* Prime tower reserved corner */}
          {layout.primeTower && (
            <g>
              <rect
                x={pad + layout.primeTower.x}
                y={toSvgY(layout.primeTower.y, layout.primeTower.d)}
                width={layout.primeTower.w}
                height={layout.primeTower.d}
                rx={2.5}
                fill="url(#prime-tower-hatch)"
                stroke="#b45309"
                strokeWidth={1.5}
              />
              <text
                x={pad + layout.primeTower.x + layout.primeTower.w / 2}
                y={toSvgY(layout.primeTower.y, layout.primeTower.d) + layout.primeTower.d / 2 + 3}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={700}
                fill="#92400e"
              >
                {locale === 'zh-TW' ? '擦拭塔' : 'Tower'}
              </text>
            </g>
          )}

          {/* Placed model footprints */}
          {layout.placed.map((item, idx) => {
            const sx = pad + item.x;
            const sy = toSvgY(item.y, item.d);
            const showLabel = item.w >= 20 && item.d >= 16;
            return (
              <g key={`obj-${idx}`}>
                <rect
                  x={sx}
                  y={sy}
                  width={item.w}
                  height={item.d}
                  rx={2.5}
                  fill={accentColorHex}
                  fillOpacity={0.22}
                  stroke={accentColorHex}
                  strokeWidth={1.5}
                />
                {showLabel && (
                  <text
                    x={sx + item.w / 2}
                    y={sy + item.d / 2 + 3.5}
                    textAnchor="middle"
                    fontSize={item.w >= 36 ? 10 : 8}
                    fontWeight={700}
                    fill="#18181b"
                  >
                    {item.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* Front edge indicator */}
          <text
            x={pad + layout.bedX / 2}
            y={pad + layout.bedY + 12}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight={600}
            fill="#78756e"
          >
            {locale === 'zh-TW' ? '▲ 盤面前側（列印頭歸位側）' : '▲ Front of Build Plate'}
          </text>
        </svg>

        <div className="plate-minimap-legend">
          <div className="plate-legend-row">
            <span
              className="plate-legend-dot"
              style={{
                background: accentColorHex,
                opacity: 0.5,
                border: `1.5px solid ${accentColorHex}`,
              }}
            />
            <span>
              {locale === 'zh-TW'
                ? `模型本盤放 ${layout.copiesOnPlate1} 件（滿盤最多 ${copiesPerPlate} 件・共 ${platesUsed} 盤）`
                : `${layout.copiesOnPlate1} on Plate 1 (max ${copiesPerPlate}/plate · ${platesUsed} plate${platesUsed > 1 ? 's' : ''})`}
            </span>
          </div>

          {layout.primeTower && (
            <div className="plate-legend-row">
              <span
                className="plate-legend-dot"
                style={{ background: '#fef3c7', border: '1.5px solid #b45309' }}
              />
              <span>
                {locale === 'zh-TW'
                  ? `擦拭塔 ${layout.primeTower.w}×${layout.primeTower.d} mm${primeTowerGrams ? `（約 ${primeTowerGrams}g）` : ''}`
                  : `Prime tower ${layout.primeTower.w}×${layout.primeTower.d} mm${primeTowerGrams ? ` (~${primeTowerGrams}g)` : ''}`}
              </span>
            </div>
          )}

          <div className="plate-legend-row" style={{ color: 'var(--ink-muted)' }}>
            <span>
              {isByObject
                ? locale === 'zh-TW'
                  ? `逐件安全間距 ${layout.gapMm} mm${layout.rodHeightRestricted ? '・高度 > 25 mm 限單橫排' : '・無擦拭塔'}`
                  : `By Object ${layout.gapMm} mm clearance${layout.rodHeightRestricted ? ' · >25 mm tall (1/row)' : ' · no tower'}`
                : locale === 'zh-TW'
                ? `逐層間距 ${layout.gapMm} mm（含自動旋轉 0°/90° 排法）`
                : `By Layer ${layout.gapMm} mm gap (0°/90° auto-rotate)`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
