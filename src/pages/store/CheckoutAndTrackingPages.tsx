import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Camera,
  Check,
  Copy,
  FileText,
  Gift,
  MessageCircle,
  Package,
  Truck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  calculatePriceAndDiscounts,
  formatINR,
  getVariantImage,
  isValidPincode,
  normalizeIndianPhone,
} from '../../shared/businessRules';
import { isMaduraiPincode } from '../../shared/delhiveryRates';
import type { Order } from '../../shared/types';
import { OilDropMascot } from '../../components/Mascot';
import { BottleFillProgress, SeedBurst, TruckOnTimeline } from '../../components/SignatureAnimations';
import { Button, EmptyState, ErrorState, Input, Modal } from '../../components/UI';

/* ==================== 3-STEP CHECKOUT PAGE ==================== */
export const CheckoutPage: React.FC = () => {
  const {
    lang,
    products,
    siteConfig,
    shippingRule,
    cart,
    clearCart,
    appliedCoupon,
    setAppliedCoupon,
    customer,
    setCustomer,
    firebaseUser,
    signInWithGoogle,
    sendPhoneOtp,
    verifyPhoneOtp,
    setLoginGateOpen,
    deliveryPincode,
    setDeliveryPincode,
    addresses,
    setLastOrderPlaced,
    pushToast,
    navigate,
  } = useStore();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [phone, setPhone] = useState(customer?.phone || '');
  const [name, setName] = useState(customer?.name || '');
  const [otpSent, setOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpVerified, setOtpVerified] = useState(!!customer);
  const [confirmationResult, setConfirmationResult] = useState<Awaited<ReturnType<typeof sendPhoneOtp>>['confirmationResult'] | null>(null);

  const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
  const [line1, setLine1] = useState(defaultAddr?.line1 || '');
  const [city, setCity] = useState(defaultAddr?.city || (isMaduraiPincode(deliveryPincode) ? 'Madurai' : 'Chennai'));
  const [stateName, setStateName] = useState(defaultAddr?.state || 'Tamil Nadu');
  const [pincode, setPincode] = useState(defaultAddr?.pincode || deliveryPincode || '625001');
  const [giftMessage, setGiftMessage] = useState('');

  useEffect(() => {
    if (customer) {
      if (!name) setName(customer.name);
      if (!phone && !customer.phone.startsWith('+910000')) setPhone(customer.phone);
      setOtpVerified(true);
    }
  }, [customer, name, phone]);

  // Step 2: Courier rates
  const [rates, setRates] = useState<Array<{ code: string; name: string; ratePaise: number; estimatedDays: number; estimatedDate: string; isCheapest?: boolean; isFastest?: boolean }>>([]);
  const [selectedCourierName, setSelectedCourierName] = useState('Madurai Local Mill Delivery (FREE)');
  const [selectedShippingPaise, setSelectedShippingPaise] = useState<number | undefined>(undefined);
  const [useWallet, setUseWallet] = useState(false);
  const [usePoints, setUsePoints] = useState(false);
  const [couponInput, setCouponInput] = useState(appliedCoupon);

  // Step 3: Order Confirmation & Reservation
  const [reservationId, setReservationId] = useState<string | undefined>(undefined);
  const [processingOverlay, setProcessingOverlay] = useState(false);
  const [orderError, setOrderError] = useState('');

  const breakdown = useMemo(() => {
    if (!shippingRule) return null;
    return calculatePriceAndDiscounts({
      lines: cart,
      products,
      flashSales: siteConfig?.flashSales || [],
      combos: siteConfig?.combos || [],
      coupons: siteConfig?.coupons || [],
      couponCode: appliedCoupon,
      customer,
      useWalletPaise: useWallet && customer ? customer.walletPaise : 0,
      usePoints: usePoints && customer ? customer.auraPoints : 0,
      pointValuePaise: 100,
      shippingRule,
      selectedShippingPaise,
      isCod: false,
      stateCode: stateName,
      roundOffTotal: true,
      pincode,
      city,
    });
  }, [cart, products, siteConfig, appliedCoupon, customer, useWallet, usePoints, shippingRule, selectedShippingPaise, stateName, pincode, city]);

  const sendOtp = async () => {
    setOtpBusy(true);
    try {
      const res = await sendPhoneOtp(phone, 'checkout-recaptcha-container');
      setConfirmationResult(res.confirmationResult);
      setOtpSent(true);
    } catch {
      // toast handled by sendPhoneOtp
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (!confirmationResult) {
      pushToast('error', 'Please tap Send SMS OTP first.');
      return;
    }
    setOtpBusy(true);
    try {
      await verifyOtpFlow();
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtpFlow = async () => {
    if (!confirmationResult) return;
    await verifyPhoneOtp(confirmationResult, otpInput, name);
    setOtpVerified(true);
  };

  const goToStep2 = async () => {
    if (!normalizeIndianPhone(phone)) {
      pushToast('error', 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!name.trim() || !line1.trim() || !city.trim() || !isValidPincode(pincode)) {
      pushToast('error', 'Please complete delivery name, address, city, and valid 6-digit pincode.');
      return;
    }

    // Reserve stock atomically (10 mins)
    const startRes = await fetch('/api/v1/checkout/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': `start-${cart.map((c) => `${c.variantId}:${c.qty}`).join('-')}-${pincode}`,
      },
      body: JSON.stringify({ lines: cart }),
    });
    const startData = await startRes.json();
    if (!startRes.ok) {
      pushToast('error', startData.message || 'Some stock is no longer available.');
      return;
    }
    setReservationId(startData.reservationId);

    const rateRes = await fetch('/api/v1/shipping/rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pincode,
        city,
        lines: cart,
        subtotalPaise: breakdown?.subtotalPaise || 0,
        isCod: false,
      }),
    });
    const rateData = await rateRes.json();
    setRates(rateData.options || []);
    if (rateData.options?.[0]) {
      setSelectedCourierName(rateData.options[0].name);
      setSelectedShippingPaise(rateData.options[0].ratePaise);
    }
    setStep(2);
  };

  const finalizeOrder = async () => {
    const res = await fetch('/api/v1/checkout/confirm', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': `confirm-${Date.now()}-${reservationId || 'direct'}`,
      },
      body: JSON.stringify({
        reservationId,
        lines: cart,
        customerId: customer?.id,
        uid: firebaseUser?.uid || customer?.uid,
        customerEmail: firebaseUser?.email || customer?.email,
        phone,
        customerName: name,
        address: {
          id: defaultAddr?.id || `addr-${Date.now()}`,
          customerId: customer?.id || '',
          name,
          phone,
          line1,
          city,
          state: stateName,
          pincode,
          isDefault: true,
        },
        paymentMethod: 'direct',
        couponCode: appliedCoupon,
        useWalletPaise: useWallet && customer ? customer.walletPaise : 0,
        usePoints: usePoints && customer ? customer.auraPoints : 0,
        selectedCourierName,
        selectedShippingPaise,
        giftMessage,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setOrderError(data.message || 'Order could not be confirmed. Your cart is safely kept.');
      setProcessingOverlay(false);
      return;
    }
    if (data.customer) setCustomer(data.customer);
    setLastOrderPlaced(data.order);
    clearCart();
    setProcessingOverlay(false);
    navigate(`/order-success/${data.order.orderNumber}`);
  };

  const handleConfirmOrder = async () => {
    setOrderError('');
    setProcessingOverlay(true);
    try {
      await finalizeOrder();
    } catch {
      setProcessingOverlay(false);
      setOrderError('Network error while confirming order. Please retry safely.');
    }
  };

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <EmptyState
          title="Your checkout cart is empty"
          description="Add cold-pressed oils to proceed to delivery and order confirmation."
          actionLabel="Browse Oils"
          onAction={() => navigate('/shop')}
        />
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-8">
      {/* Animated Top Progress Bar */}
      <div className="mb-8">
        <div className="flex items-center justify-between text-xs font-bold mb-2">
          {[
            { s: 1, label: '1. Contact & Address' },
            { s: 2, label: '2. Courier Selection' },
            { s: 3, label: '3. Review & Confirm' },
          ].map((it) => (
            <span key={it.s} className={step >= it.s ? 'text-[#1F4D36]' : 'text-[#4B2E1A]/45'}>
              {it.label}
            </span>
          ))}
        </div>
        <div className="h-2.5 w-full rounded-full bg-[#F2E2B8] overflow-hidden">
          <div className="h-full bg-[#1F4D36] transition-all duration-300" style={{ width: `${(step / 3) * 100}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Steps */}
        <div className="lg:col-span-7 space-y-6">
          {step === 1 && (
            <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="font-display text-2xl font-bold">Contact & Delivery Address</h1>
                {!customer && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setLoginGateOpen(true)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Sign In (Phone / Email)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithGoogle()}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-[#FFF6DE] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Google Sign-In</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="Mobile Number (+91)" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
                <Input label="Full Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer full name" />
              </div>

              {!otpVerified && (
                <div className="rounded-2xl bg-[#FFF6DE] p-4 border border-[#4B2E1A]/15 flex flex-wrap items-end gap-2">
                  <div id="checkout-recaptcha-container" />
                  {!otpSent ? (
                    <Button type="button" variant="secondary" size="sm" disabled={otpBusy} onClick={sendOtp}>
                      {otpBusy ? 'Sending SMS...' : 'Verify Mobile via Firebase SMS OTP (+50 Aura Drops)'}
                    </Button>
                  ) : (
                    <>
                      <Input
                        label="Enter 6-digit SMS OTP"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6-digit SMS code"
                        className="w-48"
                      />
                      <Button type="button" size="sm" disabled={otpBusy} onClick={verifyOtp}>
                        {otpBusy ? 'Verifying...' : 'Verify SMS OTP'}
                      </Button>
                    </>
                  )}
                </div>
              )}

              <Input label="House / Street / Apartment" value={line1} onChange={(e) => setLine1(e.target.value)} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
                <Input label="State" value={stateName} onChange={(e) => setStateName(e.target.value)} />
                <Input
                  label="6-Digit Pincode"
                  value={pincode}
                  maxLength={6}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setPincode(clean);
                    setDeliveryPincode(clean);
                    if (clean.startsWith('625')) setCity('Madurai');
                  }}
                />
              </div>

              {/* Live Madurai FREE Delivery vs Delhivery Business Rate Banner */}
              <div
                className={`rounded-2xl p-3.5 border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  isMaduraiPincode(pincode, city)
                    ? 'bg-[#DDEBCB]/65 border-[#1F4D36] text-[#1F4D36]'
                    : 'bg-[#FFF6DE] border-[#4B2E1A]/20 text-[#1D1B16]'
                }`}
              >
                {isMaduraiPincode(pincode, city) ? (
                  <div className="flex items-center gap-2 font-bold">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Inside Madurai ({pincode}) — FREE Local Mill Delivery (₹0 · 1 Day)!</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#1F4D36] shrink-0" />
                    <span>
                      Outside Madurai ({pincode}) · <strong>{breakdown?.delhiveryZoneLabel || 'Delhivery Business Surface'}</strong>:{' '}
                      <strong className="text-[#1F4D36]">
                        {breakdown ? (breakdown.shippingPaise === 0 ? 'FREE' : formatINR(breakdown.shippingPaise)) : ''}
                      </strong>{' '}
                      <span className="text-[11px] text-[#4B2E1A]/75">(incl. 18% GST · {breakdown?.billableWeightGrams || 500}g)</span>
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPincode('625001');
                      setDeliveryPincode('625001');
                      setCity('Madurai');
                      setStateName('Tamil Nadu');
                    }}
                    className="px-2 py-0.5 rounded-full bg-white border border-[#1F4D36]/30 text-[10px] font-bold cursor-pointer"
                  >
                    625001 Madurai
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPincode('600001');
                      setDeliveryPincode('600001');
                      setCity('Chennai');
                      setStateName('Tamil Nadu');
                    }}
                    className="px-2 py-0.5 rounded-full bg-white border border-[#4B2E1A]/25 text-[10px] font-bold cursor-pointer"
                  >
                    600001 Chennai
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <Button size="lg" className="w-full" onClick={goToStep2}>
                  Continue to Courier Rates →
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold">Select Courier Partner</h2>
                <button type="button" onClick={() => setStep(1)} className="text-xs font-bold underline text-[#1F4D36] cursor-pointer">
                  Edit Address
                </button>
              </div>

              {/* Courier Options */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase text-[#4B2E1A]/75">Select Courier Partner to {pincode}</p>
                {rates.map((r) => (
                  <label
                    key={r.code}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer ${
                      selectedCourierName === r.name ? 'bg-[#DDEBCB]/45 border-[#1F4D36]' : 'bg-[#FFF6DE]/40 border-[#4B2E1A]/15'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="courier"
                        checked={selectedCourierName === r.name}
                        onChange={() => {
                          setSelectedCourierName(r.name);
                          setSelectedShippingPaise(r.ratePaise);
                        }}
                        className="accent-[#1F4D36]"
                      />
                      <div>
                        <div className="text-sm font-bold flex items-center gap-2">
                          <span>{r.name}</span>
                          {r.isFastest && <span className="px-2 py-0.5 rounded-full bg-[#E3A21A] text-[10px]">Fastest</span>}
                          {r.isCheapest && <span className="px-2 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px]">Best Value</span>}
                        </div>
                        <div className="text-xs text-[#4B2E1A]/75">Est. arrival: {r.estimatedDate} ({r.estimatedDays} days)</div>
                      </div>
                    </div>
                    <span className="font-bold text-sm tabular-nums">{r.ratePaise === 0 ? 'FREE' : formatINR(r.ratePaise)}</span>
                  </label>
                ))}
              </div>

              {/* Gift Note */}
              <div className="rounded-2xl bg-[#FFF6DE]/60 p-4 border border-[#4B2E1A]/15 space-y-2">
                <label className="text-xs font-bold flex items-center gap-1.5 text-[#4B2E1A]">
                  <Gift className="w-4 h-4 text-[#C7402D]" /> Add a Free Handwritten Gift Message (Optional)
                </label>
                <input
                  type="text"
                  value={giftMessage}
                  onChange={(e) => setGiftMessage(e.target.value)}
                  placeholder="Warm Deepavali wishes from Madurai!"
                  className="w-full min-h-[42px] px-4 rounded-xl bg-white border border-[#4B2E1A]/20 text-sm"
                />
              </div>

              <Button size="lg" className="w-full" onClick={() => setStep(3)}>
                Review & Confirm Order →
              </Button>
            </div>
          )}

          {step === 3 && (
            <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold">Review & Complete Order</h2>
                <button type="button" onClick={() => setStep(2)} className="text-xs font-bold underline text-[#1F4D36] cursor-pointer">
                  Change Courier
                </button>
              </div>

              <div className="rounded-2xl bg-[#FFF6DE] p-4 text-sm space-y-1">
                <div className="font-bold">{name} ({phone})</div>
                <div>{line1}, {city}, {stateName} - {pincode}</div>
                <div className="text-xs text-[#1F4D36] font-semibold pt-1">
                  Courier: {selectedCourierName}
                </div>
                {giftMessage && <div className="text-xs text-[#C7402D] font-semibold">Gift Note: “{giftMessage}”</div>}
              </div>

              {orderError && (
                <ErrorState
                  title="Order confirmation failed"
                  message={orderError}
                  onRetry={() => {
                    setOrderError('');
                  }}
                />
              )}

              <Button size="lg" className="w-full" onClick={handleConfirmOrder}>
                <Check className="w-4 h-4" />
                {`Confirm Order (${breakdown ? formatINR(breakdown.totalPaise) : ''})`}
              </Button>
            </div>
          )}
        </div>

        {/* Always Visible Order Summary */}
        <aside className="lg:col-span-5 rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 elevation-1 space-y-4 lg:sticky lg:top-[84px]">
          <h3 className="font-display text-xl font-bold">Order Summary ({cart.reduce((s, c) => s + c.qty, 0)} items)</h3>

          <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
            {cart.map((line) => {
              const p = products.find((pr) => pr.id === line.productId);
              const v = p?.variants.find((vr) => vr.id === line.variantId);
              if (!p || !v) return null;
              return (
                <div key={v.id} className="flex items-center gap-3 text-xs">
                  <img src={getVariantImage(p, v)} alt={`${p.nameEn} ${v.sizeLabel}`} className="w-12 h-12 rounded-xl object-contain bg-[#F8F1DF] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold truncate">{lang === 'ta' ? p.nameTa : p.nameEn}</div>
                    <div className="text-[#4B2E1A]/75">{v.sizeLabel} × {line.qty}</div>
                  </div>
                  <div className="font-bold tabular-nums">{formatINR(v.pricePaise * line.qty)}</div>
                </div>
              );
            })}
          </div>

          {/* Coupon & Loyalty Toggles */}
          <div className="flex gap-2 pt-2 border-t border-[#F2E2B8]">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="Coupon (AURA10)"
              className="flex-1 min-h-[40px] px-3 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold uppercase"
            />
            <Button type="button" size="sm" variant="secondary" onClick={() => setAppliedCoupon(couponInput.trim().toUpperCase())}>
              Apply
            </Button>
          </div>

          {customer && (customer.walletPaise > 0 || customer.auraPoints > 0) && (
            <div className="space-y-2 text-xs bg-[#DDEBCB]/40 p-3 rounded-2xl">
              {customer.walletPaise > 0 && (
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Use Wallet Balance ({formatINR(customer.walletPaise)})</span>
                  <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} className="accent-[#1F4D36]" />
                </label>
              )}
              {customer.auraPoints > 0 && (
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Redeem {customer.auraPoints} Aura Drops ({formatINR(customer.auraPoints * 100)})</span>
                  <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="accent-[#1F4D36]" />
                </label>
              )}
            </div>
          )}

          {breakdown && (
            <div className="pt-3 border-t border-[#F2E2B8] space-y-1.5 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatINR(breakdown.subtotalPaise)}</span></div>
              {breakdown.comboDiscountPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]"><span>{breakdown.appliedComboLabel}</span><span>-{formatINR(breakdown.comboDiscountPaise)}</span></div>
              )}
              {breakdown.couponDiscountPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]"><span>Coupon ({breakdown.appliedCouponCode})</span><span>-{formatINR(breakdown.couponDiscountPaise)}</span></div>
              )}
              {breakdown.walletUsedPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]"><span>Wallet Used</span><span>-{formatINR(breakdown.walletUsedPaise)}</span></div>
              )}
              {breakdown.pointsDiscountPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]"><span>Aura Drops ({breakdown.pointsUsed})</span><span>-{formatINR(breakdown.pointsDiscountPaise)}</span></div>
              )}
              <div className="flex justify-between">
                <span>
                  {breakdown.isInsideMadurai
                    ? `Madurai Local Mill Delivery (${pincode})`
                    : `Delhivery Shipping (${pincode})`}
                </span>
                <span className="font-bold text-[#1F4D36]">{breakdown.shippingPaise === 0 ? 'FREE' : formatINR(breakdown.shippingPaise)}</span>
              </div>
              <div className="flex justify-between text-xs text-[#4B2E1A]/75">
                <span>GST Included (5%)</span><span>{formatINR(breakdown.taxPaise)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-2 border-t border-[#F2E2B8]">
                <span>Total</span>
                <span className="tabular-nums">{formatINR(breakdown.totalPaise)}</span>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Bottle Filling Payment Overlay */}
      <Modal open={processingOverlay} onClose={() => {}} title="Completing Your Fresh Order">
        <div className="py-6 flex flex-col items-center text-center gap-4">
          <BottleFillProgress label="Sealing your order & GST invoice... Do not close this page." />
        </div>
      </Modal>
    </div>
  );
};

/* ==================== ORDER SUCCESS PAGE ==================== */
export const OrderSuccessPage: React.FC<{ orderNumber: string }> = ({ orderNumber }) => {
  const { lastOrderPlaced, navigate, pushToast } = useStore();
  const [order, setOrder] = useState<Order | null>(lastOrderPlaced?.orderNumber === orderNumber ? lastOrderPlaced : null);
  const [burst, setBurst] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setBurst(false), 2200);
    if (!order) {
      fetch(`/api/v1/orders/${orderNumber}/track`)
        .then((r) => r.json())
        .then((d) => d.order && setOrder(d.order))
        .catch(() => {});
    }
    return () => clearTimeout(t);
  }, [order, orderNumber]);

  const copyNum = () => {
    navigator.clipboard?.writeText(orderNumber);
    pushToast('success', `Copied ${orderNumber}`);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 text-center">
      <SeedBurst active={burst} />
      <div className="rounded-[24px] bg-white p-8 border border-[#4B2E1A]/15 elevation-2 space-y-5">
        <div className="flex justify-center">
          <OilDropMascot expression="celebrating" size={120} />
        </div>
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-xs font-bold">
          <Check className="w-4 h-4" /> Order Confirmed
        </span>
        <h1 className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16]">Vanakkam! Your fresh oil is queued for packing</h1>
        <p className="text-sm text-[#4B2E1A]">
          Order Number:{' '}
          <button type="button" onClick={copyNum} className="inline-flex items-center gap-1.5 font-mono font-bold text-[#1F4D36] underline cursor-pointer">
            {orderNumber} <Copy className="w-3.5 h-3.5" />
          </button>
        </p>

        {order && (
          <div className="rounded-2xl bg-[#FFF6DE] p-4 text-left text-sm space-y-1.5">
            <div className="flex justify-between font-bold"><span>Order Total</span><span>{formatINR(order.totalPaise)}</span></div>
            <div className="flex justify-between text-xs text-[#4B2E1A]/80"><span>Courier</span><span>{order.courierName || 'Shiprocket Express'}</span></div>
            <div className="flex justify-between text-xs text-[#1F4D36] font-semibold"><span>Aura Drops Earned</span><span>+{Math.floor(order.totalPaise / 1000)} Drops</span></div>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button size="lg" onClick={() => navigate(`/track?order=${orderNumber}`)}>
            <Truck className="w-4 h-4" /> Track My Order
          </Button>
          <a
            href={`/api/v1/orders/${order?.id || orderNumber}/invoice`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-full bg-[#F2E2B8] text-[#1D1B16] text-sm font-bold border border-[#4B2E1A]/20"
          >
            <FileText className="w-4 h-4" /> GST Invoice
          </a>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Just ordered fresh cold-pressed oil from Aura Chekku Oil Mill! Order: ${orderNumber}`)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-sm font-bold"
          >
            <MessageCircle className="w-4 h-4" /> Share on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
};

/* ==================== TRACK ORDER PAGE ==================== */
const TIMELINE_STEPS = [
  { key: 'confirmed', label: 'Confirmed', pct: 24 },
  { key: 'packed', label: 'Packed', pct: 44 },
  { key: 'shipped', label: 'Shipped', pct: 64 },
  { key: 'out_for_delivery', label: 'Out for delivery', pct: 84 },
  { key: 'delivered', label: 'Delivered', pct: 100 },
];

export const TrackOrderPage: React.FC = () => {
  const { pushToast } = useStore();
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const [orderNum, setOrderNum] = useState(params.get('order') || '');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  // Leakage / Damage claim modal
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimType, setClaimType] = useState<'leak' | 'damaged' | 'wrong_item' | 'not_delivered'>('leak');
  const [claimDesc, setClaimDesc] = useState('');

  const lookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const url = `/api/v1/orders/${encodeURIComponent(orderNum.trim())}/track${phone ? `?phone=${encodeURIComponent(phone)}` : ''}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        setOrder(null);
        setErr(data.message || 'Order not found');
      } else {
        setOrder(data.order);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (orderNum.trim()) lookup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to real-time WebSocket updates for this order room
  useEffect(() => {
    if (!order) return;
    const host = window.location.hostname;
    if (host.endsWith('.vercel.app') || host.endsWith('.tmp.now') || host.endsWith('.now.sh')) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?rooms=order:${order.orderNumber}`);
    ws.onmessage = (m) => {
      try {
        const evt = JSON.parse(m.data);
        if (evt.type === 'order.status_changed' && evt.payload?.orderNumber === order.orderNumber) {
          setOrder(evt.payload);
          pushToast('info', `Order ${order.orderNumber} updated to ${evt.payload.status.replace(/_/g, ' ')}`);
        }
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [order?.orderNumber, pushToast]);

  const handleCancelOrder = async () => {
    if (!order) return;
    const res = await fetch(`/api/v1/orders/${order.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Cancelled by customer from Track page' }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setOrder(d.order);
    pushToast('success', 'Order cancelled and stock restored.');
  };

  const submitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    const res = await fetch(`/api/v1/orders/${order.id}/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: claimType, description: claimDesc }),
    });
    if (res.ok) {
      setClaimOpen(false);
      setClaimDesc('');
      pushToast('success', 'Leakage/damage claim sent! Our Madurai team will reply shortly.');
    }
  };

  const activeIdx = order ? TIMELINE_STEPS.findIndex((s) => s.key === order.status) : -1;
  const pct = activeIdx >= 0 ? TIMELINE_STEPS[activeIdx].pct : order?.status === 'pending_payment' ? 10 : 50;

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-10 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Track Your Order & Courier Parcel</h1>
        <p className="text-sm text-[#4B2E1A]/80 mt-1">Enter your Aura Chekku Oil Mill order number from your confirmation SMS or email.</p>
      </div>

      <form onSubmit={lookup} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15 flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={orderNum}
          onChange={(e) => setOrderNum(e.target.value)}
          placeholder="Order Number (e.g. AURA-2026-1046)"
          className="flex-1 min-h-[44px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-sm font-mono font-bold uppercase"
        />
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (optional)"
          className="sm:w-48 min-h-[44px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-sm"
        />
        <Button type="submit" loading={loading}>Track Order</Button>
      </form>

      {err && <p className="text-sm font-semibold text-[#C7402D]">{err}</p>}

      {order && (
        <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 elevation-1 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F2E2B8] pb-4">
            <div>
              <span className="text-xs font-bold uppercase text-[#1F4D36]">{order.status.replace(/_/g, ' ')}</span>
              <h2 className="font-display text-2xl font-bold mt-0.5">{order.orderNumber}</h2>
              <p className="text-xs text-[#4B2E1A]/80 mt-1">
                Courier: <strong>{order.courierName || 'Assigning'}</strong> {order.awbNumber ? `· AWB: ${order.awbNumber}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/v1/orders/${order.id}/invoice`}
                target="_blank"
                rel="noreferrer"
                className="min-h-[40px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" /> GST Invoice
              </a>
              {['pending_payment', 'cod_pending_otp', 'confirmed'].includes(order.status) && (
                <Button size="sm" variant="danger" onClick={handleCancelOrder}>Cancel Order</Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setClaimOpen(true)}>
                <AlertTriangle className="w-3.5 h-3.5 text-[#C7402D]" /> Report Leakage / Damage
              </Button>
            </div>
          </div>

          {order.status !== 'cancelled' && (
            <div>
              <TruckOnTimeline progressPercent={pct} />
              <div className="grid grid-cols-5 gap-2 text-center text-[11px] font-semibold mt-2">
                {TIMELINE_STEPS.map((st, idx) => (
                  <div key={st.key} className={idx <= activeIdx ? 'text-[#1F4D36]' : 'text-[#4B2E1A]/45'}>
                    {st.label}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Event Timeline */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase text-[#4B2E1A]/75">Live Parcel Updates</h3>
            {order.events.slice().reverse().map((ev) => (
              <div key={ev.id} className="flex items-start gap-3 text-xs p-3 rounded-xl bg-[#FFF6DE]/60">
                <Package className="w-4 h-4 text-[#1F4D36] shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="font-semibold text-[#1D1B16]">{ev.message}</div>
                  <div className="text-[#4B2E1A]/70 mt-0.5">{ev.actorName} · {new Date(ev.createdAt).toLocaleString('en-IN')}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal open={claimOpen} onClose={() => setClaimOpen(false)} title="Report Bottle Leakage or Damage">
        <form onSubmit={submitClaim} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { v: 'leak' as const, l: 'Oil Leak' },
              { v: 'damaged' as const, l: 'Damaged Bottle' },
              { v: 'wrong_item' as const, l: 'Wrong Item' },
              { v: 'not_delivered' as const, l: 'Not Delivered' },
            ].map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setClaimType(o.v)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer ${
                  claimType === o.v ? 'bg-[#C7402D] text-[#FFF6DE]' : 'bg-white border border-[#4B2E1A]/20'
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
          <textarea
            required
            rows={3}
            value={claimDesc}
            onChange={(e) => setClaimDesc(e.target.value)}
            placeholder="Tell us what happened—we replace leaked bottles free of cost..."
            className="w-full rounded-2xl bg-white border border-[#4B2E1A]/25 p-3 text-sm"
          />
          <div className="rounded-xl bg-[#F2E2B8]/50 p-3 text-xs flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#1F4D36]" /> Sample bottle photo automatically attached for fast verification.
          </div>
          <Button type="submit" className="w-full">Submit Leakage Claim</Button>
        </form>
      </Modal>
    </div>
  );
};
