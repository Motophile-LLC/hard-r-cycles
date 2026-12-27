import type { Metadata } from 'next';
import { ArrowLeft, Truck } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductPurchasePanel } from '@/components/shop/ProductPurchasePanel';
import {
  DEFAULT_PRODUCT_IMAGE,
  getProductDescription,
  loadPublicCatalogProducts,
  loadPublicProductByHandle,
} from '@/lib/catalogServer';
import {
  BRAND_NAME,
  absoluteUrl,
  buildProductJsonLd,
  safeJsonLd,
} from '@/lib/seo';

export const revalidate = 300;

export async function generateStaticParams() {
  const products = await loadPublicCatalogProducts();
  return products.map((product) => ({
    handle: product.handle,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const product = await loadPublicProductByHandle(handle);

  if (!product) {
    return {
      title: 'Product Not Found',
      robots: { index: false, follow: false },
    };
  }

  const description = getProductDescription(product);
  const canonicalPath = `/shop/${encodeURIComponent(product.handle)}`;
  const ogImage = absoluteUrl(product.image_url?.trim() || DEFAULT_PRODUCT_IMAGE);

  return {
    title: product.title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: 'website',
      siteName: BRAND_NAME,
      title: `${product.title} | ${BRAND_NAME}`,
      description,
      url: canonicalPath,
      images: [
        {
          url: ogImage,
          alt: product.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${product.title} | ${BRAND_NAME}`,
      description,
      images: [ogImage],
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const product = await loadPublicProductByHandle(handle);

  if (!product) {
    notFound();
  }

  const allProducts = await loadPublicCatalogProducts();
  const relatedProducts = allProducts
    .filter((p) => p.handle !== product.handle)
    .sort((a, b) => {
      const aScore =
        (a.rack_slot === product.rack_slot ? 2 : 0) +
        (a.collection === product.collection ? 1 : 0);
      const bScore =
        (b.rack_slot === product.rack_slot ? 2 : 0) +
        (b.collection === product.collection ? 1 : 0);
      return bScore - aScore;
    })
    .slice(0, 4);

  const productJsonLd = buildProductJsonLd(product);

  return (
    <main className="min-h-dvh bg-stone-900 px-4 py-6 text-black sm:px-6 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productJsonLd) }}
      />

      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-4 border-black bg-amber-50 p-4 shadow-[8px_8px_0px_#000]">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="relative h-12 w-24 shrink-0 overflow-hidden rounded-xl border-2 border-black bg-black p-1"
            >
              <Image
                src="/brand/hard-r-cycles-logo.svg"
                alt="Hard R Cycles"
                fill
                className="object-contain"
              />
            </Link>
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-red-700">
                {product.collection}
              </p>
              <p className="text-sm font-black uppercase text-zinc-800">
                Hard R Cycles Storefront
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/shop"
              className="flex min-h-12 items-center gap-1.5 rounded-2xl border-3 border-black bg-white px-4 py-2 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-100"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Catalog
            </Link>
            <Link
              href="/"
              className="flex min-h-12 items-center gap-1.5 rounded-2xl border-3 border-black bg-amber-300 px-4 py-2 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200"
            >
              Enter 3D Shop Floor
            </Link>
          </div>
        </header>

        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-xs font-black uppercase text-amber-200"
        >
          <Link href="/" className="hover:underline">
            Home
          </Link>
          <span>/</span>
          <Link href="/shop" className="hover:underline">
            Shop
          </Link>
          <span>/</span>
          <span className="text-white">{product.title}</span>
        </nav>

        <article className="space-y-6 rounded-3xl border-4 border-black bg-white p-5 shadow-[8px_8px_0px_#000] sm:p-7">
          <div className="space-y-2 border-b-3 border-dashed border-zinc-200 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border-2 border-black bg-amber-200 px-2.5 py-0.5 text-[11px] font-black uppercase text-black">
                {product.collection}
              </span>
              <span className="rounded-lg border-2 border-black bg-zinc-100 px-2.5 py-0.5 text-[11px] font-black uppercase text-zinc-800">
                {product.department}
              </span>
            </div>
            <h1 className="text-2xl font-black uppercase leading-tight text-black sm:text-3xl">
              {product.title}
            </h1>
            <p className="text-sm font-semibold leading-relaxed text-zinc-700">
              {product.fit_notes}
            </p>
          </div>

          <ProductPurchasePanel product={product} />

          <div className="grid gap-4 border-t-3 border-dashed border-zinc-200 pt-5 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-2xl border-3 border-black bg-amber-50 p-4">
              <Truck
                className="mt-0.5 h-5 w-5 shrink-0 text-black"
                aria-hidden="true"
              />
              <div className="space-y-1 text-xs font-semibold text-zinc-800">
                <p className="font-black uppercase text-black">
                  Shipping &amp; Returns
                </p>
                <p>
                  {product.checkout_mode === 'shopify_link'
                    ? 'Fulfilled and shipped directly through our partner MotophileUSA.com.'
                    : product.checkout_mode === 'stripe_pod'
                      ? 'Made to order via Printful with live carrier shipping rates at checkout.'
                      : 'Flat $9.95 Garage Ground shipping under $125, or FREE shipping on $125+ shop-stocked orders.'}
                </p>
                <Link
                  href="/shipping-returns"
                  className="inline-block font-black uppercase text-black underline hover:text-red-700"
                >
                  Read full policy →
                </Link>
              </div>
            </div>

            {product.tags.length > 0 ? (
              <div className="space-y-2 rounded-2xl border-3 border-black bg-zinc-50 p-4">
                <p className="text-xs font-black uppercase text-black">Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {product.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-bold text-zinc-700"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </article>

        {relatedProducts.length > 0 ? (
          <section aria-label="Related products" className="space-y-3">
            <h2 className="text-lg font-black uppercase text-amber-300">
              More from {product.collection}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {relatedProducts.map((rel) => {
                const imgSrc = rel.image_url?.trim() || DEFAULT_PRODUCT_IMAGE;
                const isDefaultLogo = imgSrc === DEFAULT_PRODUCT_IMAGE;
                return (
                  <Link
                    key={rel.id}
                    href={`/shop/${encodeURIComponent(rel.handle)}`}
                    className="group flex flex-col overflow-hidden rounded-2xl border-3 border-black bg-white shadow-[4px_4px_0px_#000] hover:-translate-y-0.5"
                  >
                    <div
                      className={`relative aspect-square w-full border-b-3 border-black ${
                        isDefaultLogo ? 'bg-black' : 'bg-zinc-100'
                      }`}
                    >
                      <Image
                        src={imgSrc}
                        alt={rel.title}
                        fill
                        className={
                          isDefaultLogo
                            ? 'object-contain p-3'
                            : 'object-cover group-hover:scale-105'
                        }
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                      <p className="line-clamp-2 text-xs font-black leading-tight text-black">
                        {rel.title}
                      </p>
                      <p className="text-xs font-black text-emerald-700">
                        ${rel.price_min.toFixed(2)}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
