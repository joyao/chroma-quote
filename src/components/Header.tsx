import React from 'react';
import {
  Calculator,
  Database,
  Globe,
  Layers,
  Package,
  Palette,
  ShieldCheck,
} from 'lucide-react';
import type { ApiConnectionMode } from '../lib/api';
import type { Locale } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';

export type ActiveView = 'quote' | 'catalog' | 'stock' | 'admin';

interface HeaderProps {
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  locale: Locale;
  onToggleLocale: () => void;
  connectionMode: ApiConnectionMode;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onChangeView,
  locale,
  onToggleLocale,
  connectionMode,
}) => {
  const t = TRANSLATIONS[locale];

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <div
            className="brand-group"
            role="button"
            tabIndex={0}
            onClick={() => onChangeView('quote')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onChangeView('quote');
            }}
          >
            <div className="brand-mark" aria-hidden="true">
              <Layers size={18} />
            </div>
            <div className="brand-text">
              <span className="brand-title">{t.appName}</span>
              <span className="brand-sub">{t.appSubtitle}</span>
            </div>
          </div>

          <nav className="nav-tabs desktop-nav" aria-label="Main navigation">
            <button
              type="button"
              id="nav-tab-quote"
              className={`nav-tab ${activeView === 'quote' ? 'active' : ''}`}
              onClick={() => onChangeView('quote')}
            >
              <Calculator size={15} />
              <span>{t.navQuote}</span>
            </button>
            <button
              type="button"
              id="nav-tab-catalog"
              className={`nav-tab ${activeView === 'catalog' ? 'active' : ''}`}
              onClick={() => onChangeView('catalog')}
            >
              <Palette size={15} />
              <span>{t.navCatalog}</span>
            </button>
            <button
              type="button"
              id="nav-tab-stock"
              className={`nav-tab ${activeView === 'stock' ? 'active' : ''}`}
              onClick={() => onChangeView('stock')}
            >
              <Package size={15} />
              <span>{t.navStock}</span>
            </button>
            <button
              type="button"
              id="nav-tab-admin"
              className={`nav-tab ${activeView === 'admin' ? 'active' : ''}`}
              onClick={() => onChangeView('admin')}
            >
              <ShieldCheck size={15} />
              <span>{t.navAdmin}</span>
            </button>
          </nav>

          <div className="header-actions">
            <span
              className="status-pill"
              title={
                connectionMode === 'live'
                  ? 'Connected to private SQLite / D1 API'
                  : 'Running with local browser preview fallback'
              }
            >
              <Database size={12} />
              <span className={`status-dot ${connectionMode}`} />
              <span className="status-pill-text">
                {connectionMode === 'live' ? t.modeLive : t.modeDemo}
              </span>
            </span>

            <button
              type="button"
              id="btn-lang-toggle"
              className="lang-toggle"
              onClick={onToggleLocale}
            >
              <Globe size={13} />
              <span>{locale === 'zh-TW' ? 'EN' : '繁中'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Thumb-friendly 4-tab Bottom Navigation on Mobile */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile navigation">
        <button
          type="button"
          id="mobile-nav-quote"
          className={`mobile-nav-item ${activeView === 'quote' ? 'active' : ''}`}
          onClick={() => onChangeView('quote')}
        >
          <Calculator size={18} />
          <span>{t.navQuoteShort}</span>
        </button>
        <button
          type="button"
          id="mobile-nav-catalog"
          className={`mobile-nav-item ${activeView === 'catalog' ? 'active' : ''}`}
          onClick={() => onChangeView('catalog')}
        >
          <Palette size={18} />
          <span>{t.navCatalogShort}</span>
        </button>
        <button
          type="button"
          id="mobile-nav-stock"
          className={`mobile-nav-item ${activeView === 'stock' ? 'active' : ''}`}
          onClick={() => onChangeView('stock')}
        >
          <Package size={18} />
          <span>{t.navStockShort}</span>
        </button>
        <button
          type="button"
          id="mobile-nav-admin"
          className={`mobile-nav-item ${activeView === 'admin' ? 'active' : ''}`}
          onClick={() => onChangeView('admin')}
        >
          <ShieldCheck size={18} />
          <span>{t.navAdminShort}</span>
        </button>
      </nav>
    </>
  );
};
