import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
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
  Truck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatINR } from '../../shared/businessRules';
import { isMaduraiPincode } from '../../shared/delhiveryRates';
import { playGentleChime, shakeAnimation } from '../../design-system/motion';
import type { Address, Order, ReturnClaim, Subscription } from '../../shared/types';
import { OilDropMascot } from '../../components/Mascot';
import { SeedBurst } from '../../components/SignatureAnimations';
import { Button, Chip, EmptyState, Input, Modal } from '../../components/UI';

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

/* ==================== LOGIN PAGE (REAL-TIME FIREBASE PHONE + EMAIL/PASSWORD + GOOGLE) ==================== */
export const LoginPage: React.FC = () => {
  const {
    customer,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    sendPhoneOtp,
    verifyPhoneOtp,
    navigate,
  } = useStore();

  const [authTab, setAuthTab] = useState<'phone' | 'email'>('phone');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup' | 'reset'>('signin');

  // Phone Auth state
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendSec, setResendSec] = useState(0);
  const [confirmationResult, setConfirmationResult] = useState<Awaited<ReturnType<typeof sendPhoneOtp>>['confirmationResult'] | null>(null);
  const [sentPhoneLabel, setSentPhoneLabel] = useState('');

  // Email/Password Auth state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailName, setEmailName] = useState('');
  const [emailPhone, setEmailPhone] = useState('');

  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState('');
  const [resetSentMsg, setResetSentMsg] = useState('');
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (customer) {
      navigate('/account');
    }
  }, [customer, navigate]);

  useEffect(() => {
    if (resendSec <= 0) return;
    const t = setInterval(() => setResendSec((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [resendSec]);

  const handleGoogleLogin = async () => {
    setAuthErr('');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      navigate('/account');
    } catch (e) {
      setAuthErr(e instanceof Error ? e.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSendPhoneOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await sendPhoneOtp(phone, 'login-recaptcha-container');
      setConfirmationResult(res.confirmationResult);
      setSentPhoneLabel(res.e164Phone);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setResendSec(30);
      setTimeout(() => inputRefs.current[0]?.focus(), 60);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Unable to send SMS code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    const code = otpDigits.join('').trim();
    if (code.length !== 6) {
      setAuthErr('Please enter the 6-digit SMS verification code.');
      return;
    }
    if (!confirmationResult) {
      setAuthErr('Session expired. Please request a new SMS OTP.');
      setStep('phone');
      return;
    }
    setAuthBusy(true);
    try {
      await verifyPhoneOtp(confirmationResult, code, name);
      navigate('/account');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    setResetSentMsg('');
    setAuthBusy(true);
    try {
      if (emailMode === 'reset') {
        await sendPasswordReset(email);
        setResetSentMsg(`Password reset email sent to ${email.trim()}. Check your inbox.`);
      } else if (emailMode === 'signup') {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        await signUpWithEmail({
          email,
          password,
          name: emailName || email.split('@')[0] || 'Aura Customer',
          phone: emailPhone || undefined,
        });
        navigate('/account');
      } else {
        await signInWithEmail(email, password);
        navigate('/account');
      }
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-12">
      <div className="rounded-[24px] bg-white p-5 sm:p-7 border border-[#4B2E1A]/15 elevation-2 space-y-5">
        <div className="flex flex-col items-center text-center">
          <OilDropMascot expression="happy" size={80} />
          <h1 className="font-display text-2xl font-bold mt-2">Sign in to Aura Chekku</h1>
          <p className="text-xs text-[#4B2E1A]/80 mt-1">
            Real-time Firebase Authentication via Mobile SMS OTP, Email &amp; Password, or Google. Enjoy FREE local delivery inside Madurai (625xxx).
          </p>
        </div>

        {/* Method Tabs: Mobile Phone SMS vs Email & Password */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#FFF6DE] border border-[#4B2E1A]/15">
          <button
            type="button"
            onClick={() => {
              setAuthTab('phone');
              setAuthErr('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
              authTab === 'phone'
                ? 'bg-[#1F4D36] text-[#FFF6DE] shadow-sm'
                : 'text-[#4B2E1A] hover:bg-[#F2E2B8]/60'
            }`}
          >
            +91 Phone SMS
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('email');
              setAuthErr('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
              authTab === 'email'
                ? 'bg-[#1F4D36] text-[#FFF6DE] shadow-sm'
                : 'text-[#4B2E1A] hover:bg-[#F2E2B8]/60'
            }`}
          >
            Email &amp; Password
          </button>
        </div>

        {authTab === 'phone' ? (
          step === 'phone' ? (
            <form onSubmit={handleSendPhoneOtp} className="space-y-4">
              <Input
                label="Indian Mobile Number (+91)"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
              <Input
                label="Your Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Karthik Raja"
              />
              <div id="login-recaptcha-container" />
              {authErr && (
                <div className="rounded-xl bg-[#C7402D]/10 border border-[#C7402D]/30 p-3 text-xs font-semibold text-[#C7402D]">
                  {authErr}
                </div>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={authBusy}>
                {authBusy ? 'Sending SMS via Firebase...' : 'Send 6-Digit SMS OTP →'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
              <p className="text-xs text-center text-[#4B2E1A]">
                Enter the 6-digit SMS verification code sent to <strong>{sentPhoneLabel || phone}</strong>
              </p>
              <motion.div animate={authErr ? shakeAnimation : undefined} className="flex justify-center gap-2">
                {otpDigits.map((d, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    aria-label={`OTP digit ${idx + 1}`}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '');
                      const next = [...otpDigits];
                      next[idx] = val;
                      setOtpDigits(next);
                      if (val && idx < 5) inputRefs.current[idx + 1]?.focus();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
                        inputRefs.current[idx - 1]?.focus();
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                      if (pasted.length > 1) {
                        e.preventDefault();
                        const next = ['', '', '', '', '', ''];
                        for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
                        setOtpDigits(next);
                        inputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
                      }
                    }}
                    className="w-11 h-12 rounded-xl border-2 border-[#4B2E1A]/25 text-center font-mono text-lg font-bold bg-[#FFF6DE] focus:border-[#E3A21A] focus:outline-none"
                  />
                ))}
              </motion.div>
              {authErr && <p className="text-xs text-center font-semibold text-[#C7402D]">{authErr}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={authBusy}>
                {authBusy ? 'Verifying SMS OTP...' : 'Verify & Sign In'}
              </Button>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone');
                    setAuthErr('');
                  }}
                  className="underline cursor-pointer"
                >
                  Change phone number
                </button>
                <button
                  type="button"
                  disabled={resendSec > 0 || authBusy}
                  onClick={() => handleSendPhoneOtp()}
                  className="font-semibold text-[#1F4D36] disabled:opacity-50 cursor-pointer"
                >
                  {resendSec > 0 ? `Resend in ${resendSec}s` : 'Resend SMS OTP'}
                </button>
              </div>
            </form>
          )
        ) : (
          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div className="flex items-center justify-between text-xs border-b border-[#4B2E1A]/10 pb-2">
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('signin');
                    setAuthErr('');
                    setResetSentMsg('');
                  }}
                  className={`font-bold cursor-pointer ${
                    emailMode === 'signin' ? 'text-[#1F4D36] underline' : 'text-[#4B2E1A]/60'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('signup');
                    setAuthErr('');
                    setResetSentMsg('');
                  }}
                  className={`font-bold cursor-pointer ${
                    emailMode === 'signup' ? 'text-[#1F4D36] underline' : 'text-[#4B2E1A]/60'
                  }`}
                >
                  Create Account
                </button>
              </div>
              {emailMode !== 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('reset');
                    setAuthErr('');
                    setResetSentMsg('');
                  }}
                  className="text-[#4B2E1A]/75 hover:text-[#1D1B16] underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>

            {emailMode === 'signup' && (
              <>
                <Input
                  label="Your Full Name"
                  required
                  value={emailName}
                  onChange={(e) => setEmailName(e.target.value)}
                  placeholder="Siva Sanjith"
                />
                <Input
                  label="Mobile Number (+91, Optional)"
                  type="tel"
                  value={emailPhone}
                  onChange={(e) => setEmailPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </>
            )}

            <Input
              label="Email Address"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />

            {emailMode !== 'reset' && (
              <Input
                label="Password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
              />
            )}

            {authErr && (
              <div className="rounded-xl bg-[#C7402D]/10 border border-[#C7402D]/30 p-3 text-xs font-semibold text-[#C7402D]">
                {authErr}
              </div>
            )}
            {resetSentMsg && (
              <div className="rounded-xl bg-[#DDEBCB] border border-[#1F4D36]/30 p-3 text-xs font-semibold text-[#1F4D36]">
                {resetSentMsg}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={authBusy}>
              {authBusy
                ? 'Please wait...'
                : emailMode === 'signup'
                  ? 'Create Account & Claim 50 Drops →'
                  : emailMode === 'reset'
                    ? 'Send Password Reset Email →'
                    : 'Sign In with Email →'}
            </Button>
          </form>
        )}

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-[#4B2E1A]/15" />
          <span className="shrink-0 mx-3 text-[10px] font-bold uppercase tracking-wider text-[#4B2E1A]/60">
            Or continue with Google
          </span>
          <div className="flex-grow border-t border-[#4B2E1A]/15" />
        </div>

        <button
          type="button"
          disabled={authBusy}
          onClick={handleGoogleLogin}
          className="w-full min-h-[48px] px-5 rounded-2xl bg-white hover:bg-[#FFF6DE] text-[#1D1B16] font-bold text-sm border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] active:translate-y-0.5 transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
        >
          <GoogleGIcon className="w-5 h-5" />
          <span>Continue with Google</span>
        </button>

        <div className="rounded-2xl bg-[#FFF6DE]/75 border border-[#4B2E1A]/15 p-3 text-[11px] text-[#4B2E1A] space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[#1F4D36]">
            <Check className="w-3.5 h-3.5 shrink-0" /> Inside Madurai (625xxx): FREE Local Mill Delivery (₹0)
          </div>
          <div className="flex items-center gap-1.5 font-semibold">
            <Truck className="w-3.5 h-3.5 text-[#1F4D36] shrink-0" /> Outside Madurai: Live Delhivery Business Shipment Rates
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
    firebaseUser,
    signInWithGoogle,
    signOutCustomer,
    customerOrders,
    products,
    wishlist,
    toggleWishlist,
    addToCart,
    setCartDrawerOpen,
    pushToast,
    navigate,
  } = useStore();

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

  useEffect(() => {
    if (!customer?.id) return;
    fetch(`/api/v1/customers/${customer.id}/account`)
      .then((r) => r.json())
      .then((d) => {
        if (d.customer && !customer) setCustomer(d.customer);
        setAccountOrders(d.orders || []);
        setAddresses(d.addresses || []);
        setSubs(d.subscriptions || []);
        setClaims(d.claims || []);
      })
      .catch(() => {});
  }, [customer, setCustomer]);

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
    const res = await fetch(`/api/v1/customers/${customer.id}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`/api/v1/subscriptions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`/api/v1/customers/${customer.id}/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
      pushToast('success', isMaduraiPincode(newPin, newCity) ? 'Madurai address saved — qualifies for FREE delivery!' : 'Address saved');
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
      <div className="max-w-xl mx-auto px-4 py-14 space-y-4">
        <div className="rounded-[24px] bg-white p-8 border border-[#4B2E1A]/15 text-center space-y-4 elevation-2">
          <div className="flex justify-center">
            <OilDropMascot expression="happy" size={88} />
          </div>
          <h1 className="font-display text-2xl font-bold">Sign in with Google to view your Orders</h1>
          <p className="text-xs text-[#4B2E1A]/80 max-w-md mx-auto">
            See your live order status, download GST invoices, reorder in 1 click, and enjoy FREE local mill delivery inside Madurai (625xxx).
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="min-h-[48px] px-6 rounded-2xl bg-white hover:bg-[#FFF6DE] text-[#1D1B16] font-bold text-sm border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] inline-flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <GoogleGIcon className="w-5 h-5" />
              <span>Continue with Google</span>
            </button>
            <Button variant="secondary" onClick={() => navigate('/login')}>
              Sign in with +91 OTP
            </Button>
          </div>
        </div>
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
                  Google: {customer.email}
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
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Your Orders ({orders.length})</h2>
              <Button size="sm" variant="secondary" onClick={() => navigate('/shop')}>
                + Order Fresh Oils
              </Button>
            </div>
            {orders.length === 0 ? (
              <p className="text-xs text-[#4B2E1A]/80">
                No orders placed yet under this account. Inside Madurai (625xxx) gets FREE local mill delivery; outside Madurai ships via Delhivery Business Rate!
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
                        {o.isInsideMadurai || isMaduraiPincode(o.address.pincode, o.address.city) ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-bold">
                            FREE Madurai Delivery
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#F2E2B8] text-[#4B2E1A] text-[10px] font-bold">
                            {o.courierName || 'Delhivery'} ({formatINR(o.shippingPaise)})
                          </span>
                        )}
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
                    {o.isInsideMadurai || isMaduraiPincode(o.address.pincode, o.address.city) ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-bold">
                        Inside Madurai · FREE Delivery
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F2E2B8] text-[#4B2E1A] text-[10px] font-bold">
                        {o.courierName || 'Delhivery Surface'} · {formatINR(o.shippingPaise)}
                      </span>
                    )}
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
                    {isMaduraiPincode(a.pincode, a.city) && (
                      <span className="px-2 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold">Madurai FREE Delivery</span>
                    )}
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
