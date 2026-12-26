import {
  PrintfulApiError,
  createPrintfulOrder,
  getPrintfulConfirmMode,
  isPrintfulConfigured,
} from '@/lib/printful';
import type { CheckoutMode } from '@/types/shop';

export interface FulfillableItem {
  handle: string;
  title: string;
  quantity: number;
  size: string;
  color: string;
  unitPriceCents: number;
  checkoutMode: CheckoutMode;
  printfulSyncVariantId?: number | null;
  printfulShippingId?: string | null;
}

export interface ShippingDetailsPayload {
  name?: string | null;
  address?: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    country?: string | null;
  } | null;
}

export interface DispatchFulfillmentResult {
  podDispatched: boolean;
  podNote: string;
  initialStatus: 'paid' | 'fulfilling';
  printfulOrderId: number | null;
  printfulStatus: string | null;
  confirmedAt: string | null;
}

export function determineFulfillmentMode(
  modes: CheckoutMode[],
): 'diy' | 'pod' | 'hybrid' {
  const hasDiy = modes.some((m) => m === 'stripe_diy');
  const hasPod = modes.some((m) => m === 'stripe_pod');
  if (hasDiy && hasPod) return 'hybrid';
  if (hasPod) return 'pod';
  return 'diy';
}

export async function dispatchFulfillment(params: {
  orderId: string;
  customerEmail: string;
  shipping: ShippingDetailsPayload | null;
  items: FulfillableItem[];
  printfulShippingId?: string | null;
}): Promise<DispatchFulfillmentResult> {
  const diyItems = params.items.filter((i) => i.checkoutMode === 'stripe_diy');
  const podItems = params.items.filter((i) => i.checkoutMode === 'stripe_pod');

  if (podItems.length === 0) {
    return {
      podDispatched: false,
      podNote: `DIY packing queue (${diyItems.length} item(s))`,
      initialStatus: 'paid',
      printfulOrderId: null,
      printfulStatus: null,
      confirmedAt: null,
    };
  }

  if (!isPrintfulConfigured()) {
    console.info(
      `[fulfillment] Order ${params.orderId} has ${podItems.length} POD item(s) awaiting manual Printful dispatch (PRINTFUL_API_TOKEN unset).`,
    );
    return {
      podDispatched: false,
      podNote: 'Printful API token not configured; queued for manual Printful submission.',
      initialStatus: 'paid',
      printfulOrderId: null,
      printfulStatus: 'needs_manual',
      confirmedAt: null,
    };
  }

  const addr = params.shipping?.address;
  if (!addr?.line1 || !addr?.city || !addr?.country || !addr?.postal_code) {
    return {
      podDispatched: false,
      podNote: 'Missing complete shipping address for automated Printful draft.',
      initialStatus: 'paid',
      printfulOrderId: null,
      printfulStatus: 'needs_manual',
      confirmedAt: null,
    };
  }

  const missingVariantItem = podItems.find(
    (item) =>
      typeof item.printfulSyncVariantId !== 'number' ||
      !Number.isInteger(item.printfulSyncVariantId) ||
      item.printfulSyncVariantId <= 0,
  );
  if (missingVariantItem) {
    return {
      podDispatched: false,
      podNote:
        'Missing Printful sync_variant_id on one or more POD items — sync products from Printful in /admin or fulfill manually.',
      initialStatus: 'paid',
      printfulOrderId: null,
      printfulStatus: 'needs_manual',
      confirmedAt: null,
    };
  }

  const confirmMode = getPrintfulConfirmMode();
  const shouldConfirmNow = confirmMode === 'immediate';
  const chosenShipping =
    params.printfulShippingId?.trim() ||
    podItems
      .find((i) => typeof i.printfulShippingId === 'string' && i.printfulShippingId.trim())
      ?.printfulShippingId?.trim() ||
    undefined;

  try {
    const result = await createPrintfulOrder({
      externalId: params.orderId,
      recipient: {
        name: params.shipping?.name || params.customerEmail,
        email: params.customerEmail,
        address1: addr.line1,
        address2: addr.line2 ?? undefined,
        city: addr.city,
        state_code: addr.state ?? undefined,
        country_code: addr.country,
        zip: addr.postal_code,
      },
      items: podItems.map((item) => ({
        syncVariantId: item.printfulSyncVariantId as number,
        quantity: item.quantity,
        retailPrice: (item.unitPriceCents / 100).toFixed(2),
      })),
      confirm: shouldConfirmNow,
      shipping: chosenShipping,
    });

    if (shouldConfirmNow) {
      return {
        podDispatched: true,
        podNote: 'Auto-confirmed in Printful for immediate fulfillment.',
        initialStatus: 'fulfilling',
        printfulOrderId: result.id,
        printfulStatus: result.status || 'pending',
        confirmedAt: new Date().toISOString(),
      };
    }

    if (confirmMode === 'on_payout') {
      return {
        podDispatched: true,
        podNote:
          'Draft saved in Printful ($0 charged) — will auto-confirm once Stripe bank payout settles.',
        initialStatus: 'paid',
        printfulOrderId: result.id,
        printfulStatus: result.status || 'draft',
        confirmedAt: null,
      };
    }

    return {
      podDispatched: true,
      podNote:
        'Draft saved in Printful ($0 charged) — confirm in /admin -> Orders after payment settles.',
      initialStatus: 'paid',
      printfulOrderId: result.id,
      printfulStatus: result.status || 'draft',
      confirmedAt: null,
    };
  } catch (err) {
    if (err instanceof PrintfulApiError) {
      console.warn('[fulfillment] Printful API error:', err.status, err.message);
      return {
        podDispatched: false,
        podNote: `Printful API HTTP ${err.status}: ${err.message} — saved in DB for manual sync.`,
        initialStatus: 'paid',
        printfulOrderId: null,
        printfulStatus: 'needs_manual',
        confirmedAt: null,
      };
    }
    console.warn('[fulfillment] Printful request error:', err);
    return {
      podDispatched: false,
      podNote: 'Printful unreachable — saved in DB for manual sync.',
      initialStatus: 'paid',
      printfulOrderId: null,
      printfulStatus: 'needs_manual',
      confirmedAt: null,
    };
  }
}
