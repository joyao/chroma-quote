import {
  buildPublicCatalog,
  calculateServerQuote,
  deriveStockStatus,
} from '../../shared/pricing';
import { parseMakerWorldUrl } from '../../shared/makerworld';
import {
  DEFAULT_COUPONS,
  DEFAULT_EXTRA_FEES,
  DEFAULT_FILAMENTS,
  DEFAULT_PRICING_CONFIG,
  DEFAULT_PRINTED_ITEMS,
  DEFAULT_PROVIDER_CONTROLS,
} from '../../shared/defaultData';
import type {
  AdminCoupon,
  AdminDataResponse,
  AdminExtraFee,
  AdminFilament,
  AdminPrintedItem,
  AdminProviderControl,
  MakerWorldInspectResponse,
  PricingConfig,
  PublicCatalogResponse,
  QuoteRequest,
  QuoteResponse,
} from '../../shared/types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'chroma_quote_admin_token';
const DEMO_STORE_KEY = 'chroma_quote_demo_fallback_v4';

export type ApiConnectionMode = 'live' | 'demo';

let activeMode: ApiConnectionMode = 'live';

export function getApiConnectionMode(): ApiConnectionMode {
  return activeMode;
}

export function getStoredAdminToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function loadDemoState(): AdminDataResponse {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AdminDataResponse;
      if (parsed.filaments && parsed.pricing && parsed.extraFees) {
        return {
          ...parsed,
          providerControls:
            parsed.providerControls || DEFAULT_PROVIDER_CONTROLS.map((c) => ({ ...c })),
          printedItems:
            parsed.printedItems || DEFAULT_PRINTED_ITEMS.map((p) => ({ ...p })),
          coupons: parsed.coupons || DEFAULT_COUPONS.map((c) => ({ ...c })),
        };
      }
    }
  } catch {
    // fall through
  }
  return {
    filaments: DEFAULT_FILAMENTS.map((f) => ({ ...f })),
    pricing: { ...DEFAULT_PRICING_CONFIG },
    extraFees: DEFAULT_EXTRA_FEES.map((e) => ({ ...e })),
    providerControls: DEFAULT_PROVIDER_CONTROLS.map((c) => ({
      ...c,
      options: c.options.map((o) => ({ ...o })),
    })),
    printedItems: DEFAULT_PRINTED_ITEMS.map((p) => ({
      ...p,
      colorHexes: [...p.colorHexes],
    })),
    coupons: DEFAULT_COUPONS.map((c) => ({ ...c })),
  };
}

function saveDemoState(state: AdminDataResponse) {
  try {
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

async function fetchJson<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error('NON_JSON_RESPONSE');
  }
  if (!res.ok) {
    const msg =
      (data as { error?: string } | null)?.error || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchPublicCatalog(): Promise<{
  catalog: PublicCatalogResponse;
  mode: ApiConnectionMode;
}> {
  try {
    const catalog = await fetchJson<PublicCatalogResponse>('/api/catalog');
    activeMode = 'live';
    return { catalog, mode: 'live' };
  } catch {
    activeMode = 'demo';
    const demo = loadDemoState();
    return {
      catalog: buildPublicCatalog(
        demo.filaments,
        demo.pricing,
        demo.extraFees,
        demo.providerControls,
        demo.printedItems
      ),
      mode: 'demo',
    };
  }
}

export async function requestQuote(req: QuoteRequest): Promise<QuoteResponse> {
  if (activeMode === 'live') {
    try {
      return await fetchJson<QuoteResponse>('/api/quote', {
        method: 'POST',
        body: JSON.stringify(req),
      });
    } catch (err) {
      if (err instanceof Error && err.message !== 'NON_JSON_RESPONSE') {
        throw err;
      }
      activeMode = 'demo';
    }
  }

  const demo = loadDemoState();
  return calculateServerQuote(
    req,
    demo.filaments,
    demo.pricing,
    demo.extraFees,
    demo.providerControls,
    demo.coupons
  );
}

export async function adminLogin(password: string): Promise<string> {
  if (activeMode === 'live') {
    const res = await fetchJson<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setStoredAdminToken(res.token);
    return res.token;
  }

  if (password !== 'chroma-dev-admin') {
    throw new Error('Invalid admin password (demo password: chroma-dev-admin)');
  }
  const demoToken = 'demo-local-session';
  setStoredAdminToken(demoToken);
  return demoToken;
}

function authHeader(): Record<string, string> {
  const token = getStoredAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchAdminData(): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/data', {
      headers: authHeader(),
    });
  }
  return loadDemoState();
}

export async function saveAdminPricing(
  pricing: PricingConfig
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/pricing', {
      method: 'PUT',
      headers: authHeader(),
      body: JSON.stringify(pricing),
    });
  }
  const demo = loadDemoState();
  demo.pricing = { ...pricing };
  saveDemoState(demo);
  return demo;
}

export async function upsertAdminFilament(
  filament: AdminFilament
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/filaments', {
      method: 'POST',
      headers: authHeader(),
      body: JSON.stringify(filament),
    });
  }
  const demo = loadDemoState();
  const id =
    filament.id?.trim() ||
    `${filament.brand}-${filament.material}-${filament.name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-') +
      '-' +
      Math.random().toString(36).slice(2, 5);
  const next: AdminFilament = {
    ...filament,
    id,
    stockStatus: deriveStockStatus(filament),
  };
  const idx = demo.filaments.findIndex((f) => f.id === id);
  if (idx >= 0) demo.filaments[idx] = next;
  else demo.filaments.push(next);
  saveDemoState(demo);
  return demo;
}

export async function deleteAdminFilament(
  id: string
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>(
      `/api/admin/filaments/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: authHeader(),
      }
    );
  }
  const demo = loadDemoState();
  demo.filaments = demo.filaments.filter((f) => f.id !== id);
  saveDemoState(demo);
  return demo;
}

export async function upsertAdminExtraFee(
  fee: AdminExtraFee
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/extra-fees', {
      method: 'POST',
      headers: authHeader(),
      body: JSON.stringify(fee),
    });
  }
  const demo = loadDemoState();
  const id = fee.id?.trim() || `fee-${Date.now().toString(36)}`;
  const next: AdminExtraFee = { ...fee, id };
  const idx = demo.extraFees.findIndex((e) => e.id === id);
  if (idx >= 0) demo.extraFees[idx] = next;
  else demo.extraFees.push(next);
  saveDemoState(demo);
  return demo;
}

export async function deleteAdminExtraFee(
  id: string
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>(
      `/api/admin/extra-fees/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: authHeader(),
      }
    );
  }
  const demo = loadDemoState();
  demo.extraFees = demo.extraFees.filter((e) => e.id !== id);
  saveDemoState(demo);
  return demo;
}

export async function upsertAdminProviderControl(
  control: AdminProviderControl
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/controls', {
      method: 'POST',
      headers: authHeader(),
      body: JSON.stringify(control),
    });
  }
  const demo = loadDemoState();
  const id = control.id?.trim() || `ctrl-${Date.now().toString(36)}`;
  const next: AdminProviderControl = { ...control, id };
  const idx = demo.providerControls.findIndex((c) => c.id === id);
  if (idx >= 0) demo.providerControls[idx] = next;
  else demo.providerControls.push(next);
  saveDemoState(demo);
  return demo;
}

export async function deleteAdminProviderControl(
  id: string
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>(
      `/api/admin/controls/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: authHeader(),
      }
    );
  }
  const demo = loadDemoState();
  demo.providerControls = demo.providerControls.filter((c) => c.id !== id);
  saveDemoState(demo);
  return demo;
}

export async function inspectMakerWorldLink(
  url: string
): Promise<MakerWorldInspectResponse> {
  if (activeMode === 'live') {
    try {
      return await fetchJson<MakerWorldInspectResponse>('/api/makerworld/inspect', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });
    } catch (err) {
      if (err instanceof Error && err.message !== 'NON_JSON_RESPONSE') {
        throw err;
      }
      activeMode = 'demo';
    }
  }

  const parsed = parseMakerWorldUrl(url);
  if (!parsed) {
    throw new Error(
      'Invalid MakerWorld link. Expected a makerworld.com/models/<id> URL.'
    );
  }
  return {
    valid: true,
    canonicalUrl: parsed.canonicalUrl,
    modelId: parsed.modelId,
    profileId: parsed.profileId,
    title: parsed.slugTitle,
    fetchedMetadata: false,
    blockedByHost: true,
    profiles: [],
  };
}

export async function upsertAdminPrintedItem(
  item: AdminPrintedItem
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/printed-items', {
      method: 'POST',
      headers: authHeader(),
      body: JSON.stringify(item),
    });
  }
  const demo = loadDemoState();
  const id = item.id?.trim() || `stock-${Date.now().toString(36)}`;
  const next: AdminPrintedItem = { ...item, id };
  const idx = demo.printedItems.findIndex((p) => p.id === id);
  if (idx >= 0) demo.printedItems[idx] = next;
  else demo.printedItems.push(next);
  saveDemoState(demo);
  return demo;
}

export async function deleteAdminPrintedItem(
  id: string
): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>(
      `/api/admin/printed-items/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: authHeader(),
      }
    );
  }
  const demo = loadDemoState();
  demo.printedItems = demo.printedItems.filter((p) => p.id !== id);
  saveDemoState(demo);
  return demo;
}

export async function upsertAdminCoupon(coupon: AdminCoupon): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>('/api/admin/coupons', {
      method: 'POST',
      headers: authHeader(),
      body: JSON.stringify(coupon),
    });
  }
  const demo = loadDemoState();
  const code = coupon.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code) throw new Error('Coupon code is required');
  const id = coupon.id?.trim() || `coupon-${Date.now().toString(36)}`;
  if (demo.coupons.some((c) => c.code === code && c.id !== id)) {
    throw new Error(`Coupon code ${code} already exists`);
  }
  const next: AdminCoupon = { ...coupon, id, code };
  const idx = demo.coupons.findIndex((c) => c.id === id);
  if (idx >= 0) demo.coupons[idx] = next;
  else demo.coupons.push(next);
  saveDemoState(demo);
  return demo;
}

export async function deleteAdminCoupon(id: string): Promise<AdminDataResponse> {
  if (activeMode === 'live') {
    return fetchJson<AdminDataResponse>(`/api/admin/coupons/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeader(),
    });
  }
  const demo = loadDemoState();
  demo.coupons = demo.coupons.filter((c) => c.id !== id);
  saveDemoState(demo);
  return demo;
}
