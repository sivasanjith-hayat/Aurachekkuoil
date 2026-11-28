import React, { useEffect, useState } from 'react';
import { APIProvider, AdvancedMarker, InfoWindow, Map as GoogleMap, Pin } from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, MessageCircle, Phone } from 'lucide-react';

interface StoreLocationResponse {
  ok: boolean;
  quotaExceeded?: boolean;
  code?: string;
  message?: string;
  businessName: string;
  address: string;
  supportPhone?: string;
  supportWhatsapp?: string;
  location?: { lat: number; lng: number };
  formattedAddress?: string;
  placeId?: string | null;
  directionsUrl: string;
}

export const StoreGoogleMap: React.FC<{
  heightClass?: string;
  businessName?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
}> = ({
  heightClass = 'h-[380px]',
  businessName = 'Aura Chekku Oil Mill',
  address = '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001',
  phone = '+91 99441 63620',
  whatsapp = '+919943517648',
}) => {
  const [apiKey, setApiKey] = useState<string>(() => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim());
  const [geo, setGeo] = useState<StoreLocationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [infoOpen, setInfoOpen] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [cfgRes, locRes] = await Promise.all([
          fetch('/api/v1/maps/config', { credentials: 'include', cache: 'no-store' }),
          fetch('/api/v1/store-location', { credentials: 'include', cache: 'no-store' }),
        ]);
        if (!active) return;

        if (cfgRes.ok) {
          const cfg = (await cfgRes.json()) as { apiKey?: string };
          if (!apiKey && cfg.apiKey) {
            setApiKey(cfg.apiKey);
          }
        }

        const locData = (await locRes.json().catch(() => null)) as StoreLocationResponse | null;
        if (locRes.status === 429 || locData?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (locData) {
          setGeo(locData);
        }
      } catch {
        // leave geo null -> renders graceful directions fallback card
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [address]);

  const effectiveName = geo?.businessName || businessName;
  const effectiveAddress = geo?.formattedAddress || geo?.address || address;
  const effectivePhone = geo?.supportPhone || phone;
  const effectiveWhatsapp = (geo?.supportWhatsapp || whatsapp).replace(/\D/g, '');
  const directionsUrl =
    geo?.directionsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${effectiveName}, ${address}`)}`;

  const hasValidKey = Boolean(apiKey && apiKey !== 'MY_GOOGLE_MAPS_API_KEY');
  const center = geo?.location;

  return (
    <div className="rounded-3xl border-2 border-[#4B2E1A] bg-white overflow-hidden shadow-md">
      {loading ? (
        <div className={`${heightClass} w-full bg-[#FFF6DE] flex flex-col items-center justify-center p-6 text-center`}>
          <div className="w-8 h-8 border-4 border-[#1F4D36] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-sm font-semibold text-[#1F4D36]">Loading Madurai Store Map...</p>
        </div>
      ) : hasValidKey && center ? (
        <div className={`${heightClass} w-full relative`}>
          <APIProvider apiKey={apiKey} language="en" region="IN">
            <GoogleMap
              defaultCenter={center}
              defaultZoom={16}
              gestureHandling="cooperative"
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              <AdvancedMarker
                position={center}
                title={effectiveName}
                onClick={() => setInfoOpen((o) => !o)}
              >
                <Pin background="#1F4D36" borderColor="#FFF6DE" glyphColor="#F5C438" />
              </AdvancedMarker>
              {infoOpen && (
                <InfoWindow position={center} onCloseClick={() => setInfoOpen(false)}>
                  <div className="p-1 max-w-[240px] text-[#1D1B16]">
                    <p className="font-bold text-sm text-[#1F4D36]">{effectiveName}</p>
                    <p className="text-xs text-[#4B2E1A] mt-1 leading-snug">{address}</p>
                    <div className="mt-2 flex items-center gap-3 text-xs font-semibold">
                      <a href={`tel:${effectivePhone.replace(/\s+/g, '')}`} className="text-[#1F4D36] underline">
                        Call
                      </a>
                      <a
                        href={`https://wa.me/${effectiveWhatsapp}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-700 underline"
                      >
                        WhatsApp
                      </a>
                      <a
                        href={directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#9E531A] underline"
                      >
                        Directions
                      </a>
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <div className={`${heightClass} w-full bg-gradient-to-br from-[#FFF6DE] to-[#F7E5B4] flex flex-col items-center justify-center p-6 text-center`}>
          <div className="w-12 h-12 rounded-2xl bg-[#1F4D36] text-[#F5C438] flex items-center justify-center mb-3">
            <MapPin size={24} />
          </div>
          <p className="font-display font-bold text-xl text-[#1F4D36]">{effectiveName}</p>
          <p className="text-sm text-[#4B2E1A] max-w-md mt-1">{address}</p>
          {geo?.message && <p className="text-xs text-[#7D664E] mt-2 max-w-md">{geo.message}</p>}
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F4D36] text-white font-semibold text-sm hover:bg-[#163827] transition"
          >
            <ExternalLink size={16} /> Open in Google Maps
          </a>
        </div>
      )}

      <div className="p-4 bg-[#FFFDF7] border-t border-[#E5D4AA] flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#4B2E1A]">
          <p className="font-bold text-sm text-[#1F4D36]">{effectiveName}</p>
          <p>{effectiveAddress}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`tel:${effectivePhone.replace(/\s+/g, '')}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5D4AA] bg-white text-xs font-bold text-[#1F4D36] hover:bg-[#FFF6DE]"
          >
            <Phone size={13} /> {effectivePhone}
          </a>
          <a
            href={`https://wa.me/${effectiveWhatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-bold hover:opacity-95"
          >
            <MessageCircle size={13} /> WhatsApp
          </a>
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F4D36] text-white text-xs font-bold hover:bg-[#163827]"
          >
            <ExternalLink size={13} /> Directions
          </a>
        </div>
      </div>
    </div>
  );
};
