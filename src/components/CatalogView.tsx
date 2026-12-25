import React, { useMemo, useState } from 'react';
import { ArrowRight, Layers, Sparkles } from 'lucide-react';
import type {
  FinishType,
  MaterialType,
  PublicFilament,
  StockStatus,
} from '../../shared/types';
import type { Locale } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';

interface CatalogViewProps {
  filaments: PublicFilament[];
  locale: Locale;
  onSelectForQuote: (filamentId: string) => void;
}

const MATERIALS: Array<'ALL' | MaterialType> = ['ALL', 'PLA', 'PLA Glow', 'PETG', 'ABS', 'TPU', 'ASA'];
const FINISHES: Array<'ALL' | FinishType> = [
  'ALL',
  'Matte',
  'Glossy',
  'Silk',
  'Translucent',
  'Sparkle',
  'Glow',
];

export const CatalogView: React.FC<CatalogViewProps> = ({
  filaments,
  locale,
  onSelectForQuote,
}) => {
  const t = TRANSLATIONS[locale];
  const [materialFilter, setMaterialFilter] = useState<'ALL' | MaterialType>('ALL');
  const [finishFilter, setFinishFilter] = useState<'ALL' | FinishType>('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | StockStatus>('ALL');

  const filtered = useMemo(() => {
    return filaments.filter((f) => {
      if (materialFilter !== 'ALL' && f.material !== materialFilter) return false;
      if (finishFilter !== 'ALL' && f.finish !== finishFilter) return false;
      if (stockFilter !== 'ALL' && f.stockStatus !== stockFilter) return false;
      return true;
    });
  }, [filaments, materialFilter, finishFilter, stockFilter]);

  const stockBadge = (status: StockStatus) => {
    if (status === 'in_stock') {
      return <span className="badge badge-ok">{t.stockIn}</span>;
    }
    if (status === 'low_stock') {
      return <span className="badge badge-warn">{t.stockLow}</span>;
    }
    return <span className="badge badge-danger">{t.stockOut}</span>;
  };

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.catalogTitle}</h1>
          <p className="page-subtitle">{t.catalogSubtitle}</p>
        </div>
        <span className="badge badge-neutral mono">
          {filtered.length} / {filaments.length}
        </span>
      </div>

      <div className="filter-bar">
        <div className="filter-group" role="group" aria-label={t.filterMaterial}>
          {MATERIALS.map((mat) => (
            <button
              key={mat}
              type="button"
              className={`filter-pill ${materialFilter === mat ? 'active' : ''}`}
              onClick={() => setMaterialFilter(mat)}
            >
              {mat === 'ALL' ? `${t.filterMaterial}: ${t.filterAll}` : mat}
            </button>
          ))}
        </div>

        <div className="filter-group" role="group" aria-label={t.filterFinish}>
          {FINISHES.map((fin) => (
            <button
              key={fin}
              type="button"
              className={`filter-pill ${finishFilter === fin ? 'active' : ''}`}
              onClick={() => setFinishFilter(fin)}
            >
              {fin === 'ALL' ? `${t.filterFinish}: ${t.filterAll}` : fin}
            </button>
          ))}

          <select
            aria-label={t.filterStock}
            className="select"
            style={{ width: 'auto', padding: '5px 10px', fontSize: 12.5 }}
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as 'ALL' | StockStatus)}
          >
            <option value="ALL">
              {t.filterStock}: {t.filterAll}
            </option>
            <option value="in_stock">{t.stockIn}</option>
            <option value="low_stock">{t.stockLow}</option>
            <option value="out_of_stock">{t.stockOut}</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card card-section" style={{ textAlign: 'center', padding: 48 }}>
          <p style={{ color: 'var(--ink-secondary)', margin: 0 }}>{t.noFilamentsMatch}</p>
        </div>
      ) : (
        <div className="catalog-grid">
          {filtered.map((filament) => (
            <article key={filament.id} className="filament-card">
              <div
                className={`filament-swatch-hero swatch-chip finish-${filament.finish}`}
                style={{
                  backgroundColor: filament.colorHex,
                  borderRadius: 0,
                  border: 'none',
                }}
              >
                <span className="filament-hex-tag">{filament.colorHex.toUpperCase()}</span>
                {filament.amsSlot ? (
                  <span
                    className="filament-hex-tag"
                    style={{ background: 'rgba(24,24,27,0.82)', color: '#fff' }}
                  >
                    AMS #{filament.amsSlot}
                  </span>
                ) : null}
              </div>

              <div className="filament-body">
                <div className="filament-meta-row">
                  <span className="filament-brand">{filament.brand}</span>
                  {stockBadge(filament.stockStatus)}
                </div>

                <div>
                  <h2 className="filament-name">
                    {locale === 'zh-TW' ? filament.nameZh : filament.name}
                  </h2>
                  <div className="filament-subname">
                    {locale === 'zh-TW' ? filament.name : filament.nameZh}
                  </div>
                </div>

                <div className="filament-specs">
                  <span className="badge badge-neutral">
                    <Layers size={11} />
                    {filament.material}
                  </span>
                  <span className="badge badge-neutral">
                    <Sparkles size={11} />
                    {filament.finish}
                  </span>
                  <span className="badge badge-neutral mono">
                    {filament.densityGPerCm3} g/cm³
                  </span>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 10, width: '100%' }}
                  disabled={filament.stockStatus === 'out_of_stock'}
                  onClick={() => onSelectForQuote(filament.id)}
                >
                  <span>{t.useInQuote}</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
