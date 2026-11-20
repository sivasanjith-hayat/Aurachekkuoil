import React, { useEffect, useState } from 'react';
import { CalendarClock, MapPin, PackageCheck, RefreshCw, Search, Warehouse } from 'lucide-react';
import { DELHIVERY_ORIGIN } from '../../shared/delhiveryRates';
import { Button, Input } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

interface DelhiveryEndpointInfo {
  name: string;
  method: string;
  path: string;
}

interface DelhiveryServerConfig {
  env: string;
  baseUrl: string;
  clientName: string;
  warehouseName: string;
  isConfigured: boolean;
  originPincode: string;
  webhookPath: string;
  endpoints: DelhiveryEndpointInfo[];
}

export const DelhiveryB2cToolsPanel: React.FC = () => {
  const { pushToast } = useStore();
  const { data, adminFetch, refreshAdmin } = useAdmin();

  const [cfg, setCfg] = useState<DelhiveryServerConfig | null>(null);

  // 1. Pincode Serviceability & Expected TAT
  const [svcPin, setSvcPin] = useState('600001');
  const [svcMode, setSvcMode] = useState<'Surface' | 'Express'>('Surface');
  const [svcBusy, setSvcBusy] = useState(false);
  const [svcResult, setSvcResult] = useState<{
    serviceable: boolean;
    city: string;
    stateCode: string;
    prepaid: boolean;
    pickup: boolean;
    isOda: boolean;
    remarks: string;
    tatDays?: number;
    expectedDeliveryDate?: string;
    source: string;
  } | null>(null);

  // 2. Pickup Request Scheduler (/fm/request/new/)
  const [pickupDate, setPickupDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pickupTime, setPickupTime] = useState('16:00:00');
  const [pickupCount, setPickupCount] = useState(5);
  const [pickupBusy, setPickupBusy] = useState(false);

  // 3. Warehouse Sync (/api/backend/clientwarehouse/create|edit)
  const [whName, setWhName] = useState('Aura Chekku Madurai Mill');
  const [whPhone, setWhPhone] = useState(data?.settings.supportPhone || '+919894012345');
  const [whAddress, setWhAddress] = useState(data?.settings.address || DELHIVERY_ORIGIN.address);
  const [whPin, setWhPin] = useState<string>(DELHIVERY_ORIGIN.pincode);
  const [whBusy, setWhBusy] = useState(false);

  // 4. Bulk Waybill Fetch (/waybill/api/bulk/json/)
  const [wbnCount, setWbnCount] = useState(5);
  const [wbnBusy, setWbnBusy] = useState(false);
  const [waybills, setWaybills] = useState<string[]>([]);

  // 5. Tracking Sync (/api/v1/packages/json/)
  const [trackAwb, setTrackAwb] = useState('');
  const [trackBusy, setTrackBusy] = useState(false);

  useEffect(() => {
    adminFetch('/api/v1/admin/shipping/delhivery/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok) {
          setCfg(d);
          if (d.warehouseName) setWhName(d.warehouseName);
        }
      })
      .catch(() => {});
  }, [adminFetch]);

  const checkServiceabilityAndTat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSvcBusy(true);
    try {
      const [sRes, tRes] = await Promise.all([
        fetch(`/api/v1/shipping/delhivery/serviceability?pincode=${encodeURIComponent(svcPin.trim())}`),
        fetch(`/api/v1/shipping/delhivery/tat?destinationPin=${encodeURIComponent(svcPin.trim())}&mode=${svcMode}`),
      ]);
      const sJson = await sRes.json();
      const tJson = await tRes.json();
      if (!sRes.ok) {
        pushToast('error', sJson.message || 'Invalid pincode');
        return;
      }
      setSvcResult({
        serviceable: Boolean(sJson.serviceable),
        city: sJson.city || sJson.district || '',
        stateCode: sJson.stateCode || '',
        prepaid: Boolean(sJson.prepaid),
        pickup: Boolean(sJson.pickup),
        isOda: Boolean(sJson.isOda),
        remarks: sJson.remarks || '',
        tatDays: tJson.tatDays,
        expectedDeliveryDate: tJson.expectedDeliveryDate,
        source: sJson.source || 'fallback_rate_card',
      });
    } finally {
      setSvcBusy(false);
    }
  };

  const schedulePickup = async (e: React.FormEvent) => {
    e.preventDefault();
    setPickupBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/shipping/delhivery/pickup', {
        method: 'POST',
        body: JSON.stringify({
          pickupLocation: whName,
          pickupDate,
          pickupTime,
          expectedPackageCount: pickupCount,
        }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        pushToast('success', d.message);
      } else {
        pushToast('error', d.message || 'Pickup request failed');
      }
    } finally {
      setPickupBusy(false);
    }
  };

  const syncWarehouse = async (mode: 'create' | 'edit') => {
    setWhBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/shipping/delhivery/warehouse', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          name: whName,
          phone: whPhone,
          address: whAddress,
          city: DELHIVERY_ORIGIN.city,
          pin: whPin,
        }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        pushToast('success', d.message);
      } else {
        pushToast('error', d.message || 'Warehouse sync failed');
      }
    } finally {
      setWhBusy(false);
    }
  };

  const fetchWaybills = async (e: React.FormEvent) => {
    e.preventDefault();
    setWbnBusy(true);
    try {
      const res = await adminFetch('/api/v1/admin/shipping/delhivery/waybills', {
        method: 'POST',
        body: JSON.stringify({ count: wbnCount }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setWaybills(d.waybills || []);
        pushToast('success', `Fetched ${d.waybills?.length || 0} Delhivery AWBs`);
      } else {
        pushToast('error', d.message || 'Waybill fetch failed');
      }
    } finally {
      setWbnBusy(false);
    }
  };

  const syncTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackBusy(true);
    try {
      const body = trackAwb.trim() ? { waybill: trackAwb.trim() } : {};
      const res = await adminFetch('/api/v1/admin/shipping/delhivery/track', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        await refreshAdmin();
        pushToast('success', `Synced ${d.results?.length || 0} Delhivery tracking record(s)`);
      } else {
        pushToast('error', d.message || 'Tracking sync failed');
      }
    } finally {
      setTrackBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Row 1: Serviceability + Expected TAT & Pickup Scheduler */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={checkServiceabilityAndTat} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
          <h2 className="font-display text-base font-bold flex items-center gap-1.5 text-[#1F4D36]">
            <MapPin className="w-4 h-4" /> Pincode Serviceability &amp; Expected TAT
          </h2>
          <p className="text-[11px] text-[#4B2E1A]/75">
            Queries Delhivery One <span className="font-mono">/c/api/pin-codes/json/</span> &amp;{' '}
            <span className="font-mono">/api/dc/expected_tat</span> from Origin {DELHIVERY_ORIGIN.pincode} (Madurai).
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <Input
              label="Destination Pincode"
              maxLength={6}
              value={svcPin}
              onChange={(e) => setSvcPin(e.target.value)}
            />
            <div>
              <label className="text-xs font-semibold text-[#4B2E1A]">Transit Mode</label>
              <select
                value={svcMode}
                onChange={(e) => setSvcMode(e.target.value as 'Surface' | 'Express')}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
              >
                <option value="Surface">Surface (S)</option>
                <option value="Express">Express Air (E)</option>
              </select>
            </div>
          </div>
          <Button type="submit" size="sm" disabled={svcBusy}>
            <Search className="w-3.5 h-3.5" /> {svcBusy ? 'Checking...' : 'Check Serviceability & EDD'}
          </Button>
          {svcResult && (
            <div className="p-3 rounded-lg bg-[#FFF6DE]/60 border border-[#4B2E1A]/15 space-y-1 font-mono text-[11px]">
              <div className={`font-bold ${svcResult.serviceable ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                {svcResult.serviceable ? 'SERVICEABLE' : 'NOT SERVICEABLE'} · {svcResult.city}{' '}
                {svcResult.stateCode ? `(${svcResult.stateCode})` : ''}
              </div>
              <div>
                Prepaid: <strong>{svcResult.prepaid ? 'YES' : 'NO'}</strong> · Pickup:{' '}
                <strong>{svcResult.pickup ? 'YES' : 'NO'}</strong> · ODA:{' '}
                <strong>{svcResult.isOda ? 'YES' : 'NO'}</strong>
              </div>
              {svcResult.expectedDeliveryDate && (
                <div>
                  Expected Delivery: <strong>{svcResult.expectedDeliveryDate}</strong> ({svcResult.tatDays}d TAT)
                </div>
              )}
              {svcResult.remarks && <div className="text-[#4B2E1A]/80">{svcResult.remarks}</div>}
            </div>
          )}
        </form>

        <form onSubmit={schedulePickup} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
          <h2 className="font-display text-base font-bold flex items-center gap-1.5 text-[#1F4D36]">
            <CalendarClock className="w-4 h-4" /> Schedule Warehouse Pickup Request
          </h2>
          <p className="text-[11px] text-[#4B2E1A]/75">
            Calls Delhivery One <span className="font-mono">POST /fm/request/new/</span> to dispatch a pickup executive to Madurai Mill.
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            <Input label="Pickup Date" type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} />
            <Input label="Time (HH:MM:SS)" value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} />
            <Input
              label="Expected Parcels"
              type="number"
              min={1}
              value={pickupCount}
              onChange={(e) => setPickupCount(Number(e.target.value))}
            />
          </div>
          <Button type="submit" size="sm" variant="forest" disabled={pickupBusy}>
            <PackageCheck className="w-3.5 h-3.5" /> {pickupBusy ? 'Scheduling...' : 'Request Delhivery Pickup'}
          </Button>
        </form>
      </div>

      {/* Row 2: Client Warehouse Sync & Waybill / Tracking Tools */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
          <h2 className="font-display text-base font-bold flex items-center gap-1.5 text-[#1F4D36]">
            <Warehouse className="w-4 h-4" /> Client Pickup Warehouse Sync
          </h2>
          <p className="text-[11px] text-[#4B2E1A]/75">
            Registers or updates your Madurai dispatch warehouse via{' '}
            <span className="font-mono">/api/backend/clientwarehouse/create/</span> &amp; <span className="font-mono">edit/</span>.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <Input label="Warehouse Name" value={whName} onChange={(e) => setWhName(e.target.value)} />
            <Input label="Warehouse Phone" value={whPhone} onChange={(e) => setWhPhone(e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <Input label="Street Address" value={whAddress} onChange={(e) => setWhAddress(e.target.value)} />
            </div>
            <Input label="Origin PIN" maxLength={6} value={whPin} onChange={(e) => setWhPin(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={whBusy} onClick={() => syncWarehouse('create')}>
              Register Warehouse
            </Button>
            <Button size="sm" variant="secondary" disabled={whBusy} onClick={() => syncWarehouse('edit')}>
              Update Existing Warehouse
            </Button>
          </div>
        </div>

        <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-4">
          <form onSubmit={fetchWaybills} className="space-y-2.5">
            <h2 className="font-display text-base font-bold text-[#1F4D36]">Pre-Fetch Bulk Waybills (AWB Pool)</h2>
            <div className="flex items-end gap-2.5">
              <div className="w-32">
                <Input
                  label="Waybill Count"
                  type="number"
                  min={1}
                  max={100}
                  value={wbnCount}
                  onChange={(e) => setWbnCount(Number(e.target.value))}
                />
              </div>
              <Button type="submit" size="sm" variant="secondary" disabled={wbnBusy}>
                {wbnBusy ? 'Fetching...' : 'Fetch AWBs'}
              </Button>
            </div>
            {waybills.length > 0 && (
              <div className="p-2.5 rounded-lg bg-[#FFF6DE]/60 border border-[#4B2E1A]/15 font-mono text-[11px] break-all">
                {waybills.join(', ')}
              </div>
            )}
          </form>

          <form onSubmit={syncTracking} className="pt-3 border-t border-[#4B2E1A]/12 space-y-2.5">
            <h2 className="font-display text-base font-bold flex items-center gap-1.5 text-[#1F4D36]">
              <RefreshCw className="w-4 h-4" /> Pull Live Delhivery Tracking Scans
            </h2>
            <div className="flex items-end gap-2.5">
              <div className="flex-1">
                <Input
                  label="AWB Number (leave blank to sync all active)"
                  value={trackAwb}
                  onChange={(e) => setTrackAwb(e.target.value)}
                  placeholder="e.g. 1490812345678"
                />
              </div>
              <Button type="submit" size="sm" disabled={trackBusy}>
                {trackBusy ? 'Syncing...' : 'Sync Scans'}
              </Button>
            </div>
          </form>
        </div>
      </div>

      {/* Connected Delhivery One B2C API Directory */}
      {cfg && (
        <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#1F4D36]">
                Delhivery One B2C API Integration ({cfg.env.toUpperCase()})
              </h2>
              <p className="text-[11px] text-[#4B2E1A]/75">
                Base URL: <span className="font-mono">{cfg.baseUrl}</span> · Webhook Receiver:{' '}
                <span className="font-mono">POST {cfg.webhookPath}</span> · Configure <span className="font-mono">DELHIVERY_API_TOKEN</span> in server environment variables.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {cfg.endpoints.map((ep) => (
              <div
                key={ep.path}
                className="p-2.5 rounded-lg bg-[#FFF6DE]/40 border border-[#4B2E1A]/12 flex items-center justify-between gap-2"
              >
                <span className="font-semibold text-[#1D1B16]">{ep.name}</span>
                <span className="font-mono text-[10px] text-[#1F4D36] bg-[#DDEBCB] px-1.5 py-0.5 rounded">
                  {ep.method}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
