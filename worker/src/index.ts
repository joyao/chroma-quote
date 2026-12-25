import {
  buildPublicCatalog,
  calculateServerQuote,
  deriveStockStatus,
} from '../../shared/pricing';
import {
  extractMakerWorldMetadataFromHtml,
  parseMakerWorldUrl,
} from '../../shared/makerworld';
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
  AdminExtraFee,
  AdminFilament,
  AdminPrintedItem,
  AdminProviderControl,
  FinishType,
  MaterialType,
  PricingConfig,
  ProviderControlOption,
  QuoteRequest,
} from '../../shared/types';

import type { D1DatabaseLike } from './d1Types';

export interface Env {
  DB: D1DatabaseLike;
  ADMIN_PASSWORD?: string;
  TOKEN_SECRET?: string;
  ALLOWED_ORIGINS?: string;
}

interface FilamentRow {
  id: string;
  name: string;
  name_zh: string;
  brand: string;
  material: string;
  finish: string;
  color_hex: string;
  density_g_per_cm3: number;
  cost_per_kg_twd: number;
  total_grams: number;
  remaining_grams: number;
  low_stock_threshold_grams: number;
  active: number;
  ams_slot: number | null;
  tags_json: string;
  notes: string | null;
}

interface PricingRow {
  printer_name: string;
  build_volume_x: number;
  build_volume_y: number;
  build_volume_z: number;
  avg_wattage_w: number;
  electricity_rate_twd_per_kwh: number;
  machine_rate_twd_per_hour: number;
  setup_fee_twd: number;
  waste_factor_percent: number;
  failure_buffer_percent: number;
  profit_margin_percent: number;
  min_order_price_twd: number;
  volumetric_flow_mm3_per_sec: number;
  heatup_minutes: number;
  ams_purge_grams_per_swap: number;
  ams_flush_multiplier?: number;
  ams_swap_seconds: number;
  ams_prime_tower_grams: number;
  show_detailed_breakdown: number;
  currency: string;
}

interface ExtraFeeRow {
  id: string;
  name: string;
  name_zh: string;
  description: string;
  description_zh: string;
  trigger: string;
  mode: string;
  amount: number;
  enabled: number;
  public_label: string | null;
  public_label_zh: string | null;
}

interface ProviderControlRow {
  id: string;
  type: string;
  name: string;
  name_zh: string;
  description: string;
  description_zh: string;
  enabled: number;
  show_price_badge: number;
  default_option_id: string | null;
  options_json: string;
  toggle_mode: string;
  toggle_amount: number;
  toggle_time_multiplier: number;
  sort_order: number;
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const allowedList = (env.ALLOWED_ORIGINS || '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowOrigin =
    allowedList.includes('*') || !origin
      ? '*'
      : allowedList.includes(origin)
      ? origin
      : allowedList[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  request: Request,
  env: Env
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request, env),
    },
  });
}

function mapFilamentRow(row: FilamentRow): AdminFilament {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tags_json || '[]');
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }
  const active = Boolean(row.active);
  return {
    id: row.id,
    name: row.name,
    nameZh: row.name_zh,
    brand: row.brand,
    material: row.material as MaterialType,
    finish: row.finish as FinishType,
    colorHex: row.color_hex,
    densityGPerCm3: Number(row.density_g_per_cm3),
    costPerKgTwd: Number(row.cost_per_kg_twd),
    totalGrams: Number(row.total_grams),
    remainingGrams: Number(row.remaining_grams),
    lowStockThresholdGrams: Number(row.low_stock_threshold_grams),
    active,
    amsSlot: row.ams_slot,
    tags,
    notes: row.notes || '',
    stockStatus: deriveStockStatus({
      remainingGrams: Number(row.remaining_grams),
      lowStockThresholdGrams: Number(row.low_stock_threshold_grams),
      active,
    }),
  };
}

function mapPricingRow(row: PricingRow | null): PricingConfig {
  if (!row) return { ...DEFAULT_PRICING_CONFIG };
  return {
    printerName: row.printer_name,
    buildVolumeX: Number(row.build_volume_x),
    buildVolumeY: Number(row.build_volume_y),
    buildVolumeZ: Number(row.build_volume_z),
    avgWattageW: Number(row.avg_wattage_w),
    electricityRateTwdPerKwh: Number(row.electricity_rate_twd_per_kwh),
    machineRateTwdPerHour: Number(row.machine_rate_twd_per_hour),
    setupFeeTwd: Number(row.setup_fee_twd),
    wasteFactorPercent: Number(row.waste_factor_percent),
    failureBufferPercent: Number(row.failure_buffer_percent),
    profitMarginPercent: Number(row.profit_margin_percent),
    minOrderPriceTwd: Number(row.min_order_price_twd),
    volumetricFlowMm3PerSec: Number(row.volumetric_flow_mm3_per_sec),
    heatupMinutes: Number(row.heatup_minutes),
    amsPurgeGramsPerSwap: Number(row.ams_purge_grams_per_swap),
    amsFlushMultiplier:
      row.ams_flush_multiplier !== undefined && row.ams_flush_multiplier !== null
        ? Number(row.ams_flush_multiplier)
        : 1.0,
    amsSwapSeconds: Number(row.ams_swap_seconds),
    amsPrimeTowerGrams: Number(row.ams_prime_tower_grams),
    showDetailedBreakdown: Boolean(row.show_detailed_breakdown),
    currency: 'TWD',
  };
}

function mapExtraFeeRow(row: ExtraFeeRow): AdminExtraFee {
  return {
    id: row.id,
    name: row.name,
    nameZh: row.name_zh,
    description: row.description,
    descriptionZh: row.description_zh,
    trigger: row.trigger as AdminExtraFee['trigger'],
    mode: row.mode as AdminExtraFee['mode'],
    amount: Number(row.amount),
    enabled: Boolean(row.enabled),
    publicLabel: row.public_label || '',
    publicLabelZh: row.public_label_zh || '',
  };
}

function mapProviderControlRow(row: ProviderControlRow): AdminProviderControl {
  let options: ProviderControlOption[] = [];
  try {
    const parsed = JSON.parse(row.options_json || '[]');
    if (Array.isArray(parsed)) options = parsed as ProviderControlOption[];
  } catch {
    options = [];
  }
  return {
    id: row.id,
    type: row.type === 'toggle' ? 'toggle' : 'select',
    name: row.name,
    nameZh: row.name_zh,
    description: row.description || '',
    descriptionZh: row.description_zh || '',
    enabled: Boolean(row.enabled),
    showPriceBadge: Boolean(row.show_price_badge),
    defaultOptionId: row.default_option_id || options[0]?.id || '',
    options,
    toggleMode: row.toggle_mode === 'percent' ? 'percent' : 'fixed',
    toggleAmount: Number(row.toggle_amount || 0),
    toggleTimeMultiplier: Number(row.toggle_time_multiplier || 1),
    sortOrder: Number(row.sort_order || 10),
  };
}

interface PrintedItemRow {
  id: string;
  name: string;
  name_zh: string;
  description: string;
  description_zh: string;
  category: string;
  material: string;
  color_hexes_json: string;
  dimensions_text: string;
  price_twd: number;
  cost_twd: number;
  quantity: number;
  storage_location: string;
  image_url: string;
  active: number;
  notes: string;
}

function mapPrintedItemRow(row: PrintedItemRow): AdminPrintedItem {
  let colorHexes: string[] = [];
  try {
    const parsed = JSON.parse(row.color_hexes_json || '[]');
    if (Array.isArray(parsed)) colorHexes = parsed.map(String);
  } catch {
    colorHexes = [];
  }
  return {
    id: row.id,
    name: row.name,
    nameZh: row.name_zh,
    description: row.description || '',
    descriptionZh: row.description_zh || '',
    category: row.category || 'Desk',
    material: (row.material || 'PLA') as MaterialType,
    colorHexes,
    dimensionsText: row.dimensions_text || '',
    priceTwd: Number(row.price_twd || 0),
    costTwd: Number(row.cost_twd || 0),
    quantity: Number(row.quantity || 0),
    storageLocation: row.storage_location || '',
    imageUrl: row.image_url || '',
    active: Boolean(row.active),
    notes: row.notes || '',
  };
}

interface CouponRow {
  id: string;
  code: string;
  label: string;
  label_zh: string;
  mode: string;
  value: number;
  min_order_twd: number;
  max_discount_twd: number | null;
  expires_at: string | null;
  enabled: number;
  notes: string;
  waived_fee_ids_json?: string | null;
}

function mapCouponRow(row: CouponRow): AdminCoupon {
  return {
    id: row.id,
    code: String(row.code || '').toUpperCase(),
    label: row.label || row.code,
    labelZh: row.label_zh || row.label || row.code,
    mode: row.mode === 'fixed' ? 'fixed' : 'percent',
    value: Number(row.value || 0),
    minOrderTwd: Number(row.min_order_twd || 0),
    maxDiscountTwd:
      row.max_discount_twd === null || row.max_discount_twd === undefined
        ? null
        : Number(row.max_discount_twd),
    expiresAt: row.expires_at || null,
    enabled: Boolean(row.enabled),
    notes: row.notes || '',
    waivedFeeIds: parseStringArray(row.waived_fee_ids_json),
  };
}

function parseStringArray(json: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(json || '[]');
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function loadState(db: D1DatabaseLike) {
  const [filamentsRes, pricingRes, feesRes] = await Promise.all([
    db
      .prepare('SELECT * FROM filaments ORDER BY ams_slot IS NULL, ams_slot ASC, brand ASC, name ASC')
      .all<FilamentRow>(),
    db.prepare('SELECT * FROM pricing_config WHERE id = 1').first<PricingRow>(),
    db.prepare('SELECT * FROM extra_fees ORDER BY trigger ASC, name ASC').all<ExtraFeeRow>(),
  ]);

  let providerControls: AdminProviderControl[] = DEFAULT_PROVIDER_CONTROLS;
  try {
    const controlsRes = await db
      .prepare('SELECT * FROM provider_controls ORDER BY sort_order ASC, name ASC')
      .all<ProviderControlRow>();
    if (controlsRes.results && controlsRes.results.length > 0) {
      providerControls = controlsRes.results.map(mapProviderControlRow);
    }
  } catch {
    providerControls = DEFAULT_PROVIDER_CONTROLS;
  }

  let printedItems: AdminPrintedItem[] = DEFAULT_PRINTED_ITEMS;
  try {
    const printedRes = await db
      .prepare('SELECT * FROM printed_items ORDER BY quantity DESC, name ASC')
      .all<PrintedItemRow>();
    if (printedRes.results && printedRes.results.length > 0) {
      printedItems = printedRes.results.map(mapPrintedItemRow);
    }
  } catch {
    printedItems = DEFAULT_PRINTED_ITEMS;
  }

  // Coupons: use the table as-is (an empty table means "no coupons"); fall back only if the
  // migration has not been applied yet.
  let coupons: AdminCoupon[] = DEFAULT_COUPONS;
  try {
    const couponsRes = await db
      .prepare('SELECT * FROM coupons ORDER BY enabled DESC, code ASC')
      .all<CouponRow>();
    coupons = (couponsRes.results || []).map(mapCouponRow);
  } catch {
    coupons = DEFAULT_COUPONS;
  }

  const filaments =
    filamentsRes.results && filamentsRes.results.length > 0
      ? filamentsRes.results.map(mapFilamentRow)
      : DEFAULT_FILAMENTS;

  const pricing = mapPricingRow(pricingRes);

  const extraFees =
    feesRes.results && feesRes.results.length > 0
      ? feesRes.results.map(mapExtraFeeRow)
      : DEFAULT_EXTRA_FEES;

  return { filaments, pricing, extraFees, providerControls, printedItems, coupons };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSign(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function createSessionToken(secret: string): Promise<string> {
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const payload = btoa(JSON.stringify({ role: 'admin', exp }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const sig = await hmacSign(payload, secret);
  return `${payload}.${sig}`;
}

async function verifySessionToken(
  token: string,
  secret: string
): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = await hmacSign(payload, secret);
  if (!constantTimeEqual(sig, expectedSig)) return false;

  try {
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(padded)) as { exp?: number; role?: string };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

async function requireAdmin(request: Request, env: Env): Promise<boolean> {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  const secret = env.TOKEN_SECRET || env.ADMIN_PASSWORD || 'chroma-dev-admin';
  return verifySessionToken(token, secret);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/health' && request.method === 'GET') {
        return jsonResponse(
          {
            ok: true,
            service: 'chroma-quote-api',
            usingDefaultPassword: !env.ADMIN_PASSWORD,
          },
          200,
          request,
          env
        );
      }

      if (path === '/api/catalog' && request.method === 'GET') {
        const { filaments, pricing, extraFees, providerControls, printedItems } =
          await loadState(env.DB);
        return jsonResponse(
          buildPublicCatalog(
            filaments,
            pricing,
            extraFees,
            providerControls,
            printedItems
          ),
          200,
          request,
          env
        );
      }

      if (path === '/api/makerworld/inspect' && request.method === 'POST') {
        const body = (await request.json()) as { url?: string };
        const parsed = parseMakerWorldUrl(String(body?.url || ''));
        if (!parsed) {
          return jsonResponse(
            {
              error:
                'Invalid MakerWorld link. Expected a makerworld.com/models/<id> URL.',
            },
            400,
            request,
            env
          );
        }

        // Politely check public page metadata without bypassing any host protection
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 4500);
          const upstream = await fetch(parsed.canonicalUrl, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
              Accept: 'text/html,application/xhtml+xml',
              'User-Agent': 'ChromaQuote/1.0 (+https://github.com/joyao/chroma-quote)',
            },
          });
          clearTimeout(timeoutId);

          if (upstream.ok) {
            const html = await upstream.text();
            const metadata = extractMakerWorldMetadataFromHtml(html, parsed);
            return jsonResponse(metadata, 200, request, env);
          }

          return jsonResponse(
            {
              valid: true,
              canonicalUrl: parsed.canonicalUrl,
              modelId: parsed.modelId,
              profileId: parsed.profileId,
              title: parsed.slugTitle,
              fetchedMetadata: false,
              blockedByHost: true,
              profiles: [],
            },
            200,
            request,
            env
          );
        } catch {
          return jsonResponse(
            {
              valid: true,
              canonicalUrl: parsed.canonicalUrl,
              modelId: parsed.modelId,
              profileId: parsed.profileId,
              title: parsed.slugTitle,
              fetchedMetadata: false,
              blockedByHost: true,
              profiles: [],
            },
            200,
            request,
            env
          );
        }
      }

      if (path === '/api/quote' && request.method === 'POST') {
        const body = (await request.json()) as QuoteRequest;
        const hasDirectMetrics = Boolean(
          body?.directMetrics &&
            body.directMetrics.weightGrams > 0 &&
            body.directMetrics.printHours > 0
        );
        if (
          !body ||
          (!hasDirectMetrics &&
            (typeof body.volumeCm3 !== 'number' ||
              typeof body.surfaceAreaCm2 !== 'number' ||
              !body.dimensionsMm))
        ) {
          return jsonResponse({ error: 'Invalid quote geometry payload' }, 400, request, env);
        }

        const { filaments, pricing, extraFees, providerControls, coupons } = await loadState(env.DB);
        const quote = calculateServerQuote(
          body,
          filaments,
          pricing,
          extraFees,
          providerControls,
          coupons
        );
        return jsonResponse(quote, 200, request, env);
      }

      if (path === '/api/admin/login' && request.method === 'POST') {
        const body = (await request.json()) as { password?: string };
        const expected = env.ADMIN_PASSWORD || 'chroma-dev-admin';
        const provided = String(body?.password || '');
        if (!provided || !constantTimeEqual(provided, expected)) {
          return jsonResponse({ error: 'Invalid admin password' }, 401, request, env);
        }
        const secret = env.TOKEN_SECRET || expected;
        const token = await createSessionToken(secret);
        return jsonResponse({ token }, 200, request, env);
      }

      if (path.startsWith('/api/admin/')) {
        const authorized = await requireAdmin(request, env);
        if (!authorized) {
          return jsonResponse({ error: 'Unauthorized' }, 401, request, env);
        }

        if (path === '/api/admin/data' && request.method === 'GET') {
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path === '/api/admin/pricing' && request.method === 'PUT') {
          const p = (await request.json()) as PricingConfig;
          await env.DB.prepare(
            `INSERT INTO pricing_config (
              id, printer_name, build_volume_x, build_volume_y, build_volume_z,
              avg_wattage_w, electricity_rate_twd_per_kwh, machine_rate_twd_per_hour,
              setup_fee_twd, waste_factor_percent, failure_buffer_percent,
              profit_margin_percent, min_order_price_twd, volumetric_flow_mm3_per_sec,
              heatup_minutes, ams_purge_grams_per_swap, ams_flush_multiplier, ams_swap_seconds,
              ams_prime_tower_grams, show_detailed_breakdown, currency, updated_at
            ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TWD', datetime('now'))
            ON CONFLICT(id) DO UPDATE SET
              printer_name=excluded.printer_name,
              build_volume_x=excluded.build_volume_x,
              build_volume_y=excluded.build_volume_y,
              build_volume_z=excluded.build_volume_z,
              avg_wattage_w=excluded.avg_wattage_w,
              electricity_rate_twd_per_kwh=excluded.electricity_rate_twd_per_kwh,
              machine_rate_twd_per_hour=excluded.machine_rate_twd_per_hour,
              setup_fee_twd=excluded.setup_fee_twd,
              waste_factor_percent=excluded.waste_factor_percent,
              failure_buffer_percent=excluded.failure_buffer_percent,
              profit_margin_percent=excluded.profit_margin_percent,
              min_order_price_twd=excluded.min_order_price_twd,
              volumetric_flow_mm3_per_sec=excluded.volumetric_flow_mm3_per_sec,
              heatup_minutes=excluded.heatup_minutes,
              ams_purge_grams_per_swap=excluded.ams_purge_grams_per_swap,
              ams_flush_multiplier=excluded.ams_flush_multiplier,
              ams_swap_seconds=excluded.ams_swap_seconds,
              ams_prime_tower_grams=excluded.ams_prime_tower_grams,
              show_detailed_breakdown=excluded.show_detailed_breakdown,
              updated_at=datetime('now')`
          )
            .bind(
              p.printerName,
              p.buildVolumeX,
              p.buildVolumeY,
              p.buildVolumeZ,
              p.avgWattageW,
              p.electricityRateTwdPerKwh,
              p.machineRateTwdPerHour,
              p.setupFeeTwd,
              p.wasteFactorPercent,
              p.failureBufferPercent,
              p.profitMarginPercent,
              p.minOrderPriceTwd,
              p.volumetricFlowMm3PerSec,
              p.heatupMinutes,
              p.amsPurgeGramsPerSwap,
              Math.max(0.2, Math.min(2.5, Number(p.amsFlushMultiplier ?? 1.0) || 1.0)),
              p.amsSwapSeconds,
              p.amsPrimeTowerGrams,
              p.showDetailedBreakdown ? 1 : 0
            )
            .run();

          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path === '/api/admin/filaments' && request.method === 'POST') {
          const f = (await request.json()) as AdminFilament;
          const id =
            f.id?.trim() ||
            `${f.brand}-${f.material}-${f.name}`
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '') +
              '-' +
              Math.random().toString(36).slice(2, 6);

          await env.DB.prepare(
            `INSERT INTO filaments (
              id, name, name_zh, brand, material, finish, color_hex,
              density_g_per_cm3, cost_per_kg_twd, total_grams, remaining_grams,
              low_stock_threshold_grams, active, ams_slot, tags_json, notes, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(id) DO UPDATE SET
              name=excluded.name,
              name_zh=excluded.name_zh,
              brand=excluded.brand,
              material=excluded.material,
              finish=excluded.finish,
              color_hex=excluded.color_hex,
              density_g_per_cm3=excluded.density_g_per_cm3,
              cost_per_kg_twd=excluded.cost_per_kg_twd,
              total_grams=excluded.total_grams,
              remaining_grams=excluded.remaining_grams,
              low_stock_threshold_grams=excluded.low_stock_threshold_grams,
              active=excluded.active,
              ams_slot=excluded.ams_slot,
              tags_json=excluded.tags_json,
              notes=excluded.notes,
              updated_at=datetime('now')`
          )
            .bind(
              id,
              f.name,
              f.nameZh || f.name,
              f.brand,
              f.material,
              f.finish,
              f.colorHex,
              f.densityGPerCm3,
              f.costPerKgTwd,
              f.totalGrams,
              f.remainingGrams,
              f.lowStockThresholdGrams,
              f.active ? 1 : 0,
              f.amsSlot ?? null,
              JSON.stringify(f.tags || []),
              f.notes || ''
            )
            .run();

          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path.startsWith('/api/admin/filaments/') && request.method === 'DELETE') {
          const id = decodeURIComponent(path.replace('/api/admin/filaments/', ''));
          await env.DB.prepare('DELETE FROM filaments WHERE id = ?').bind(id).run();
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path === '/api/admin/extra-fees' && request.method === 'POST') {
          const fee = (await request.json()) as AdminExtraFee;
          const id =
            fee.id?.trim() ||
            `fee-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

          await env.DB.prepare(
            `INSERT INTO extra_fees (
              id, name, name_zh, description, description_zh,
              trigger, mode, amount, enabled, public_label, public_label_zh, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(id) DO UPDATE SET
              name=excluded.name,
              name_zh=excluded.name_zh,
              description=excluded.description,
              description_zh=excluded.description_zh,
              trigger=excluded.trigger,
              mode=excluded.mode,
              amount=excluded.amount,
              enabled=excluded.enabled,
              public_label=excluded.public_label,
              public_label_zh=excluded.public_label_zh,
              updated_at=datetime('now')`
          )
            .bind(
              id,
              fee.name,
              fee.nameZh || fee.name,
              fee.description || '',
              fee.descriptionZh || '',
              fee.trigger,
              fee.mode,
              fee.amount,
              fee.enabled ? 1 : 0,
              fee.publicLabel || '',
              fee.publicLabelZh || ''
            )
            .run();

          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path.startsWith('/api/admin/extra-fees/') && request.method === 'DELETE') {
          const id = decodeURIComponent(path.replace('/api/admin/extra-fees/', ''));
          await env.DB.prepare('DELETE FROM extra_fees WHERE id = ?').bind(id).run();
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path === '/api/admin/controls' && request.method === 'POST') {
          const ctrl = (await request.json()) as AdminProviderControl;
          const id =
            ctrl.id?.trim() ||
            `ctrl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

          const options = (ctrl.options || []).map((opt, idx) => ({
            id: opt.id?.trim() || `opt-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
            label: opt.label,
            labelZh: opt.labelZh || opt.label,
            mode: opt.mode === 'percent' ? 'percent' : 'fixed',
            amount: Number(opt.amount || 0),
            timeMultiplier: Number(opt.timeMultiplier || 1),
          }));

          const defaultOptionId =
            ctrl.type === 'select'
              ? ctrl.defaultOptionId && options.some((o) => o.id === ctrl.defaultOptionId)
                ? ctrl.defaultOptionId
                : options[0]?.id || ''
              : '';

          await env.DB.prepare(
            `INSERT INTO provider_controls (
              id, type, name, name_zh, description, description_zh,
              enabled, show_price_badge, default_option_id, options_json,
              toggle_mode, toggle_amount, toggle_time_multiplier, sort_order, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(id) DO UPDATE SET
              type=excluded.type,
              name=excluded.name,
              name_zh=excluded.name_zh,
              description=excluded.description,
              description_zh=excluded.description_zh,
              enabled=excluded.enabled,
              show_price_badge=excluded.show_price_badge,
              default_option_id=excluded.default_option_id,
              options_json=excluded.options_json,
              toggle_mode=excluded.toggle_mode,
              toggle_amount=excluded.toggle_amount,
              toggle_time_multiplier=excluded.toggle_time_multiplier,
              sort_order=excluded.sort_order,
              updated_at=datetime('now')`
          )
            .bind(
              id,
              ctrl.type === 'toggle' ? 'toggle' : 'select',
              ctrl.name,
              ctrl.nameZh || ctrl.name,
              ctrl.description || '',
              ctrl.descriptionZh || '',
              ctrl.enabled ? 1 : 0,
              ctrl.showPriceBadge ? 1 : 0,
              defaultOptionId,
              JSON.stringify(options),
              ctrl.toggleMode === 'percent' ? 'percent' : 'fixed',
              Number(ctrl.toggleAmount || 0),
              Number(ctrl.toggleTimeMultiplier || 1),
              Number(ctrl.sortOrder || 10)
            )
            .run();

          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path.startsWith('/api/admin/controls/') && request.method === 'DELETE') {
          const id = decodeURIComponent(path.replace('/api/admin/controls/', ''));
          await env.DB.prepare('DELETE FROM provider_controls WHERE id = ?').bind(id).run();
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path === '/api/admin/printed-items' && request.method === 'POST') {
          const item = (await request.json()) as AdminPrintedItem;
          const id =
            item.id?.trim() ||
            `stock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

          await env.DB.prepare(
            `INSERT INTO printed_items (
              id, name, name_zh, description, description_zh, category, material,
              color_hexes_json, dimensions_text, price_twd, cost_twd, quantity,
              storage_location, image_url, active, notes, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(id) DO UPDATE SET
              name=excluded.name,
              name_zh=excluded.name_zh,
              description=excluded.description,
              description_zh=excluded.description_zh,
              category=excluded.category,
              material=excluded.material,
              color_hexes_json=excluded.color_hexes_json,
              dimensions_text=excluded.dimensions_text,
              price_twd=excluded.price_twd,
              cost_twd=excluded.cost_twd,
              quantity=excluded.quantity,
              storage_location=excluded.storage_location,
              image_url=excluded.image_url,
              active=excluded.active,
              notes=excluded.notes,
              updated_at=datetime('now')`
          )
            .bind(
              id,
              item.name,
              item.nameZh || item.name,
              item.description || '',
              item.descriptionZh || '',
              item.category || 'Desk',
              item.material || 'PLA',
              JSON.stringify(item.colorHexes || ['#C75B39']),
              item.dimensionsText || '',
              Number(item.priceTwd || 0),
              Number(item.costTwd || 0),
              Math.max(0, Math.round(Number(item.quantity || 0))),
              item.storageLocation || '',
              item.imageUrl || '',
              item.active ? 1 : 0,
              item.notes || ''
            )
            .run();

          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path.startsWith('/api/admin/printed-items/') && request.method === 'DELETE') {
          const id = decodeURIComponent(path.replace('/api/admin/printed-items/', ''));
          await env.DB.prepare('DELETE FROM printed_items WHERE id = ?').bind(id).run();
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path === '/api/admin/coupons' && request.method === 'POST') {
          const c = (await request.json()) as AdminCoupon;
          const code = String(c.code || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '');
          if (!code) {
            return jsonResponse({ error: 'Coupon code is required' }, 400, request, env);
          }
          const id =
            c.id?.trim() ||
            `coupon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          const mode = c.mode === 'fixed' ? 'fixed' : 'percent';
          let value = Math.max(0, Number(c.value || 0));
          if (mode === 'percent') value = Math.min(100, value);
          const maxDiscount =
            c.maxDiscountTwd === null || c.maxDiscountTwd === undefined || Number(c.maxDiscountTwd) <= 0
              ? null
              : Number(c.maxDiscountTwd);
          const existing = await env.DB.prepare('SELECT id FROM coupons WHERE code = ? AND id != ?')
            .bind(code, id)
            .first<{ id: string }>();
          if (existing) {
            return jsonResponse({ error: `Coupon code ${code} already exists` }, 409, request, env);
          }
          await env.DB.prepare(
            `INSERT INTO coupons (
              id, code, label, label_zh, mode, value, min_order_twd, max_discount_twd,
              expires_at, enabled, notes, waived_fee_ids_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              code=excluded.code,
              label=excluded.label,
              label_zh=excluded.label_zh,
              mode=excluded.mode,
              value=excluded.value,
              min_order_twd=excluded.min_order_twd,
              max_discount_twd=excluded.max_discount_twd,
              expires_at=excluded.expires_at,
              enabled=excluded.enabled,
              notes=excluded.notes,
              waived_fee_ids_json=excluded.waived_fee_ids_json`
          )
            .bind(
              id,
              code,
              c.label || code,
              c.labelZh || c.label || code,
              mode,
              value,
              Math.max(0, Number(c.minOrderTwd || 0)),
              maxDiscount,
              c.expiresAt ? String(c.expiresAt).trim() || null : null,
              c.enabled ? 1 : 0,
              c.notes || '',
              JSON.stringify(
                Array.isArray(c.waivedFeeIds)
                  ? Array.from(new Set(c.waivedFeeIds.map(String).filter(Boolean))).slice(0, 50)
                  : []
              )
            )
            .run();
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }

        if (path.startsWith('/api/admin/coupons/') && request.method === 'DELETE') {
          const id = decodeURIComponent(path.replace('/api/admin/coupons/', ''));
          await env.DB.prepare('DELETE FROM coupons WHERE id = ?').bind(id).run();
          const state = await loadState(env.DB);
          return jsonResponse(state, 200, request, env);
        }
      }

      return jsonResponse({ error: 'Not found' }, 404, request, env);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      return jsonResponse({ error: message }, 500, request, env);
    }
  },
};
