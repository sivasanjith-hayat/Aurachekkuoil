import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  MessageSquare,
  Shield,
  UserCheck,
} from 'lucide-react';
import type { StaffRole, StoreSettings } from '../../shared/types';
import { Button, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

const ROLES_LIST: StaffRole[] = ['Owner', 'Manager', 'Packing', 'Marketing', 'Support', 'Accountant', 'Content editor'];

/* ==================== STAFF ROSTER, RBAC MATRIX & AUDIT LOG ==================== */
export const AdminStaffAndAudit: React.FC = () => {
  const { pushToast } = useStore();
  const { data, role, adminFetch, refreshAdmin } = useAdmin();
  const [filterActor, setFilterActor] = useState('');

  if (!data) return null;

  const updateStaffMember = async (id: string, patch: { role?: StaffRole; isActive?: boolean; twoFactorEnabled?: boolean }) => {
    const res = await adminFetch(`/api/v1/admin/staff/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message || 'Could not update staff member');
      return;
    }
    await refreshAdmin();
    pushToast('success', 'Staff access updated!');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Staff Team, 7-Role RBAC &amp; Audit Log</h1>
        <p className="text-xs text-[#4B2E1A]/75">Enforced server-side permissions with immutable change trail.</p>
      </div>

      {/* Staff Team Roster (Owner Editable) */}
      <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#1F4D36]" /> Staff Accounts ({data.staff.length})
          </h2>
          {role !== 'Owner' && <span className="text-[11px] text-[#4B2E1A]/70">Switch role selector to Owner to edit team access</span>}
        </div>
        {data.staff.length === 0 ? (
          <p className="text-xs text-[#4B2E1A]/75 py-3">Staff list is visible to Owner accounts.</p>
        ) : (
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                <th className="p-2.5">Name &amp; Contact</th>
                <th className="p-2.5">Assigned Role</th>
                <th className="p-2.5">2FA</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-right">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8]">
              {data.staff.map((m) => (
                <tr key={m.id} className="h-[44px]">
                  <td className="p-2.5">
                    <div className="font-bold">{m.name}</div>
                    <div className="font-mono text-[11px] text-[#4B2E1A]/70">{m.email} · {m.phone}</div>
                  </td>
                  <td className="p-2.5">
                    <select
                      aria-label={`Role for ${m.name}`}
                      disabled={role !== 'Owner'}
                      value={m.role}
                      onChange={(e) => updateStaffMember(m.id, { role: e.target.value as StaffRole })}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/20 text-xs font-bold disabled:opacity-60"
                    >
                      {ROLES_LIST.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      disabled={role !== 'Owner'}
                      onClick={() => updateStaffMember(m.id, { twoFactorEnabled: !m.twoFactorEnabled })}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                        m.twoFactorEnabled ? 'bg-[#DDEBCB] text-[#1F4D36]' : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {m.twoFactorEnabled ? '2FA ON' : '2FA OFF'}
                    </button>
                  </td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      disabled={role !== 'Owner'}
                      onClick={() => updateStaffMember(m.id, { isActive: !m.isActive })}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                        m.isActive ? 'bg-[#16A34A] text-white' : 'bg-[#DC2626] text-white'
                      }`}
                    >
                      {m.isActive ? 'ACTIVE' : 'DISABLED'}
                    </button>
                  </td>
                  <td className="p-2.5 text-right font-mono text-[11px] text-[#4B2E1A]/75">
                    {new Date(m.lastLoginAt).toLocaleDateString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* RBAC Matrix */}
      <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 overflow-x-auto">
        <h2 className="font-display text-base font-bold mb-2.5 flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#1F4D36]" /> Permission Matrix (Server-Enforced)
        </h2>
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-[#4B2E1A]/12 text-[11px] uppercase text-[#4B2E1A]/75">
              <th className="py-2 px-2">Role</th>
              <th className="py-2 px-2">Orders &amp; Pack</th>
              <th className="py-2 px-2">Shipping</th>
              <th className="py-2 px-2">Stock</th>
              <th className="py-2 px-2">Ads Studio</th>
              <th className="py-2 px-2">Settings &amp; Staff</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2E2B8]">
            {ROLES_LIST.map((r) => (
              <tr key={r} className="h-[36px]">
                <td className="py-1.5 px-2 font-bold">{r}</td>
                <td className="px-2">{r === 'Content editor' ? '—' : '✓'}</td>
                <td className="px-2">{['Owner', 'Manager', 'Packing', 'Support', 'Accountant'].includes(r) ? '✓' : '—'}</td>
                <td className="px-2">{['Owner', 'Manager', 'Packing', 'Support', 'Accountant'].includes(r) ? '✓' : '—'}</td>
                <td className="px-2">{['Owner', 'Manager', 'Marketing', 'Accountant', 'Content editor'].includes(r) ? '✓' : '—'}</td>
                <td className="px-2">{r === 'Owner' ? 'Full' : r === 'Manager' ? 'View' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Audit Log */}
      <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Audit Log ({data.auditLogs.length})</h2>
          <input
            type="search"
            value={filterActor}
            onChange={(e) => setFilterActor(e.target.value)}
            placeholder="Filter by staff, entity or action..."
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
