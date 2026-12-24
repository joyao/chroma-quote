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
  AdminDataResponse,
  AdminExtraFee,
  AdminFilament,
  ExtraFeeMode,
  ExtraFeeTrigger,
  FinishType,
  MaterialType,
  PricingConfig,
} from '../../shared/types';
import {
  adminLogin,
  deleteAdminExtraFee,
  deleteAdminFilament,
  fetchAdminData,
  getStoredAdminToken,
  saveAdminPricing,
  setStoredAdminToken,
  upsertAdminExtraFee,
  upsertAdminFilament,
} from '../lib/api';
import type { Locale } from '../i18n/translations';
import { formatTwd, TRANSLATIONS } from '../i18n/translations';

interface AdminViewProps {
  locale: Locale;
  onDataUpdated: () => Promise<void>;
}

type AdminTab = 'filaments' | 'pricing' | 'fees';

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
  const [editingFee, setEditingFee] = useState<AdminExtraFee | null>(null);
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
          id="admin-tab-pricing"
          className={`admin-tab ${activeTab === 'pricing' ? 'active' : ''}`}
          onClick={() => setActiveTab('pricing')}
        >
          {t.tabPricing}
        </button>
        <button
          type="button"
          id="admin-tab-fees"
          className={`admin-tab ${activeTab === 'fees' ? 'active' : ''}`}
          onClick={() => setActiveTab('fees')}
        >
          {t.tabExtraFees} ({adminData?.extraFees.length ?? 0})
        </button>
      </div>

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
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        material: e.target.value as MaterialType,
                      })
                    }
                  >
                    {(['PLA', 'PETG', 'ABS', 'TPU', 'ASA'] as MaterialType[]).map((m) => (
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
                    onChange={(e) =>
                      setEditingFilament({
                        ...editingFilament,
                        finish: e.target.value as FinishType,
                      })
                    }
                  >
                    {(['Matte', 'Glossy', 'Silk', 'Translucent', 'Sparkle'] as FinishType[]).map(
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
                      <td>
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
                      <td>
                        <span className="badge badge-neutral">
                          {f.material} · {f.finish}
                        </span>
                      </td>
                      <td className="mono">{formatTwd(f.costPerKgTwd)}</td>
                      <td>
                        <div className="mono" style={{ fontSize: 12 }}>
                          {f.remainingGrams}g / {f.totalGrams}g
                        </div>
                        <div className="spool-bar-track">
                          <div
                            className="spool-bar-fill"
                            style={{ width: `${pct}%`, background: barColor }}
                          />
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm mono"
                            style={{ padding: '3px 7px' }}
                            onClick={() =>
                              handleQuickAdjustGrams(f, f.remainingGrams - 50)
                            }
                          >
                            -50g
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '3px 7px' }}
                            title="Refill spool to 100%"
                            onClick={() => handleQuickAdjustGrams(f, f.totalGrams)}
                          >
                            <RefreshCw size={11} />
                          </button>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setEditingFilament({ ...f })}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => handleDeleteFilament(f.id)}
                        >
                          <Trash2 size={13} />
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
              <label className="field-label">AMS Purge per Swap (g)</label>
              <input
                className="input mono"
                type="number"
                step="0.1"
                value={pricingDraft.amsPurgeGramsPerSwap}
                onChange={(e) =>
                  setPricingDraft({
                    ...pricingDraft,
                    amsPurgeGramsPerSwap: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">AMS Prime Tower (g) & Swap (s)</label>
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
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {locale === 'zh-TW' ? fee.nameZh : fee.name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {locale === 'zh-TW' ? fee.descriptionZh : fee.description}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {triggerLabel(fee.trigger)}
                      </span>
                    </td>
                    <td className="mono">
                      {fee.mode === 'percent' ? `+${fee.amount}%` : formatTwd(fee.amount)}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`badge ${fee.enabled ? 'badge-ok' : 'badge-neutral'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        onClick={() => handleToggleFee(fee)}
                      >
                        {fee.enabled ? 'Enabled' : 'Paused'}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditingFee({ ...fee })}
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => handleDeleteFee(fee.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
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
