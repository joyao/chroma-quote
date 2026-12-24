import {
  buildPublicCatalog,
  calculateServerQuote,
  deriveStockStatus,
} from '../../shared/pricing';
import {
  DEFAULT_EXTRA_FEES,
  DEFAULT_FILAMENTS,
  DEFAULT_PRICING_CONFIG,
} from '../../shared/defaultData';
import type {
  AdminDataResponse,
  AdminExtraFee,
  AdminFilament,
  PricingConfig,
  PublicCatalogResponse,
  QuoteRequest,
  QuoteResponse,
} from '../../shared/types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'chroma_quote_admin_token';
const DEMO_STORE_KEY = 'chroma_quote_demo_fallback_v1';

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
        return parsed;
      }
    }
  } catch {
    // fall through
  }
  return {
    filaments: DEFAULT_FILAMENTS.map((f) => ({ ...f })),
    pricing: { ...DEFAULT_PRICING_CONFIG },
    extraFees: DEFAULT_EXTRA_FEES.map((e) => ({ ...e })),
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
    // HTML response (e.g. GitHub Pages 404 when Worker URL is not configured yet)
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
    // Graceful demo fallback when deployed purely statically before connecting Worker URL
    activeMode = 'demo';
    const demo = loadDemoState();
    return {
      catalog: buildPublicCatalog(demo.filaments, demo.pricing, demo.extraFees),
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
  return calculateServerQuote(req, demo.filaments, demo.pricing, demo.extraFees);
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
