import { cache } from 'react';
import { FALLBACK_CATALOG } from '@/data/fallbackCatalog';
import { parsePrintfulVariants } from '@/lib/printfulVariants';
import { formatProductDescription } from '@/lib/seo';
import { getSupabaseClient } from '@/lib/supabaseClient';
import type { ShopProduct } from '@/types/shop';

export const DEFAULT_PRODUCT_IMAGE = '/brand/hard-r-cycles-logo.png';

export interface ActiveProductsResult {
  source: 'supabase' | 'local';
  products: ShopProduct[];
  warning?: string;
}

export function isPublicSeoProduct(product: ShopProduct): boolean {
  return product.active && product.rack_slot !== 'vip_secret_stash';
}

export async function fetchActiveProductsFromStore(): Promise<ActiveProductsResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      source: 'local',
      products: FALLBACK_CATALOG,
    };
  }

  try {
    const { data, error } = await supabase
      .from('products')
      .select(
        'id, handle, title, collection, rack_slot, department, checkout_mode, external_url, price_min, price_max, colors, sizes, tags, fit_notes, image_url, active, sort_order, printful_sync_product_id, printful_variants',
      )
      .eq('active', true)
      .order('sort_order', { ascending: true });

    if (error || !data || data.length === 0) {
      return {
        source: 'local',
        warning: error?.message,
        products: FALLBACK_CATALOG,
      };
    }

    const products: ShopProduct[] = data.map((row) => ({
      ...row,
      price_min: Number(row.price_min),
      price_max: Number(row.price_max),
      colors: Array.isArray(row.colors) ? row.colors : [],
      sizes: Array.isArray(row.sizes) ? row.sizes : [],
      tags: Array.isArray(row.tags) ? row.tags : [],
      image_url:
        typeof row.image_url === 'string' && row.image_url.trim().length > 0
          ? row.image_url
          : DEFAULT_PRODUCT_IMAGE,
      printful_sync_product_id:
        typeof row.printful_sync_product_id === 'number'
          ? row.printful_sync_product_id
          : null,
      printful_variants: parsePrintfulVariants(row.printful_variants),
    }));

    return {
      source: 'supabase',
      products,
    };
  } catch (err) {
    return {
      source: 'local',
      warning: err instanceof Error ? err.message : 'Products unreachable',
      products: FALLBACK_CATALOG,
    };
  }
}

export const loadActiveProducts = cache(async (): Promise<ShopProduct[]> => {
  const result = await fetchActiveProductsFromStore();
  return result.products;
});

export const loadPublicCatalogProducts = cache(
  async (): Promise<ShopProduct[]> => {
    const products = await loadActiveProducts();
    return products.filter(isPublicSeoProduct);
  },
);

export const loadPublicProductByHandle = cache(
  async (handle: string): Promise<ShopProduct | null> => {
    const normalized = decodeURIComponent(handle).trim().toLowerCase();
    if (!normalized) return null;
    const products = await loadPublicCatalogProducts();
    return (
      products.find((p) => p.handle.trim().toLowerCase() === normalized) ?? null
    );
  },
);

export function getProductDescription(product: ShopProduct): string {
  return formatProductDescription(product);
}
