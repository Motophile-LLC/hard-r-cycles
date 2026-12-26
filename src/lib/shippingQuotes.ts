import { FALLBACK_CATALOG } from '@/data/fallbackCatalog';
import { determineFulfillmentMode } from '@/lib/fulfillment';
import {
  PrintfulApiError,
  calculatePrintfulShippingRates,
  isPrintfulConfigured,
  type PrintfulShippingRateItem,
} from '@/lib/printful';
import {
  findMatchingPrintfulVariant,
  parsePrintfulVariants,
} from '@/lib/printfulVariants';
import { getShippingPolicy } from '@/lib/stripeServer';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';
import { getSupabaseClient } from '@/lib/supabaseClient';
import type { CheckoutMode, ShopProduct } from '@/types/shop';

export interface CartItemInput {
  handle: string;
  quantity: number;
  size?: string;
  color?: string;
}

export interface ShippingDestinationInput {
  country?: string;
  state?: string;
  postalCode?: string;
  city?: string;
}

export interface NormalizedShippingDestination {
  country: 'US' | 'CA';
  state: string;
  postalCode: string;
  city: string;
  isComplete: boolean;
}

export interface ResolvedCartLineSpec {
  product: ShopProduct;
  quantity: number;
  size: string;
  color: string;
  unitPriceCents: number;
  imageUrl: string;
  printfulSyncVariantId: number | null;
  printfulCatalogVariantId: number | null;
}

export interface QuotedShippingOption {
  id: string;
  printfulShippingId: string | null;
  displayName: string;
  amountCents: number;
  podRateCents: number;
  diyRateCents: number;
  currency: string;
  minDeliveryDays: number | null;
  maxDeliveryDays: number | null;
}

export type ShippingQuoteSource =
  | 'printful_live'
  | 'flat_diy'
  | 'destination_required'
  | 'fallback_estimate';

export interface CartShippingQuoteResult {
  ok: true;
  source: ShippingQuoteSource;
  fulfillmentMode: 'diy' | 'pod' | 'hybrid';
  hasPodItems: boolean;
  hasDiyItems: boolean;
  subtotalCents: number;
  podSubtotalCents: number;
  diySubtotalCents: number;
  destination: NormalizedShippingDestination;
  requiresDestinationForCheckout: boolean;
  resolvedLineSpecs: ResolvedCartLineSpec[];
  options: QuotedShippingOption[];
  warning: string | null;
  message: string | null;
}

export interface CartShippingQuoteError {
  ok: false;
  status: 400;
  error: string;
}

const US_POSTAL_REGEX = /^\d{5}(?:-\d{4})?$/;
const CA_POSTAL_REGEX = /^[A-Z]\d[A-Z]\s?\d[A-Z]\d$/;
const STATE_CODE_REGEX = /^[A-Z]{2}$/;

export function normalizeShippingDestination(
  raw: ShippingDestinationInput | null | undefined,
): NormalizedShippingDestination {
  const rawCountry = (raw?.country ?? 'US').trim().toUpperCase();
  const country: 'US' | 'CA' = rawCountry === 'CA' ? 'CA' : 'US';
  const state = (raw?.state ?? '').trim().toUpperCase();
  const postalCode = (raw?.postalCode ?? '').trim().toUpperCase();
  const city = (raw?.city ?? '').trim().slice(0, 60);

  const validState = STATE_CODE_REGEX.test(state);
  const validPostal =
    country === 'CA' ? CA_POSTAL_REGEX.test(postalCode) : US_POSTAL_REGEX.test(postalCode);

  return {
    country,
    state: validState ? state : '',
    postalCode,
    city,
    isComplete: validState && validPostal,
  };
}

export function aggregatePrintfulCatalogItems(
  specs: ResolvedCartLineSpec[],
): { items: PrintfulShippingRateItem[]; allHaveCatalogVariantId: boolean } {
  const podSpecs = specs.filter((line) => line.product.checkout_mode === 'stripe_pod');
  const byVariantId = new Map<number, number>();
  let allHaveCatalogVariantId = true;

  for (const line of podSpecs) {
    const vid = line.printfulCatalogVariantId;
    if (typeof vid !== 'number' || !Number.isInteger(vid) || vid <= 0) {
      allHaveCatalogVariantId = false;
      continue;
    }
    byVariantId.set(vid, (byVariantId.get(vid) ?? 0) + line.quantity);
  }

  const items: PrintfulShippingRateItem[] = [];
  for (const [variant_id, quantity] of byVariantId.entries()) {
    items.push({ variant_id, quantity });
  }

  return { items, allHaveCatalogVariantId };
}

export function orderShippingOptions(
  options: QuotedShippingOption[],
  preferredId: string | null | undefined,
): QuotedShippingOption[] {
  const target = (preferredId ?? '').trim().toUpperCase();
  if (!target || options.length <= 1) return options;
  const idx = options.findIndex((o) => o.id.toUpperCase() === target);
  if (idx <= 0) return options;
  return [options[idx], ...options.slice(0, idx), ...options.slice(idx + 1)];
}

export function truncateStripeDisplayName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  return clean.length <= 100 ? clean : `${clean.slice(0, 97)}...`;
}

export async function quoteCartShipping(params: {
  items: unknown;
  destination?: ShippingDestinationInput | null;
}): Promise<CartShippingQuoteResult | CartShippingQuoteError> {
  const rawItems = Array.isArray(params.items) ? (params.items as CartItemInput[]) : [];

  if (rawItems.length === 0 || rawItems.length > 20) {
    return {
      ok: false,
      status: 400,
      error: 'Cart must contain between 1 and 20 line items.',
    };
  }

  const normalizedItems = rawItems
    .map((item) => ({
      handle: typeof item.handle === 'string' ? item.handle.trim() : '',
      quantity: Math.floor(Number(item.quantity)),
      size: typeof item.size === 'string' && item.size.trim() ? item.size.trim() : 'One Size',
      color:
        typeof item.color === 'string' && item.color.trim() ? item.color.trim() : 'Standard',
    }))
    .filter(
      (item) =>
        item.handle.length > 0 &&
        Number.isFinite(item.quantity) &&
        item.quantity >= 1 &&
        item.quantity <= 20,
    );

  if (normalizedItems.length !== rawItems.length) {
    return {
      ok: false,
      status: 400,
      error: 'Each cart item requires a valid product handle and quantity (1-20).',
    };
  }

  const handles = Array.from(new Set(normalizedItems.map((i) => i.handle)));
  const productMap = new Map<string, ShopProduct>();

  const db = getSupabaseAdminClient() ?? getSupabaseClient();
  if (db) {
    const { data, error } = await db
      .from('products')
      .select(
        'id, handle, title, collection, rack_slot, department, checkout_mode, external_url, price_min, price_max, colors, sizes, tags, fit_notes, image_url, active, sort_order, printful_sync_product_id, printful_variants',
      )
      .in('handle', handles)
      .eq('active', true);

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        productMap.set(row.handle, {
          ...row,
          price_min: Number(row.price_min),
          price_max: Number(row.price_max),
          colors: Array.isArray(row.colors) ? row.colors : [],
          sizes: Array.isArray(row.sizes) ? row.sizes : [],
          tags: Array.isArray(row.tags) ? row.tags : [],
          printful_sync_product_id:
            typeof row.printful_sync_product_id === 'number'
              ? row.printful_sync_product_id
              : null,
          printful_variants: parsePrintfulVariants(row.printful_variants),
        });
      }
    }
  }

  for (const fallback of FALLBACK_CATALOG) {
    if (fallback.active && handles.includes(fallback.handle) && !productMap.has(fallback.handle)) {
      productMap.set(fallback.handle, fallback);
    }
  }

  const resolvedLineSpecs: ResolvedCartLineSpec[] = [];

  for (const item of normalizedItems) {
    const product = productMap.get(item.handle);
    if (!product) {
      return {
        ok: false,
        status: 400,
        error: `Product "${item.handle}" is unavailable or no longer active.`,
      };
    }
    if (product.checkout_mode === 'shopify_link') {
      return {
        ok: false,
        status: 400,
        error: `"${product.title}" is fulfilled through MotophileUSA.com. Use the Buy on Shopify button instead.`,
      };
    }

    let resolvedSize = item.size;
    let resolvedColor = item.color;
    let unitPriceCents = Math.round(Number(product.price_min) * 100);
    let imageUrl = product.image_url;
    let printfulSyncVariantId: number | null = null;
    let printfulCatalogVariantId: number | null = null;

    if (
      product.checkout_mode === 'stripe_pod' &&
      Array.isArray(product.printful_variants) &&
      product.printful_variants.length > 0
    ) {
      const matched = findMatchingPrintfulVariant(
        product.printful_variants,
        item.size,
        item.color,
      );
      if (!matched) {
        return {
          ok: false,
          status: 400,
          error: `Selected option (${item.size} / ${item.color}) is currently unavailable for "${product.title}".`,
        };
      }
      resolvedSize = matched.size;
      resolvedColor = matched.color;
      unitPriceCents = Math.round(matched.retail_price * 100);
      imageUrl = matched.preview_url || product.image_url;
      printfulSyncVariantId = matched.sync_variant_id;
      printfulCatalogVariantId = matched.variant_id;
    }

    if (!Number.isFinite(unitPriceCents) || unitPriceCents < 50) {
      return {
        ok: false,
        status: 400,
        error: `Invalid server price configured for "${product.title}".`,
      };
    }

    resolvedLineSpecs.push({
      product,
      quantity: item.quantity,
      size: resolvedSize,
      color: resolvedColor,
      unitPriceCents,
      imageUrl,
      printfulSyncVariantId,
      printfulCatalogVariantId,
    });
  }

  const fulfillmentMode = determineFulfillmentMode(
    resolvedLineSpecs.map((l) => l.product.checkout_mode as CheckoutMode),
  );
  const podSubtotalCents = resolvedLineSpecs
    .filter((l) => l.product.checkout_mode === 'stripe_pod')
    .reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);
  const diySubtotalCents = resolvedLineSpecs
    .filter((l) => l.product.checkout_mode === 'stripe_diy')
    .reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);
  const subtotalCents = podSubtotalCents + diySubtotalCents;
  const hasPodItems = fulfillmentMode === 'pod' || fulfillmentMode === 'hybrid';
  const hasDiyItems = fulfillmentMode === 'diy' || fulfillmentMode === 'hybrid';

  const { flatRateCents, freeThresholdCents } = getShippingPolicy();
  const destination = normalizeShippingDestination(params.destination);

  // Case 1: DIY-only cart keeps flat $9.95 / $125+ FREE shipping policy
  if (!hasPodItems) {
    const qualifiesFree = diySubtotalCents >= freeThresholdCents;
    return {
      ok: true,
      source: 'flat_diy',
      fulfillmentMode,
      hasPodItems,
      hasDiyItems,
      subtotalCents,
      podSubtotalCents,
      diySubtotalCents,
      destination,
      requiresDestinationForCheckout: false,
      resolvedLineSpecs,
      options: [
        {
          id: qualifiesFree ? 'DIY_FREE' : 'DIY_STANDARD',
          printfulShippingId: null,
          displayName: qualifiesFree
            ? 'Free Shop Ground Shipping ($125+ Order)'
            : 'Standard Garage Ground Shipping',
          amountCents: qualifiesFree ? 0 : flatRateCents,
          podRateCents: 0,
          diyRateCents: qualifiesFree ? 0 : flatRateCents,
          currency: 'USD',
          minDeliveryDays: 3,
          maxDeliveryDays: 7,
        },
      ],
      warning: null,
      message: null,
    };
  }

  // Case 2: Cart includes Printful POD items
  const diyExtraCents = hasDiyItems
    ? diySubtotalCents >= freeThresholdCents
      ? 0
      : flatRateCents
    : 0;
  const { items: printfulRateItems, allHaveCatalogVariantId } =
    aggregatePrintfulCatalogItems(resolvedLineSpecs);
  const canQueryLivePrintful =
    isPrintfulConfigured() && allHaveCatalogVariantId && printfulRateItems.length > 0;

  if (canQueryLivePrintful && !destination.isComplete) {
    return {
      ok: true,
      source: 'destination_required',
      fulfillmentMode,
      hasPodItems,
      hasDiyItems,
      subtotalCents,
      podSubtotalCents,
      diySubtotalCents,
      destination,
      requiresDestinationForCheckout: true,
      resolvedLineSpecs,
      options: [],
      warning: null,
      message:
        'Select your Country, State/Province, and ZIP/Postal Code to calculate live Printful shipping rates.',
    };
  }

  if (canQueryLivePrintful && destination.isComplete) {
    try {
      const liveRates = await calculatePrintfulShippingRates({
        recipient: {
          country_code: destination.country,
          state_code: destination.state,
          zip: destination.postalCode,
          ...(destination.city ? { city: destination.city } : {}),
        },
        items: printfulRateItems,
        currency: 'USD',
      });

      if (liveRates.length > 0) {
        const options: QuotedShippingOption[] = liveRates.map((rate) => {
          const totalShippingCents = rate.rateCents + diyExtraCents;
          const displayName =
            diyExtraCents > 0
              ? truncateStripeDisplayName(
                  `${rate.name} + Shop Ground ($${(diyExtraCents / 100).toFixed(2)})`,
                )
              : truncateStripeDisplayName(rate.name);

          return {
            id: rate.id,
            printfulShippingId: rate.id,
            displayName,
            amountCents: totalShippingCents,
            podRateCents: rate.rateCents,
            diyRateCents: diyExtraCents,
            currency: rate.currency,
            minDeliveryDays: rate.minDeliveryDays,
            maxDeliveryDays: rate.maxDeliveryDays,
          };
        });

        return {
          ok: true,
          source: 'printful_live',
          fulfillmentMode,
          hasPodItems,
          hasDiyItems,
          subtotalCents,
          podSubtotalCents,
          diySubtotalCents,
          destination,
          requiresDestinationForCheckout: true,
          resolvedLineSpecs,
          options,
          warning: null,
          message:
            diyExtraCents > 0
              ? `Includes live Printful POD shipping + $${(diyExtraCents / 100).toFixed(2)} shop-stocked ground shipping.`
              : 'Live carrier rates fetched directly from Printful.',
        };
      }
    } catch (err) {
      const errMsg =
        err instanceof PrintfulApiError
          ? `Printful shipping API HTTP ${err.status}: ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Printful shipping rates unreachable';
      console.warn('[shippingQuotes] Live Printful shipping quote failed:', errMsg);
      return {
        ok: true,
        source: 'fallback_estimate',
        fulfillmentMode,
        hasPodItems,
        hasDiyItems,
        subtotalCents,
        podSubtotalCents,
        diySubtotalCents,
        destination,
        requiresDestinationForCheckout: false,
        resolvedLineSpecs,
        options: [
          {
            id: 'ESTIMATED_POD_STANDARD',
            printfulShippingId: 'STANDARD',
            displayName:
              diyExtraCents > 0
                ? 'Estimated POD + Shop Ground Shipping'
                : 'Estimated Printful Standard Shipping',
            amountCents: flatRateCents + diyExtraCents,
            podRateCents: flatRateCents,
            diyRateCents: diyExtraCents,
            currency: 'USD',
            minDeliveryDays: 3,
            maxDeliveryDays: 7,
          },
        ],
        warning: `Live Printful rate lookup unavailable (${errMsg}); using estimated ground rate.`,
        message: null,
      };
    }
  }

  // Fallback when PRINTFUL_API_TOKEN isn't configured or POD product lacks catalog variant_id
  const reason = !isPrintfulConfigured()
    ? 'PRINTFUL_API_TOKEN not set; using estimated shipping rate.'
    : 'One or more POD items are missing a Printful catalog variant_id (re-sync in /admin); using estimated shipping rate.';

  return {
    ok: true,
    source: 'fallback_estimate',
    fulfillmentMode,
    hasPodItems,
    hasDiyItems,
    subtotalCents,
    podSubtotalCents,
    diySubtotalCents,
    destination,
    requiresDestinationForCheckout: false,
    resolvedLineSpecs,
    options: [
      {
        id: 'ESTIMATED_POD_STANDARD',
        printfulShippingId: 'STANDARD',
        displayName:
          diyExtraCents > 0
            ? 'Estimated POD + Shop Ground Shipping'
            : 'Estimated Printful Standard Shipping',
        amountCents: flatRateCents + diyExtraCents,
        podRateCents: flatRateCents,
        diyRateCents: diyExtraCents,
        currency: 'USD',
        minDeliveryDays: 3,
        maxDeliveryDays: 7,
      },
    ],
    warning: reason,
    message: null,
  };
}
