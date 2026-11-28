import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  KeyRound,
  LogOut,
  MessageSquare,
  MonitorSmartphone,
  ShieldCheck,
} from 'lucide-react';
import type { StoreSettings } from '../../shared/types';
import { Button, Input, Modal } from '../../components/UI';
import { AdminSeoAuditPanel } from '../../components/AdminSeoAuditPanel';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

/* ==================== SINGLE ADMIN SECURITY, LOCK & AUDIT LOG ==================== */
export const AdminStaffAndAudit: React.FC = () => {
  const { pushToast } = useStore();
  const { data, adminUsername, sessionId, activeInstance, adminFetch, logoutAdmin } = useAdmin();
  const [filterActor, setFilterActor] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPass, setUpdatingPass] = useState(false);

  if (!data) return null;

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      pushToast('error', 'Enter your current and new admin password.');
      return;
    }
    if (newPassword.length < 8) {
      pushToast('error', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      pushToast('error', 'New password and confirmation do not match.');
      return;
    }
    setUpdatingPass(true);
    try {
      const res = await adminFetch('/api/v1/admin/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok) {
        pushToast('error', d.message || 'Could not update admin password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast('success', d.message || 'Admin password updated securely.');
    } finally {
      setUpdatingPass(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold">Single Admin Security &amp; Audit Log</h1>
        <p className="text-xs text-[#4B2E1A]/75">
          Only one verified Admin account exists globally, locked to a single active browser instance at a time in Supabase PostgreSQL.
        </p>
      </div>

      {/* Single Admin Account & Active Instance Lock Card */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-white p-5 border border-[#4B2E1A]/15 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1F4D36]" /> Single Admin Account
              </h2>
              <p className="text-xs text-[#4B2E1A]/75 mt-0.5">
                Multi-staff role switching is disabled. Customer accounts never receive admin permissions.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-mono text-[11px] font-bold shrink-0">
              1 ADMIN ONLY
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/12">
              <div className="text-[10px] uppercase font-bold text-[#4B2E1A]/65">Admin ID</div>
              <div className="font-mono font-bold text-sm text-[#1F4D36] mt-0.5">{adminUsername}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/12">
              <div className="text-[10px] uppercase font-bold text-[#4B2E1A]/65">Active Instance Lock</div>
              <div className="font-mono font-bold text-sm text-[#1F4D36] mt-0.5">{sessionId || 'Verified'}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/12 sm:col-span-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MonitorSmartphone className="w-4 h-4 text-[#1F4D36] shrink-0" />
                <div className="truncate">
                  <div className="font-bold text-[#1D1B16] truncate">
                    {activeInstance?.deviceLabel || 'Current Verified Browser'}
                  </div>
                  <div className="text-[11px] text-[#4B2E1A]/70">
                    {activeInstance?.startedAt
                      ? `Signed in ${new Date(activeInstance.startedAt).toLocaleString('en-IN')}`
                      : 'Active single-instance lock enforced across all devices'}
                  </div>
                </div>
              </div>
              <Button variant="danger" size="sm" onClick={() => void logoutAdmin()}>
                <LogOut className="w-3.5 h-3.5" /> Release Lock
              </Button>
            </div>
          </div>
        </div>

        {/* Change Admin Password */}
        <form onSubmit={handlePasswordChange} className="rounded-xl bg-white p-5 border border-[#4B2E1A]/15 space-y-3 text-xs">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1F4D36]" /> Update Admin Password
          </h2>
          <p className="text-[11px] text-[#4B2E1A]/75">
            Stored as a salted scrypt hash inside Supabase PostgreSQL (<code>public.admin_auth</code>).
          </p>
          <Input
            label="Current Password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              label="New Password (8+ chars)"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <Input
              label="Confirm New Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={updatingPass}>
            <Check className="w-4 h-4" /> {updatingPass ? 'Updating...' : 'Save New Password'}
          </Button>
        </form>
      </div>

      {/* Audit Log */}
      <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Audit Log ({data.auditLogs.length})</h2>
          <input
            type="search"
            value={filterActor}
            onChange={(e) => setFilterActor(e.target.value)}
            placeholder="Filter by action, entity or admin..."
            className="min-h-[36px] px-3 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/20 text-xs w-64"
          />
        </div>
        <div className="space-y-1.5 max-h-80 overflow-y-auto">
          {(() => {
            const filteredLogs = data.auditLogs.filter(
              (l) => !filterActor || `${l.staffName} ${l.action} ${l.entity} ${l.entityId}`.toLowerCase().includes(filterActor.toLowerCase())
            );
            if (filteredLogs.length === 0) {
              return <p className="text-xs text-[#4B2E1A]/75 text-center py-6">No audit events recorded yet.</p>;
            }
            return filteredLogs.map((log) => (
              <div key={log.id} className="p-2.5 rounded-lg bg-[#FFF6DE]/40 border border-[#4B2E1A]/10 text-xs flex flex-wrap justify-between gap-2">
                <span>
                  <strong>{log.staffName} ({log.role})</strong> · {log.action} on <span className="font-mono font-semibold">{log.entity} {log.entityId}</span>
                </span>
                <span className="font-mono text-[#4B2E1A]/75">
                  {log.before} → <strong>{log.after}</strong> · {new Date(log.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ));
          })()}
        </div>
      </div>
    </div>
  );
};

/* ==================== SETTINGS, WHATSAPP TEMPLATES & BACKUP ==================== */
export const AdminSettingsAndBackup: React.FC = () => {
  const { pushToast, refreshStore } = useStore();
  const { data, adminFetch, refreshAdmin } = useAdmin();
  const [settings, setSettings] = useState<StoreSettings | undefined>(data?.settings);
  const [maintMode, setMaintMode] = useState(Boolean(data?.siteConfig.maintenanceMode));
  const [confirmMaintWord, setConfirmMaintWord] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [syncingSupabase, setSyncingSupabase] = useState(false);

  useEffect(() => {
    if (data?.settings) {
      setSettings(JSON.parse(JSON.stringify(data.settings)));
    }
    if (data?.siteConfig) {
      setMaintMode(Boolean(data.siteConfig.maintenanceMode));
    }
  }, [data?.settings, data?.siteConfig]);

  if (!data || !settings) return null;

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/v1/admin/settings', { method: 'PUT', body: JSON.stringify(settings) });
    if (res.ok) {
      await refreshAdmin();
      await refreshStore();
      pushToast('success', 'Store settings & templates saved!');
    }
  };

  const toggleMaintenanceConfirmed = async () => {
    if (confirmMaintWord.trim().toUpperCase() !== 'CONFIRM') {
      pushToast('error', 'Type CONFIRM to proceed.');
      return;
    }
    const nextVal = !maintMode;
    const res = await adminFetch('/api/v1/admin/promotions/config', {
      method: 'PUT',
      body: JSON.stringify({
        nextConfig: { ...data.siteConfig, maintenanceMode: nextVal },
        summary: nextVal ? 'Enabled Maintenance Mode' : 'Disabled Maintenance Mode',
        tool: 'Settings',
      }),
    });
    if (res.ok) {
      setMaintMode(nextVal);
      setConfirmOpen(false);
      setConfirmMaintWord('');
      await refreshAdmin();
      await refreshStore();
      pushToast('success', nextVal ? 'Maintenance mode ON' : 'Storefront is LIVE!');
    }
  };

  const createBackup = async () => {
    const res = await adminFetch('/api/v1/admin/backups/create', { method: 'POST' });
    const d = await res.json();
    if (res.ok) {
      await refreshAdmin();
      pushToast('success', `Database snapshot saved: ${d.filename}`);
    }
  };

  const syncSupabase = async () => {
    setSyncingSupabase(true);
    try {
      const res = await adminFetch('/api/v1/admin/database/sync-supabase', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) {
        pushToast('error', d.message || 'Supabase sync failed');
        return;
      }
      await refreshAdmin();
      pushToast('success', `Synced all 22 tables to Supabase (${d.supabase?.projectRef || 'PostgreSQL'})`);
    } catch {
      pushToast('error', 'Could not reach Supabase sync endpoint');
    } finally {
      setSyncingSupabase(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold">Store Settings &amp; Notification Templates</h1>
        <p className="text-xs text-[#4B2E1A]/75">Configure Madurai business details, margin floors, loyalty rewards, and bilingual WhatsApp templates.</p>
      </div>

      {/* Store Info, Profit Rules & WhatsApp Templates */}
      <form onSubmit={saveSettings} className="rounded-xl bg-white p-5 border border-[#4B2E1A]/15 space-y-5 text-xs">
        <h2 className="font-display text-base font-bold">Business Profile, Guardrails &amp; Loyalty</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <Input label="Business Name" value={settings.businessName} onChange={(e) => setSettings({ ...settings, businessName: e.target.value })} />
          <Input label="Support Phone" value={settings.supportPhone} onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })} />
          <Input label="WhatsApp Number" value={settings.supportWhatsapp} onChange={(e) => setSettings({ ...settings, supportWhatsapp: e.target.value })} />
          <Input label="FSSAI Number" value={settings.fssaiNumber} onChange={(e) => setSettings({ ...settings, fssaiNumber: e.target.value })} />
          <Input label="GSTIN" value={settings.gstin} onChange={(e) => setSettings({ ...settings, gstin: e.target.value })} />
          <Input label="Daily Sales Goal ₹" type="number" value={Math.round((settings.dailySalesGoalPaise || 4500000) / 100)} onChange={(e) => setSettings({ ...settings, dailySalesGoalPaise: Math.round(Number(e.target.value) * 100) })} />
          <Input label="Min Profit Margin % (Safety Floor)" type="number" value={settings.minProfitMarginPercent} onChange={(e) => setSettings({ ...settings, minProfitMarginPercent: Number(e.target.value) })} />
          <Input label="Stock Reservation Hold (Mins)" type="number" min={5} value={settings.stockReservationMinutes} onChange={(e) => setSettings({ ...settings, stockReservationMinutes: Number(e.target.value) })} />
          <Input label="Aura Drops Earned / ₹10" type="number" min={0} value={settings.pointsPer10Rupees} onChange={(e) => setSettings({ ...settings, pointsPer10Rupees: Number(e.target.value) })} />
          <Input label="Point Value (Paise)" type="number" min={10} value={settings.pointValuePaise} onChange={(e) => setSettings({ ...settings, pointValuePaise: Number(e.target.value) })} />
        </div>
        <Input label="Store Address (Google Maps Geocoded)" value={settings.address} onChange={(e) => setSettings({ ...settings, address: e.target.value })} />
        <label className="flex items-center gap-2 font-bold cursor-pointer">
          <input type="checkbox" checked={settings.roundOffTotal} onChange={(e) => setSettings({ ...settings, roundOffTotal: e.target.checked })} className="w-4 h-4 accent-[#1F4D36]" />
          Round invoice final total to nearest ₹1 Rupee
        </label>

        {settings.templates?.length > 0 && (
          <div className="pt-4 border-t border-[#4B2E1A]/12 space-y-3">
            <h3 className="font-display text-base font-bold flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-[#1F4D36]" /> Bilingual WhatsApp &amp; Notification Templates ({settings.templates.length})
            </h3>
            <div className="space-y-2.5">
              {settings.templates.map((tpl, idx) => (
                <div key={tpl.key} className="p-3 rounded-lg bg-[#FFF6DE]/40 border border-[#4B2E1A]/12 space-y-2">
                  <div className="font-bold text-[#1F4D36]">{tpl.label} <span className="font-mono text-[10px] text-[#4B2E1A]/60">({tpl.key})</span></div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <Input
                      label={`${tpl.label} (English)`}
                      value={tpl.en}
                      onChange={(e) => {
                        const next = [...settings.templates];
                        next[idx] = { ...tpl, en: e.target.value };
                        setSettings({ ...settings, templates: next });
                      }}
                    />
                    <Input
                      label={`${tpl.label} (Tamil)`}
                      value={tpl.ta}
                      onChange={(e) => {
                        const next = [...settings.templates];
                        next[idx] = { ...tpl, ta: e.target.value };
                        setSettings({ ...settings, templates: next });
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <Button type="submit"><Check className="w-4 h-4" /> Save Settings &amp; Templates</Button>
      </form>

      <div className="rounded-xl bg-white p-5 border border-[#4B2E1A]/15 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold flex items-center gap-2"><Database className="w-4 h-4 text-[#1F4D36]" /> Supabase Cloud Database &amp; Backups</h2>
          <p className="text-xs text-[#4B2E1A]/75">All store records sync automatically to Supabase PostgreSQL; trigger a full sync or save a local snapshot anytime.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="forest" onClick={syncSupabase} disabled={syncingSupabase}>
            {syncingSupabase ? 'Syncing…' : 'Sync to Supabase Now'}
          </Button>
          <Button variant="secondary" onClick={createBackup}>Create Backup Snapshot</Button>
        </div>
      </div>

      <AdminSeoAuditPanel />

      <div className="rounded-xl bg-white p-5 border-2 border-[#DC2626]/30 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#DC2626]">Maintenance Mode ({maintMode ? 'ACTIVE' : 'OFF'})</h2>
          <p className="text-xs text-[#4B2E1A]/80">Temporarily switches customer storefront to &ldquo;Cleaning our wooden chekkus&rdquo; screen.</p>
        </div>
        <Button variant="danger" onClick={() => setConfirmOpen(true)}>
          {maintMode ? 'Turn OFF Maintenance Mode' : 'Turn ON Maintenance Mode'}
        </Button>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Confirm Dangerous Action">
        <div className="space-y-4">
          <p className="text-sm">Type <strong>CONFIRM</strong> below to toggle storefront Maintenance Mode.</p>
          <Input label="Type CONFIRM" value={confirmMaintWord} onChange={(e) => setConfirmMaintWord(e.target.value)} />
          <Button variant="danger" className="w-full" onClick={toggleMaintenanceConfirmed}>Proceed</Button>
        </div>
      </Modal>
    </div>
  );
};
