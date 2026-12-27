import { NextResponse } from 'next/server';
import { loadPublicCatalogProducts } from '@/lib/catalogServer';
import {
  ABOUT_FAQS,
  BRAND_EMAIL,
  BRAND_NAME,
  BRAND_SOCIAL_URLS,
  RACK_SEO_META,
  getSiteOrigin,
} from '@/lib/seo';
import type { RackSlot } from '@/types/shop';

export const revalidate = 300;

const PUBLIC_COLLECTION_ORDER: RackSlot[] = [
  'hard_r_originals',
  'hats_beanies',
  'rack_1_humor',
  'rack_2_definition',
  'wall_braap',
  'parts_shelf',
  'episode_drops',
  'motophile_partner',
];

function formatFulfillmentLabel(mode: string): string {
  if (mode === 'stripe_diy') return 'Hard R Originals (Shop Stocked)';
  if (mode === 'stripe_pod') return 'Hard R Originals (Made to Order)';
  return 'MotophileUSA Partner (Shopify)';
}

export async function GET() {
  const origin = getSiteOrigin();
  const products = await loadPublicCatalogProducts();

  const lines: string[] = [
    `# ${BRAND_NAME}`,
    '',
    '> Interactive 3D cartoon virtual motorcycle dealership, biker apparel storefront, Hard R Toons comedy crew, Flat Rate Panic service bay game, Back Stunt Lot, and browser racing arcade (Flat Track & Laguna Seca).',
    '',
    `Website: ${origin}/`,
    `Contact: ${BRAND_EMAIL}`,
    '',
    '## Overview',
    '',
    'Hard R Cycles brings together a living 3D dealership floor (staffed by V at the counter/racks, Dick the master mechanic, and Scooter the apprentice), a direct biker apparel & parts storefront, and free-to-play browser motorcycle games. Players can earn single-use Stripe discount codes for Hard R Originals by completing high-efficiency shifts in Flat Rate Panic (5% at 90%+, 10% at 110%+, 15% at 130%+).',
    '',
    '## Key Pages',
    '',
    `- [3D Virtual Motorcycle Shop & Arcade](${origin}/): Walk the dealership floor, play Flat Rate Panic, enter the Back Stunt Lot, and race Flat Track & Laguna Seca.`,
    `- [Merch & Parts Catalog](${origin}/shop): Full server-rendered catalog of biker tees, hoodies, hats, beanies, Hard R Originals, and MotophileUSA partner gear.`,
    `- [About & FAQ](${origin}/about): Brand overview, game discount mechanics, fulfillment info, and frequently asked questions.`,
    `- [Shipping & Returns](${origin}/shipping-returns): Flat $9.95 DIY shipping (free at $125+), live Printful POD shipping rates, MotophileUSA partner terms, and 14-day damaged/wrong item guarantee.`,
    `- [Terms of Service](${origin}/terms): Terms covering the interactive shop, direct Stripe orders, partner links, and Flat Rate Panic rewards.`,
    `- [Privacy Policy](${origin}/privacy): Storage, Stripe checkout, leaderboard, and account privacy details.`,
    `- [Sitemap](${origin}/sitemap.xml): XML sitemap of all public pages and products.`,
    '',
    '## Collections',
    '',
    ...PUBLIC_COLLECTION_ORDER.map((slot) => {
      const meta = RACK_SEO_META[slot];
      return `- [${meta.label}](${origin}/shop?rack=${slot}): ${meta.description}`;
    }),
    '',
    `## Live Product Catalog (${products.length} active items)`,
    '',
  ];

  for (const product of products) {
    const url = `${origin}/shop/${encodeURIComponent(product.handle)}`;
    const price =
      product.price_min === product.price_max
        ? `$${product.price_min.toFixed(2)}`
        : `$${product.price_min.toFixed(2)}–$${product.price_max.toFixed(2)}`;
    const sizes =
      product.sizes.length > 0 ? ` | Sizes: ${product.sizes.join(', ')}` : '';
    const fit = product.fit_notes?.trim() ? ` — ${product.fit_notes.trim()}` : '';
    lines.push(
      `- [${product.title}](${url}): ${price} | ${product.collection} | ${formatFulfillmentLabel(product.checkout_mode)}${sizes}${fit}`,
    );
  }

  lines.push('', '## Frequently Asked Questions', '');
  for (const faq of ABOUT_FAQS) {
    lines.push(`### ${faq.question}`, '', faq.answer, '');
  }

  lines.push('## Official Social Profiles', '');
  for (const socialUrl of BRAND_SOCIAL_URLS) {
    lines.push(`- ${socialUrl}`);
  }
  lines.push('');

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
    },
  });
}
