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

          {/* Outer 256×256 steel plate (shaded keep-out border around printable zone) */}
          <rect
            x={pad}
            y={pad}
            width={layout.bedX}
            height={layout.bedY}
            rx={6}
            fill="#e5e1d8"
            stroke="#9f9a8f"
            strokeWidth={1.8}
          />

          {/* Inner safe printable area (inset 5 mm sides/back, 8 mm front purge strip) */}
          <rect
            x={pad + layout.marginMm}
            y={pad + layout.marginMm}
            width={Math.max(1, layout.bedX - layout.marginMm * 2)}
            height={Math.max(1, layout.bedY - layout.marginMm - layout.frontMarginMm)}
            rx={2.5}
            fill="#faf9f5"
            stroke="#8f8a7f"
            strokeWidth={1.1}
            strokeDasharray="4 3"
          />

          {/* Subtle bed grid clipped inside printable zone */}
          {gridLines.map((g) => (
            <React.Fragment key={g}>
              {g > layout.marginMm && g < layout.bedX - layout.marginMm && (
                <line
                  x1={pad + g}
                  y1={pad + layout.marginMm}
                  x2={pad + g}
                  y2={pad + layout.bedY - layout.frontMarginMm}
                  stroke="#ece9e1"
                  strokeWidth={0.8}
                />
              )}
              {g > layout.marginMm && g < layout.bedY - layout.frontMarginMm && (
                <line
                  x1={pad + layout.marginMm}
                  y1={pad + g}
                  x2={pad + layout.bedX - layout.marginMm}
                  y2={pad + g}
                  stroke="#ece9e1"
                  strokeWidth={0.8}
                />
              )}
            </React.Fragment>
          ))}

          {/* Bed center crosshair (Bambu A1 Auto-Arrange anchor) */}
          <g stroke="#c7c2b6" strokeWidth={1}>
            <line
              x1={pad + layout.bedX / 2 - 5}
              y1={pad + layout.bedY / 2}
              x2={pad + layout.bedX / 2 + 5}
              y2={pad + layout.bedY / 2}
            />
            <line
              x1={pad + layout.bedX / 2}
              y1={pad + layout.bedY / 2 - 5}
              x2={pad + layout.bedX / 2}
              y2={pad + layout.bedY / 2 + 5}
            />
          </g>

          {/* Front A1 startup prime / flow-calibration line inside the front keep-out strip */}
          <line
            x1={pad + 26}
            y1={pad + layout.bedY - layout.frontMarginMm / 2}
            x2={pad + layout.bedX - 26}
            y2={pad + layout.bedY - layout.frontMarginMm / 2}
            stroke="#c26a3d"
            strokeOpacity={0.75}
            strokeWidth={2}
            strokeLinecap="round"
          />

          {/* By-Object toolhead clearance halos (half of 73mm = 36.5mm around each object) */}
          {isByObject &&
            layout.placed.map((item, idx) => {
              const halo = layout.gapMm / 2;
              const rx = Math.max(pad + layout.marginMm, pad + item.x - halo);
              const ry = Math.max(pad + layout.marginMm, toSvgY(item.y + item.d + halo, 0));
              const rx2 = Math.min(pad + layout.bedX - layout.marginMm, pad + item.x + item.w + halo);
              const ry2 = Math.min(pad + layout.bedY - layout.frontMarginMm, toSvgY(item.y - halo, 0));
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
            {locale === 'zh-TW' ? '▲ 盤面前側（含開機前緣校準線）' : '▲ Front Edge (A1 Purge Line)'}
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

          <div className="plate-legend-row">
            <span
              className="plate-legend-dot"
              style={{ background: '#e5e1d8', border: '1.5px dashed #8f8a7f' }}
            />
            <span>
              {locale === 'zh-TW'
                ? `安全邊界：側／後 ${layout.marginMm} mm、前緣校準區 ${layout.frontMarginMm} mm（置中排盤）`
                : `Safe border: ${layout.marginMm} mm sides/back, ${layout.frontMarginMm} mm front purge strip (centered)`}
            </span>
          </div>

          <div className="plate-legend-row" style={{ color: 'var(--ink-muted)' }}>
            <span>
              {isByObject
                ? locale === 'zh-TW'
                  ? `逐件安全間距 ${layout.gapMm} mm${layout.rodHeightRestricted ? '・高度 > 25 mm 限單橫排' : '・無擦拭塔'}`
                  : `By Object ${layout.gapMm} mm clearance${layout.rodHeightRestricted ? ' · >25 mm tall (1/row)' : ' · no tower'}`
                : locale === 'zh-TW'
                ? `逐層物件間距 ${layout.gapMm} mm（自動 0°/90° 旋轉）`
                : `By Layer ${layout.gapMm} mm spacing (0°/90° auto-rotate)`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
