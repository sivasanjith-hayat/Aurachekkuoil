import type { Order, StoreSettings } from '../shared/types.ts';
import {
  buildWhatsappOrderTemplateFromOrder,
  type DeliverySlotId,
  type GeneratedWhatsappOrderTemplate,
  type PackagingStyleId,
  type WhatsappMessageStyle,
} from '../shared/whatsappOrder.ts';

export interface SupabaseOrderReader {
  getOrderDirectByNumberOrId(identifier: string): Promise<Order | null>;
}

export interface GenerateSupabaseWhatsappTemplateParams {
  orderNumberOrId: string;
  storage: SupabaseOrderReader;
  origin?: string;
  settings?: Partial<StoreSettings>;
  deliverySlot?: DeliverySlotId | string;
  packagingStyle?: PackagingStyleId;
  style?: WhatsappMessageStyle;
  fallbackOrders?: Order[];
}

export type GenerateSupabaseWhatsappTemplateResult =
  | ({ ok: true; source: 'supabase' | 'memory_fallback'; order: Order } & GeneratedWhatsappOrderTemplate)
  | { ok: false; code: 'INVALID_IDENTIFIER' | 'ORDER_NOT_FOUND'; error: string };

/**
 * Fetches live order data directly from Supabase PostgreSQL (`public.orders` + `public.order_items`)
 * and generates the structured, zero-emoji WhatsApp order template with receipt summary & direct links.
 */
export async function generateWhatsappTemplateFromSupabaseOrder(
  params: GenerateSupabaseWhatsappTemplateParams
): Promise<GenerateSupabaseWhatsappTemplateResult> {
  const cleanId = String(params.orderNumberOrId || '').trim();
  if (!cleanId) {
    return {
      ok: false,
      code: 'INVALID_IDENTIFIER',
      error: 'Order number or ID is required.',
    };
  }

  let source: 'supabase' | 'memory_fallback' = 'supabase';
  let order = await params.storage.getOrderDirectByNumberOrId(cleanId);

  if (!order && Array.isArray(params.fallbackOrders)) {
    const lower = cleanId.toLowerCase();
    order =
      params.fallbackOrders.find(
        (o) => o.id.toLowerCase() === lower || o.orderNumber.toLowerCase() === lower
      ) || null;
    if (order) source = 'memory_fallback';
  }

  if (!order) {
    return {
      ok: false,
      code: 'ORDER_NOT_FOUND',
      error: `Order ${cleanId} was not found in Supabase.`,
    };
  }

  const generated = buildWhatsappOrderTemplateFromOrder(order, {
    origin: params.origin,
    settings: params.settings,
    deliverySlot: params.deliverySlot,
    packagingStyle: params.packagingStyle,
    style: params.style,
  });

  return {
    ok: true,
    source,
    order,
    ...generated,
  };
}
