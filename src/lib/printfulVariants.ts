import type { PrintfulVariantEntry } from '@/types/shop';

const SIZE_ORDER = [
  'XXS',
  '2XS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  'XXL',
  '3XL',
  'XXXL',
  '4XL',
  '5XL',
  '6XL',
  'ONE SIZE',
  'OSFA',
];

export function normalizeVariantKey(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function sortApparelSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const idxA = SIZE_ORDER.indexOf(a.trim().toUpperCase());
    const idxB = SIZE_ORDER.indexOf(b.trim().toUpperCase());
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

export function parsePrintfulVariants(raw: unknown): PrintfulVariantEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: PrintfulVariantEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const syncVariantId = Number(rec.sync_variant_id);
    const retailPrice = Number(rec.retail_price);
    if (!Number.isInteger(syncVariantId) || syncVariantId <= 0) continue;
    if (!Number.isFinite(retailPrice) || retailPrice < 0) continue;
    const rawVariantId =
      rec.variant_id !== null && rec.variant_id !== undefined ? Number(rec.variant_id) : null;
    entries.push({
      sync_variant_id: syncVariantId,
      variant_id: rawVariantId !== null && Number.isInteger(rawVariantId) ? rawVariantId : null,
      color: typeof rec.color === 'string' && rec.color.trim() ? rec.color.trim() : 'Standard',
      size: typeof rec.size === 'string' && rec.size.trim() ? rec.size.trim() : 'One Size',
      retail_price: Number(retailPrice.toFixed(2)),
      sku: typeof rec.sku === 'string' && rec.sku.trim() ? rec.sku.trim() : null,
      preview_url:
        typeof rec.preview_url === 'string' && rec.preview_url.trim()
          ? rec.preview_url.trim()
          : null,
    });
  }
  return entries;
}

export function findMatchingPrintfulVariant(
  variants: PrintfulVariantEntry[] | undefined | null,
  size: string,
  color: string,
): PrintfulVariantEntry | null {
  if (!Array.isArray(variants) || variants.length === 0) return null;

  const targetSize = normalizeVariantKey(size);
  const targetColor = normalizeVariantKey(color);

  const exact = variants.find(
    (v) =>
      normalizeVariantKey(v.size) === targetSize &&
      normalizeVariantKey(v.color) === targetColor,
  );
  if (exact) return exact;

  // Handle single-variant / One Size + Standard fallback safely
  if (variants.length === 1) {
    const only = variants[0];
    const sizeMatches =
      !targetSize ||
      targetSize === 'one size' ||
      normalizeVariantKey(only.size) === targetSize ||
      normalizeVariantKey(only.size) === 'one size';
    const colorMatches =
      !targetColor ||
      targetColor === 'standard' ||
      normalizeVariantKey(only.color) === targetColor ||
      normalizeVariantKey(only.color) === 'standard';
    if (sizeMatches && colorMatches) return only;
  }

  // Allow One Size fallback when color matches exactly
  if (!targetSize || targetSize === 'one size') {
    const byColor = variants.filter((v) => normalizeVariantKey(v.color) === targetColor);
    if (byColor.length === 1) return byColor[0];
  }

  // Allow Standard color fallback when size matches exactly
  if (!targetColor || targetColor === 'standard') {
    const bySize = variants.filter((v) => normalizeVariantKey(v.size) === targetSize);
    if (bySize.length === 1) return bySize[0];
  }

  return null;
}

export function getAvailableSizesForColor(
  variants: PrintfulVariantEntry[] | undefined | null,
  color: string,
): string[] {
  if (!Array.isArray(variants) || variants.length === 0) return [];
  const targetColor = normalizeVariantKey(color);
  const matches = variants.filter((v) => normalizeVariantKey(v.color) === targetColor);
  const uniqueSizes = Array.from(new Set(matches.map((v) => v.size)));
  return sortApparelSizes(uniqueSizes);
}

export function getVariantDisplayPrice(
  variants: PrintfulVariantEntry[] | undefined | null,
  size: string,
  color: string,
  fallbackPrice: number,
): number {
  const matched = findMatchingPrintfulVariant(variants, size, color);
  return matched ? matched.retail_price : fallbackPrice;
}

export function getVariantPreviewImage(
  variants: PrintfulVariantEntry[] | undefined | null,
  size: string,
  color: string,
  fallbackImage: string,
): string {
  const matched = findMatchingPrintfulVariant(variants, size, color);
  if (matched?.preview_url) return matched.preview_url;

  if (Array.isArray(variants) && variants.length > 0) {
    const targetColor = normalizeVariantKey(color);
    const sameColorWithPreview = variants.find(
      (v) => normalizeVariantKey(v.color) === targetColor && v.preview_url,
    );
    if (sameColorWithPreview?.preview_url) return sameColorWithPreview.preview_url;
  }

  return fallbackImage;
}
