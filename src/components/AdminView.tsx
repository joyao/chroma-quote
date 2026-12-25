import React, { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AdminCoupon,
  AdminDataResponse,
  AdminExtraFee,
  AdminFilament,
  AdminPrintedItem,
  AdminProviderControl,
  ExtraFeeMode,
  ExtraFeeTrigger,
  FinishType,
  MaterialType,
  PricingConfig,
  ProviderControlOption,
  ProviderControlType,
} from '../../shared/types';
import {
  adminLogin,
  deleteAdminCoupon,
  deleteAdminExtraFee,
  deleteAdminFilament,
  deleteAdminPrintedItem,
  deleteAdminProviderControl,
  fetchAdminData,
  getStoredAdminToken,
  saveAdminPricing,
  setStoredAdminToken,
  upsertAdminCoupon,
  upsertAdminExtraFee,
  upsertAdminFilament,
  upsertAdminPrintedItem,
  upsertAdminProviderControl,
} from '../lib/api';
import type { Locale } from '../i18n/translations';
import { formatTwd, TRANSLATIONS } from '../i18n/translations';

interface AdminViewProps {
  locale: Locale;
  onDataUpdated: () => Promise<void>;
}

type AdminTab = 'filaments' | 'stock' | 'pricing' | 'controls' | 'fees' | 'coupons';

const EMPTY_FILAMENT: AdminFilament = {
  id: '',
  name: '',
  nameZh: '',
  brand: 'Bambu Lab',
  material: 'PLA',
  finish: 'Matte',
  colorHex: '#C75B39',
  densityGPerCm3: 1.24,
  costPerKgTwd: 700,
  totalGrams: 1000,
  remainingGrams: 1000,
  lowStockThresholdGrams: 180,
  stockStatus: 'in_stock',
  active: true,
  amsSlot: null,
  tags: [],
  notes: '',
};

const EMPTY_PRINTED_ITEM: AdminPrintedItem = {
  id: '',
  name: '',
  nameZh: '',
  category: 'Desk',
  material: 'PLA',
  colorHexes: ['#C75B39', '#232326'],
  dimensionsText: '100 × 80 × 60 mm',
  priceTwd: 280,
  costTwd: 70,
  quantity: 1,
  storageLocation: 'Shelf A-1',
  imageUrl: '',
  description: '',
  descriptionZh: '',
  active: true,
  notes: '',
};

const EMPTY_COUPON: AdminCoupon = {
  id: '',
  code: '',
  label: '',
  labelZh: '',
  mode: 'percent',
  value: 10,
  minOrderTwd: 0,
  maxDiscountTwd: null,
  expiresAt: null,
  enabled: true,
  notes: '',
  waivedFeeIds: [],
};

const EMPTY_FEE: AdminExtraFee = {
  id: '',
  name: '',
  nameZh: '',
  description: '',
  descriptionZh: '',
  trigger: 'always',
  mode: 'fixed',
  amount: 50,
  enabled: true,
};

const EMPTY_CONTROL: AdminProviderControl = {
  id: '',
  type: 'select',
  name: '',
  nameZh: '',
  description: '',
  descriptionZh: '',
  enabled: true,
  showPriceBadge: true,
  defaultOptionId: 'opt-1',
  options: [
    {
      id: 'opt-1',
      label: 'Standard',
      labelZh: '標準預設',
      mode: 'fixed',
      amount: 0,
      timeMultiplier: 1,
    },
    {
      id: 'opt-2',
      label: 'Upgraded Option',
      labelZh: '升級加價選項',
      mode: 'fixed',
      amount: 60,
      timeMultiplier: 1,
    },
  ],
  toggleMode: 'fixed',
  toggleAmount: 50,
  toggleTimeMultiplier: 1,
  sortOrder: 10,
};

export const AdminView: React.FC<AdminViewProps> = ({
  locale,
  onDataUpdated,
}) => {
  const t = TRANSLATIONS[locale];
  const [authenticated, setAuthenticated] = useState(Boolean(getStoredAdminToken()));
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [adminData, setAdminData] = useState<AdminDataResponse | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('filaments');
  const [toast, setToast] = useState<string | null>(null);

  const [editingFilament, setEditingFilament] = useState<AdminFilament | null>(null);
  const [editingPrinted, setEditingPrinted] = useState<AdminPrintedItem | null>(null);
  const [editingFee, setEditingFee] = useState<AdminExtraFee | null>(null);
  const [editingCoupon, setEditingCoupon] = useState<AdminCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [editingControl, setEditingControl] = useState<AdminProviderControl | null>(null);
  const [pricingDraft, setPricingDraft] = useState<PricingConfig | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadAdminState = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminData();
      setAdminData(data);
      setPricingDraft(data.pricing);
      setAuthenticated(true);
    } catch {
      setStoredAdminToken(null);
      setAuthenticated(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authenticated) {
      loadAdminState();
    }
  }, [authenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      await adminLogin(password);
      setPassword('');
      setAuthenticated(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setStoredAdminToken(null);
    setAuthenticated(false);
    setAdminData(null);
  };

  const handleSaveFilament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFilament || !editingFilament.name.trim()) return;
    setLoading(true);
    try {
      const next = await upsertAdminFilament(editingFilament);
      setAdminData(next);
      setEditingFilament(null);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAdjustGrams = async (f: AdminFilament, nextGrams: number) => {
    setLoading(true);
    try {
      const next = await upsertAdminFilament({
        ...f,
        remainingGrams: Math.max(0, Math.min(f.totalGrams, nextGrams)),
      });
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFilament = async (id: string) => {
    setLoading(true);
    try {
      const next = await deleteAdminFilament(id);
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleSavePrintedItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPrinted || !editingPrinted.name.trim()) return;
    setLoading(true);
    try {
      const next = await upsertAdminPrintedItem(editingPrinted);
      setAdminData(next);
      setEditingPrinted(null);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAdjustPrintedQty = async (
    item: AdminPrintedItem,
    delta: number
  ) => {
    setLoading(true);
    try {
      const next = await upsertAdminPrintedItem({
        ...item,
        quantity: Math.max(0, item.quantity + delta),
      });
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePrintedActive = async (item: AdminPrintedItem) => {
    setLoading(true);
    try {
      const next = await upsertAdminPrintedItem({
        ...item,
        active: !item.active,
      });
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePrintedItem = async (id: string) => {
    setLoading(true);
    try {
      const next = await deleteAdminPrintedItem(id);
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCoupon || !editingCoupon.code.trim()) return;
    setLoading(true);
    setCouponError(null);
    try {
      const next = await upsertAdminCoupon({
        ...editingCoupon,
        code: editingCoupon.code.trim().toUpperCase(),
      });
      setAdminData(next);
      setEditingCoupon(null);
      showToast(t.savedToast);
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCoupon = async (coupon: AdminCoupon) => {
    setLoading(true);
    try {
      const next = await upsertAdminCoupon({ ...coupon, enabled: !coupon.enabled });
      setAdminData(next);
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    setLoading(true);
    try {
      const next = await deleteAdminCoupon(id);
      setAdminData(next);
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pricingDraft) return;
    setLoading(true);
    try {
      const next = await saveAdminPricing(pricingDraft);
      setAdminData(next);
      setPricingDraft(next.pricing);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFee || !editingFee.name.trim()) return;
    setLoading(true);
    try {
      const next = await upsertAdminExtraFee(editingFee);
      setAdminData(next);
      setEditingFee(null);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleFee = async (fee: AdminExtraFee) => {
    setLoading(true);
    try {
      const next = await upsertAdminExtraFee({ ...fee, enabled: !fee.enabled });
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFee = async (id: string) => {
    setLoading(true);
    try {
      const next = await deleteAdminExtraFee(id);
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveControl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingControl || !editingControl.name.trim()) return;
    setLoading(true);
    try {
      const next = await upsertAdminProviderControl(editingControl);
      setAdminData(next);
      setEditingControl(null);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleControl = async (ctrl: AdminProviderControl) => {
    setLoading(true);
    try {
      const next = await upsertAdminProviderControl({
        ...ctrl,
        enabled: !ctrl.enabled,
      });
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteControl = async (id: string) => {
    setLoading(true);
    try {
      const next = await deleteAdminProviderControl(id);
      setAdminData(next);
      await onDataUpdated();
      showToast(t.savedToast);
    } finally {
      setLoading(false);
    }
  };

  const updateEditingControlOption = (
    idx: number,
    patch: Partial<ProviderControlOption>
  ) => {
    if (!editingControl) return;
    const options = editingControl.options.map((opt, i) =>
      i === idx ? { ...opt, ...patch } : opt
    );
    setEditingControl({ ...editingControl, options });
  };

  const addEditingControlOption = () => {
    if (!editingControl) return;
    const newOpt: ProviderControlOption = {
      id: `opt-${Date.now().toString(36)}`,
      label: 'New Option',
      labelZh: '新選項',
      mode: 'fixed',
      amount: 50,
      timeMultiplier: 1,
    };
    setEditingControl({
      ...editingControl,
      options: [...editingControl.options, newOpt],
    });
  };

  const removeEditingControlOption = (idx: number) => {
    if (!editingControl || editingControl.options.length <= 1) return;
    const remaining = editingControl.options.filter((_, i) => i !== idx);
    setEditingControl({
      ...editingControl,
      options: remaining,
      defaultOptionId: remaining.some((o) => o.id === editingControl.defaultOptionId)
        ? editingControl.defaultOptionId
        : remaining[0]?.id,
    });
  };

  const triggerLabel = (trigger: ExtraFeeTrigger) => {
    switch (trigger) {
      case 'always':
        return t.triggerAlways;
      case 'supports':
        return t.triggerSupports;
      case 'multicolor':
        return t.triggerMulticolor;
      case 'large_print':
        return t.triggerLarge;
      case 'selectable':
        return t.triggerSelectable;
    }
  };

  if (!authenticated) {
    return (
      <section>
        <div className="surface-card admin-login-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div className="upload-icon-wrap" style={{ margin: 0, width: 38, height: 38 }}>
              <Lock size={18} />
            </div>
            <div>
              <h1 className="page-title" style={{ fontSize: 19 }}>
                {t.adminTitle}
              </h1>
            </div>
          </div>
          <p className="page-subtitle" style={{ marginBottom: 18 }}>
            {t.adminSubtitle}
          </p>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field">
              <label className="field-label" htmlFor="input-admin-password">
                {t.adminPasscodeLabel}
              </label>
              <input
                id="input-admin-password"
                type="password"
                className="input"
                placeholder={t.adminPasscodePlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {authError && (
              <div className="stock-banner insufficient" style={{ marginTop: 0 }}>
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              id="btn-admin-login"
              className="btn btn-dark"
              disabled={loading}
            >
              <ShieldCheck size={15} />
              <span>{t.adminLoginBtn}</span>
            </button>
          </form>

          <p
            style={{
              marginTop: 14,
              marginBottom: 0,
              fontSize: 11.5,
              color: 'var(--ink-muted)',
            }}
          >
            {t.adminDevHint}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.adminTitle}</h1>
          <p className="page-subtitle">{t.adminSubtitle}</p>
        </div>
        <button
          type="button"
          id="btn-admin-logout"
          className="btn btn-secondary btn-sm"
          onClick={handleLogout}
        >
          <LogOut size={14} />
          <span>{t.adminLogoutBtn}</span>
        </button>
      </div>

      <div className="admin-tabs">
        <button
          type="button"
          id="admin-tab-filaments"
          className={`admin-tab ${activeTab === 'filaments' ? 'active' : ''}`}
          onClick={() => setActiveTab('filaments')}
        >
          {t.tabFilaments} ({adminData?.filaments.length ?? 0})
        </button>
        <button
          type="button"
          id="admin-tab-stock"
          className={`admin-tab ${activeTab === 'stock' ? 'active' : ''}`}
          onClick={() => setActiveTab('stock')}
        >
          {t.tabPrintedStock} ({adminData?.printedItems?.length ?? 0})
        </button>
        <button
          type="button"
          id="admin-tab-pricing"
          className={`admin-tab ${activeTab === 'pricing' ? 'active' : ''}`}
          onClick={() => setActiveTab('pricing')}
        >
          {t.tabPricing}
        </button>
        <button
          type="button"
          id="admin-tab-controls"
          className={`admin-tab ${activeTab === 'controls' ? 'active' : ''}`}
          onClick={() => setActiveTab('controls')}
        >
          {t.tabControls} ({adminData?.providerControls?.length ?? 0})
        </button>
        <button
          type="button"
          id="admin-tab-fees"
          className={`admin-tab ${activeTab === 'fees' ? 'active' : ''}`}
          onClick={() => setActiveTab('fees')}
        >
          {t.tabExtraFees} ({adminData?.extraFees.length ?? 0})
        </button>
        <button
          type="button"
          id="admin-tab-coupons"
          className={`admin-tab ${activeTab === 'coupons' ? 'active' : ''}`}
          onClick={() => setActiveTab('coupons')}
        >
          {t.tabCoupons} ({adminData?.coupons?.length ?? 0})
        </button>
      </div>

      {/* TAB: Coupons / Promo Codes (private; validated server-side in /api/quote) */}
      {activeTab === 'coupons' && adminData && (
        <div className="surface-card card-section">
          <div className="section-heading">
            <span>{t.tabCoupons}</span>
            <button
              type="button"
              id="btn-add-coupon"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setCouponError(null);
                setEditingCoupon({ ...EMPTY_COUPON });
              }}
            >
              <Plus size={14} />
              <span>{t.addCouponBtn}</span>
            </button>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
            {t.couponAdminHint}
          </p>

          {editingCoupon && (
            <form className="editor-panel" id="coupon-editor" onSubmit={handleSaveCoupon}>
              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">{t.couponCodeField}</label>
                  <input
                    id="input-admin-coupon-code"
                    className="input mono"
                    required
                    maxLength={32}
                    placeholder="SPRING20"
                    value={editingCoupon.code}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">Label (EN)</label>
                  <input
                    className="input"
                    value={editingCoupon.label}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, label: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field-label">顯示名稱 (繁體中文)</label>
                  <input
                    className="input"
                    value={editingCoupon.labelZh}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, labelZh: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field-label">{t.couponModeField}</label>
                  <select
                    className="select"
                    value={editingCoupon.mode}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        mode: e.target.value === 'fixed' ? 'fixed' : 'percent',
                      })
                    }
                  >
                    <option value="percent">{t.couponModePercent}</option>
                    <option value="fixed">{t.couponModeFixed}</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">
                    {editingCoupon.mode === 'percent' ? t.couponValuePercent : t.couponValueFixed}
                    <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}> {t.couponValueZeroHint}</span>
                  </label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    max={editingCoupon.mode === 'percent' ? 100 : undefined}
                    step="1"
                    value={editingCoupon.value}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, value: Number(e.target.value) })}
                  />
                </div>
                <div className="field">
                  <label className="field-label">{t.couponMinOrderField}</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    value={editingCoupon.minOrderTwd}
                    onChange={(e) =>
                      setEditingCoupon({ ...editingCoupon, minOrderTwd: Number(e.target.value) })
                    }
                  />
                </div>
                {editingCoupon.mode === 'percent' && (
                  <div className="field">
                    <label className="field-label">{t.couponMaxDiscountField}</label>
                    <input
                      className="input mono"
                      type="number"
                      min={0}
                      placeholder="—"
                      value={editingCoupon.maxDiscountTwd ?? ''}
                      onChange={(e) =>
                        setEditingCoupon({
                          ...editingCoupon,
                          maxDiscountTwd: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    />
                  </div>
                )}
                <div className="field">
                  <label className="field-label">{t.couponExpiresField}</label>
                  <input
                    className="input mono"
                    type="date"
                    value={(editingCoupon.expiresAt || '').slice(0, 10)}
                    onChange={(e) =>
                      setEditingCoupon({ ...editingCoupon, expiresAt: e.target.value || null })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">Notes</label>
                  <input
                    className="input"
                    value={editingCoupon.notes}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="field" id="coupon-waiver-list" style={{ marginBottom: 12 }}>
                <label className="field-label">{t.couponWaiveField}</label>
                <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--ink-muted)', lineHeight: 1.45 }}>
                  {t.couponWaiveHint}
                </p>
                <div className="coupon-waiver-grid">
                  {[
                    ...[
                      { id: 'core:machine', label: t.machineCost },
                      { id: 'core:setup', label: t.setupFee },
                      { id: 'core:failure_buffer', label: t.failureBuffer },
                      { id: 'core:profit_margin', label: t.profitMargin },
                    ].map((c) => ({ ...c, meta: t.couponWaiveCoreGroup })),
                    ...adminData.extraFees.map((f) => ({
                      id: f.id,
                      label: locale === 'zh-TW' ? f.nameZh : f.name,
                      meta: `${f.mode === 'percent' ? `${f.amount}%` : formatTwd(f.amount)} · ${t.tabExtraFees}`,
                    })),
                    ...(adminData.providerControls || []).map((c) => ({
                      id: c.id,
                      label: locale === 'zh-TW' ? c.nameZh : c.name,
                      meta:
                        c.type === 'toggle'
                          ? `${c.toggleMode === 'percent' ? `${c.toggleAmount}%` : formatTwd(c.toggleAmount || 0)} · ${t.tabControls}`
                          : `${t.couponWaiveAllOptions} · ${t.tabControls}`,
                    })),
                  ].map((item) => {
                    const checked = (editingCoupon.waivedFeeIds || []).includes(item.id);
                    return (
                      <label key={item.id} className={`coupon-waiver-item ${checked ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const current = new Set(editingCoupon.waivedFeeIds || []);
                            if (e.target.checked) current.add(item.id);
                            else current.delete(item.id);
                            setEditingCoupon({ ...editingCoupon, waivedFeeIds: Array.from(current) });
                          }}
                        />
                        <span>
                          <span style={{ fontWeight: 500 }}>{item.label}</span>
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--ink-muted)' }}>
                            {item.meta}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {couponError && (
                <div className="stock-banner insufficient" style={{ marginBottom: 10 }}>
                  <span>{couponError}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={editingCoupon.enabled}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, enabled: e.target.checked })}
                  />
                  <span>Enabled</span>
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingCoupon(null)}
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    id="btn-save-coupon"
                    className="btn btn-dark btn-sm"
                    disabled={loading}
                  >
                    <Save size={14} />
                    <span>{t.saveChanges}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table" id="admin-coupon-table">
              <thead>
                <tr>
                  <th>{t.couponCodeField}</th>
                  <th>{t.couponDiscountCol}</th>
                  <th>{t.couponMinOrderField}</th>
                  <th>{t.couponExpiresField}</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(adminData.coupons || []).length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
                      {t.couponEmpty}
                    </td>
                  </tr>
                )}
                {(adminData.coupons || []).map((c) => (
                  <tr key={c.id}>
                    <td data-label={t.couponCodeField} className="cell-primary">
                      <div className="coupon-admin-code">{c.code}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {locale === 'zh-TW' ? c.labelZh : c.label}
                      </div>
                    </td>
                    <td data-label={t.couponDiscountCol}>
                      {(c.value > 0 || !(c.waivedFeeIds || []).length) && (
                        <div className="mono">
                          {c.mode === 'percent'
                            ? `${c.value}%${c.maxDiscountTwd ? ` (≤ ${formatTwd(c.maxDiscountTwd)})` : ''}`
                            : `-${formatTwd(c.value)}`}
                        </div>
                      )}
                      {(c.waivedFeeIds || []).length > 0 && (
                        <div style={{ fontSize: 11.5, color: 'var(--ok)', marginTop: 2 }}>
                          {t.couponWaivesPrefix}
                          {(c.waivedFeeIds || [])
                            .map((id) => {
                              const fee = adminData.extraFees.find((f) => f.id === id);
                              if (fee) return locale === 'zh-TW' ? fee.nameZh : fee.name;
                              const ctrl = (adminData.providerControls || []).find((x) => x.id === id);
                              if (ctrl) return locale === 'zh-TW' ? ctrl.nameZh : ctrl.name;
                              const coreLabels: Record<string, string> = {
                                'core:machine': t.machineCost,
                                'core:setup': t.setupFee,
                                'core:failure_buffer': t.failureBuffer,
                                'core:profit_margin': t.profitMargin,
                              };
                              return coreLabels[id] || id;
                            })
                            .join('、')}
                        </div>
                      )}
                    </td>
                    <td data-label={t.couponMinOrderField} className="mono">
                      {c.minOrderTwd > 0 ? formatTwd(c.minOrderTwd) : '—'}
                    </td>
                    <td data-label={t.couponExpiresField} className="mono">
                      {c.expiresAt ? c.expiresAt.slice(0, 10) : t.couponNoExpiry}
                    </td>
                    <td data-label="Status">
                      <button
                        type="button"
                        className={`badge ${c.enabled ? 'badge-ok' : 'badge-neutral'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        onClick={() => handleToggleCoupon(c)}
                        title="Toggle"
                      >
                        {c.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                    <td data-label="Actions" className="cell-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setCouponError(null);
                          setEditingCoupon({ ...c });
                        }}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => handleDeleteCoupon(c.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 1: Filaments & Spools */}
      {activeTab === 'filaments' && adminData && (
        <div className="surface-card card-section">
          <div className="section-heading">
            <span>{t.tabFilaments}</span>
            <button
              type="button"
              id="btn-add-filament"
              className="btn btn-primary btn-sm"
              onClick={() => setEditingFilament({ ...EMPTY_FILAMENT })}
            >
              <Plus size={14} />
              <span>{t.addFilamentBtn}</span>
            </button>
          </div>

          {editingFilament && (
            <form className="editor-panel" onSubmit={handleSaveFilament}>
              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Name (EN)</label>
                  <input
                    className="input"
                    required
                    value={editingFilament.name}
                    onChange={(e) =>
                      setEditingFilament({ ...editingFilament, name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">名稱 (繁體中文)</label>
                  <input
                    className="input"
                    required
                    value={editingFilament.nameZh}
                    onChange={(e) =>
                      setEditingFilament({ ...editingFilament, nameZh: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">Brand</label>
                  <input
                    className="input"
                    required
                    value={editingFilament.brand}
                    onChange={(e) =>
                      setEditingFilament({ ...editingFilament, brand: e.target.value })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Material</label>
                  <select
                    className="select"
                    value={editingFilament.material}
                    onChange={(e) => {
                      const nextMat = e.target.value as MaterialType;
                      const isGlowMat = nextMat === 'PLA Glow';
                      const isNoAmsMat = isGlowMat || nextMat === 'TPU';
                      setEditingFilament({
                        ...editingFilament,
                        material: nextMat,
                        ...(isGlowMat ? { finish: 'Glow', densityGPerCm3: 1.29 } : {}),
                        ...(isNoAmsMat ? { amsSlot: null } : {}),
                      });
                    }}
                  >
                    {(['PLA', 'PLA Glow', 'PETG', 'ABS', 'TPU', 'ASA'] as MaterialType[]).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label">Finish</label>
                  <select
                    className="select"
                    value={editingFilament.finish}
                    onChange={(e) => {
                      const nextFin = e.target.value as FinishType;
                      setEditingFilament({
                        ...editingFilament,
                        finish: nextFin,
                        ...(nextFin === 'Glow' ? { amsSlot: null } : {}),
                      });
                    }}
                  >
                    {(['Matte', 'Glossy', 'Silk', 'Translucent', 'Sparkle', 'Glow'] as FinishType[]).map(
                      (fin) => (
                        <option key={fin} value={fin}>
                          {fin}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label">Color Hex</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="color"
                      style={{
                        width: 42,
                        height: 36,
                        padding: 2,
                        border: '1px solid var(--border-strong)',
                        borderRadius: 6,
                        background: '#fff',
                      }}
                      value={editingFilament.colorHex}
                      onChange={(e) =>
                        setEditingFilament({
                          ...editingFilament,
                          colorHex: e.target.value,
                        })
                      }
                    />
                    <input
                      className="input mono"
                      value={editingFilament.colorHex}
                      onChange={(e) =>
                        setEditingFilament({
                          ...editingFilament,
                          colorHex: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="field">
                  <label className="field-label">{t.costPerKg}</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    value={editingFilament.costPerKgTwd}
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        costPerKgTwd: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">{t.remainingGrams}</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    value={editingFilament.remainingGrams}
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        remainingGrams: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Total Spool (g)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={100}
                    value={editingFilament.totalGrams}
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        totalGrams: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Density (g/cm³)</label>
                  <input
                    className="input mono"
                    type="number"
                    step="0.01"
                    min={0.8}
                    max={2.5}
                    value={editingFilament.densityGPerCm3}
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        densityGPerCm3: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">AMS Slot (1-4 or empty)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    max={16}
                    value={editingFilament.amsSlot ?? ''}
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        amsSlot: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Low Stock Alert (g)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    value={editingFilament.lowStockThresholdGrams}
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        lowStockThresholdGrams: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={editingFilament.active}
                    onChange={(e) =>
                      setEditingFilament({ ...editingFilament, active: e.target.checked })
                    }
                  />
                  <span>Active in public catalog</span>
                </label>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingFilament(null)}
                  >
                    {t.cancelBtn}
                  </button>
                  <button type="submit" className="btn btn-dark btn-sm" disabled={loading}>
                    <Save size={14} />
                    <span>{t.saveChanges}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Color</th>
                  <th>Material</th>
                  <th>{t.costPerKg}</th>
                  <th>Spool Remaining</th>
                  <th>Quick Stock</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {adminData.filaments.map((f) => {
                  const pct = Math.max(
                    0,
                    Math.min(100, (f.remainingGrams / Math.max(1, f.totalGrams)) * 100)
                  );
                  const barColor =
                    f.remainingGrams <= 0
                      ? 'var(--danger)'
                      : f.remainingGrams <= f.lowStockThresholdGrams
                      ? 'var(--warn)'
                      : 'var(--ok)';

                  return (
                    <tr key={f.id}>
                      <td data-label="Color" className="cell-primary">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span
                            className={`swatch-chip finish-${f.finish}`}
                            style={{
                              backgroundColor: f.colorHex,
                              width: 28,
                              height: 28,
                            }}
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {f.brand} {locale === 'zh-TW' ? f.nameZh : f.name}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              {locale === 'zh-TW' ? f.name : f.nameZh}
                              {f.amsSlot ? ` · AMS #${f.amsSlot}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Material">
                        <span className="badge badge-neutral">
                          {f.material} · {f.finish}
                        </span>
                      </td>
                      <td data-label={t.costPerKg} className="mono">
                        {formatTwd(f.costPerKgTwd)}
                      </td>
                      <td data-label="Spool">
                        <div>
                          <div className="mono" style={{ fontSize: 12 }}>
                            {f.remainingGrams}g / {f.totalGrams}g
                          </div>
                          <div className="spool-bar-track">
                            <div
                              className="spool-bar-fill"
                              style={{ width: `${pct}%`, background: barColor }}
                            />
                          </div>
                        </div>
                      </td>
                      <td data-label="Quick Stock">
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm mono"
                            style={{ padding: '4px 8px' }}
                            onClick={() =>
                              handleQuickAdjustGrams(f, f.remainingGrams - 50)
                            }
                          >
                            -50g
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '4px 8px' }}
                            title="Refill spool to 100%"
                            onClick={() => handleQuickAdjustGrams(f, f.totalGrams)}
                          >
                            <RefreshCw size={12} />
                          </button>
                        </div>
                      </td>
                      <td data-label="Actions" className="cell-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setEditingFilament({ ...f })}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => handleDeleteFilament(f.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Printer & Pricing Rules */}
      {activeTab === 'pricing' && pricingDraft && (
        <form className="surface-card card-section" onSubmit={handleSavePricing}>
          <div className="section-heading">
            <span>{t.tabPricing}</span>
            <button
              type="submit"
              id="btn-save-pricing"
              className="btn btn-primary btn-sm"
              disabled={loading}
            >
              <Save size={14} />
              <span>{t.saveChanges}</span>
            </button>
          </div>

          <div className="form-grid-3">
            <div className="field">
              <label className="field-label">Printer Name</label>
              <input
                className="input"
                value={pricingDraft.printerName}
                onChange={(e) =>
                  setPricingDraft({ ...pricingDraft, printerName: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">Build X / Y / Z (mm)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  value={pricingDraft.buildVolumeX}
                  onChange={(e) =>
                    setPricingDraft({ ...pricingDraft, buildVolumeX: Number(e.target.value) })
                  }
                />
                <input
                  className="input mono"
                  type="number"
                  value={pricingDraft.buildVolumeY}
                  onChange={(e) =>
                    setPricingDraft({ ...pricingDraft, buildVolumeY: Number(e.target.value) })
                  }
                />
                <input
                  className="input mono"
                  type="number"
                  value={pricingDraft.buildVolumeZ}
                  onChange={(e) =>
                    setPricingDraft({ ...pricingDraft, buildVolumeZ: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="field">
              <label className="field-label">Avg Power (Watts)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.avgWattageW}
                onChange={(e) =>
                  setPricingDraft({ ...pricingDraft, avgWattageW: Number(e.target.value) })
                }
              />
            </div>

            <div className="field">
              <label className="field-label">Electricity Rate (NT$/kWh)</label>
              <input
                className="input mono"
                type="number"
                step="0.1"
                value={pricingDraft.electricityRateTwdPerKwh}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    electricityRateTwdPerKwh: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">Machine Rate (NT$/hr)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.machineRateTwdPerHour}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    machineRateTwdPerHour: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">Setup / Handling Fee (NT$)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.setupFeeTwd}
                onChange={(e) =>
                  setPricingDraft({ ...pricingDraft, setupFeeTwd: Number(e.target.value) })
                }
              />
            </div>

            <div className="field">
              <label className="field-label">Material Waste Factor (%)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.wasteFactorPercent}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    wasteFactorPercent: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">Failure-Rate Buffer (%)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.failureBufferPercent}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    failureBufferPercent: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">Profit Margin (%)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.profitMarginPercent}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    profitMarginPercent: Number(e.target.value),
                  })
                }
              />
            </div>

            <div className="field">
              <label className="field-label">Minimum Order Price (NT$)</label>
              <input
                className="input mono"
                type="number"
                value={pricingDraft.minOrderPriceTwd}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    minOrderPriceTwd: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">
                {locale === 'zh-TW' ? '單次沖洗基準 (g) & 沖洗係數' : 'AMS Purge (g) & Flush Multiplier'}
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  step="0.05"
                  min={0}
                  max={5}
                  title="Base purge grams per swap (0.45 g default)"
                  value={pricingDraft.amsPurgeGramsPerSwap}
                  onChange={(e) =>
                    setPricingDraft({
                      ...pricingDraft,
                      amsPurgeGramsPerSwap: Number(e.target.value),
                    })
                  }
                />
                <input
                  id="input-ams-flush-multiplier"
                  className="input mono"
                  type="number"
                  step="0.05"
                  min={0.2}
                  max={2.5}
                  title="Bambu Studio Flushing Volumes Multiplier (1.0 stock, 0.6–0.8 tuned / flush-to-infill)"
                  value={pricingDraft.amsFlushMultiplier ?? 1.0}
                  onChange={(e) =>
                    setPricingDraft({
                      ...pricingDraft,
                      amsFlushMultiplier: Number(e.target.value),
                    })
                  }
                />
              </div>
              <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                {locale === 'zh-TW'
                  ? '沖洗係數預設 1.0；開「沖洗到填充」或減廢調校常見 0.6–0.8'
                  : 'Multiplier defaults to 1.0 (0.6–0.8 for flush-to-infill / tuned setups)'}
              </span>
            </div>
            <div className="field">
              <label className="field-label">
                {locale === 'zh-TW' ? '擦拭塔基準 (g) & 單次換色 (秒)' : 'AMS Prime Tower (g) & Swap (s)'}
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  value={pricingDraft.amsPrimeTowerGrams}
                  onChange={(e) =>
                    setPricingDraft({
                      ...pricingDraft,
                      amsPrimeTowerGrams: Number(e.target.value),
                    })
                  }
                />
                <input
                  className="input mono"
                  type="number"
                  value={pricingDraft.amsSwapSeconds}
                  onChange={(e) =>
                    setPricingDraft({
                      ...pricingDraft,
                      amsSwapSeconds: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={pricingDraft.showDetailedBreakdown}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    showDetailedBreakdown: e.target.checked,
                  })
                }
              />
              <span>{t.showDetailedLabel}</span>
            </label>
          </div>
        </form>
      )}

      {/* TAB 3: Extra Fees (Private DB Rules & Add-ons) */}
      {activeTab === 'fees' && adminData && (
        <div className="surface-card card-section">
          <div className="section-heading">
            <span>{t.tabExtraFees}</span>
            <button
              type="button"
              id="btn-add-extra-fee"
              className="btn btn-primary btn-sm"
              onClick={() => setEditingFee({ ...EMPTY_FEE })}
            >
              <Plus size={14} />
              <span>{t.addFeeBtn}</span>
            </button>
          </div>

          {editingFee && (
            <form className="editor-panel" onSubmit={handleSaveFee}>
              <div className="form-grid-2" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Rule Name (EN)</label>
                  <input
                    className="input"
                    required
                    value={editingFee.name}
                    onChange={(e) => setEditingFee({ ...editingFee, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field-label">費用名稱 (繁體中文)</label>
                  <input
                    className="input"
                    required
                    value={editingFee.nameZh}
                    onChange={(e) => setEditingFee({ ...editingFee, nameZh: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field-label">Description (EN)</label>
                  <input
                    className="input"
                    value={editingFee.description}
                    onChange={(e) =>
                      setEditingFee({ ...editingFee, description: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">說明 (繁體中文)</label>
                  <input
                    className="input"
                    value={editingFee.descriptionZh}
                    onChange={(e) =>
                      setEditingFee({ ...editingFee, descriptionZh: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Trigger Condition</label>
                  <select
                    className="select"
                    value={editingFee.trigger}
                    onChange={(e) =>
                      setEditingFee({
                        ...editingFee,
                        trigger: e.target.value as ExtraFeeTrigger,
                      })
                    }
                  >
                    <option value="always">{t.triggerAlways}</option>
                    <option value="supports">{t.triggerSupports}</option>
                    <option value="multicolor">{t.triggerMulticolor}</option>
                    <option value="large_print">{t.triggerLarge}</option>
                    <option value="selectable">{t.triggerSelectable}</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">Calculation Mode</label>
                  <select
                    className="select"
                    value={editingFee.mode}
                    onChange={(e) =>
                      setEditingFee({
                        ...editingFee,
                        mode: e.target.value as ExtraFeeMode,
                      })
                    }
                  >
                    <option value="fixed">{t.feeFixed}</option>
                    <option value="percent">{t.feePercent}</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">
                    {editingFee.mode === 'percent' ? 'Percent (%)' : 'Amount (NT$)'}
                  </label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    step="1"
                    value={editingFee.amount}
                    onChange={(e) =>
                      setEditingFee({ ...editingFee, amount: Number(e.target.value) })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={editingFee.enabled}
                    onChange={(e) =>
                      setEditingFee({ ...editingFee, enabled: e.target.checked })
                    }
                  />
                  <span>Enabled</span>
                </label>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingFee(null)}
                  >
                    {t.cancelBtn}
                  </button>
                  <button type="submit" className="btn btn-dark btn-sm" disabled={loading}>
                    <Save size={14} />
                    <span>{t.saveChanges}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Trigger</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {adminData.extraFees.map((fee) => (
                  <tr key={fee.id}>
                    <td data-label="Rule" className="cell-primary">
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {locale === 'zh-TW' ? fee.nameZh : fee.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          {locale === 'zh-TW' ? fee.descriptionZh : fee.description}
                        </div>
                      </div>
                    </td>
                    <td data-label="Trigger">
                      <span className="badge badge-neutral">
                        {triggerLabel(fee.trigger)}
                      </span>
                    </td>
                    <td data-label="Amount" className="mono">
                      {fee.mode === 'percent' ? `+${fee.amount}%` : formatTwd(fee.amount)}
                    </td>
                    <td data-label="Status">
                      <button
                        type="button"
                        className={`badge ${fee.enabled ? 'badge-ok' : 'badge-neutral'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        onClick={() => handleToggleFee(fee)}
                      >
                        {fee.enabled ? 'Enabled' : 'Paused'}
                      </button>
                    </td>
                    <td data-label="Actions" className="cell-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditingFee({ ...fee })}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => handleDeleteFee(fee.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: Provider-Controlled Print Parameters & Paid Add-ons */}
      {activeTab === 'controls' && adminData && (
        <div className="surface-card card-section">
          <div className="section-heading">
            <span>{t.tabControls}</span>
            <button
              type="button"
              id="btn-add-control"
              className="btn btn-primary btn-sm"
              onClick={() =>
                setEditingControl({
                  ...EMPTY_CONTROL,
                  options: EMPTY_CONTROL.options.map((o) => ({ ...o })),
                })
              }
            >
              <Plus size={14} />
              <span>{t.addControlBtn}</span>
            </button>
          </div>

          {editingControl && (
            <form className="editor-panel" onSubmit={handleSaveControl}>
              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Control Type</label>
                  <select
                    className="select"
                    value={editingControl.type}
                    onChange={(e) =>
                      setEditingControl({
                        ...editingControl,
                        type: e.target.value as ProviderControlType,
                      })
                    }
                  >
                    <option value="select">Select Parameter Group (Dropdown)</option>
                    <option value="toggle">Paid Add-on Toggle (Checkbox)</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">Title (EN)</label>
                  <input
                    className="input"
                    required
                    value={editingControl.name}
                    onChange={(e) =>
                      setEditingControl({ ...editingControl, name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">顯示名稱 (繁體中文)</label>
                  <input
                    className="input"
                    required
                    value={editingControl.nameZh}
                    onChange={(e) =>
                      setEditingControl({ ...editingControl, nameZh: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Description (EN)</label>
                  <input
                    className="input"
                    value={editingControl.description}
                    onChange={(e) =>
                      setEditingControl({
                        ...editingControl,
                        description: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">說明 (繁體中文)</label>
                  <input
                    className="input"
                    value={editingControl.descriptionZh}
                    onChange={(e) =>
                      setEditingControl({
                        ...editingControl,
                        descriptionZh: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">Sort Order</label>
                  <input
                    className="input mono"
                    type="number"
                    value={editingControl.sortOrder}
                    onChange={(e) =>
                      setEditingControl({
                        ...editingControl,
                        sortOrder: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              {editingControl.type === 'toggle' ? (
                <div className="form-grid-3" style={{ marginBottom: 12 }}>
                  <div className="field">
                    <label className="field-label">Extra Charge Mode</label>
                    <select
                      className="select"
                      value={editingControl.toggleMode || 'fixed'}
                      onChange={(e) =>
                        setEditingControl({
                          ...editingControl,
                          toggleMode: e.target.value as ExtraFeeMode,
                        })
                      }
                    >
                      <option value="fixed">{t.feeFixed}</option>
                      <option value="percent">{t.feePercent}</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="field-label">Extra Money (NT$ or %)</label>
                    <input
                      className="input mono"
                      type="number"
                      min={0}
                      value={editingControl.toggleAmount ?? 0}
                      onChange={(e) =>
                        setEditingControl({
                          ...editingControl,
                          toggleAmount: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">Print Time Multiplier (e.g. 1.15)</label>
                    <input
                      className="input mono"
                      type="number"
                      step="0.05"
                      min={0.5}
                      max={4}
                      value={editingControl.toggleTimeMultiplier ?? 1}
                      onChange={(e) =>
                        setEditingControl({
                          ...editingControl,
                          toggleTimeMultiplier: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    marginBottom: 14,
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="section-heading" style={{ marginBottom: 10 }}>
                    <span style={{ fontSize: 13 }}>Selectable Options & Extra Money</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={addEditingControlOption}
                    >
                      <Plus size={13} />
                      <span>Add Option</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {editingControl.options.map((opt, idx) => (
                      <div
                        key={opt.id}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="form-grid-3" style={{ marginBottom: 8 }}>
                          <div className="field">
                            <label className="field-label">Option (EN)</label>
                            <input
                              className="input"
                              required
                              value={opt.label}
                              onChange={(e) =>
                                updateEditingControlOption(idx, {
                                  label: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div className="field">
                            <label className="field-label">選項名稱 (中文)</label>
                            <input
                              className="input"
                              required
                              value={opt.labelZh}
                              onChange={(e) =>
                                updateEditingControlOption(idx, {
                                  labelZh: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div className="field">
                            <label className="field-label">Extra Mode & Amount</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                              <select
                                className="select"
                                value={opt.mode}
                                onChange={(e) =>
                                  updateEditingControlOption(idx, {
                                    mode: e.target.value as ExtraFeeMode,
                                  })
                                }
                              >
                                <option value="fixed">NT$</option>
                                <option value="percent">%</option>
                              </select>
                              <input
                                className="input mono"
                                type="number"
                                min={0}
                                value={opt.amount}
                                onChange={(e) =>
                                  updateEditingControlOption(idx, {
                                    amount: Number(e.target.value),
                                  })
                                }
                              />
                            </div>
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                              <input
                                type="radio"
                                name="default-opt"
                                checked={editingControl.defaultOptionId === opt.id}
                                onChange={() =>
                                  setEditingControl({
                                    ...editingControl,
                                    defaultOptionId: opt.id,
                                  })
                                }
                              />
                              <span>Default</span>
                            </label>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                              <span>Time ×</span>
                              <input
                                className="input mono"
                                style={{ width: 72, minHeight: 30, padding: '3px 6px', fontSize: 12 }}
                                type="number"
                                step="0.05"
                                min={0.5}
                                max={4}
                                value={opt.timeMultiplier ?? 1}
                                onChange={(e) =>
                                  updateEditingControlOption(idx, {
                                    timeMultiplier: Number(e.target.value),
                                  })
                                }
                              />
                            </label>
                          </div>

                          {editingControl.options.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => removeEditingControlOption(idx)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={editingControl.enabled}
                      onChange={(e) =>
                        setEditingControl({
                          ...editingControl,
                          enabled: e.target.checked,
                        })
                      }
                    />
                    <span>Enabled</span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={editingControl.showPriceBadge}
                      onChange={(e) =>
                        setEditingControl({
                          ...editingControl,
                          showPriceBadge: e.target.checked,
                        })
                      }
                    />
                    <span>Show +NT$ price on choice</span>
                  </label>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingControl(null)}
                  >
                    {t.cancelBtn}
                  </button>
                  <button type="submit" className="btn btn-dark btn-sm" disabled={loading}>
                    <Save size={14} />
                    <span>{t.saveChanges}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Control</th>
                  <th>Type</th>
                  <th>Options / Surcharge</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(adminData.providerControls || []).map((ctrl) => (
                  <tr key={ctrl.id}>
                    <td data-label="Control" className="cell-primary">
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {locale === 'zh-TW' ? ctrl.nameZh : ctrl.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          {locale === 'zh-TW' ? ctrl.descriptionZh : ctrl.description}
                        </div>
                      </div>
                    </td>
                    <td data-label="Type">
                      <span className="badge badge-neutral">
                        {ctrl.type === 'select' ? 'Parameter Select' : 'Toggle Add-on'}
                      </span>
                    </td>
                    <td data-label="Pricing">
                      {ctrl.type === 'toggle' ? (
                        <span className="mono">
                          {ctrl.toggleMode === 'percent'
                            ? `+${ctrl.toggleAmount || 0}%`
                            : `+${formatTwd(ctrl.toggleAmount || 0)}`}
                        </span>
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            gap: 4,
                            flexWrap: 'wrap',
                            justifyContent: 'flex-end',
                          }}
                        >
                          {ctrl.options.map((opt) => (
                            <span key={opt.id} className="badge badge-neutral mono">
                              {locale === 'zh-TW' ? opt.labelZh : opt.label}
                              {opt.amount > 0
                                ? opt.mode === 'percent'
                                  ? ` +${opt.amount}%`
                                  : ` +${opt.amount}`
                                : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td data-label="Status">
                      <button
                        type="button"
                        className={`badge ${ctrl.enabled ? 'badge-ok' : 'badge-neutral'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        onClick={() => handleToggleControl(ctrl)}
                      >
                        {ctrl.enabled ? 'Enabled' : 'Paused'}
                      </button>
                    </td>
                    <td data-label="Actions" className="cell-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setEditingControl({
                            ...ctrl,
                            options: ctrl.options.map((o) => ({ ...o })),
                          })
                        }
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => handleDeleteControl(ctrl.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: Printed Storage & Ready-to-Ship Inventory */}
      {activeTab === 'stock' && adminData && (
        <div className="surface-card card-section">
          <div className="section-heading">
            <span>{t.tabPrintedStock}</span>
            <button
              type="button"
              id="btn-add-printed-item"
              className="btn btn-primary btn-sm"
              onClick={() => setEditingPrinted({ ...EMPTY_PRINTED_ITEM, colorHexes: ['#C75B39', '#232326'] })}
            >
              <Plus size={14} />
              <span>{t.addPrintedBtn}</span>
            </button>
          </div>

          {editingPrinted && (
            <form className="editor-panel" onSubmit={handleSavePrintedItem}>
              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Name (EN)</label>
                  <input
                    className="input"
                    required
                    value={editingPrinted.name}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">品名 (繁體中文)</label>
                  <input
                    className="input"
                    required
                    value={editingPrinted.nameZh}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, nameZh: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">Category</label>
                  <input
                    className="input"
                    required
                    placeholder="Desk, Home, Tech..."
                    value={editingPrinted.category}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, category: e.target.value })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Material</label>
                  <select
                    className="select"
                    value={editingPrinted.material}
                    onChange={(e) =>
                      setEditingPrinted({
                        ...editingPrinted,
                        material: e.target.value as MaterialType,
                      })
                    }
                  >
                    {(['PLA', 'PLA Glow', 'PETG', 'ABS', 'TPU', 'ASA'] as MaterialType[]).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label">Dimensions</label>
                  <input
                    className="input mono"
                    placeholder="110 × 90 × 125 mm"
                    value={editingPrinted.dimensionsText}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, dimensionsText: e.target.value })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Colors (comma hexes)</label>
                  <input
                    className="input mono"
                    placeholder="#C75B39, #232326"
                    value={editingPrinted.colorHexes.join(', ')}
                    onChange={(e) =>
                      setEditingPrinted({
                        ...editingPrinted,
                        colorHexes: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Selling Price (NT$)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    required
                    value={editingPrinted.priceTwd}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, priceTwd: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Internal Cost (NT$, Private)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    value={editingPrinted.costTwd}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, costTwd: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Stock Qty (pcs)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    value={editingPrinted.quantity}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, quantity: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">Storage Bin / Shelf (Private)</label>
                  <input
                    className="input mono"
                    placeholder="Shelf A-2"
                    value={editingPrinted.storageLocation}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, storageLocation: e.target.value })
                    }
                  />
                </div>

                <div className="field">
                  <label className="field-label">
                    <span>{locale === 'zh-TW' ? '成品圖片（上傳或貼網址）' : 'Product Photo (Upload or URL)'}</span>
                  </label>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      className="input"
                      type="text"
                      placeholder="./images/stock/... or https://..."
                      value={(editingPrinted.imageUrl || '').startsWith('data:') ? '(Uploaded photo)' : editingPrinted.imageUrl || ''}
                      onChange={(e) =>
                        setEditingPrinted({ ...editingPrinted, imageUrl: e.target.value })
                      }
                    />
                    <label
                      className="btn btn-secondary btn-sm"
                      style={{ cursor: 'pointer', flexShrink: 0, margin: 0 }}
                    >
                      <span>{locale === 'zh-TW' ? '上傳照片' : 'Upload'}</span>
                      <input
                        id="input-printed-photo-upload"
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const img = new Image();
                            img.onload = () => {
                              const maxW = 720;
                              const ratio = Math.min(1, maxW / img.width);
                              const canvas = document.createElement('canvas');
                              canvas.width = Math.max(1, Math.round(img.width * ratio));
                              canvas.height = Math.max(1, Math.round(img.height * ratio));
                              const ctx = canvas.getContext('2d');
                              if (ctx) {
                                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                                const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                                setEditingPrinted((prev) =>
                                  prev ? { ...prev, imageUrl: dataUrl } : prev
                                );
                              }
                            };
                            if (typeof reader.result === 'string') {
                              img.src = reader.result;
                            }
                          };
                          reader.readAsDataURL(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  {editingPrinted.imageUrl && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <img
                        src={editingPrinted.imageUrl}
                        alt="Preview"
                        style={{
                          width: 68,
                          height: 51,
                          objectFit: 'cover',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle)',
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setEditingPrinted({ ...editingPrinted, imageUrl: '' })
                        }
                      >
                        {locale === 'zh-TW' ? '移除圖片' : 'Remove'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="field">
                  <label className="field-label">Private Notes</label>
                  <input
                    className="input"
                    placeholder="Batch / print profile note"
                    value={editingPrinted.notes}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, notes: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label className="field-label">Description (EN)</label>
                  <input
                    className="input"
                    value={editingPrinted.description}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, description: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">公開說明 (繁體中文)</label>
                  <input
                    className="input"
                    value={editingPrinted.descriptionZh}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, descriptionZh: e.target.value })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={editingPrinted.active}
                    onChange={(e) =>
                      setEditingPrinted({ ...editingPrinted, active: e.target.checked })
                    }
                  />
                  <span>Visible on public Printed Stock page</span>
                </label>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingPrinted(null)}
                  >
                    {t.cancelBtn}
                  </button>
                  <button type="submit" className="btn btn-dark btn-sm" disabled={loading}>
                    <Save size={14} />
                    <span>{t.saveChanges}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Printed Item</th>
                  <th>Price / Cost (Private)</th>
                  <th>Storage Bin</th>
                  <th>Stock Qty</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(adminData.printedItems || []).map((item) => {
                  const profit = item.priceTwd - item.costTwd;
                  return (
                    <tr key={item.id}>
                      <td data-label="Item" className="cell-primary">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={locale === 'zh-TW' ? item.nameZh : item.name}
                              style={{
                                width: 48,
                                height: 36,
                                objectFit: 'cover',
                                borderRadius: 6,
                                border: '1px solid var(--border-subtle)',
                                flexShrink: 0,
                              }}
                            />
                          ) : (
                            <div style={{ display: 'flex', gap: 2 }}>
                              {(item.colorHexes.length > 0 ? item.colorHexes : ['#C75B39']).slice(0, 3).map((hex, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    width: 14,
                                    height: 28,
                                    borderRadius: 4,
                                    backgroundColor: hex,
                                    border: '1px solid rgba(24,24,27,0.18)',
                                  }}
                                />
                              ))}
                            </div>
                          )}
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {locale === 'zh-TW' ? item.nameZh : item.name}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              {item.category} · {item.material}
                              {item.dimensionsText ? ` · ${item.dimensionsText}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Price / Cost">
                        <div className="mono" style={{ fontWeight: 700 }}>
                          {formatTwd(item.priceTwd)}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          Cost {formatTwd(item.costTwd)} · Net +{formatTwd(profit)}
                        </div>
                      </td>
                      <td data-label="Storage">
                        <span className="badge badge-neutral mono">
                          {item.storageLocation || '—'}
                        </span>
                      </td>
                      <td data-label="Stock Qty">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '3px 8px', minHeight: 28 }}
                            disabled={loading || item.quantity <= 0}
                            onClick={() => handleQuickAdjustPrintedQty(item, -1)}
                          >
                            -1
                          </button>
                          <span
                            className={`badge mono ${
                              item.quantity <= 0
                                ? 'badge-danger'
                                : item.quantity <= 1
                                ? 'badge-warn'
                                : 'badge-ok'
                            }`}
                          >
                            {item.quantity} {t.stockPcsUnit}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '3px 8px', minHeight: 28 }}
                            disabled={loading}
                            onClick={() => handleQuickAdjustPrintedQty(item, 1)}
                          >
                            +1
                          </button>
                        </div>
                      </td>
                      <td data-label="Status">
                        <button
                          type="button"
                          className={`badge ${item.active ? 'badge-ok' : 'badge-neutral'}`}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => handleTogglePrintedActive(item)}
                        >
                          {item.active ? 'Public' : 'Hidden'}
                        </button>
                      </td>
                      <td data-label="Actions" className="cell-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setEditingPrinted({
                              ...item,
                              colorHexes: [...item.colorHexes],
                            })
                          }
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => handleDeletePrintedItem(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast-banner" role="status">
          <Check size={15} />
          <span>{toast}</span>
        </div>
      )}
    </section>
  );
};
