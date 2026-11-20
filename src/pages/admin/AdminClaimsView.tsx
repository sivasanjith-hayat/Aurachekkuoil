import React, { useState } from 'react';
import { Check, Send, X } from 'lucide-react';
import type { ReturnClaim, SupportTicket } from '../../shared/types';
import { Button, Chip, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

export const AdminClaimsAndTickets: React.FC = () => {
  const { pushToast } = useStore();
  const { data, adminFetch, refreshAdmin } = useAdmin();
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const [claimNotes, setClaimNotes] = useState<Record<string, string>>({});
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [replyStatus, setReplyStatus] = useState<Record<string, SupportTicket['status']>>({});

  if (!data) return null;

  const filteredClaims = data.claims.filter((c) => {
    if (filter === 'open') return c.status === 'open';
    if (filter === 'resolved') return c.status !== 'open';
    return true;
  });

  const filteredTickets = data.tickets.filter((t) => {
    if (filter === 'open') return t.status !== 'resolved';
    if (filter === 'resolved') return t.status === 'resolved';
    return true;
  });

  const resolveClaim = async (claim: ReturnClaim, status: ReturnClaim['status']) => {
    const note = (claimNotes[claim.id] || '').trim() || 'Resolved by staff';
    const res = await adminFetch(`/api/v1/admin/claims/${claim.id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, note }),
    });
    if (res.ok) {
      await refreshAdmin();
      pushToast('success', `Claim ${claim.orderNumber} updated to ${status.replace(/_/g, ' ')}`);
    }
  };

  const replyTicket = async (t: SupportTicket) => {
    const text = replyTexts[t.id];
    if (!text?.trim()) return;
    const status = replyStatus[t.id] || 'pending_customer';
    const res = await adminFetch(`/api/v1/admin/tickets/${t.id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text, status }),
    });
    if (res.ok) {
      setReplyTexts((p) => ({ ...p, [t.id]: '' }));
      await refreshAdmin();
      pushToast('success', 'Reply sent to customer');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Returns, Leakage Claims &amp; Tickets</h1>
          <p className="text-xs text-[#4B2E1A]/75">Resolve transit breakage claims with photo proof and send bilingual customer replies.</p>
        </div>
        <div className="flex gap-1.5">
          {(['all', 'open', 'resolved'] as const).map((f) => (
            <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All Cases' : f === 'open' ? 'Open Only' : 'Resolved'}
            </Chip>
          ))}
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold">Leakage &amp; Damage Claims ({filteredClaims.length})</h2>
        {filteredClaims.length === 0 ? (
          <div className="rounded-xl bg-white p-8 border border-[#4B2E1A]/15 text-center text-xs text-[#4B2E1A]/75">
            No leakage or damage claims match this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredClaims.map((c) => (
              <div key={c.id} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 text-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="font-mono font-bold text-sm">{c.orderNumber} · {c.type.toUpperCase()}</span>
                    <div className="text-[#4B2E1A]/75 font-mono">{c.customerName} ({c.customerPhone})</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${c.status === 'open' ? 'bg-[#DC2626] text-white' : 'bg-[#DDEBCB] text-[#1F4D36]'}`}>
                    {c.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-sm">{c.description}</p>
                {c.resolutionNote && <div className="p-2 rounded bg-[#FFF6DE]/60 font-mono text-[11px]">Note: {c.resolutionNote}</div>}
                {c.photos[0] && (
                  <button type="button" onClick={() => setZoomPhoto(c.photos[0])} className="block cursor-pointer">
                    <img src={c.photos[0]} alt="Damage photo" className="w-20 h-20 rounded-lg object-cover border border-[#4B2E1A]/20" />
                  </button>
                )}
                {c.status === 'open' && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={claimNotes[c.id] || ''}
                      onChange={(e) => setClaimNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      placeholder="Optional resolution note (refund ref / replacement AWB)..."
                      className="w-full min-h-[34px] px-3 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/20 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => resolveClaim(c, 'approved_replace')}><Check className="w-3.5 h-3.5" /> Free Replacement</Button>
                      <Button size="sm" variant="secondary" onClick={() => resolveClaim(c, 'approved_refund')}>Approve Refund</Button>
                      <Button size="sm" variant="danger" onClick={() => resolveClaim(c, 'rejected')}><X className="w-3.5 h-3.5" /> Reject</Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold">Customer Support Tickets ({filteredTickets.length})</h2>
        {filteredTickets.length === 0 ? (
          <div className="rounded-xl bg-white p-8 border border-[#4B2E1A]/15 text-center text-xs text-[#4B2E1A]/75">
            No customer support tickets match this filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTickets.map((t) => (
              <div key={t.id} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="font-bold text-sm">{t.subject}</h3>
                    <div className="text-[#4B2E1A]/75 font-mono">{t.customerName} · {t.orderNumber || 'General'}</div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded bg-[#FFF6DE] font-mono font-bold uppercase">{t.status}</span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {t.messages.map((m) => (
                    <div key={m.id} className={`p-2.5 rounded-lg ${m.sender === 'staff' ? 'bg-[#DDEBCB]/60 ml-8' : 'bg-[#FFF6DE] mr-8'}`}>
                      <strong>{m.senderName}:</strong> {m.text}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <button
                    type="button"
                    onClick={() => setReplyTexts((p) => ({ ...p, [t.id]: 'வணக்கம்! உங்கள் மாற்று எண்ணெய் பாட்டில் இன்று அனுப்பப்படுகிறது.' }))}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FFF6DE] border border-[#4B2E1A]/15 font-bold cursor-pointer"
                  >
                    + Tamil Quick Reply
                  </button>
                  <select
                    value={replyStatus[t.id] || 'pending_customer'}
                    onChange={(e) => setReplyStatus((prev) => ({ ...prev, [t.id]: e.target.value as SupportTicket['status'] }))}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#4B2E1A]/20"
                  >
                    <option value="pending_customer">Mark Pending Customer</option>
                    <option value="resolved">Mark Resolved</option>
                    <option value="open">Keep Open</option>
                  </select>
                  <input
                    type="text"
                    value={replyTexts[t.id] || ''}
                    onChange={(e) => setReplyTexts((p) => ({ ...p, [t.id]: e.target.value }))}
                    placeholder="Type bilingual reply..."
                    className="flex-1 min-w-[180px] min-h-[36px] px-3 rounded-lg bg-[#FFF6DE]/60 border border-[#4B2E1A]/20"
                  />
                  <Button size="sm" onClick={() => replyTicket(t)}><Send className="w-3.5 h-3.5" /> Reply</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={!!zoomPhoto} onClose={() => setZoomPhoto(null)} title="Claim Photo Zoom">
        {zoomPhoto && <img src={zoomPhoto} alt="Zoomed claim" className="w-full rounded-xl" />}
      </Modal>
    </div>
  );
};
