import type { RackSlot, ShopProduct } from '@/types/shop';

export const PRODUCTION_SITE_URL = 'https://www.hardrcycles.com';
export const BRAND_NAME = 'Hard R Cycles';
export const BRAND_EMAIL = 'info@hardrcycles.com';

export const BRAND_SOCIAL_URLS: string[] = [
  'https://www.youtube.com/@HardRCycles',
  'https://www.facebook.com/profile.php?id=61598280504643',
  'https://www.instagram.com/hardrcycles',
  'https://www.tiktok.com/@hard.r.cycles',
  'https://www.lemon8-app.com/@hard.r.cycles',
];

export const DEFAULT_OG_IMAGE_PATH = '/brand/og-card.png';

export function getSiteUrl(): URL {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.hostname.toLowerCase() === 'hardrcycles.com') {
        parsed.protocol = 'https:';
        parsed.hostname = 'www.hardrcycles.com';
      }
      return parsed;
    } catch {
      // Fallback to production canonical domain when env var is malformed
    }
  }
  return new URL(PRODUCTION_SITE_URL);
}

export function getSiteOrigin(): string {
  return getSiteUrl().origin;
}

export function absoluteUrl(pathOrUrl: string): string {
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return getSiteOrigin();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return new URL(normalizedPath, getSiteOrigin()).toString();
}

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export const RACK_SEO_META: Record<
  RackSlot,
  { label: string; description: string }
> = {
  hard_r_originals: {
    label: 'Hard R Originals',
    description:
      'Official Hard R Cycles direct gear, stocked shop merch, and made-to-order drops.',
  },
  hats_beanies: {
    label: 'Hats & Beanies',
    description:
      'Snapbacks, shop caps, and garage beanies built for long rides and late-night wrenching.',
  },
  rack_1_humor: {
    label: 'Shop Humor',
    description:
      'Raunchy biker humor tees, mechanic shirts, and garage-floor hoodies.',
  },
  rack_2_definition: {
    label: 'Definition',
    description:
      'Heavyweight typographic Motophile Definition tees and hoodies for real riders.',
  },
  wall_braap: {
    label: "Talkin' Braap",
    description:
      "Official Talkin' Braap podcast hoodies, tees, and supporter gear.",
  },
  parts_shelf: {
    label: 'Parts & Bench Gear',
    description:
      'Shop-floor parts, accessories, and bench essentials stocked by Hard R Cycles.',
  },
  episode_drops: {
    label: 'Episode Drops',
    description:
      'Limited-run apparel and props featured in Hard R Toons episodes.',
  },
  motophile_partner: {
    label: 'MotophileUSA Partner',
    description:
      'USA & Union Made heavyweight biker apparel fulfilled through MotophileUSA.',
  },
  vip_secret_stash: {
    label: 'VIP Secret Stash',
    description: 'Members-only gear unlocked inside the Hard R Cycles shop floor.',
  },
};

export function formatProductDescription(product: ShopProduct): string {
  const parts: string[] = [];
  const cleanFit = product.fit_notes?.trim();
  const fulfillment =
    product.checkout_mode === 'shopify_link'
      ? 'Fulfilled by MotophileUSA.'
      : product.checkout_mode === 'stripe_pod'
        ? 'Hard R Originals made-to-order gear.'
        : 'Hard R Originals shop-stocked gear.';

  parts.push(`${product.title} — ${product.collection} from ${BRAND_NAME}.`);
  if (cleanFit) {
    parts.push(cleanFit);
  }
  if (product.sizes.length > 0) {
    parts.push(`Sizes: ${product.sizes.join(', ')}.`);
  }
  parts.push(fulfillment);

  const combined = parts.join(' ');
  return combined.length > 220 ? `${combined.slice(0, 217).trimEnd()}...` : combined;
}

export function buildHomeJsonLd(products: ShopProduct[]) {
  const origin = getSiteOrigin();
  const orgId = `${origin}/#organization`;
  const websiteId = `${origin}/#website`;
  const ogImageUrl = absoluteUrl(DEFAULT_OG_IMAGE_PATH);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Organization', 'OnlineStore'],
        '@id': orgId,
        name: BRAND_NAME,
        url: origin,
        logo: absoluteUrl('/brand/hard-r-cycles-logo.png'),
        image: ogImageUrl,
        email: BRAND_EMAIL,
        sameAs: BRAND_SOCIAL_URLS,
        description:
          'Interactive 3D virtual motorcycle shop, biker apparel storefront, Hard R Toons comedy crew, Flat Rate Panic service bay game, Stunt Lot, and racing arcade.',
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: origin,
        name: BRAND_NAME,
        publisher: { '@id': orgId },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/shop?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'VideoGame',
        '@id': `${origin}/#game`,
        name: 'Hard R Cycles: Flat Rate Panic & Stunt Lot',
        description:
          'Play Flat Rate Panic inside the 3D dealership service bays to earn merch discounts, rip wheelies in the Back Stunt Lot, and race Flat Track & Laguna Seca.',
        url: origin,
        image: ogImageUrl,
        genre: ['Arcade', 'Racing', 'Simulation'],
        gamePlatform: 'Web Browser',
        applicationCategory: 'Game',
        operatingSystem: 'Web',
        playMode: ['SinglePlayer', 'MultiPlayer'],
        author: { '@id': orgId },
        publisher: { '@id': orgId },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          url: origin,
        },
      },
      {
        '@type': 'ItemList',
        '@id': `${origin}/#featured-catalog`,
        name: 'Hard R Cycles Merch & Parts',
        numberOfItems: Math.min(products.length, 16),
        itemListElement: products.slice(0, 16).map((product, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${origin}/shop/${encodeURIComponent(product.handle)}`,
          name: product.title,
        })),
      },
    ],
  };
}

export function buildCatalogJsonLd(
  products: ShopProduct[],
  activeRackLabel?: string,
) {
  const origin = getSiteOrigin();
  const pageTitle = activeRackLabel
    ? `${activeRackLabel} — ${BRAND_NAME} Merch Catalog`
    : `${BRAND_NAME} Merch & Parts Catalog`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: pageTitle,
        url: `${origin}/shop`,
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${origin}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: origin,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Shop',
            item: `${origin}/shop`,
          },
        ],
      },
      {
        '@type': 'ItemList',
        name: pageTitle,
        numberOfItems: products.length,
        itemListElement: products.map((product, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${origin}/shop/${encodeURIComponent(product.handle)}`,
          name: product.title,
        })),
      },
    ],
  };
}

export function buildProductJsonLd(product: ShopProduct) {
  const origin = getSiteOrigin();
  const productUrl = `${origin}/shop/${encodeURIComponent(product.handle)}`;

  const imageSet = new Set<string>();
  if (product.image_url?.trim()) {
    imageSet.add(absoluteUrl(product.image_url));
  }
  if (Array.isArray(product.printful_variants)) {
    for (const variant of product.printful_variants) {
      if (variant.preview_url?.trim()) {
        imageSet.add(absoluteUrl(variant.preview_url));
      }
    }
  }
  const images = Array.from(imageSet);
  if (images.length === 0) {
    images.push(absoluteUrl('/brand/hard-r-cycles-logo.png'));
  }

  const brandName =
    product.checkout_mode === 'shopify_link' ? 'MotophileUSA' : BRAND_NAME;
  const isSinglePrice = product.price_min === product.price_max;
  const offerCount =
    Array.isArray(product.printful_variants) &&
    product.printful_variants.length > 0
      ? product.printful_variants.length
      : Math.max(1, product.sizes.length);

  const offers = isSinglePrice
    ? {
        '@type': 'Offer',
        price: product.price_min.toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: productUrl,
        itemCondition: 'https://schema.org/NewCondition',
      }
    : {
        '@type': 'AggregateOffer',
        lowPrice: product.price_min.toFixed(2),
        highPrice: product.price_max.toFixed(2),
        priceCurrency: 'USD',
        offerCount,
        availability: 'https://schema.org/InStock',
        url: productUrl,
      };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: product.title,
        description: formatProductDescription(product),
        sku: product.handle,
        url: productUrl,
        image: images,
        brand: {
          '@type': 'Brand',
          name: brandName,
        },
        category: product.collection,
        offers,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: origin,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Shop',
            item: `${origin}/shop`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: product.title,
            item: productUrl,
          },
        ],
      },
    ],
  };
}

export const ABOUT_FAQS: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: 'What is Hard R Cycles?',
    answer:
      'Hard R Cycles is an interactive 3D cartoon virtual motorcycle dealership, biker apparel storefront, and browser racing arcade starring the Hard R Toons crew (V, Dick, and Scooter). Visitors can walk the dealership floor, shop Hard R Originals and USA-made MotophileUSA apparel, wrench in the Flat Rate Panic service bays, tear up the Back Stunt Lot, and race two tracks: Flat Track and Laguna Seca.',
  },
  {
    question: 'Is the 3D shop and racing game free to play?',
    answer:
      'Yes. Exploring the 3D dealership floor, wrenching through Flat Rate Panic repair orders, riding the Back Stunt Lot, and racing Flat Track and Laguna Seca are all free to play directly in desktop and mobile web browsers with no download required.',
  },
  {
    question: 'How do I earn merch discounts in Flat Rate Panic?',
    answer:
      'Complete shift repair orders inside the Flat Rate Panic service bays with high efficiency to unlock single-use Stripe discount codes for direct Hard R Originals gear: 5% off at 90%+ efficiency, 10% off at 110%+, and 15% off at 130%+.',
  },
  {
    question:
      'What is the difference between Hard R Originals and MotophileUSA items?',
    answer:
      'Hard R Originals are direct shop-stocked DIY items and made-to-order Printful drops billed through Stripe Checkout on www.hardrcycles.com. Items labeled Buy on Shopify are USA & Union Made heavyweight partner apparel fulfilled through MotophileUSA.com.',
  },
  {
    question: 'How do shipping and returns work?',
    answer:
      'Shop-stocked DIY orders ship for a flat $9.95 USD rate under $125 or FREE at $125+ within 2–4 business days. Made-to-order Printful items calculate live carrier shipping rates at checkout and typically ship within 3–7 business days. If a direct Hard R Originals item arrives damaged, misprinted, or wrong, reply to your Stripe receipt within 14 days of delivery for a replacement or full refund.',
  },
  {
    question: 'Does Hard R Cycles work on phones?',
    answer:
      'Yes. Hard R Cycles supports mobile Safari and Chrome with touch controls, a compact landscape HUD, and standalone Home Screen PWA installation.',
  },
  {
    question: 'How can I contact Hard R Cycles?',
    answer:
      'Email info@hardrcycles.com or reply directly to your Stripe order receipt for order support. Official social accounts are @HardRCycles on YouTube, Instagram, and Facebook, and @hard.r.cycles on TikTok and Lemon8.',
  },
];

export function buildAboutJsonLd() {
  const origin = getSiteOrigin();
  const aboutUrl = `${origin}/about`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'AboutPage',
        name: `About ${BRAND_NAME} & FAQ`,
        url: aboutUrl,
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${origin}/#organization` },
      },
      {
        '@type': 'FAQPage',
        mainEntity: ABOUT_FAQS.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: origin,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'About & FAQ',
            item: aboutUrl,
          },
        ],
      },
    ],
  };
}
