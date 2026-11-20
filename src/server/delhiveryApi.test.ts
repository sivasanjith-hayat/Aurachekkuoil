import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from './seedData';
import {
  buildDelhiveryChargesUrl,
  buildDelhiveryCmuPayload,
  buildDelhiveryNdrPayload,
  buildDelhiveryWarehousePayload,
  encodeDelhiveryCmuFormBody,
  getDelhiveryBaseUrl,
  getDelhiveryConfig,
  mapDelhiveryStatusToInternal,
  parseDelhiveryChargesResponse,
  parseDelhiveryServiceabilityResponse,
  parseDelhiveryTrackingResponse,
} from './delhiveryApi';
import type { Order } from '../shared/types';

test('getDelhiveryBaseUrl and getDelhiveryConfig switch cleanly between staging and production', () => {
  assert.equal(getDelhiveryBaseUrl('production'), 'https://track.delhivery.com');
  assert.equal(getDelhiveryBaseUrl('staging'), 'https://staging-express.delhivery.com');

  const unconfigured = getDelhiveryConfig({ DELHIVERY_API_TOKEN: '', DELHIVERY_ENV: 'staging' });
  assert.equal(unconfigured.isConfigured, false);
  assert.equal(unconfigured.baseUrl, 'https://staging-express.delhivery.com');

  const configured = getDelhiveryConfig({
    DELHIVERY_API_TOKEN: 'live_token_abc123',
    DELHIVERY_ENV: 'production',
    DELHIVERY_CLIENT_NAME: 'AuraChekkuSurface',
    DELHIVERY_WAREHOUSE_NAME: 'Madurai Mill HQ',
  });
  assert.equal(configured.isConfigured, true);
  assert.equal(configured.clientName, 'AuraChekkuSurface');
  assert.equal(configured.warehouseName, 'Madurai Mill HQ');
});

test('parseDelhiveryServiceabilityResponse detects serviceable, ODA, and NSZ pincodes', () => {
  const ok = parseDelhiveryServiceabilityResponse('600001', {
    delivery_codes: [
      {
        postal_code: {
          pin: 600001,
          city: 'Chennai',
          district: 'Chennai',
          state_code: 'TN',
          pre_paid: 'Y',
          cod: 'Y',
          pickup: 'Y',
          repl: 'N',
          is_oda: 'N',
          max_amount: 50000,
          max_weight: 25000,
          remarks: '',
        },
      },
    ],
  });
  assert.equal(ok.serviceable, true);
  assert.equal(ok.prepaid, true);
  assert.equal(ok.stateCode, 'TN');
  assert.equal(ok.isOda, false);

  const nsz = parseDelhiveryServiceabilityResponse('999999', { delivery_codes: [] });
  assert.equal(nsz.serviceable, false);
  assert.match(nsz.remarks, /NSZ/i);
});

test('buildDelhiveryChargesUrl and parseDelhiveryChargesResponse convert Kinko freight quotes to paise', () => {
  const cfg = getDelhiveryConfig({
    DELHIVERY_API_TOKEN: 'tok_test',
    DELHIVERY_ENV: 'production',
    DELHIVERY_CLIENT_NAME: 'AuraMill',
  });
  const url = buildDelhiveryChargesUrl({
    originPin: '625001',
    destinationPin: '600001',
    weightGrams: 1120,
    mode: 'Surface',
    cfg,
  });
  assert.match(url, /^https:\/\/track\.delhivery\.com\/api\/kinko\/v1\/invoice\/charges\/\.json\?/);
  assert.match(url, /md=S/);
  assert.match(url, /o_pin=625001/);
  assert.match(url, /d_pin=600001/);
  assert.match(url, /cgm=1120/);

  const parsed = parseDelhiveryChargesResponse({
    originPin: '625001',
    destinationPin: '600001',
    mode: 'Surface',
    weightGrams: 1120,
    payload: [
      {
        total_amount: 94.4,
        gross_amount: 80,
        tax_data: { CGST: 7.2, SGST: 7.2, IGST: 0 },
        charged_weight: 1500,
        zone: 'B',
      },
    ],
  });
  assert.ok(parsed);
  assert.equal(parsed.totalAmountPaise, 9440);
  assert.equal(parsed.taxPaise, 1440);
  assert.equal(parsed.zone, 'B');
});

test('buildDelhiveryCmuPayload and encodeDelhiveryCmuFormBody format Prepaid B2C manifest correctly', () => {
  const seed = createSeedDatabase();
  const sampleOrder: Order = {
    id: 'ord-delh-1',
    orderNumber: 'AURA-2026-3001',
    invoiceNumber: 'INV-AURA-2026-3001',
    customerId: 'cust-1',
    customerName: 'Anitha Krishnan',
    customerPhone: '+919876543210',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Anitha Krishnan',
      phone: '+919876543210',
      line1: '22 Anna Salai',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600002',
      isDefault: true,
    },
    status: 'packed',
    paymentStatus: 'none',
    paymentMethod: 'direct',
    subtotalPaise: 39000,
    comboDiscountPaise: 0,
    couponDiscountPaise: 0,
    walletUsedPaise: 0,
    pointsUsed: 0,
    pointsDiscountPaise: 0,
    shippingPaise: 7600,
    codFeePaise: 0,
    taxableValuePaise: 37143,
    taxPaise: 1857,
    roundOffPaise: 0,
    totalPaise: 46600,
    source: 'website',
    notes: '',
    packingChecklist: { rightItems: true, leakProofSeal: true, packingPhotoUrl: '', invoiceInside: true },
    items: [
      {
        id: 'oi-1',
        productId: seed.products[0].id,
        variantId: seed.products[0].variants[0].id,
        batchId: seed.batches[0].id,
        batchNumber: seed.batches[0].batchNumber,
        nameEn: seed.products[0].nameEn,
        nameTa: seed.products[0].nameTa,
        sizeLabel: '1 L',
        image: seed.products[0].images[0],
        qty: 1,
        unitPricePaise: 39000,
        costPaise: 25000,
        hsnCode: '1513',
        gstPercent: 5,
        taxPaise: 1857,
      },
    ],
    events: [],
    placedAt: '2026-11-19T06:00:00.000Z',
    updatedAt: '2026-11-19T06:00:00.000Z',
  };

  const cmu = buildDelhiveryCmuPayload({
    order: sampleOrder,
    settings: seed.settings,
    weightGrams: 1120,
    boxSize: '12x12x28 cm',
    shippingMode: 'Surface',
    warehouseName: 'Aura Chekku Madurai Mill',
  });

  assert.equal(cmu.pickup_location.name, 'Aura Chekku Madurai Mill');
  assert.equal(cmu.pickup_location.pin_code, '625001');
  assert.equal(cmu.shipments.length, 1);
  assert.equal(cmu.shipments[0].order, 'AURA-2026-3001');
  assert.equal(cmu.shipments[0].payment_mode, 'Prepaid');
  assert.equal(cmu.shipments[0].cod_amount, 0);
  assert.equal(cmu.shipments[0].phone, '9876543210');

  const formBody = encodeDelhiveryCmuFormBody(cmu);
  assert.ok(formBody.startsWith('format=json&data='));
});

test('mapDelhiveryStatusToInternal and parseDelhiveryTrackingResponse map live scan statuses accurately', () => {
  assert.deepEqual(mapDelhiveryStatusToInternal('Delivered', 'DL'), {
    shipmentStatus: 'delivered',
    orderStatus: 'delivered',
  });
  assert.deepEqual(mapDelhiveryStatusToInternal('In Transit', 'UD'), {
    shipmentStatus: 'in_transit',
    orderStatus: 'shipped',
  });
  assert.deepEqual(mapDelhiveryStatusToInternal('Dispatched', 'UD'), {
    shipmentStatus: 'out_for_delivery',
    orderStatus: 'out_for_delivery',
  });
  assert.deepEqual(mapDelhiveryStatusToInternal('Pending', 'UD'), {
    shipmentStatus: 'failed_delivery',
    orderStatus: 'failed_delivery',
  });
  assert.deepEqual(mapDelhiveryStatusToInternal('Returned', 'RT'), {
    shipmentStatus: 'rto_received',
    orderStatus: 'rto_received',
  });

  const parsed = parseDelhiveryTrackingResponse({
    ShipmentData: [
      {
        Shipment: {
          AWB: '1490812345678',
          ReferenceNo: 'AURA-2026-3001',
          ExpectedDeliveryDate: '2026-11-22T00:00:00',
          Status: {
            Status: 'In Transit',
            StatusType: 'UD',
            StatusLocation: 'Chennai Hub (TN)',
            Instructions: 'Bag received at Chennai Gateway',
          },
          Scans: [
            {
              ScanDetail: {
                Scan: 'Manifested',
                ScanType: 'UD',
                ScannedLocation: 'Madurai Mill Hub',
                Instructions: 'Shipment manifested',
                ScanDateTime: '2026-11-19T10:00:00',
              },
            },
          ],
        },
      },
    ],
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].waybill, '1490812345678');
  assert.equal(parsed[0].mappedShipmentStatus, 'in_transit');
  assert.equal(parsed[0].scans.length, 1);
});

test('buildDelhiveryNdrPayload and buildDelhiveryWarehousePayload construct valid JSON structures', () => {
  const ndr = buildDelhiveryNdrPayload({
    waybill: '1490812345678',
    act: 'EDIT_DETAILS',
    name: 'Anitha K.',
    phone: '+91 98765 43210',
    add: '44 Mount Road, Chennai',
  });
  assert.equal(ndr.data[0].act, 'EDIT_DETAILS');
  assert.equal(ndr.data[0].phone, '9876543210');

  const seed = createSeedDatabase();
  const wh = buildDelhiveryWarehousePayload(seed.settings);
  assert.equal(wh.pin, '625001');
  assert.equal(wh.city, 'Madurai');
  assert.equal(wh.country, 'India');
});
