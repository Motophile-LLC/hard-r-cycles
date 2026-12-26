import crypto from 'node:crypto';
import type {
  PrintfulConfirmMode,
  PrintfulVariantEntry,
  ShopDepartment,
} from '@/types/shop';
import { sortApparelSizes } from '@/lib/printfulVariants';

export {
  findMatchingPrintfulVariant,
  getAvailableSizesForColor,
  getVariantDisplayPrice,
  getVariantPreviewImage,
  parsePrintfulVariants,
  sortApparelSizes,
} from '@/lib/printfulVariants';

const PRINTFUL_API_BASE = 'https://api.printful.com';
const DEFAULT_PRODUCT_IMAGE = '/brand/hard-r-cycles-logo.png';
const HEADWEAR_TITLE_REGEX = /\b(hat|cap|beanie|trucker|snapback|visor|bucket)\b/i;
const PARTS_TITLE_REGEX = /\b(sticker|decal|patch|keychain|mug|pint|pin|poster|magnet)\b/i;
const KNOWN_SIZES_REGEX = /^(xxs|2xs|xs|s|m|l|xl|2xl|xxl|3xl|xxxl|4xl|5xl|6xl|one\s*size|osfa)$/i;
const HEX_SECRET_REGEX = /^[0-9a-fA-F]+$/;

export function getPrintfulConfirmMode(): PrintfulConfirmMode {
  const mode = process.env.PRINTFUL_CONFIRM_MODE?.trim().toLowerCase();
  if (mode === 'on_payout') return 'on_payout';
  if (mode === 'immediate') return 'immediate';
  if (mode === 'draft') return 'draft';

  if (process.env.PRINTFUL_AUTO_CONFIRM?.trim().toLowerCase() === 'true') {
    return 'immediate';
  }
  return 'draft';
}

export function isPrintfulConfigured(): boolean {
  return Boolean(process.env.PRINTFUL_API_TOKEN?.trim());
}

export class PrintfulApiError extends Error {
  status: number;
  rawBody: string;

  constructor(status: number, message: string, rawBody = '') {
    super(message);
    this.name = 'PrintfulApiError';
    this.status = status;
    this.rawBody = rawBody;
  }
}

interface PrintfulEnvelope<T> {
  code?: number;
  result?: T;
  paging?: {
    total?: number;
    offset?: number;
    limit?: number;
  };
  error?: {
    message?: string;
    reason?: string;
  };
}

export async function printfulFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ result: T; paging?: PrintfulEnvelope<T>['paging'] }> {
  const token = process.env.PRINTFUL_API_TOKEN?.trim();
  if (!token) {
    throw new PrintfulApiError(503, 'PRINTFUL_API_TOKEN is not configured.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  const storeId = process.env.PRINTFUL_STORE_ID?.trim();
  if (storeId && !headers.has('X-PF-Store-Id')) {
    headers.set('X-PF-Store-Id', storeId);
  }

  const url = path.startsWith('http') ? path : `${PRINTFUL_API_BASE}${path}`;
  const res = await fetch(url, { ...init, headers });
  const rawBody = await res.text();

  let parsed: PrintfulEnvelope<T> | null = null;
  if (rawBody) {
    try {
      parsed = JSON.parse(rawBody) as PrintfulEnvelope<T>;
    } catch {
      parsed = null;
    }
  }

  const envelopeCode = typeof parsed?.code === 'number' ? parsed.code : res.status;
  if (!res.ok || envelopeCode >= 400) {
    const detailMessage =
      parsed?.error?.message ||
      (typeof parsed?.result === 'string' ? parsed.result : '') ||
      rawBody.slice(0, 240) ||
      `Printful API HTTP ${res.status}`;
    throw new PrintfulApiError(res.ok ? envelopeCode : res.status, detailMessage, rawBody);
  }

  return {
    result: (parsed?.result ?? (parsed as unknown as T)) as T,
    paging: parsed?.paging,
  };
}

export interface PrintfulSyncProductSummary {
  id: number;
  external_id?: string | null;
  name: string;
  variants?: number;
  synced?: number;
  thumbnail_url?: string | null;
  is_ignored?: boolean;
}

export interface PrintfulSyncVariantFile {
  id?: number;
  type?: string;
  preview_url?: string | null;
  url?: string | null;
  visible?: boolean;
}

export interface PrintfulSyncVariantRaw {
  id: number;
  external_id?: string | null;
  sync_product_id?: number;
  name?: string;
  synced?: boolean;
  is_ignored?: boolean;
  variant_id?: number | null;
  retail_price?: string | number | null;
  sku?: string | null;
  color?: string | null;
  size?: string | null;
  product?: {
    variant_id?: number | null;
    product_id?: number | null;
    image?: string | null;
    name?: string | null;
    color?: string | null;
    size?: string | null;
  } | null;
  files?: PrintfulSyncVariantFile[] | null;
}

export interface PrintfulSyncProductDetail {
  sync_product: PrintfulSyncProductSummary;
  sync_variants: PrintfulSyncVariantRaw[];
}

export interface NormalizedPrintfulProduct {
  syncProductId: number;
  title: string;
  handle: string;
  department: ShopDepartment;
  inferredRackSlot: 'hard_r_originals' | 'hats_beanies';
  inferredCollection: string;
  inferredSortOrder: number;
  imageUrl: string;
  priceMin: number;
  priceMax: number;
  colors: string[];
  sizes: string[];
  variants: PrintfulVariantEntry[];
}

export async function listPrintfulSyncProducts(
  maxItems = 500,
): Promise<PrintfulSyncProductSummary[]> {
  const limit = 100;
  let offset = 0;
  const results: PrintfulSyncProductSummary[] = [];

  while (results.length < maxItems) {
    const page = await printfulFetch<PrintfulSyncProductSummary[]>(
      `/store/products?offset=${offset}&limit=${limit}`,
    );
    const items = Array.isArray(page.result) ? page.result : [];
    for (const item of items) {
      if (!item || typeof item.id !== 'number' || item.is_ignored) continue;
      results.push(item);
      if (results.length >= maxItems) break;
    }

    const total = typeof page.paging?.total === 'number' ? page.paging.total : items.length;
    offset += items.length;
    if (items.length === 0 || offset >= total) break;
  }

  return results;
}

export async function getPrintfulSyncProductDetail(
  syncProductId: number,
): Promise<PrintfulSyncProductDetail> {
  const res = await printfulFetch<PrintfulSyncProductDetail>(
    `/store/products/${syncProductId}`,
  );
  return res.result;
}

function slugifyHandle(input: string, fallbackId: number): string {
  const slug = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return slug || `printful-${fallbackId}`;
}

function parseColorSizeFromVariantName(
  variantName: string | undefined,
  productTitle: string,
): { color: string | null; size: string | null } {
  const raw = (variantName ?? '').trim();
  if (!raw) return { color: null, size: null };

  // Pattern A: "Title - Color / Size" (common Printful naming)
  let tail = raw;
  const dashIdx = raw.lastIndexOf(' - ');
  if (dashIdx !== -1) {
    tail = raw.slice(dashIdx + 3).trim();
  } else if (productTitle && raw.toLowerCase().startsWith(productTitle.toLowerCase())) {
    tail = raw.slice(productTitle.length).replace(/^\s*[\/\-–—:]\s*/, '').trim();
  }

  const slashParts = tail
    .split(' / ')
    .map((part) => part.trim())
    .filter(Boolean);

  if (slashParts.length >= 3) {
    return {
      color: slashParts[slashParts.length - 2] ?? null,
      size: slashParts[slashParts.length - 1] ?? null,
    };
  }
  if (slashParts.length === 2) {
    const first = slashParts[0];
    const second = slashParts[1];
    if (KNOWN_SIZES_REGEX.test(second)) {
      return { color: first, size: second };
    }
    return { color: first, size: second };
  }
  if (slashParts.length === 1 && dashIdx !== -1) {
    const only = slashParts[0];
    if (KNOWN_SIZES_REGEX.test(only)) {
      return { color: null, size: only };
    }
    return { color: only, size: null };
  }

  return { color: null, size: null };
}

function pickVariantPreviewUrl(
  variant: PrintfulSyncVariantRaw,
  productThumbnail: string | null | undefined,
): string | null {
  const files = Array.isArray(variant.files) ? variant.files : [];
  const previewFile = files.find(
    (f) => f && f.type === 'preview' && typeof f.preview_url === 'string' && f.preview_url.trim(),
  );
  if (previewFile?.preview_url) return previewFile.preview_url.trim();

  const anyPreviewFile = files.find(
    (f) => f && typeof f.preview_url === 'string' && f.preview_url.trim(),
  );
  if (anyPreviewFile?.preview_url) return anyPreviewFile.preview_url.trim();

  if (typeof variant.product?.image === 'string' && variant.product.image.trim()) {
    return variant.product.image.trim();
  }

  if (typeof productThumbnail === 'string' && productThumbnail.trim()) {
    return productThumbnail.trim();
  }

  return null;
}

export function normalizePrintfulSyncProduct(
  detail: PrintfulSyncProductDetail,
): NormalizedPrintfulProduct {
  const syncProduct = detail.sync_product;
  const syncProductId = Number(syncProduct.id);
  const title = (syncProduct.name || `Printful Product #${syncProductId}`).trim();
  const handle = slugifyHandle(title, syncProductId);
  const isHeadwear = HEADWEAR_TITLE_REGEX.test(title);
  const isParts = !isHeadwear && PARTS_TITLE_REGEX.test(title);
  const department: ShopDepartment = isParts ? 'PARTS' : 'APPAREL';
  const inferredRackSlot: 'hard_r_originals' | 'hats_beanies' = isHeadwear
    ? 'hats_beanies'
    : 'hard_r_originals';
  const inferredCollection = isHeadwear ? 'Hard R Headwear' : 'Hard R Originals';
  const inferredSortOrder = isHeadwear ? 3 : isParts ? 5 : 1;
  const productThumb =
    typeof syncProduct.thumbnail_url === 'string' && syncProduct.thumbnail_url.trim()
      ? syncProduct.thumbnail_url.trim()
      : null;

  const rawVariants = Array.isArray(detail.sync_variants) ? detail.sync_variants : [];
  const variants: PrintfulVariantEntry[] = [];
  const colorsSeen: string[] = [];
  const colorKeySet = new Set<string>();
  const sizesSeen: string[] = [];
  const sizeKeySet = new Set<string>();

  for (const v of rawVariants) {
    if (!v || typeof v.id !== 'number') continue;
    if (v.is_ignored === true || v.synced === false) continue;

    const rawPrice = Number(v.retail_price);
    if (!Number.isFinite(rawPrice) || rawPrice < 0) continue;

    const fallbackFromName = parseColorSizeFromVariantName(v.name, title);
    const color =
      (typeof v.color === 'string' && v.color.trim()) ||
      (typeof v.product?.color === 'string' && v.product.color.trim()) ||
      fallbackFromName.color ||
      'Standard';
    const size =
      (typeof v.size === 'string' && v.size.trim()) ||
      (typeof v.product?.size === 'string' && v.product.size.trim()) ||
      fallbackFromName.size ||
      'One Size';

    const previewUrl = pickVariantPreviewUrl(v, productThumb);
    const variantId =
      typeof v.variant_id === 'number' && Number.isInteger(v.variant_id)
        ? v.variant_id
        : typeof v.product?.variant_id === 'number' && Number.isInteger(v.product.variant_id)
          ? v.product.variant_id
          : null;

    variants.push({
      sync_variant_id: v.id,
      variant_id: variantId,
      color,
      size,
      retail_price: Number(rawPrice.toFixed(2)),
      sku: typeof v.sku === 'string' && v.sku.trim() ? v.sku.trim() : null,
      preview_url: previewUrl,
    });

    const colorKey = color.toLowerCase();
    if (!colorKeySet.has(colorKey)) {
      colorKeySet.add(colorKey);
      colorsSeen.push(color);
    }
    const sizeKey = size.toLowerCase();
    if (!sizeKeySet.has(sizeKey)) {
      sizeKeySet.add(sizeKey);
      sizesSeen.push(size);
    }
  }

  const positivePrices = variants
    .map((v) => v.retail_price)
    .filter((price) => Number.isFinite(price) && price > 0);
  const priceMin = positivePrices.length > 0 ? Math.min(...positivePrices) : 0;
  const priceMax = positivePrices.length > 0 ? Math.max(...positivePrices) : 0;

  const firstVariantPreview = variants.find((v) => v.preview_url)?.preview_url ?? null;
  const imageUrl = productThumb || firstVariantPreview || DEFAULT_PRODUCT_IMAGE;

  return {
    syncProductId,
    title,
    handle,
    department,
    inferredRackSlot,
    inferredCollection,
    inferredSortOrder,
    imageUrl,
    priceMin: Number(priceMin.toFixed(2)),
    priceMax: Number(priceMax.toFixed(2)),
    colors: colorsSeen,
    sizes: sortApparelSizes(sizesSeen),
    variants,
  };
}

export interface PrintfulRecipientInput {
  name: string;
  email?: string;
  address1: string;
  address2?: string;
  city: string;
  state_code?: string;
  country_code: string;
  zip: string;
}

export interface PrintfulShippingRecipient {
  country_code: string;
  state_code?: string;
  city?: string;
  zip?: string;
  address1?: string;
}

export interface PrintfulShippingRateItem {
  variant_id: number;
  quantity: number;
}

export interface PrintfulShippingRateRaw {
  id?: string;
  name?: string;
  rate?: string | number;
  currency?: string;
  minDeliveryDays?: number | null;
  maxDeliveryDays?: number | null;
  min_delivery_days?: number | null;
  max_delivery_days?: number | null;
}

export interface PrintfulShippingRateOption {
  id: string;
  name: string;
  rateCents: number;
  currency: string;
  minDeliveryDays: number | null;
  maxDeliveryDays: number | null;
}

function toOptionalPositiveInt(value: unknown): number | null {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export function normalizePrintfulShippingRates(
  rawRates: PrintfulShippingRateRaw[] | unknown,
): PrintfulShippingRateOption[] {
  if (!Array.isArray(rawRates)) return [];

  const options: PrintfulShippingRateOption[] = [];
  for (const item of rawRates) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as PrintfulShippingRateRaw;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '';
    const rateNum = Number(raw.rate);
    if (!id || !name || !Number.isFinite(rateNum) || rateNum < 0) continue;

    const minDays =
      toOptionalPositiveInt(raw.minDeliveryDays) ??
      toOptionalPositiveInt(raw.min_delivery_days);
    const maxDays =
      toOptionalPositiveInt(raw.maxDeliveryDays) ??
      toOptionalPositiveInt(raw.max_delivery_days);

    options.push({
      id,
      name,
      rateCents: Math.round(rateNum * 100),
      currency:
        typeof raw.currency === 'string' && raw.currency.trim()
          ? raw.currency.trim().toUpperCase()
          : 'USD',
      minDeliveryDays: minDays,
      maxDeliveryDays: maxDays && minDays ? Math.max(minDays, maxDays) : maxDays,
    });
  }

  return options.sort((a, b) => a.rateCents - b.rateCents).slice(0, 5);
}

export async function calculatePrintfulShippingRates(params: {
  recipient: PrintfulShippingRecipient;
  items: PrintfulShippingRateItem[];
  currency?: string;
}): Promise<PrintfulShippingRateOption[]> {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    return [];
  }

  const res = await printfulFetch<PrintfulShippingRateRaw[]>('/shipping/rates', {
    method: 'POST',
    body: JSON.stringify({
      recipient: {
        country_code: params.recipient.country_code,
        ...(params.recipient.state_code ? { state_code: params.recipient.state_code } : {}),
        ...(params.recipient.city ? { city: params.recipient.city } : {}),
        ...(params.recipient.zip ? { zip: params.recipient.zip } : {}),
        ...(params.recipient.address1 ? { address1: params.recipient.address1 } : {}),
      },
      items: params.items.map((item) => ({
        variant_id: item.variant_id,
        quantity: item.quantity,
      })),
      currency: params.currency ?? 'USD',
      locale: 'en_US',
    }),
  });

  return normalizePrintfulShippingRates(res.result);
}

export async function createPrintfulOrder(params: {
  externalId: string;
  recipient: PrintfulRecipientInput;
  items: Array<{
    syncVariantId: number;
    quantity: number;
    retailPrice: string;
  }>;
  confirm: boolean;
  shipping?: string | null;
}): Promise<{ id: number; status: string; confirmed: boolean }> {
  const query = params.confirm ? '?confirm=1' : '?confirm=0';
  const shippingMethod =
    typeof params.shipping === 'string' && params.shipping.trim()
      ? params.shipping.trim()
      : undefined;
  const res = await printfulFetch<{ id: number; status?: string }>(`/orders${query}`, {
    method: 'POST',
    body: JSON.stringify({
      external_id: params.externalId,
      ...(shippingMethod ? { shipping: shippingMethod } : {}),
      recipient: params.recipient,
      items: params.items.map((item) => ({
        sync_variant_id: item.syncVariantId,
        quantity: item.quantity,
        retail_price: item.retailPrice,
      })),
    }),
  });

  const orderId = Number(res.result?.id);
  const status =
    typeof res.result?.status === 'string' && res.result.status.trim()
      ? res.result.status.trim()
      : params.confirm
        ? 'pending'
        : 'draft';

  return {
    id: orderId,
    status,
    confirmed: params.confirm,
  };
}

export async function confirmPrintfulOrder(
  printfulOrderId: number | string,
): Promise<{ id: number; status: string }> {
  const res = await printfulFetch<{ id: number; status?: string }>(
    `/orders/${encodeURIComponent(String(printfulOrderId))}/confirm`,
    {
      method: 'POST',
    },
  );

  return {
    id: Number(res.result?.id ?? printfulOrderId),
    status:
      typeof res.result?.status === 'string' && res.result.status.trim()
        ? res.result.status.trim()
        : 'pending',
  };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPrintfulWebhookRequest(
  rawBody: Buffer,
  headers: Headers,
  url: URL,
): { ok: true; method: 'hmac_v2' | 'token_v1' } | { ok: false; status: 401 | 503; error: string } {
  const secret = process.env.PRINTFUL_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'PRINTFUL_WEBHOOK_SECRET is not configured.',
    };
  }

  const signatureHeader = headers.get('x-pf-webhook-signature')?.trim();
  if (signatureHeader) {
    const keyBuffer =
      secret.length % 2 === 0 && HEX_SECRET_REGEX.test(secret)
        ? Buffer.from(secret, 'hex')
        : Buffer.from(secret, 'utf8');
    const computedHex = crypto
      .createHmac('sha256', keyBuffer)
      .update(rawBody)
      .digest('hex')
      .toLowerCase();

    if (timingSafeStringEqual(computedHex, signatureHeader.toLowerCase())) {
      return { ok: true, method: 'hmac_v2' };
    }
    return {
      ok: false,
      status: 401,
      error: 'Invalid Printful webhook signature or token.',
    };
  }

  const tokenCandidate = (
    url.searchParams.get('token') ??
    headers.get('x-webhook-token') ??
    ''
  ).trim();
  if (tokenCandidate && timingSafeStringEqual(tokenCandidate, secret)) {
    return { ok: true, method: 'token_v1' };
  }

  return {
    ok: false,
    status: 401,
    error: 'Invalid Printful webhook signature or token.',
  };
}

export interface NormalizedPrintfulWebhookEvent {
  eventType: string;
  printfulOrderId: number | null;
  externalId: string | null;
  nextOrderStatus: 'fulfilling' | 'shipped' | 'delivered' | null;
  printfulStatus: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  trackingCarrier: string | null;
  note: string | null;
}

function toFinitePositiveInt(value: unknown): number | null {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function toNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function parsePrintfulWebhookEvent(payload: unknown): NormalizedPrintfulWebhookEvent {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const eventType = toNonEmptyString(root.type)?.toLowerCase() ?? 'unknown';
  const data =
    root.data && typeof root.data === 'object' ? (root.data as Record<string, unknown>) : {};
  const order =
    data.order && typeof data.order === 'object' ? (data.order as Record<string, unknown>) : {};
  const shipment =
    data.shipment && typeof data.shipment === 'object'
      ? (data.shipment as Record<string, unknown>)
      : {};

  const printfulOrderId =
    toFinitePositiveInt(order.id) ??
    toFinitePositiveInt(shipment.order_id) ??
    toFinitePositiveInt(data.order_id) ??
    null;

  const externalId =
    toNonEmptyString(order.external_id) ??
    toNonEmptyString(shipment.external_order_id) ??
    toNonEmptyString(data.external_id) ??
    null;

  const trackingNumber = toNonEmptyString(shipment.tracking_number);
  const trackingUrl = toNonEmptyString(shipment.tracking_url);
  const trackingCarrier = toNonEmptyString(shipment.carrier);
  const reason = toNonEmptyString(data.reason);

  switch (eventType) {
    case 'package_shipped':
    case 'shipment_sent':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: 'shipped',
        printfulStatus: 'fulfilled',
        trackingNumber,
        trackingUrl,
        trackingCarrier,
        note: trackingNumber
          ? `Shipped via ${trackingCarrier || 'carrier'} (${trackingNumber}).`
          : `Printful marked shipment sent (${eventType}).`,
      };

    case 'shipment_delivered':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: 'delivered',
        printfulStatus: 'fulfilled',
        trackingNumber,
        trackingUrl,
        trackingCarrier,
        note: `Carrier confirmed delivery via Printful (${eventType}).`,
      };

    case 'package_returned':
    case 'shipment_returned':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: null,
        printfulStatus: 'returned',
        trackingNumber,
        trackingUrl,
        trackingCarrier,
        note: reason ? `Shipment returned: ${reason}` : 'Shipment returned to Printful.',
      };

    case 'order_failed':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: null,
        printfulStatus: 'failed',
        trackingNumber: null,
        trackingUrl: null,
        trackingCarrier: null,
        note: reason ? `Printful order failed: ${reason}` : 'Printful order failed.',
      };

    case 'order_canceled':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: null,
        printfulStatus: 'canceled',
        trackingNumber: null,
        trackingUrl: null,
        trackingCarrier: null,
        note: reason ? `Printful order canceled: ${reason}` : 'Printful order canceled.',
      };

    case 'order_put_hold':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: null,
        printfulStatus: 'onhold',
        trackingNumber: null,
        trackingUrl: null,
        trackingCarrier: null,
        note: reason ? `Printful placed order on hold: ${reason}` : 'Printful placed order on hold.',
      };

    case 'order_remove_hold':
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: 'fulfilling',
        printfulStatus: 'pending',
        trackingNumber: null,
        trackingUrl: null,
        trackingCarrier: null,
        note: 'Printful removed hold; order resumed for fulfillment.',
      };

    case 'order_created':
    case 'order_updated': {
      const orderStatus = toNonEmptyString(order.status)?.toLowerCase() ?? null;
      const mappedStatus: NormalizedPrintfulWebhookEvent['nextOrderStatus'] =
        orderStatus === 'fulfilled'
          ? 'shipped'
          : orderStatus === 'pending' || orderStatus === 'inprocess'
            ? 'fulfilling'
            : null;
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: mappedStatus,
        printfulStatus: orderStatus,
        trackingNumber,
        trackingUrl,
        trackingCarrier,
        note: orderStatus ? `Printful order status updated to "${orderStatus}".` : null,
      };
    }

    default:
      return {
        eventType,
        printfulOrderId,
        externalId,
        nextOrderStatus: null,
        printfulStatus: toNonEmptyString(order.status)?.toLowerCase() ?? null,
        trackingNumber,
        trackingUrl,
        trackingCarrier,
        note: null,
      };
  }
}
