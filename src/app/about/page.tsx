import type { Metadata } from 'next';
import { ArrowLeft, Flag, ShoppingBag, Users, Wrench } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ABOUT_FAQS,
  BRAND_NAME,
  BRAND_SOCIAL_URLS,
  buildAboutJsonLd,
  safeJsonLd,
} from '@/lib/seo';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'About & FAQ',
  description:
    'Learn about Hard R Cycles: the 3D virtual motorcycle dealership, Hard R Toons crew (V, Dick & Scooter), Flat Rate Panic discounts, Back Stunt Lot, Flat Track & Laguna Seca racing, and merch shipping.',
  alternates: {
    canonical: '/about',
  },
  openGraph: {
    title: `About & FAQ | ${BRAND_NAME}`,
    description:
      'Everything about the Hard R Cycles 3D virtual motorcycle shop, racing arcade, Flat Rate Panic rewards, and biker apparel storefront.',
    url: '/about',
  },
};

const HIGHLIGHTS = [
  {
    icon: Users,
    title: 'The 3D Dealership & Crew',
    body: 'Walk a living 3D cartoon motorcycle shop staffed by V at the counter and apparel racks, Dick the master mechanic, and Scooter the apprentice.',
  },
  {
    icon: Wrench,
    title: 'Flat Rate Panic Service Bays',
    body: 'Clock into the service bays to knock out repair orders under the clock and unlock single-use Stripe discount codes (5% / 10% / 15% off Hard R Originals).',
  },
  {
    icon: Flag,
    title: 'Back Stunt Lot & 2 Race Tracks',
    body: 'Hit the ramps in the Back Stunt Lot or chase fast laps on both Flat Track and Laguna Seca right in your desktop or mobile browser.',
  },
  {
    icon: ShoppingBag,
    title: 'Direct & Partner Merch Storefront',
    body: 'Shop Hard R Originals stocked gear and made-to-order Printful drops via Stripe Checkout alongside USA-made MotophileUSA partner tees and hoodies.',
  },
];

export default function AboutPage() {
  const aboutJsonLd = buildAboutJsonLd();

  return (
    <main className="min-h-dvh bg-stone-900 px-4 py-6 text-black sm:px-6 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(aboutJsonLd) }}
      />

      <div className="mx-auto max-w-4xl space-y-6">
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
                HARD R CYCLES • ABOUT
              </p>
              <h1 className="text-xl font-black uppercase leading-tight sm:text-2xl">
                About Hard R Cycles &amp; FAQ
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/shop"
              className="flex min-h-12 items-center gap-1.5 rounded-2xl border-3 border-black bg-white px-4 py-2 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-100"
            >
              Browse Catalog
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
          aria-label="What is inside Hard R Cycles"
          className="grid gap-4 sm:grid-cols-2"
        >
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="space-y-2 rounded-3xl border-4 border-black bg-white p-5 shadow-[6px_6px_0px_#000]"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-black bg-amber-300">
                  <Icon className="h-5 w-5 text-black" aria-hidden="true" />
                </div>
                <h2 className="text-base font-black uppercase text-black">
                  {item.title}
                </h2>
                <p className="text-sm font-medium leading-relaxed text-zinc-700">
                  {item.body}
                </p>
              </div>
            );
          })}
        </section>

        <section
          aria-label="Frequently Asked Questions"
          className="space-y-4 rounded-3xl border-4 border-black bg-white p-5 shadow-[8px_8px_0px_#000] sm:p-7"
        >
          <h2 className="text-lg font-black uppercase text-black sm:text-xl">
            Frequently Asked Questions
          </h2>
          <dl className="divide-y-2 divide-dashed divide-zinc-200">
            {ABOUT_FAQS.map((faq) => (
              <div key={faq.question} className="space-y-1.5 py-4 first:pt-1 last:pb-1">
                <dt className="text-base font-black text-black">
                  <h3>{faq.question}</h3>
                </dt>
                <dd className="text-sm font-medium leading-relaxed text-zinc-700">
                  {faq.answer}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-4 border-black bg-amber-50 p-4 text-xs font-black uppercase shadow-[6px_6px_0px_#000]">
          <nav
            aria-label="Footer links"
            className="flex flex-wrap items-center gap-3"
          >
            <Link href="/" className="hover:text-red-700 hover:underline">
              3D Shop Floor
            </Link>
            <Link href="/shop" className="hover:text-red-700 hover:underline">
              Catalog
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
            <a
              href="/llms.txt"
              className="hover:text-red-700 hover:underline"
            >
              llms.txt
            </a>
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
