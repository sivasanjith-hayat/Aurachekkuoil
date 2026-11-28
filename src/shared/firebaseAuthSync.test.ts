import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCartSignature,
  buildFirestoreOrderPayload,
  buildFirestoreUserAddressPayload,
  buildFirestoreUserCartPayload,
  buildFirestoreUserProfilePayload,
  isFirebaseProviderUnavailableError,
  mapFirebaseAuthErrorMessage,
  resolveAuthProviderFromFirebase,
  sanitizeBlueprintId,
} from './firebaseAuthSync';
import type { Customer, Order } from './types';

const TS = Symbol('serverTimestamp');

const sampleCustomer: Customer = {
  id: 'cust-12345',
  name: 'Siva Sanjith',
  phone: '+919876543210',
  email: 'sivasanjith9894@gmail.com',
  photoURL: 'https://lh3.googleusercontent.com/photo.jpg',
  language: 'en',
  group: 'Regular',
  walletPaise: 5000,
  auraPoints: 120,
  referralCode: 'AURA1234',
  totalOrders: 3,
  totalSpentPaise: 240000,
  failedCodCount: 0,
  codAllowed: true,
  marketingConsent: true,
  blocked: false,
  notes: '',
  city: 'Madurai',
  pincode: '625001',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('firebaseAuthSync pure helpers', () => {
  it('sanitizes document IDs to match ^[a-zA-Z0-9_-]+$ and <= 128 chars', () => {
    assert.equal(sanitizeBlueprintId('uid-abc_123'), 'uid-abc_123');
    assert.equal(sanitizeBlueprintId('../../bad$id!'), '______bad_id_');
    assert.equal(sanitizeBlueprintId('a'.repeat(200)).length, 128);
  });

  it('builds blueprint-compliant UserProfile payload with clamped strings and serverTimestamp', () => {
    const payload = buildFirestoreUserProfilePayload({
      uid: 'firebaseUid_001',
      customer: { ...sampleCustomer, name: 'A'.repeat(250), auraPoints: -50 },
      authProvider: 'google',
      timestampToken: TS,
      includeCreatedAt: true,
    });
    assert.equal(payload.uid, 'firebaseUid_001');
    assert.equal(payload.name.length, 120);
    assert.equal(payload.auraPoints, 0);
    assert.equal(payload.authProvider, 'google');
    assert.equal(payload.createdAt, TS);
    assert.equal(payload.updatedAt, TS);
  });

  it('caps UserCart lines at 50 items and computes bounded itemsCount', () => {
    const oversized = Array.from({ length: 80 }, (_, idx) => ({
      productId: `prod-${idx}`,
      variantId: `var-${idx}`,
      qty: 2,
    }));
    const payload = buildFirestoreUserCartPayload({
      uid: 'uid_1',
      customerId: 'cust-1',
      lines: oversized,
      appliedCoupon: '  aura10  ',
      timestampToken: TS,
    });
    assert.equal(payload.lines.length, 50);
    assert.equal(payload.itemsCount, 100);
    assert.equal(payload.appliedCoupon, 'AURA10');
    assert.equal(payload.updatedAt, TS);
  });

  it('builds valid UserAddress payload with minimum 6-digit pincode fallback', () => {
    const payload = buildFirestoreUserAddressPayload({
      uid: 'uid_1',
      customerId: 'cust-1',
      address: {
        id: 'addr-1',
        customerId: 'cust-1',
        name: 'Siva',
        phone: '+919876543210',
        line1: '14 West Masi Street',
        city: 'Madurai',
        state: 'Tamil Nadu',
        pincode: '123',
        isDefault: true,
      },
      timestampToken: TS,
    });
    assert.equal(payload.pincode, '625001');
    assert.equal(payload.updatedAt, TS);
  });

  it('builds valid OrderRecord payload with bounded items and valid enums', () => {
    const mockOrder = {
      id: 'ord-100',
      orderNumber: 'AURA-2026-001',
      invoiceNumber: 'INV-2026-001',
      customerId: 'cust-12345',
      customerName: 'Siva',
      customerEmail: 'sivasanjith9894@gmail.com',
      customerPhone: '+919876543210',
      status: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'upi',
      subtotalPaise: 50000,
      shippingPaise: 0,
      taxPaise: 2500,
      totalPaise: 52500,
      courierName: 'Aura Express',
      source: 'website',
      address: {
        id: 'a1',
        customerId: 'cust-12345',
        label: 'Home',
        name: 'Siva',
        phone: '+919876543210',
        line1: 'Madurai',
        city: 'Madurai',
        state: 'Tamil Nadu',
        pincode: '625001',
        isDefault: true,
      },
      items: [
        {
          id: 'i1',
          productId: 'prod-groundnut',
          variantId: 'var-gn-1l',
          batchId: 'b1',
          batchNumber: 'B1',
          nameEn: 'Wood-Pressed Groundnut Oil',
          nameTa: 'கடலை எண்ணெய்',
          sizeLabel: '1L',
          image: '',
          qty: 2,
          unitPricePaise: 25000,
          costPaise: 15000,
          hsnCode: '1508',
          gstPercent: 5,
          taxPaise: 1250,
        },
      ],
      placedAt: '2026-11-26T00:00:00.000Z',
    } as unknown as Order;

    const payload = buildFirestoreOrderPayload({
      uid: 'uid_1',
      order: mockOrder,
      timestampToken: TS,
    });
    assert.equal(payload.id, 'ord-100');
    assert.equal(payload.uid, 'uid_1');
    assert.equal(payload.items.length, 1);
    assert.equal(payload.createdAt, TS);
  });

  it('classifies Firebase provider-disabled errors for seamless server fallback', () => {
    assert.equal(isFirebaseProviderUnavailableError({ code: 'auth/operation-not-allowed' }), true);
    assert.equal(isFirebaseProviderUnavailableError({ code: 'auth/billing-not-enabled' }), true);
    assert.equal(isFirebaseProviderUnavailableError({ code: 'auth/wrong-password' }), false);
    assert.equal(mapFirebaseAuthErrorMessage({ code: 'auth/popup-closed-by-user' }), 'Google sign-in popup was closed before finishing.');
    assert.equal(resolveAuthProviderFromFirebase(['google.com']), 'google');
    assert.equal(resolveAuthProviderFromFirebase(['phone']), 'phone');
    assert.equal(resolveAuthProviderFromFirebase(['password']), 'email');
  });

  it('produces order-independent cart signatures to stop snapshot echo loops', () => {
    const sigA = buildCartSignature(
      [
        { productId: 'p2', variantId: 'v2', qty: 1 },
        { productId: 'p1', variantId: 'v1', qty: 2 },
      ],
      'aura10'
    );
    const sigB = buildCartSignature(
      [
        { productId: 'p1', variantId: 'v1', qty: 2 },
        { productId: 'p2', variantId: 'v2', qty: 1 },
      ],
      ' AURA10 '
    );
    assert.equal(sigA, sigB);
  });
});
