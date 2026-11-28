import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Download,
  FileText,
  Heart,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatINR } from '../../shared/businessRules';
import { playGentleChime } from '../../design-system/motion';
import type { Address, Order, ReturnClaim, Subscription } from '../../shared/types';
import { OilDropMascot } from '../../components/Mascot';
import { SeedBurst } from '../../components/SignatureAnimations';
import { LoyaltyPointsTracker } from '../../components/LoyaltyPointsTracker';
import { Button, Chip, EmptyState, Input, Modal } from '../../components/UI';

/* ==================== LOGIN PAGE (GOOGLE-ONLY REAL-TIME AUTH) ==================== */
export const LoginPage: React.FC = () => {
  const { customer, signInWithGoogle, navigate } = useStore();
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState('');

  useEffect(() => {
    if (customer) {
      navigate('/account');
    }
  }, [customer, navigate]);

  const handleGoogleSignIn = async () => {
    setAuthErr('');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      navigate('/account');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-10 sm:py-16">
      <div className="rounded-[24px] bg-white p-6 sm:p-8 border border-[#4B2E1A]/15 elevation-2 space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="w-44 h-28 rounded-2xl bg-[#F6F3EC] border border-[#4B2E1A]/15 overflow-hidden shadow-sm">
            <img
              src="/assets/aistudio/auratm_16afcc77.jpg"
              alt="Aura Chekku Oil Mill Logo"
              className="w-full h-full object-cover scale-[1.32]"
            />
          </div>
          <h1 className="font-display text-2xl font-bold mt-3">Sign in to Aura Chekku</h1>
          <p className="text-xs text-[#4B2E1A]/80 mt-1.5 leading-relaxed">
            Sign in or create your account in one tap with Google. Your cart, addresses &amp; orders sync live in real time across devices.
          </p>
        </div>

        <button
          type="button"
          disabled={authBusy}
          onClick={handleGoogleSignIn}
          className="w-full min-h-[50px] px-5 rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] hover:bg-[#FFF6DE] active:translate-y-0.5 transition flex items-center justify-center gap-3 text-sm font-bold text-[#1D1B16] disabled:opacity-60 cursor-pointer"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>{authBusy ? 'Signing in with Google...' : 'Continue with Google'}</span>
        </button>

        {authErr && (
          <div className="rounded-xl bg-[#C7402D]/10 border border-[#C7402D]/30 p-3 text-xs font-semibold text-[#C7402D] text-center">
            {authErr}
          </div>
        )}

        <div className="rounded-2xl bg-[#FFF6DE]/75 border border-[#4B2E1A]/15 p-3.5 text-[11px] text-[#4B2E1A] space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-[#1F4D36]">
            <Check className="w-3.5 h-3.5 shrink-0" /> One-tap Google sign-in &amp; automatic account setup
          </div>
          <div className="flex items-center gap-1.5 font-semibold">
            <Check className="w-3.5 h-3.5 text-[#1F4D36] shrink-0" /> Order directly from cart to WhatsApp &amp; Aura Mill
          </div>
          <div className="flex items-center gap-1.5 font-semibold">
            <Check className="w-3.5 h-3.5 text-[#1F4D36] shrink-0" /> Live order history &amp; 1-click GST invoice access
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== CUSTOMER ACCOUNT PAGE ==================== */
export const AccountPage: React.FC = () => {
  const {
    customer,
    setCustomer,
    signInWithGoogle,
    authFetch,
    signOutCustomer,
    customerOrders,
    products,
    settings,
    wishlist,
    toggleWishlist,
    addToCart,
    setCartDrawerOpen,
    pushToast,
    navigate,
  } = useStore();
  const [googleBusy, setGoogleBusy] = useState(false);

  const [tab, setTab] = useState<'overview' | 'orders' | 'subs' | 'addresses' | 'drops' | 'wishlist' | 'claims' | 'privacy'>('overview');
  const [accountOrders, setAccountOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [claims, setClaims] = useState<ReturnClaim[]>([]);
  const [redeemBurst, setRedeemBurst] = useState(false);

  // Add Address Modal
  const [addrModal, setAddrModal] = useState(false);
  const [newLine1, setNewLine1] = useState('');
  const [newCity, setNewCity] = useState('Madurai');
  const [newPin, setNewPin] = useState('625001');

  // Pause-first Retention Dialog on Cancel Subscription
  const [cancelSubTarget, setCancelSubTarget] = useState<Subscription | null>(null);

  const [refreshingAccount, setRefreshingAccount] = useState(false);

  const loadAccountFromServer = async (showToast = false) => {
    if (!customer?.id) return;
    setRefreshingAccount(true);
    try {
      const params = new URLSearchParams();
      if (customer.uid) params.set('uid', customer.uid);
      if (customer.email) params.set('email', customer.email);
      if (customer.phone) params.set('phone', customer.phone);
      const r = await authFetch(`/api/v1/customers/${encodeURIComponent(customer.id)}/account?${params.toString()}`);
      if (!r.ok) return;
      const d = await r.json();
      if (d.customer) {
        setCustomer((prev) => {
          if (!prev) return d.customer;
          if (
            prev.id === d.customer.id &&
            prev.totalOrders === d.customer.totalOrders &&
            prev.totalSpentPaise === d.customer.totalSpentPaise &&
            prev.auraPoints === d.customer.auraPoints &&
            prev.walletPaise === d.customer.walletPaise &&
            prev.phone === d.customer.phone &&
            prev.email === d.customer.email &&
            prev.name === d.customer.name
          ) {
            return prev;
          }
          return d.customer;
        });
      }
      setAccountOrders(d.orders || []);
      setAddresses(d.addresses || []);
      setSubs(d.subscriptions || []);
      setClaims(d.claims || []);
      if (showToast) {
        pushToast('success', `Synced ${(d.orders || []).length} order(s) & ${(d.addresses || []).length} address(es) from database.`);
      }
    } catch {
      if (showToast) pushToast('error', 'Unable to refresh account right now.');
    } finally {
      setRefreshingAccount(false);
    }
  };

  useEffect(() => {
    if (!customer?.id) return;
    loadAccountFromServer(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id, customer?.uid]);

  // Combine cached and SQL server account orders
  const orders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of customerOrders) map.set(o.id, o);
    for (const o of accountOrders) map.set(o.id, o);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime()
    );
  }, [customerOrders, accountOrders]);

  const handleReorder = (order: Order) => {
    order.items.forEach((it) => addToCart(it.productId, it.variantId, it.qty));
    setCartDrawerOpen(true);
  };

  const handleRedeem = async (points: number) => {
    if (!customer) return;
    const res = await authFetch(`/api/v1/customers/${customer.id}/redeem`, {
      method: 'POST',
      body: JSON.stringify({ points }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setCustomer(d.customer);
    setRedeemBurst(true);
    playGentleChime('coin');
    setTimeout(() => setRedeemBurst(false), 2000);
    pushToast('success', `Converted ${points} Aura Drops into ${formatINR(points * 100)} Wallet cash!`);
  };

  const updateSub = async (id: string, body: Record<string, unknown>) => {
    const res = await authFetch(`/api/v1/subscriptions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (res.ok) {
      setSubs((prev) => prev.map((s) => (s.id === id ? d.subscription : s)));
      pushToast('success', 'Subscription updated');
    }
  };

  const saveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    const res = await authFetch(`/api/v1/customers/${customer.id}/addresses`, {
      method: 'POST',
      body: JSON.stringify({
        name: customer.name,
        phone: customer.phone,
        line1: newLine1,
        city: newCity,
        state: 'Tamil Nadu',
        pincode: newPin,
        isDefault: addresses.length === 0,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setAddresses((prev) => [d.address, ...prev]);
      setAddrModal(false);
      setNewLine1('');
      setNewCity('Madurai');
      setNewPin('625001');
      pushToast('success', 'Address saved');
    }
  };

  const exportMyData = () => {
    const blob = new Blob([JSON.stringify({ customer, orders, addresses, subscriptions: subs }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aura-dpdp-export-${customer?.id || 'customer'}.json`;
    a.click();
    pushToast('success', 'Your DPDP personal data export has been downloaded.');
  };

  if (!customer) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 space-y-6">
        <div className="rounded-[24px] bg-white p-8 border border-[#4B2E1A]/15 text-center space-y-4 elevation-2">
          <div className="flex justify-center">
            <OilDropMascot expression="happy" size={88} />
          </div>
          <h1 className="font-display text-2xl font-bold">Sign in to view your Orders &amp; Saved Cart</h1>
          <p className="text-xs text-[#4B2E1A]/80 max-w-md mx-auto">
            See your live order status, download GST invoices, reorder in 1 click, and enjoy FREE local mill delivery inside Madurai (625xxx).
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={googleBusy}
              onClick={async () => {
                setGoogleBusy(true);
                try {
                  await signInWithGoogle();
                } catch {
                  // Toast shown by StoreContext
                } finally {
                  setGoogleBusy(false);
                }
              }}
              className="min-h-[44px] px-5 rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] hover:bg-[#FFF6DE] transition inline-flex items-center justify-center gap-2.5 text-sm font-bold text-[#1D1B16] disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span>{googleBusy ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
            <Button variant="secondary" onClick={() => navigate('/track')}>
              Track an Order
            </Button>
          </div>
        </div>

        {orders.length > 0 && (
          <>
            <LoyaltyPointsTracker
              orders={orders}
              pointsPer10Rupees={settings?.pointsPer10Rupees}
              pointValuePaise={settings?.pointValuePaise}
              onBrowseShop={() => navigate('/shop')}
            />
            <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-3">
              <h2 className="font-display text-lg font-bold">Recent Orders on This Device ({orders.length})</h2>
            <div className="space-y-2.5">
              {orders.slice(0, 5).map((o) => (
                <div
                  key={o.id}
                  className="rounded-2xl bg-[#FFF6DE]/60 p-4 border border-[#4B2E1A]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm">{o.orderNumber}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-[11px] font-bold uppercase">
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[#4B2E1A]/85 mt-1">
                      {o.items.map((i) => `${i.qty}× ${i.nameEn} (${i.sizeLabel})`).join(', ')} · <strong>{formatINR(o.totalPaise)}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => navigate(`/track?order=${o.orderNumber}`)}>
                      Track
                    </Button>
                    <a
                      href={`/api/v1/orders/${o.id}/invoice`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-[#4B2E1A]/20 text-xs font-bold"
                    >
                      <FileText className="w-3.5 h-3.5" /> Invoice
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8 space-y-6">
      <SeedBurst active={redeemBurst} />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-[#1F4D36] text-[#FFF6DE] p-6">
        <div className="flex items-center gap-3.5">
          {customer.photoURL && (
            <img
              src={customer.photoURL}
              alt={customer.name}
              className="w-12 h-12 rounded-full border-2 border-[#E3A21A] object-cover shrink-0"
              referrerPolicy="no-referrer"
            />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#E3A21A]">{customer.group.toUpperCase()} MEMBER</span>
              {customer.email && (
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold">
                  {customer.email}
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-bold mt-1">Vanakkam, {customer.name}</h1>
            <p className="text-xs text-[#DDEBCB] mt-0.5">
              {customer.phone} · Referral: <span className="font-mono font-bold">{customer.referralCode}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="px-4 py-2 rounded-2xl bg-white/10 text-center">
            <div className="text-[11px] text-[#DDEBCB]">Aura Drops</div>
            <div className="font-display text-xl font-bold text-[#E3A21A] tabular-nums">{customer.auraPoints}</div>
          </div>
          <div className="px-4 py-2 rounded-2xl bg-white/10 text-center">
            <div className="text-[11px] text-[#DDEBCB]">Wallet</div>
            <div className="font-display text-xl font-bold text-[#FFF6DE] tabular-nums">{formatINR(customer.walletPaise)}</div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await signOutCustomer();
              navigate('/');
            }}
          >
            <LogOut className="w-4 h-4" /> Sign out
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
        {[
          { id: 'overview' as const, label: 'Overview & Recent Orders' },
          { id: 'orders' as const, label: `My Orders (${orders.length})` },
          { id: 'subs' as const, label: `Subscriptions (${subs.length})` },
          { id: 'addresses' as const, label: `Addresses (${addresses.length})` },
          { id: 'drops' as const, label: 'Wallet & Aura Drops' },
          { id: 'wishlist' as const, label: `Wishlist (${wishlist.length})` },
          { id: 'claims' as const, label: `Returns & Claims (${claims.length})` },
          { id: 'privacy' as const, label: 'DPDP Privacy' },
        ].map((tb) => (
          <Chip key={tb.id} active={tab === tb.id} onClick={() => setTab(tb.id)}>
            {tb.label}
          </Chip>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <LoyaltyPointsTracker
            orders={orders}
            accountPoints={customer.auraPoints}
            pointsPer10Rupees={settings?.pointsPer10Rupees}
            pointValuePaise={settings?.pointValuePaise}
            onOpenRedeem={() => setTab('drops')}
            onBrowseShop={() => navigate('/shop')}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15">
              <Package className="w-6 h-6 text-[#1F4D36]" />
              <h3 className="font-display text-lg font-bold mt-2">Total Orders: {orders.length}</h3>
              <p className="text-xs text-[#4B2E1A]/80 mt-1">Lifetime spent: {formatINR(customer.totalSpentPaise)}</p>
              <Button size="sm" variant="secondary" className="mt-4" onClick={() => setTab('orders')}>
                View All Orders →
              </Button>
            </div>
            <div className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15">
              <Award className="w-6 h-6 text-[#E3A21A]" />
              <h3 className="font-display text-lg font-bold mt-2">{customer.auraPoints} Aura Drops</h3>
              <p className="text-xs text-[#4B2E1A]/80 mt-1">Worth {formatINR(customer.auraPoints * 100)} on your next refill.</p>
              <Button size="sm" className="mt-4" onClick={() => setTab('drops')}>Redeem Drops →</Button>
            </div>
            <div className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15">
              <Sparkles className="w-6 h-6 text-[#1F4D36]" />
              <h3 className="font-display text-lg font-bold mt-2">Refer & Earn ₹150</h3>
              <p className="text-xs text-[#4B2E1A]/80 mt-1">Share code <strong className="font-mono">{customer.referralCode}</strong> with family.</p>
              <Button
                size="sm"
                variant="forest"
                className="mt-4"
                onClick={() => {
                  navigator.clipboard?.writeText(customer.referralCode);
                  pushToast('success', 'Referral code copied!');
                }}
              >
                <Copy className="w-3.5 h-3.5" /> Copy Code
              </Button>
            </div>
          </div>

          {/* Immediately show customer's orders on Overview so signed-in users see their orders right away */}
          <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold">Your Orders ({orders.length})</h2>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" disabled={refreshingAccount} onClick={() => loadAccountFromServer(true)}>
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingAccount ? 'animate-spin' : ''}`} />
                  {refreshingAccount ? 'Syncing...' : 'Refresh'}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => navigate('/shop')}>
                  + Order Fresh Oils
                </Button>
              </div>
            </div>
            {orders.length === 0 ? (
              <p className="text-xs text-[#4B2E1A]/80">
                No orders placed yet under this account. Order fresh wood-pressed oils directly from your cart via WhatsApp!
              </p>
            ) : (
              <div className="space-y-3">
                {orders.slice(0, 5).map((o) => (
                  <div key={o.id} className="rounded-2xl bg-[#FFF6DE]/50 p-4 border border-[#4B2E1A]/15 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm">{o.orderNumber}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-xs font-bold uppercase">
                          {o.status.replace(/_/g, ' ')}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-bold">
                          Direct Mill / WhatsApp
                        </span>
                      </div>
                      <p className="text-xs text-[#4B2E1A]/85 mt-1">
                        {o.items.map((i) => `${i.qty}× ${i.nameEn} (${i.sizeLabel})`).join(', ')} · <strong>{formatINR(o.totalPaise)}</strong>
                      </p>
                      <p className="text-[11px] text-[#4B2E1A]/70 mt-0.5">
                        Ship to: {o.address.line1}, {o.address.city} - {o.address.pincode}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => handleReorder(o)}>
                        <RefreshCw className="w-3.5 h-3.5" /> Reorder
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => navigate(`/track?order=${o.orderNumber}`)}>
                        Track
                      </Button>
                      <a
                        href={`/api/v1/orders/${o.id}/invoice`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-[#4B2E1A]/20 text-xs font-bold"
                      >
                        <FileText className="w-3.5 h-3.5" /> Invoice
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <EmptyState title="No orders yet" description="Place your first cold-pressed order today." actionLabel="Shop Oils" onAction={() => navigate('/shop')} />
          ) : (
            orders.map((o) => (
              <div key={o.id} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm">{o.orderNumber}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-xs font-bold uppercase">
                      {o.status.replace(/_/g, ' ')}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-bold">
                      Direct Mill / WhatsApp
                    </span>
                  </div>
                  <p className="text-xs text-[#4B2E1A]/80 mt-1">
                    {o.items.map((i) => `${i.qty}× ${i.nameEn} (${i.sizeLabel})`).join(', ')} · <strong>{formatINR(o.totalPaise)}</strong>
                  </p>
                  <p className="text-[11px] text-[#4B2E1A]/70 mt-0.5">
                    {o.address.line1}, {o.address.city} - {o.address.pincode} · Placed {new Date(o.placedAt).toLocaleDateString('en-IN')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => handleReorder(o)}>
                    <RefreshCw className="w-3.5 h-3.5" /> Reorder in 1 Click
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate(`/track?order=${o.orderNumber}`)}>
                    Track
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'subs' && (
        <div className="space-y-4">
          {subs.length === 0 ? (
            <EmptyState title="No active oil subscriptions" description="Subscribe on any product page to save 5% every 15 or 30 days." actionLabel="Browse Oils" onAction={() => navigate('/shop')} />
          ) : (
            subs.map((s) => (
              <div key={s.id} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${s.status === 'active' ? 'bg-[#DDEBCB] text-[#1F4D36]' : 'bg-[#F2E2B8] text-[#4B2E1A]'}`}>
                    {s.status}
                  </span>
                  <h3 className="font-display text-lg font-bold mt-1">{s.productNameEn} ({s.sizeLabel}) × {s.qty}</h3>
                  <p className="text-xs text-[#4B2E1A]/80">Every {s.frequencyDays} days (-{s.discountPercent}%) · Next delivery: {s.nextRunAt}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => updateSub(s.id, { status: s.status === 'paused' ? 'active' : 'paused' })}>
                    {s.status === 'paused' ? 'Resume' : 'Pause'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => updateSub(s.id, { skipNext: !s.skipNext })}>
                    {s.skipNext ? 'Unskip Next' : 'Skip Next'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => updateSub(s.id, { frequencyDays: s.frequencyDays === 30 ? 15 : 30 })}>
                    Switch to {s.frequencyDays === 30 ? '15d' : '30d'}
                  </Button>
                  {s.status !== 'cancelled' && (
                    <Button size="sm" variant="danger" onClick={() => setCancelSubTarget(s)}>
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'addresses' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setAddrModal(true)}>+ Add New Address</Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map((a) => (
              <div key={a.id} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm flex items-center gap-1.5"><MapPin className="w-4 h-4 text-[#1F4D36]" /> {a.name}</span>
                  <div className="flex items-center gap-1.5">
                    {a.isDefault && <span className="px-2.5 py-0.5 rounded-full bg-[#E3A21A] text-[11px] font-bold">Default</span>}
                  </div>
                </div>
                <p className="text-sm text-[#4B2E1A]">{a.line1}</p>
                <p className="text-xs text-[#4B2E1A]/80">{a.city}, {a.state} - {a.pincode} · {a.phone}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'drops' && (
        <div className="space-y-6">
          <LoyaltyPointsTracker
            orders={orders}
            accountPoints={customer.auraPoints}
            pointsPer10Rupees={settings?.pointsPer10Rupees}
            pointValuePaise={settings?.pointValuePaise}
            onBrowseShop={() => navigate('/shop')}
          />
          <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-5">
            <h2 className="font-display text-2xl font-bold">Redeem Your {customer.auraPoints} Aura Drops</h2>
            <p className="text-sm text-[#4B2E1A]">1 Aura Drop = ₹1 instant wallet balance usable at checkout.</p>
            <div className="flex flex-wrap gap-3">
              {[50, 100, 200].map((pts) => (
                <Button key={pts} disabled={customer.auraPoints < pts} onClick={() => handleRedeem(pts)}>
                  Redeem {pts} Drops → {formatINR(pts * 100)} Wallet
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'wishlist' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {wishlist.length === 0 ? (
            <EmptyState title="Wishlist is empty" description="Tap the heart icon on any oil bottle to save it." />
          ) : (
            wishlist.map((pid) => {
              const p = products.find((pr) => pr.id === pid);
              if (!p) return null;
              const v = p.variants[0];
              return (
                <div key={p.id} className="rounded-[24px] bg-white p-4 border border-[#4B2E1A]/15 flex items-center gap-3">
                  <img src={p.images[0]} alt={p.nameEn} className="w-16 h-16 rounded-xl object-cover shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm truncate">{p.nameEn}</div>
                    <div className="text-xs text-[#1F4D36] font-bold">{formatINR(v.pricePaise)} ({v.sizeLabel})</div>
                    <div className="flex gap-2 mt-2">
                      <Button size="sm" onClick={() => addToCart(p.id, v.id, 1)}>Add to Cart</Button>
                      <button type="button" onClick={() => toggleWishlist(p.id)} aria-label="Remove wishlist" className="p-2 text-[#C7402D] cursor-pointer">
                        <Heart className="w-4 h-4 fill-current" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'claims' && (
        <div className="space-y-3">
          {claims.length === 0 ? (
            <EmptyState title="No leakage or return claims" description="All your orders arrived safely!" expression="happy" />
          ) : (
            claims.map((c) => (
              <div key={c.id} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15 flex items-center justify-between gap-4">
                <div>
                  <div className="font-mono font-bold text-sm">{c.orderNumber} · {c.type.toUpperCase()}</div>
                  <p className="text-sm text-[#4B2E1A] mt-1">{c.description}</p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold uppercase">
                  {c.status.replace(/_/g, ' ')}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'privacy' && (
        <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-4">
          <div className="flex items-center gap-2 text-[#1F4D36] font-bold">
            <Shield className="w-5 h-5" /> India DPDP Act Privacy & Consent Controls
          </div>
          <p className="text-sm text-[#4B2E1A]">
            You have full control over your personal data stored by Aura Chekku Oil Mill. Download a complete copy of your orders & addresses or request account deletion.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="forest" onClick={exportMyData}>
              <Download className="w-4 h-4" /> Download My Data (JSON)
            </Button>
            <Button variant="danger" onClick={() => pushToast('info', 'Account deletion request logged with our Grievance Officer.')}>
              <Trash2 className="w-4 h-4" /> Request Account Deletion
            </Button>
          </div>
        </div>
      )}

      {/* Add Address Modal */}
      <Modal open={addrModal} onClose={() => setAddrModal(false)} title="Add Delivery Address">
        <form onSubmit={saveAddress} className="space-y-4">
          <Input label="Street / Apartment" required value={newLine1} onChange={(e) => setNewLine1(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="City" required value={newCity} onChange={(e) => setNewCity(e.target.value)} />
            <Input label="6-Digit Pincode" required maxLength={6} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
          </div>
          <Button type="submit" className="w-full">Save Address</Button>
        </form>
      </Modal>

      {/* Pause-First Retention Modal for Subscription Cancel */}
      <Modal open={!!cancelSubTarget} onClose={() => setCancelSubTarget(null)} title="Pause Instead of Cancelling?">
        {cancelSubTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[#4B2E1A]">
              You currently save 5% on <strong>{cancelSubTarget.productNameEn}</strong>. Travelling or still have oil left? Pause deliveries for 30 days and keep your discount!
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                variant="forest"
                className="flex-1"
                onClick={() => {
                  updateSub(cancelSubTarget.id, { status: 'paused' });
                  setCancelSubTarget(null);
                }}
              >
                <Check className="w-4 h-4" /> Pause Delivery Instead
              </Button>
              <Button
                variant="danger"
                className="flex-1"
                onClick={() => {
                  updateSub(cancelSubTarget.id, { status: 'cancelled' });
                  setCancelSubTarget(null);
                }}
              >
                Confirm Cancel
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
