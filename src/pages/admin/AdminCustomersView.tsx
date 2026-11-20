import React, { useEffect, useState } from 'react';
import { Check, Search, Upload } from 'lucide-react';
import { formatINR } from '../../shared/businessRules';
import type { Customer, CustomerGroup } from '../../shared/types';
import { Button, Chip, Drawer, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

interface EnquiriesBundle {
  wholesaleEnquiries: Array<{
    id: string;
    businessName: string;
    gstNumber: string;
    email?: string;
    address?: string;
    product: string;
    qty: string;
    estimatedTotalInr?: number;
    phone: string;
    createdAt: string;
  }>;
  contactEnquiries: Array<{ id: string; name: string; phone: string; message: string; createdAt: string }>;
  newsletterSubscribers: Array<{ phone: string; consentAt: string }>;
  stockAlerts: Array<{ id: string; variantId: string; phone: string; createdAt: string }>;
}

export const AdminCustomersCRM: React.FC = () => {
  const { pushToast } = useStore();
  const { adminFetch, refreshAdmin } = useAdmin();

  const [viewTab, setViewTab] = useState<'directory' | 'wholesale' | 'leads'>('directory');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState('all');

  const [drawerCust, setDrawerCust] = useState<Customer | null>(null);
  const [editGroup, setEditGroup] = useState<CustomerGroup>('Regular');
  const [editCodAllowed, setEditCodAllowed] = useState(true);
  const [editBlocked, setEditBlocked] = useState(false);
  const [editCity, setEditCity] = useState('');
  const [editPin, setEditPin] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');

  const [bundle, setBundle] = useState<EnquiriesBundle>({
    wholesaleEnquiries: [],
    contactEnquiries: [],
    newsletterSubscribers: [],
    stockAlerts: [],
  });

  const loadPage = async (p = page, q = search, seg = segment) => {
    const res = await adminFetch(`/api/v1/admin/customers?page=${p}&limit=20&q=${encodeURIComponent(q)}&segment=${encodeURIComponent(seg)}`);
    if (res.ok) {
      const d = await res.json();
      setCustomers(d.items);
      setTotal(d.total);
      setTotalPages(Math.max(1, d.totalPages));
    }
  };

  const loadEnquiries = async () => {
    const res = await adminFetch('/api/v1/admin/enquiries');
    if (res.ok) {
      const d = (await res.json()) as EnquiriesBundle;
      setBundle(d);
    }
  };

  useEffect(() => {
    loadPage(page, search, segment);
    loadEnquiries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, segment]);

  const openCustDrawer = (c: Customer) => {
    setDrawerCust(c);
    setEditGroup(c.group);
    setEditCodAllowed(c.codAllowed);
    setEditBlocked(c.blocked);
    setEditCity(c.city);
    setEditPin(c.pincode);
    setEditNotes(c.notes || '');
  };

  const saveCustomerEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerCust) return;
    const res = await adminFetch(`/api/v1/admin/customers/${drawerCust.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        group: editGroup,
        codAllowed: editCodAllowed,
        blocked: editBlocked,
        city: editCity,
        pincode: editPin,
        notes: editNotes,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setDrawerCust(d.customer);
      await loadPage(page, search, segment);
      await refreshAdmin();
      pushToast('success', 'Customer CRM profile updated!');
    }
  };

  const handleImportCsv = async () => {
    const lines = csvText.trim().split('\n').slice(1);
    const rows = lines.map((line) => {
      const [name, phone, city, pincode, group] = line.split(',').map((s) => s.trim());
      return { name, phone, city, pincode, group };
    });
    const res = await adminFetch('/api/v1/admin/customers/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    const d = await res.json();
    if (res.ok) {
      setCsvOpen(false);
      loadPage(1, search, segment);
      await refreshAdmin();
      pushToast('success', `Imported ${d.imported} customers (DPDP consent set to false unless proven).`);
    }
  };

  const leadsCount = bundle.contactEnquiries.length + bundle.newsletterSubscribers.length + bundle.stockAlerts.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Customers CRM &amp; Leads Hub</h1>
          <p className="text-xs text-[#4B2E1A]/75">Manage buyer tiers, trade partner enquiries, and subscriber alerts.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setCsvOpen(true)}>
          <Upload className="w-4 h-4" /> Import CSV
        </Button>
      </div>

      {/* View Switcher */}
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-white border border-[#4B2E1A]/15 p-3">
        <Chip active={viewTab === 'directory'} onClick={() => setViewTab('directory')}>
          Customer Directory ({total.toLocaleString('en-IN')})
        </Chip>
        <Chip active={viewTab === 'wholesale'} onClick={() => setViewTab('wholesale')}>
          Wholesale Trade Inquiries ({bundle.wholesaleEnquiries.length})
        </Chip>
        <Chip active={viewTab === 'leads'} onClick={() => setViewTab('leads')}>
          Contact, Newsletter &amp; Stock Alerts ({leadsCount})
        </Chip>
      </div>

      {viewTab === 'directory' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['all', 'Loyal', 'Big spenders', 'VIP', 'Wholesale', 'Subscribers', 'At risk', 'Complainers'].map((s) => (
                <Chip key={s} active={segment === s} onClick={() => { setPage(1); setSegment(s); }}>
                  {s === 'all' ? 'All Customers' : s}
                </Chip>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, phone or city..."
                className="min-h-[36px] px-3 rounded-lg bg-white border border-[#4B2E1A]/20 text-xs"
              />
              <Button size="sm" onClick={() => { setPage(1); loadPage(1, search, segment); }}><Search className="w-3.5 h-3.5" /></Button>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                  <th className="p-3">Customer</th>
                  <th className="p-3">City &amp; Pincode</th>
                  <th className="p-3">Customer Tier</th>
                  <th className="p-3 text-right">Orders</th>
                  <th className="p-3 text-right">Aura Drops</th>
                  <th className="p-3 text-right">Lifetime Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2E2B8]">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-xs text-[#4B2E1A]/75">
                      No customer profiles yet. Profiles populate automatically when customers place orders or sign in via OTP.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id} onClick={() => openCustDrawer(c)} className="hover:bg-[#FFF6DE]/50 cursor-pointer h-[44px]">
                      <td className="p-3">
                        <div className="font-bold text-[#1D1B16]">{c.name} {c.blocked && <span className="text-[#DC2626]">(BLOCKED)</span>}</div>
                        <div className="font-mono text-[11px] text-[#4B2E1A]/75">{c.phone}</div>
                      </td>
                      <td className="p-3 font-mono">{c.city} - {c.pincode}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold">{c.group}</span>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">{c.totalOrders}</td>
                      <td className="p-3 text-right font-mono font-bold text-[#D97706] tabular-nums">{c.auraPoints}</td>
                      <td className="p-3 text-right font-mono font-bold tabular-nums">{formatINR(c.totalSpentPaise)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs font-mono">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
              <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </>
      )}

      {viewTab === 'wholesale' && (
        <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-4">
          {bundle.wholesaleEnquiries.length === 0 ? (
            <p className="text-xs text-[#4B2E1A]/75 text-center py-6">No wholesale trade partner enquiries submitted yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {bundle.wholesaleEnquiries.map((e) => (
                <div key={e.id} className="rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/15 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-sm">
                    <span>{e.businessName}</span>
                    {e.estimatedTotalInr ? <span className="font-mono text-[#1F4D36] tabular-nums">~₹{e.estimatedTotalInr.toLocaleString('en-IN')}</span> : null}
                  </div>
                  <div className="font-mono text-[#4B2E1A]/80">{e.phone}{e.email ? ` · ${e.email}` : ''}{e.gstNumber ? ` · GST: ${e.gstNumber}` : ''}</div>
                  {e.address && <div className="text-[#4B2E1A]/75">{e.address}</div>}
                  <div className="font-semibold text-[#1F4D36] pt-1">{e.qty} — {e.product}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {viewTab === 'leads' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-4 space-y-2">
            <h2 className="font-display text-base font-bold">Contact Form Messages ({bundle.contactEnquiries.length})</h2>
            {bundle.contactEnquiries.length === 0 ? (
              <p className="text-[#4B2E1A]/70">No contact messages yet.</p>
            ) : (
              bundle.contactEnquiries.map((m) => (
                <div key={m.id} className="p-2.5 rounded-lg bg-[#FFF6DE]/60 border border-[#4B2E1A]/10 space-y-0.5">
                  <div className="font-bold">{m.name} · <span className="font-mono">{m.phone}</span></div>
                  <p className="text-[#4B2E1A]/85">{m.message}</p>
                </div>
              ))
            )}
          </div>
          <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-4 space-y-2">
            <h2 className="font-display text-base font-bold">WhatsApp Newsletter ({bundle.newsletterSubscribers.length})</h2>
            {bundle.newsletterSubscribers.length === 0 ? (
              <p className="text-[#4B2E1A]/70">No WhatsApp subscribers yet.</p>
            ) : (
              bundle.newsletterSubscribers.map((s) => (
                <div key={s.phone} className="p-2 rounded-lg bg-[#FFF6DE]/60 font-mono flex justify-between">
                  <span>{s.phone}</span>
                  <span>{new Date(s.consentAt).toLocaleDateString('en-IN')}</span>
                </div>
              ))
            )}
          </div>
          <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-4 space-y-2">
            <h2 className="font-display text-base font-bold">Back-in-Stock Alerts ({bundle.stockAlerts.length})</h2>
            {bundle.stockAlerts.length === 0 ? (
              <p className="text-[#4B2E1A]/70">No stock notification requests yet.</p>
            ) : (
              bundle.stockAlerts.map((a) => (
                <div key={a.id} className="p-2 rounded-lg bg-[#FFF6DE]/60 font-mono flex justify-between">
                  <span>{a.phone}</span>
                  <span>{a.variantId}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Editable Customer Profile Drawer */}
      <Drawer open={!!drawerCust} onClose={() => setDrawerCust(null)} title={drawerCust?.name || 'Customer Profile'}>
        {drawerCust && (
          <form onSubmit={saveCustomerEdits} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-white border border-[#4B2E1A]/15 space-y-1 font-mono">
              <div className="font-bold text-sm">{drawerCust.phone}</div>
              <div>Wallet: {formatINR(drawerCust.walletPaise)} · Aura Drops: {drawerCust.auraPoints}</div>
              <div>Orders: {drawerCust.totalOrders} · Lifetime: {formatINR(drawerCust.totalSpentPaise)}</div>
              <div>DPDP Consent: {drawerCust.marketingConsent ? 'Granted' : 'None'}</div>
            </div>

            <div>
              <label className="font-semibold text-[#4B2E1A]">Customer Tier Group</label>
              <select
                value={editGroup}
                onChange={(e) => setEditGroup(e.target.value as CustomerGroup)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
              >
                {(['Regular', 'VIP', 'Wholesale', 'Inactive'] as const).map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Input label="City" value={editCity} onChange={(e) => setEditCity(e.target.value)} />
              <Input label="Pincode" maxLength={6} value={editPin} onChange={(e) => setEditPin(e.target.value)} />
            </div>

            <div className="flex flex-wrap gap-4 font-bold">
              <label className="flex items-center gap-2 cursor-pointer text-[#DC2626]">
                <input type="checkbox" checked={editBlocked} onChange={(e) => setEditBlocked(e.target.checked)} className="w-4 h-4 accent-[#DC2626]" />
                Block Account
              </label>
            </div>

            <div>
              <label className="font-semibold text-[#4B2E1A]">Staff CRM Notes</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Wholesale pricing preferences, delivery timing notes..."
                className="w-full rounded-xl bg-white border border-[#4B2E1A]/20 p-2.5 mt-1"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="flex-1"><Check className="w-3.5 h-3.5" /> Save CRM Changes</Button>
              <a
                href={`https://wa.me/${drawerCust.phone.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="min-h-[40px] px-4 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold inline-flex items-center gap-1.5"
              >
                WhatsApp
              </a>
            </div>
          </form>
        )}
      </Drawer>

      <Modal open={csvOpen} onClose={() => setCsvOpen(false)} title="CSV Customer Importer (DPDP Compliant)">
        <div className="space-y-3 text-xs">
          <p className="text-[#4B2E1A]/80">Paste CSV rows (`name,phone,city,pincode,group`). Imported numbers start with marketing consent OFF until verified.</p>
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={'name,phone,city,pincode,group\nCustomer Name,9876543210,Madurai,625001,Regular'}
            className="w-full rounded-xl bg-white border border-[#4B2E1A]/20 p-3 font-mono"
          />
          <Button className="w-full" onClick={handleImportCsv}>Import Rows</Button>
        </div>
      </Modal>
    </div>
  );
};
