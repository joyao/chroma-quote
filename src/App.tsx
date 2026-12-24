import { useCallback, useEffect, useState } from 'react';
import type {
  ColorAllocationInput,
  PublicCatalogResponse,
} from '../shared/types';
import {
  DEFAULT_EXTRA_FEES,
  DEFAULT_FILAMENTS,
  DEFAULT_PRICING_CONFIG,
  DEFAULT_PRINTED_ITEMS,
  DEFAULT_PROVIDER_CONTROLS,
} from '../shared/defaultData';
import { buildPublicCatalog } from '../shared/pricing';
import {
  fetchPublicCatalog,
  type ApiConnectionMode,
} from './lib/api';
import {
  appendModelFiles,
  createSampleModel,
  mergeModelToSingle,
  parseModelFiles,
  selectZipPart,
  splitModelToObjects,
  splitModelToParts,
  type ParsedModel,
} from './lib/meshParser';
import type { Locale } from './i18n/translations';
import { Header, type ActiveView } from './components/Header';
import { QuoteView } from './components/QuoteView';
import { CatalogView } from './components/CatalogView';
import { PrintedStockView } from './components/PrintedStockView';
import { AdminView } from './components/AdminView';

const LOCALE_KEY = 'chroma_quote_locale';

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_KEY);
    if (saved === 'en' || saved === 'zh-TW') return saved;
  } catch {
    // ignore
  }
  return 'zh-TW';
}

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('quote');
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [connectionMode, setConnectionMode] = useState<ApiConnectionMode>('live');

  const [catalog, setCatalog] = useState<PublicCatalogResponse>(() =>
    buildPublicCatalog(
      DEFAULT_FILAMENTS,
      DEFAULT_PRICING_CONFIG,
      DEFAULT_EXTRA_FEES,
      DEFAULT_PROVIDER_CONTROLS,
      DEFAULT_PRINTED_ITEMS
    )
  );
  const [model, setModel] = useState<ParsedModel | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [colors, setColors] = useState<ColorAllocationInput[]>([
    { filamentId: DEFAULT_FILAMENTS[2].id, sharePercent: 100 },
  ]);

  const refreshCatalog = useCallback(async () => {
    const { catalog: loaded, mode } = await fetchPublicCatalog();
    setCatalog(loaded);
    setConnectionMode(mode);

    // Ensure selected colors remain valid against updated catalog
    setColors((prev) => {
      const validIds = new Set(loaded.filaments.map((f) => f.id));
      const kept = prev.filter((c) => validIds.has(c.filamentId));
      if (kept.length > 0) return kept;
      const firstAvailable =
        loaded.filaments.find((f) => f.stockStatus !== 'out_of_stock') ||
        loaded.filaments[0];
      return firstAvailable ? [{ filamentId: firstAvailable.id, sharePercent: 100 }] : [];
    });
  }, []);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  const toggleLocale = () => {
    setLocale((prev) => {
      const next: Locale = prev === 'zh-TW' ? 'en' : 'zh-TW';
      try {
        localStorage.setItem(LOCALE_KEY, next);
      } catch {
        // ignore
      }
      document.documentElement.lang = next === 'zh-TW' ? 'zh-Hant' : 'en';
      return next;
    });
  };

  const handleFilesSelected = async (files: File[]) => {
    if (files.length === 0) return;
    setParsing(true);
    setParseError(null);
    try {
      const parsed = await parseModelFiles(files);
      setModel(parsed);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to parse 3D file.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleAppendFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setParsing(true);
    setParseError(null);
    try {
      const parsed = model
        ? await appendModelFiles(model, files)
        : await parseModelFiles(files);
      setModel(parsed);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to add 3D object.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleLoadSample = (kind: 'planter' | 'bracket') => {
    setParsing(true);
    setParseError(null);
    try {
      const sample = createSampleModel(kind);
      setModel(sample);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Sample failed');
    } finally {
      setParsing(false);
    }
  };

  const handleSelectZipPart = (partId: string) => {
    setModel((prev) => (prev ? selectZipPart(prev, partId) : prev));
  };

  const handleSplitToParts = () => {
    setModel((prev) => (prev ? splitModelToParts(prev) : prev));
  };

  const handleSplitToObjects = () => {
    setModel((prev) => (prev ? splitModelToObjects(prev) : prev));
  };

  const handleMergeToSingle = () => {
    setModel((prev) => (prev ? mergeModelToSingle(prev) : prev));
  };

  const handleSelectFilamentFromCatalog = (filamentId: string) => {
    setColors((prev) => {
      if (prev.length <= 1) return [{ filamentId, sharePercent: 100 }];
      return [{ filamentId, sharePercent: prev[0].sharePercent }, ...prev.slice(1)];
    });
    setActiveView('quote');
  };

  return (
    <div className="app-shell">
      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        locale={locale}
        onToggleLocale={toggleLocale}
        connectionMode={connectionMode}
      />

      <main className="main-container">
        {activeView === 'quote' && (
          <QuoteView
            catalog={catalog}
            model={model}
            parsing={parsing}
            parseError={parseError}
            colors={colors}
            onChangeColors={setColors}
            locale={locale}
            onFilesSelected={handleFilesSelected}
            onAppendFiles={handleAppendFiles}
            onLoadSample={handleLoadSample}
            onSelectZipPart={handleSelectZipPart}
            onSplitToParts={handleSplitToParts}
            onSplitToObjects={handleSplitToObjects}
            onMergeToSingle={handleMergeToSingle}
          />
        )}

        {activeView === 'catalog' && (
          <CatalogView
            filaments={catalog.filaments}
            locale={locale}
            onSelectForQuote={handleSelectFilamentFromCatalog}
          />
        )}

        {activeView === 'stock' && (
          <PrintedStockView
            items={catalog.printedItems || []}
            locale={locale}
          />
        )}

        {activeView === 'admin' && (
          <AdminView locale={locale} onDataUpdated={refreshCatalog} />
        )}
      </main>
    </div>
  );
}

export default App;
