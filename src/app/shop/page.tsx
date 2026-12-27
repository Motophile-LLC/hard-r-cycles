import type { Metadata } from 'next';
import { ArrowLeft, Search, ShoppingBag } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import {
  DEFAULT_PRODUCT_IMAGE,
  loadPublicCatalogProducts,
} from '@/lib/catalogServer';
import {
  BRAND_NAME,
  BRAND_SOCIAL_URLS,
  RACK_SEO_META,
  buildCatalogJsonLd,
  safeJsonLd,
} from '@/lib/seo';
import type { RackSlot, ShopProduct } from '@/types/shop';

export const revalidate = 300;

const CATALOG_FILTER_RACKS: ReadonlyArray<{
  id: 'ALL' | RackSlot;
  label: string;
}> = [
  { id: 'ALL', label: 'All Merch' },
  { id: 'hard_r_originals', label: 'Hard R Originals' },
  { id: 'hats_beanies', label: 'Hats & Beanies' },
  { id: 'rack_1_humor', label: 'Shop Humor' },
  { id: 'rack_2_definition', label: 'Definition' },
  { id: 'wall_braap', label: "Talkin' Braap" },
  { id: 'parts_shelf', label: 'Parts & Bench Gear' },
];

const PUBLIC_RACK_SET = new Set<RackSlot>([
  'hard_r_originals',
  'hats_beanies',
  'rack_1_humor',
  'rack_2_definition',
  'wall_braap',
  'parts_shelf',
  'episode_drops',
  'motophile_partner',
]);

function parseRackParam(raw: string | string[] | undefined): RackSlot | null {
  const val = (Array.isArray(raw) ? raw[0] : raw ?? '').trim().toLowerCase();
  for (const rack of PUBLIC_RACK_SET) {
    if (rack === val) return rack;
  }
  return null;
}

function parseQueryParam(raw: string | string[] | undefined): string {
  return (Array.isArray(raw) ? raw[0] : raw ?? '').trim().slice(0, 80);
}

function matchesSearch(product: ShopProduct, qLower: string): boolean {
  if (!qLower) return true;
  if (product.title.toLowerCase().includes(qLower)) return true;
  if (product.collection.toLowerCase().includes(qLower)) return true;
  if (product.fit_notes.toLowerCase().includes(qLower)) return true;
  return product.tags.some((t) => t.toLowerCase().includes(qLower));
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const rack = parseRackParam(sp.rack);
  const query = parseQueryParam(sp.q);
  const rackMeta = rack ? RACK_SEO_META[rack] : null;

  const title = query
    ? `Search: "${query}" — Merch Catalog`
    : rackMeta
      ? `${rackMeta.label} — Merch Catalog`
      : 'Merch & Parts Catalog';

  const description = rackMeta
    ? rackMeta.description
    : 'Browse Hard R Cycles biker humor tees, hoodies, hats, beanies, Hard R Originals direct gear, and MotophileUSA partner apparel.';

  return {
    title,
    description,
    alternates: {
      canonical: '/shop',
    },
    openGraph: {
      title: `${title} | ${BRAND_NAME}`,
      description,
      url: '/shop',
    },
    robots: query
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

export default async function ShopCatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const activeRack = parseRackParam(sp.rack);
  const query = parseQueryParam(sp.q);
  const qLower = query.toLowerCase();

  const allProducts = await loadPublicCatalogProducts();
  const filteredProducts = allProducts.filter((product) => {
    if (activeRack && product.rack_slot !== activeRack) return false;
    return matchesSearch(product, qLower);
  });

  const activeRackMeta = activeRack ? RACK_SEO_META[activeRack] : null;
  const catalogJsonLd = buildCatalogJsonLd(
    filteredProducts,
    activeRackMeta?.label,
  );

  return (
    <main className="min-h-dvh bg-stone-900 px-4 py-6 text-black sm:px-6 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(catalogJsonLd) }}
      />

      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-4 border-black bg-amber-50 p-4 shadow-[8px_8px_0px_#000] sm:p-5">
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
                HARD R CYCLES • STOREFRONT
              </p>
              <h1 className="text-xl font-black uppercase leading-tight sm:text-2xl">
                {activeRackMeta ? activeRackMeta.label : 'Merch & Parts Catalog'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/?dept=cart"
              className="flex min-h-12 items-center gap-1.5 rounded-2xl border-3 border-black bg-white px-4 py-2 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-100"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              Open Cart
            </Link>
            <Link
              href="/"
              className="flex min-h-12 items-center gap-1.5 rounded-2xl border-3 border-black bg-amber-300 px-4 py-2 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Enter 3D Shop Floor
            </Link>
          </div>
        </header>

        <section
          aria-label="Catalog filters and search"
          className="space-y-3 rounded-3xl border-4 border-black bg-amber-100 p-4 shadow-[6px_6px_0px_#000]"
        >
          <p className="text-xs font-bold text-zinc-800 sm:text-sm">
            {activeRackMeta
              ? activeRackMeta.description
              : 'Shop Hard R Originals stocked merch, made-to-order gear, hats, beanies, and USA-made MotophileUSA biker apparel.'}
          </p>

          <form
            action="/shop"
            method="get"
            className="flex flex-wrap items-center gap-2"
          >
            {activeRack ? (
              <input type="hidden" name="rack" value={activeRack} />
            ) : null}
            <div className="relative min-w-56 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={query}
                placeholder="Search tees, hoodies, hats, Dyna..."
                className="w-full rounded-xl border-3 border-black bg-white py-2 pr-3 pl-9 text-sm font-bold text-black placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <button
              type="submit"
              className="cursor-pointer rounded-xl border-3 border-black bg-black px-4 py-2 text-xs font-black uppercase text-amber-300 shadow-[3px_3px_0px_#000] hover:bg-zinc-800"
            >
              Search
            </button>
          </form>

          <nav
            aria-label="Merch collections"
            className="flex flex-wrap gap-2 pt-1"
          >
            {CATALOG_FILTER_RACKS.map((item) => {
              const isActive =
                item.id === 'ALL' ? !activeRack : activeRack === item.id;
              const href =
                item.id === 'ALL' ? '/shop' : `/shop?rack=${item.id}`;
              return (
                <Link
                  key={item.id}
                  href={href}
                  className={`rounded-xl border-3 border-black px-3 py-1.5 text-xs font-black uppercase shadow-[3px_3px_0px_#000] transition-colors ${
                    isActive
                      ? 'bg-zinc-900 text-amber-300'
                      : 'bg-white text-black hover:bg-amber-200'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </section>

        {filteredProducts.length === 0 ? (
          <div className="rounded-3xl border-4 border-black bg-white p-8 text-center shadow-[6px_6px_0px_#000]">
            <p className="text-lg font-black uppercase text-black">
              No gear matched that search
            </p>
            <p className="mt-1 text-sm font-semibold text-zinc-600">
              Try another keyword or clear your filters to browse the full shop.
            </p>
            <Link
              href="/shop"
              className="mt-4 inline-flex rounded-2xl border-3 border-black bg-amber-300 px-5 py-2.5 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200"
            >
              Show All Merch
            </Link>
          </div>
        ) : (
          <section aria-label="Products">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProducts.map((product) => {
                const imgSrc =
                  product.image_url?.trim() || DEFAULT_PRODUCT_IMAGE;
                const isDefaultLogo = imgSrc === DEFAULT_PRODUCT_IMAGE;
                const priceText =
                  product.price_min === product.price_max
                    ? `$${product.price_min.toFixed(2)}`
                    : `$${product.price_min.toFixed(2)}–$${product.price_max.toFixed(2)}`;

                return (
                  <Link
                    key={product.id}
                    href={`/shop/${encodeURIComponent(product.handle)}`}
                    className="group flex flex-col overflow-hidden rounded-3xl border-4 border-black bg-white shadow-[6px_6px_0px_#000] transition-transform hover:-translate-y-0.5"
                  >
                    <div
                      className={`relative aspect-square w-full overflow-hidden border-b-4 border-black ${
                        isDefaultLogo ? 'bg-black' : 'bg-zinc-100'
                      }`}
                    >
                      <Image
                        src={imgSrc}
                        alt={product.title}
                        fill
                        className={
                          isDefaultLogo
                            ? 'object-contain p-6 transition-transform group-hover:scale-105'
                            : 'object-cover transition-transform group-hover:scale-105'
                        }
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="rounded-lg border-2 border-black bg-amber-200 px-2 py-0.5 text-[10px] font-black uppercase text-black">
                            {product.collection}
                          </span>
                          <span className="text-sm font-black text-emerald-700">
                            {priceText}
                          </span>
                        </div>
                        <h2 className="text-base font-black leading-tight text-black group-hover:text-red-700">
                          {product.title}
                        </h2>
                        <p className="line-clamp-2 text-xs font-semibold text-zinc-600">
                          {product.fit_notes}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-dashed border-zinc-200 pt-2.5 text-[11px] font-black uppercase text-zinc-600">
                        <span>
                          {product.checkout_mode === 'stripe_diy'
                            ? 'Shop Stocked'
                            : product.checkout_mode === 'stripe_pod'
                              ? 'Made to Order'
                              : 'MotophileUSA'}
                        </span>
                        <span className="text-black group-hover:underline">
                          View Item →
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-4 border-black bg-amber-50 p-4 text-xs font-black uppercase shadow-[6px_6px_0px_#000]">
          <nav
            aria-label="Footer links"
            className="flex flex-wrap items-center gap-3"
          >
            <Link href="/" className="hover:text-red-700 hover:underline">
              3D Shop Floor
            </Link>
            <Link href="/about" className="hover:text-red-700 hover:underline">
              About &amp; FAQ
            </Link>
            <Link
              href="/shipping-returns"
              className="hover:text-red-700 hover:underline"
            >
              Shipping &amp; Returns
            </Link>
            <Link href="/terms" className="hover:text-red-700 hover:underline">
              Terms
            </Link>
            <Link
              href="/privacy"
              className="hover:text-red-700 hover:underline"
            >
              Privacy
            </Link>
          </nav>

          <div className="flex flex-wrap items-center gap-3 text-zinc-700">
            <a
              href={BRAND_SOCIAL_URLS[0]}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-black hover:underline"
            >
              YouTube
            </a>
            <a
              href={BRAND_SOCIAL_URLS[2]}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-black hover:underline"
            >
              Instagram
            </a>
            <a
              href={BRAND_SOCIAL_URLS[1]}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-black hover:underline"
            >
              Facebook
            </a>
            <a
              href={BRAND_SOCIAL_URLS[3]}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-black hover:underline"
            >
              TikTok
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
