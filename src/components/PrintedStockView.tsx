import React, { useMemo, useState } from 'react';
import { Check, Copy, Layers, Package, Ruler } from 'lucide-react';
import type { PublicPrintedItem } from '../../shared/types';
import type { Locale } from '../i18n/translations';
import { formatTwd, TRANSLATIONS } from '../i18n/translations';

interface PrintedStockViewProps {
  items: PublicPrintedItem[];
  locale: Locale;
}

export const PrintedStockView: React.FC<PrintedStockViewProps> = ({
  items,
  locale,
}) => {
  const t = TRANSLATIONS[locale];
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.category) set.add(item.category);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      if (onlyAvailable && item.quantity <= 0) return false;
      return true;
    });
  }, [items, categoryFilter, onlyAvailable]);

  const totalUnits = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0),
    [items]
  );

  const handleCopyInquiry = async (item: PublicPrintedItem) => {
    const name = locale === 'zh-TW' ? item.nameZh : item.name;
    const text =
      locale === 'zh-TW'
        ? `【ChromaQuote 現貨成品詢問】\n品項：${name} (${item.material})\n尺寸：${item.dimensionsText || '標準'}\n現貨單價：${formatTwd(item.priceTwd)}\n需求數量：1 件`
        : `[ChromaQuote In-Stock Print Inquiry]\nItem: ${name} (${item.material})\nSize: ${item.dimensionsText || 'Standard'}\nPrice: ${formatTwd(item.priceTwd)}\nQty: 1`;

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId(null), 2200);
  };

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.stockPageTitle}</h1>
          <p className="page-subtitle">{t.stockPageSubtitle}</p>
        </div>
        <span className="badge badge-neutral mono">
          {items.length} {t.stockItemsCount} · {totalUnits} {t.stockPcsUnit}
        </span>
      </div>

      <div className="filter-bar">
        <div className="filter-group" role="group" aria-label="Category filter">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-pill ${categoryFilter === cat ? 'active' : ''}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat === 'ALL' ? t.filterAll : cat}
            </button>
          ))}
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 12.5,
            fontWeight: 500,
            color: 'var(--ink-secondary)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            style={{ accentColor: 'var(--accent)' }}
          />
          <span>{t.stockOnlyInStock}</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card card-section" style={{ textAlign: 'center', padding: 48 }}>
          <p style={{ color: 'var(--ink-secondary)', margin: 0 }}>{t.stockEmpty}</p>
        </div>
      ) : (
        <div className="printed-stock-grid" id="printed-stock-grid">
          {filtered.map((item) => {
            const colors = item.colorHexes.length > 0 ? item.colorHexes : ['#C75B39'];
            const bannerBg =
              colors.length === 1
                ? colors[0]
                : `linear-gradient(125deg, ${colors
                    .map((c, idx) => {
                      const start = Math.round((idx / colors.length) * 100);
                      const end = Math.round(((idx + 1) / colors.length) * 100);
                      return `${c} ${start}%, ${c} ${end}%`;
                    })
                    .join(', ')})`;

            const qtyBadge =
              item.quantity <= 0 ? (
                <span className="badge badge-danger">{t.stockSoldOut}</span>
              ) : item.quantity <= 1 ? (
                <span className="badge badge-warn mono">
                  {t.stockLeftPrefix} {item.quantity} {t.stockPcsUnit}
                </span>
              ) : (
                <span className="badge badge-ok mono">
                  {item.quantity} {t.stockPcsUnit}
                </span>
              );

            return (
              <article key={item.id} className="filament-card printed-stock-card">
                {item.imageUrl ? (
                  <div className="printed-card-media">
                    <img
                      src={item.imageUrl}
                      alt={locale === 'zh-TW' ? item.nameZh : item.name}
                      className="printed-card-img"
                    />
                    <span className="printed-price-pill mono">
                      {formatTwd(item.priceTwd)}
                    </span>
                  </div>
                ) : (
                  <div
                    className="printed-card-media printed-card-placeholder"
                    style={{ background: bannerBg }}
                  >
                    <Package size={30} color="rgba(255,255,255,0.88)" />
                    <span className="printed-price-pill mono">
                      {formatTwd(item.priceTwd)}
                    </span>
                  </div>
                )}

                <div className="filament-body">
                  <div className="filament-meta-row">
                    <span className="filament-brand">{item.category}</span>
                    {qtyBadge}
                  </div>

                  <div>
                    <h2 className="filament-name">
                      {locale === 'zh-TW' ? item.nameZh : item.name}
                    </h2>
                    <div className="filament-subname">
                      {locale === 'zh-TW' ? item.name : item.nameZh}
                    </div>
                  </div>

                  {(item.descriptionZh || item.description) && (
                    <p
                      style={{
                        margin: 0,
                        fontSize: 12.5,
                        color: 'var(--ink-secondary)',
                        lineHeight: 1.45,
                      }}
                    >
                      {locale === 'zh-TW' ? item.descriptionZh : item.description}
                    </p>
                  )}

                  <div className="filament-specs">
                    <span className="badge badge-neutral">
                      <Layers size={11} />
                      {item.material}
                    </span>
                    {item.dimensionsText && (
                      <span className="badge badge-neutral mono">
                        <Ruler size={11} />
                        {item.dimensionsText}
                      </span>
                    )}
                    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                      {colors.map((hex, idx) => (
                        <span
                          key={idx}
                          title={hex}
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 4,
                            backgroundColor: hex,
                            border: '1px solid rgba(24,24,27,0.2)',
                            display: 'inline-block',
                          }}
                        />
                      ))}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="btn btn-dark btn-sm"
                    style={{ marginTop: 10, width: '100%' }}
                    disabled={item.quantity <= 0}
                    onClick={() => handleCopyInquiry(item)}
                  >
                    {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                    <span>
                      {item.quantity <= 0
                        ? t.stockSoldOut
                        : copiedId === item.id
                        ? t.stockCopiedOrder
                        : t.stockOrderBtn}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
