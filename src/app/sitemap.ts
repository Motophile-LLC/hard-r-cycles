import type { MetadataRoute } from 'next';
import { loadPublicCatalogProducts } from '@/lib/catalogServer';
import { absoluteUrl, getSiteOrigin } from '@/lib/seo';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const lastModified = new Date();
  const products = await loadPublicCatalogProducts();

  const productEntries: MetadataRoute.Sitemap = products.map((product) => {
    const entry: MetadataRoute.Sitemap[number] = {
      url: `${origin}/shop/${encodeURIComponent(product.handle)}`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.8,
    };
    if (product.image_url?.trim()) {
      entry.images = [absoluteUrl(product.image_url)];
    }
    return entry;
  });

  return [
    {
      url: `${origin}/`,
      lastModified,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${origin}/shop`,
      lastModified,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    ...productEntries,
    {
      url: `${origin}/about`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${origin}/shipping-returns`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${origin}/terms`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${origin}/privacy`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
  ];
}
