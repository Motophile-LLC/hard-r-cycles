'use client';

import {
  CheckCircle2,
  ExternalLink,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  VIP_ORDER_THRESHOLD,
  VIP_SPEND_THRESHOLD,
  resolveCustomerMemoryState,
} from '@/features/npc-memory/resolver';
import {
  findMatchingPrintfulVariant,
  getAvailableSizesForColor,
  getVariantPreviewImage,
} from '@/lib/printfulVariants';
import { useShopStore } from '@/store/useShopStore';
import type { RackFilter, ShopProduct } from '@/types/shop';
import { withSpriteVersion } from '@/utils/spriteVersion';

const RACK_TABS: { id: RackFilter; label: string }[] = [
  { id: 'ALL', label: 'All Merch' },
  { id: 'hard_r_originals', label: 'Hard R Originals' },
  { id: 'hats_beanies', label: 'Hats & Beanies' },
  { id: 'vip_secret_stash', label: 'VIP Stash' },
  { id: 'rack_1_humor', label: 'Shop Humor' },
  { id: 'rack_2_definition', label: 'Definition' },
  { id: 'wall_braap', label: "Talkin' Braap" },
];

function getProductPriorityRank(p: ShopProduct): number {
  if (p.checkout_mode !== 'shopify_link') {
    if (p.rack_slot === 'hats_beanies') return 1;
    if (p.department === 'PARTS') return 2;
    return 0;
  }
  return 3;
}

const FREE_SHIPPING_THRESHOLD = 125;
const FLAT_SHIPPING_COST = 9.95;
const DEFAULT_MERCH_LOGO = '/brand/hard-r-cycles-logo.png';

const US_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' }, { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' }, { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' }, { code: 'DC', name: 'District of Columbia' },
  { code: 'FL', name: 'Florida' }, { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' }, { code: 'IL', name: 'Illinois' }, { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' }, { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' }, { code: 'ME', name: 'Maine' }, { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' }, { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' }, { code: 'MO', name: 'Missouri' }, { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' }, { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' }, { code: 'NM', name: 'New Mexico' }, { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' }, { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' }, { code: 'OR', name: 'Oregon' }, { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' }, { code: 'SC', name: 'South Carolina' }, { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' }, { code: 'TX', name: 'Texas' }, { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' }, { code: 'VA', name: 'Virginia' }, { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' }, { code: 'WI', name: 'Wisconsin' }, { code: 'WY', name: 'Wyoming' },
];

const CA_PROVINCES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'AB', name: 'Alberta' }, { code: 'BC', name: 'British Columbia' }, { code: 'MB', name: 'Manitoba' },
  { code: 'NB', name: 'New Brunswick' }, { code: 'NL', name: 'Newfoundland and Labrador' },
  { code: 'NS', name: 'Nova Scotia' }, { code: 'NT', name: 'Northwest Territories' },
  { code: 'NU', name: 'Nunavut' }, { code: 'ON', name: 'Ontario' }, { code: 'PE', name: 'Prince Edward Island' },
  { code: 'QC', name: 'Quebec' }, { code: 'SK', name: 'Saskatchewan' }, { code: 'YT', name: 'Yukon' },
];

interface ShippingRateOptionUI {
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

interface ShippingQuoteResponseUI {
  source: 'printful_live' | 'flat_diy' | 'destination_required' | 'fallback_estimate';
  fulfillmentMode: 'diy' | 'pod' | 'hybrid';
  hasPodItems: boolean;
  hasDiyItems: boolean;
  subtotalCents: number;
  destinationValid: boolean;
  requiresDestinationForCheckout: boolean;
  options: ShippingRateOptionUI[];
  warning: string | null;
  message: string | null;
}

function ProductCatalogCard({
  product,
  featured = false,
}: {
  product: ShopProduct;
  featured?: boolean;
}) {
  const addToCart = useShopStore((s) => s.addToCart);
  const variants = useMemo(
    () => (Array.isArray(product.printful_variants) ? product.printful_variants : []),
    [product.printful_variants],
  );
  const defaultColor = product.colors[0] ?? variants[0]?.color ?? 'Standard';
  const defaultSizes =
    variants.length > 0 ? getAvailableSizesForColor(variants, defaultColor) : product.sizes;
  const defaultSize = defaultSizes[0] ?? product.sizes[0] ?? 'One Size';
  const [selectedSize, setSelectedSize] = useState(defaultSize);
  const [selectedColor, setSelectedColor] = useState(defaultColor);
  const [addedPulse, setAddedPulse] = useState(false);
  const [brokenImgUrl, setBrokenImgUrl] = useState<string | null>(null);
  const isDirectStripe =
    product.checkout_mode === 'stripe_diy' || product.checkout_mode === 'stripe_pod';

  const availableSizes = useMemo(() => {
    if (variants.length === 0) return product.sizes;
    const forColor = getAvailableSizesForColor(variants, selectedColor);
    return forColor.length > 0 ? forColor : product.sizes;
  }, [variants, selectedColor, product.sizes]);

  const activeVariant = useMemo(() => {
    if (!isDirectStripe || variants.length === 0) return null;
    return findMatchingPrintfulVariant(variants, selectedSize, selectedColor);
  }, [isDirectStripe, variants, selectedSize, selectedColor]);

  const fallbackImg = product.image_url?.trim() || DEFAULT_MERCH_LOGO;
  const candidateImg =
    variants.length > 0
      ? getVariantPreviewImage(variants, selectedSize, selectedColor, fallbackImg)
      : fallbackImg;
  const imgSrc =
    candidateImg && candidateImg !== brokenImgUrl ? candidateImg : DEFAULT_MERCH_LOGO;
  const isDefaultLogo = imgSrc === DEFAULT_MERCH_LOGO;
  const displayPrice = activeVariant ? activeVariant.retail_price : product.price_min;
  const variantUnavailable = isDirectStripe && variants.length > 0 && !activeVariant;

  const handleSelectColor = (clr: string) => {
    setSelectedColor(clr);
    if (variants.length > 0) {
      const nextSizes = getAvailableSizesForColor(variants, clr);
      if (nextSizes.length > 0 && !nextSizes.includes(selectedSize)) {
        setSelectedSize(nextSizes[0]);
      }
    }
  };

  const handleAdd = () => {
    if (variantUnavailable) return;
    addToCart({
      handle: product.handle,
      title: product.title,
      image_url: imgSrc,
      unitPrice: displayPrice,
      size: activeVariant?.size ?? selectedSize,
      color: activeVariant?.color ?? selectedColor,
      checkoutMode: product.checkout_mode,
      printfulSyncVariantId: activeVariant?.sync_variant_id ?? null,
    });
    setAddedPulse(true);
    window.setTimeout(() => setAddedPulse(false), 1600);
  };

  return (
    <article
      className={`flex gap-3 rounded-2xl border-3 p-3 shadow-[4px_4px_0px_#000] ${
        featured
          ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-400'
          : 'border-black bg-white'
      }`}
    >
      <div
        className={`relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border-2 border-black ${
          isDefaultLogo ? 'bg-black' : 'bg-zinc-100'
        }`}
      >
        <Image
          src={imgSrc}
          alt={product.title}
          fill
          onError={() => setBrokenImgUrl(candidateImg)}
          className={isDefaultLogo ? 'object-contain p-1.5' : 'object-cover'}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {featured ? (
              <span className="rounded border border-black bg-orange-500 px-1.5 py-0.5 text-[10px] font-black uppercase text-white">
                Featured Drop
              </span>
            ) : null}
            <span className="rounded border border-black bg-amber-200 px-1.5 py-0.5 text-[10px] font-black uppercase text-black">
              {product.collection}
            </span>
            {product.checkout_mode === 'stripe_diy' ? (
              <span className="rounded border border-black bg-cyan-200 px-1.5 py-0.5 text-[10px] font-black uppercase text-black">
                Shop Stocked
              </span>
            ) : product.checkout_mode === 'stripe_pod' ? (
              <span className="rounded border border-black bg-purple-200 px-1.5 py-0.5 text-[10px] font-black uppercase text-black">
                Made to Order
              </span>
            ) : null}
          </div>
          <span className="shrink-0 text-xs font-black text-emerald-700">
            {activeVariant
              ? `$${displayPrice.toFixed(2)}`
              : product.price_min === product.price_max
                ? `$${product.price_min.toFixed(2)}`
                : `$${product.price_min.toFixed(2)}–$${product.price_max.toFixed(2)}`}
          </span>
        </div>

        <h2 className="mt-1 text-sm font-black leading-tight text-black">
          {product.title}
        </h2>
        <p className="mt-1 text-[11px] font-semibold text-zinc-600">
          {product.fit_notes}
        </p>

        {isDirectStripe ? (
          <div className="mt-2 space-y-1.5">
            {availableSizes.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-black uppercase text-zinc-500">Size:</span>
                {availableSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={selectedSize === sz}
                    onClick={() => setSelectedSize(sz)}
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-black ${
                      selectedSize === sz
                        ? 'border-black bg-black text-amber-300'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            ) : null}

            {product.colors.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-black uppercase text-zinc-500">Color:</span>
                {product.colors.map((clr) => (
                  <button
                    key={clr}
                    type="button"
                    aria-pressed={selectedColor === clr}
                    onClick={() => handleSelectColor(clr)}
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-black ${
                      selectedColor === clr
                        ? 'border-black bg-amber-300 text-black'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    {clr}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={variantUnavailable}
                onClick={handleAdd}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-amber-400 px-3 py-1.5 text-xs font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {addedPulse ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Added to Cart
                  </>
                ) : variantUnavailable ? (
                  'Unavailable'
                ) : (
                  <>
                    <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                    Add to Cart
                  </>
                )}
              </button>
              {addedPulse ? (
                <button
                  type="button"
                  onClick={() => useShopStore.getState().setOpenDrawer('CART')}
                  className="cursor-pointer rounded-xl border-2 border-black bg-black px-2.5 py-1.5 text-[11px] font-black uppercase text-amber-300 hover:bg-zinc-800"
                >
                  Open Cart →
                </button>
              ) : null}
              <Link
                href={`/shop/${encodeURIComponent(product.handle)}`}
                onClick={() => useShopStore.getState().setOpenDrawer(null)}
                className="rounded-xl border-2 border-black bg-zinc-100 px-2.5 py-1.5 text-[11px] font-black uppercase text-black hover:bg-amber-200"
              >
                Details
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {product.sizes.map((sz) => (
                <span
                  key={sz}
                  className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-black text-zinc-800"
                >
                  {sz}
                </span>
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {product.external_url ? (
                <a
                  href={product.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-black bg-emerald-400 px-3 py-1.5 text-xs font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-emerald-300"
                >
                  Buy on Shopify
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : null}
              <Link
                href={`/shop/${encodeURIComponent(product.handle)}`}
                onClick={() => useShopStore.getState().setOpenDrawer(null)}
                className="rounded-xl border-2 border-black bg-zinc-100 px-2.5 py-1.5 text-[11px] font-black uppercase text-black hover:bg-amber-200"
              >
                Details
              </Link>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

export function ShopDrawer() {
  const hasHydrated = useShopStore((s) => s.hasHydrated);
  const openDrawer = useShopStore((s) => s.openDrawer);
  const activeRackFilter = useShopStore((s) => s.activeRackFilter);
  const products = useShopStore((s) => s.products);
  const productsSource = useShopStore((s) => s.productsSource);
  const cart = useShopStore((s) => s.cart);
  const appliedPromoCode = useShopStore((s) => s.appliedPromoCode);
  const unlockedRewards = useShopStore((s) => s.unlockedRewards);
  const highlightedDropHandle = useShopStore((s) => s.highlightedDropHandle);
  const highlightedDropQuery = useShopStore((s) => s.highlightedDropQuery);
  const customerMemory = useShopStore((s) => s.customerMemory);
  const userProfile = useShopStore((s) => s.userProfile);
  const userOrders = useShopStore((s) => s.userOrders);

  const memState = useMemo(
    () => resolveCustomerMemoryState(customerMemory, userProfile, userOrders),
    [customerMemory, userProfile, userOrders],
  );

  const [query, setQuery] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [shipCountryOverride, setShipCountryOverride] = useState<'US' | 'CA' | null>(null);
  const [shipStateOverride, setShipStateOverride] = useState<string | null>(null);
  const [shipPostalOverride, setShipPostalOverride] = useState<string | null>(null);
  const [shippingQuote, setShippingQuote] = useState<ShippingQuoteResponseUI | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingQuoteError, setShippingQuoteError] = useState<string | null>(null);
  const [selectedShippingId, setSelectedShippingId] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);

  const savedAddress = userProfile?.default_shipping_address;
  const savedCountryDefault: 'US' | 'CA' =
    savedAddress?.country?.trim().toUpperCase() === 'CA' ? 'CA' : 'US';
  const shipCountry: 'US' | 'CA' = shipCountryOverride ?? savedCountryDefault;
  const shipState =
    shipStateOverride ??
    (shipCountryOverride === null && savedAddress?.state?.trim()
      ? savedAddress.state.trim().toUpperCase().slice(0, 2)
      : '');
  const shipPostal =
    shipPostalOverride ??
    (savedAddress?.postal_code?.trim()
      ? savedAddress.postal_code.trim().toUpperCase()
      : '');

  const isOpen =
    openDrawer === 'APPAREL' ||
    openDrawer === 'PARTS' ||
    openDrawer === 'QUICK_SHOP' ||
    openDrawer === 'CART';

  const cartItemCount = hasHydrated
    ? cart.reduce((sum, item) => sum + item.quantity, 0)
    : 0;
  const cartSubtotal = hasHydrated
    ? cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    : 0;
  const hasPodItems = hasHydrated && cart.some((item) => item.checkoutMode === 'stripe_pod');
  const hasDiyItems = hasHydrated && cart.some((item) => item.checkoutMode === 'stripe_diy');
  const diySubtotal = hasHydrated
    ? cart
        .filter((item) => item.checkoutMode === 'stripe_diy')
        .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    : 0;
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - cartSubtotal);

  const fetchShippingQuote = useCallback(
    async (signal?: AbortSignal) => {
      if (!hasHydrated || cart.length === 0 || !hasPodItems) {
        setShippingQuote(null);
        setShippingQuoteError(null);
        return;
      }

      setShippingLoading(true);
      setShippingQuoteError(null);
      try {
        const res = await fetch('/api/shipping/rates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            items: cart.map((item) => ({
              handle: item.handle,
              quantity: item.quantity,
              size: item.size,
              color: item.color,
            })),
            destination: {
              country: shipCountry,
              state: shipState,
              postalCode: shipPostal,
            },
          }),
        });
        const json = (await res.json()) as ShippingQuoteResponseUI & { error?: string };
        if (!res.ok) {
          setShippingQuoteError(json.error ?? 'Could not calculate live shipping rates.');
          return;
        }
        setShippingQuote(json);
        setSelectedShippingId((prev) => {
          if (json.options.some((o) => o.id === prev)) return prev;
          return json.options[0]?.id ?? '';
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setShippingQuoteError('Network error fetching shipping rates.');
      } finally {
        if (!signal?.aborted) {
          setShippingLoading(false);
        }
      }
    },
    [hasHydrated, cart, hasPodItems, shipCountry, shipState, shipPostal],
  );

  // Debounced live Printful shipping rate lookup when Cart is open with POD items
  useEffect(() => {
    if (openDrawer !== 'CART' || !hasHydrated || cart.length === 0 || !hasPodItems) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchShippingQuote(controller.signal);
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [openDrawer, hasHydrated, cart.length, hasPodItems, fetchShippingQuote]);

  const selectedShippingOption = useMemo(() => {
    if (!shippingQuote || shippingQuote.options.length === 0) return null;
    return (
      shippingQuote.options.find((opt) => opt.id === selectedShippingId) ??
      shippingQuote.options[0] ??
      null
    );
  }, [shippingQuote, selectedShippingId]);

  const estimatedShippingDollars = useMemo(() => {
    if (!hasHydrated || cart.length === 0) return 0;
    if (hasPodItems) {
      return selectedShippingOption ? selectedShippingOption.amountCents / 100 : null;
    }
    return diySubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_COST;
  }, [hasHydrated, cart.length, hasPodItems, selectedShippingOption, diySubtotal]);

  const needsDestinationBeforeCheckout = Boolean(
    hasPodItems &&
      shippingQuote?.requiresDestinationForCheckout &&
      !shippingQuote.destinationValid,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const sheet = dialog.querySelector('[data-drawer-sheet="true"]');
      if (!sheet) return false;
      const r = sheet.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!p.active) return false;
      if (p.rack_slot === 'vip_secret_stash' && !memState.hasVipAccess) {
        return false;
      }
      if (openDrawer === 'PARTS' && activeRackFilter === 'ALL') {
        return p.department === 'PARTS' || p.rack_slot === 'hard_r_originals';
      }
      if (activeRackFilter !== 'ALL' && p.rack_slot !== activeRackFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.collection.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (highlightedDropHandle) {
        if (a.handle === highlightedDropHandle && b.handle !== highlightedDropHandle) {
          return -1;
        }
        if (b.handle === highlightedDropHandle && a.handle !== highlightedDropHandle) {
          return 1;
        }
      }
      if (openDrawer === 'PARTS') {
        const aIsParts = a.department === 'PARTS' ? 0 : 1;
        const bIsParts = b.department === 'PARTS' ? 0 : 1;
        if (aIsParts !== bIsParts) return aIsParts - bIsParts;
      } else {
        const rankDiff = getProductPriorityRank(a) - getProductPriorityRank(b);
        if (rankDiff !== 0) return rankDiff;
      }
      return a.sort_order - b.sort_order;
    });
  }, [
    products,
    openDrawer,
    activeRackFilter,
    query,
    highlightedDropHandle,
    memState.hasVipAccess,
  ]);

  const handleClose = () => {
    useShopStore.getState().setOpenDrawer(null);
  };

  const handleStripeCheckout = async () => {
    if (cart.length === 0 || checkoutBusy) return;
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const token = useShopStore.getState().authAccessToken;
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          items: cart.map((item) => ({
            handle: item.handle,
            quantity: item.quantity,
            size: item.size,
            color: item.color,
          })),
          promoCode: appliedPromoCode || undefined,
          ...(hasPodItems
            ? {
                shippingDestination: {
                  country: shipCountry,
                  state: shipState,
                  postalCode: shipPostal,
                },
                selectedShippingId: selectedShippingOption?.id || undefined,
              }
            : {}),
        }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        setCheckoutError(
          json.error ?? 'Could not initialize Stripe Checkout. Please try again.',
        );
        return;
      }
      window.location.href = json.url;
    } catch {
      setCheckoutError('Network error reaching checkout service. Please try again.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="shop-drawer-title"
      onClose={(e) => {
        e.currentTarget.returnValue = '';
        if (useShopStore.getState().openDrawer !== null) {
          useShopStore.getState().setOpenDrawer(null);
        }
      }}
      className="m-0 ml-auto h-dvh max-h-none w-[min(94dvw,500px)] max-w-none overflow-visible border-0 bg-transparent p-0 text-black"
    >
      <div
        data-drawer-sheet="true"
        className="flex h-full w-full flex-col border-l-4 border-black bg-amber-50 shadow-[-10px_0px_0px_#000]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-4 border-black bg-zinc-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2.5">
            {openDrawer === 'CART' ? (
              <ShoppingCart className="h-5 w-5 text-amber-300" aria-hidden="true" />
            ) : openDrawer === 'PARTS' ? (
              <Wrench className="h-5 w-5 text-amber-300" aria-hidden="true" />
            ) : (
              <ShoppingBag className="h-5 w-5 text-amber-300" aria-hidden="true" />
            )}
            <div>
              <h1 id="shop-drawer-title" className="text-lg font-black uppercase leading-none">
                {openDrawer === 'CART'
                  ? `Shop Bag (${cartItemCount})`
                  : openDrawer === 'PARTS'
                    ? 'Parts & Hard R Originals'
                    : openDrawer === 'QUICK_SHOP'
                      ? 'Quick Shop Catalog'
                      : "V's Apparel Racks"}
              </h1>
              <p className="mt-0.5 text-[11px] font-bold text-zinc-400">
                {productsSource === 'supabase'
                  ? `${products.length} live items via Supabase`
                  : `${products.length} stocked shop items`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                useShopStore
                  .getState()
                  .setOpenDrawer(openDrawer === 'CART' ? 'APPAREL' : 'CART')
              }
              className="flex cursor-pointer items-center gap-1 rounded-xl border-2 border-white bg-amber-400 px-2.5 py-1.5 text-xs font-black uppercase text-black hover:bg-amber-300"
            >
              {openDrawer === 'CART' ? (
                <span>Browse Merch</span>
              ) : (
                <>
                  <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cart ({cartItemCount})</span>
                </>
              )}
            </button>

            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close catalog drawer"
              className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-white bg-zinc-800 p-2 text-white hover:bg-red-600"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Cart View */}
        {openDrawer === 'CART' ? (
          <div className="flex flex-1 flex-col overflow-y-auto p-3 sm:p-4">
            {/* Shipping banner */}
            {hasPodItems ? (
              <div className="rounded-2xl border-3 border-black bg-purple-100 p-3 shadow-[3px_3px_0px_#000]">
                <div className="flex items-start justify-between gap-2 text-xs font-black text-black">
                  <span className="flex items-center gap-1.5">
                    <Truck className="h-4 w-4 shrink-0 text-purple-800" aria-hidden="true" />
                    Live Printful Carrier Shipping
                  </span>
                  <span className="rounded border border-black bg-white px-1.5 py-0.5 text-[10px] uppercase">
                    {hasDiyItems ? 'Hybrid Cart' : 'Made to Order'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-bold text-zinc-700">
                  {hasDiyItems
                    ? `Made-to-order Printful items use live carrier rates by address. Shop-stocked items ship flat $${FLAT_SHIPPING_COST.toFixed(2)} (free at $${FREE_SHIPPING_THRESHOLD}+ DIY).`
                    : 'Printful charges shipping separately by item & destination. Enter your State and ZIP below for exact carrier rates before paying.'}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border-3 border-black bg-white p-3 shadow-[3px_3px_0px_#000]">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="flex items-center gap-1.5">
                    <Truck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    {remainingForFreeShipping === 0
                      ? 'FREE Garage Ground Shipping Unlocked!'
                      : `$${remainingForFreeShipping.toFixed(2)} away from FREE shipping ($125+)`}
                  </span>
                  <span className="text-zinc-600">
                    Flat ${FLAT_SHIPPING_COST.toFixed(2)}
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full border-2 border-black bg-zinc-200">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{
                      width: `${Math.min(100, (cartSubtotal / FREE_SHIPPING_THRESHOLD) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Cart items */}
            <div className="mt-3 flex-1 space-y-2.5">
              {!hasHydrated ? null : cart.length === 0 ? (
                <div className="rounded-2xl border-3 border-black bg-white p-6 text-center">
                  <p className="text-sm font-black uppercase text-zinc-700">
                    Your Direct Bag Is Empty
                  </p>
                  <p className="mt-1 text-xs font-bold text-zinc-500">
                    Add Hard R Originals (stocked merch &amp; POD gear) here, or shop MotophileUSA partner shirts directly from any rack.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      useShopStore.getState().setOpenDrawer('APPAREL', 'hard_r_originals')
                    }
                    className="mt-4 cursor-pointer rounded-xl border-3 border-black bg-amber-300 px-4 py-2 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
                  >
                    Browse Hard R Originals
                  </button>
                </div>
              ) : (
                cart.map((item) => {
                  const cartImg = item.image_url?.trim() || DEFAULT_MERCH_LOGO;
                  const isCartDefaultLogo = cartImg === DEFAULT_MERCH_LOGO;
                  return (
                  <div
                    key={`${item.handle}-${item.size}-${item.color}`}
                    className="flex gap-3 rounded-2xl border-3 border-black bg-white p-3 shadow-[3px_3px_0px_#000]"
                  >
                    <div
                      className={`relative h-18 w-18 shrink-0 overflow-hidden rounded-xl border-2 border-black ${
                        isCartDefaultLogo ? 'bg-black' : 'bg-zinc-100'
                      }`}
                    >
                      <Image
                        src={cartImg}
                        alt={item.title}
                        fill
                        className={isCartDefaultLogo ? 'object-contain p-1' : 'object-cover'}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs font-black text-black">{item.title}</h3>
                        <button
                          type="button"
                          onClick={() =>
                            useShopStore
                              .getState()
                              .removeFromCart(item.handle, item.size, item.color)
                          }
                          aria-label={`Remove ${item.title}`}
                          className="cursor-pointer rounded-lg border border-zinc-300 p-1 text-zinc-500 hover:bg-red-100 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-[11px] font-bold text-zinc-500">
                        {item.size} • {item.color}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center gap-1 rounded-lg border-2 border-black bg-zinc-100 px-1 py-0.5">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() =>
                              useShopStore
                                .getState()
                                .updateCartQuantity(
                                  item.handle,
                                  item.size,
                                  item.color,
                                  item.quantity - 1,
                                )
                            }
                            className="cursor-pointer rounded p-1 hover:bg-white"
                          >
                            <Minus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <span className="min-w-5 text-center text-xs font-black">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() =>
                              useShopStore
                                .getState()
                                .updateCartQuantity(
                                  item.handle,
                                  item.size,
                                  item.color,
                                  item.quantity + 1,
                                )
                            }
                            className="cursor-pointer rounded p-1 hover:bg-white"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                        <span className="text-xs font-black text-emerald-700">
                          ${(item.unitPrice * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                  );
                })
              )}
            </div>

            {/* Live Printful Shipping Estimator */}
            {hasHydrated && cart.length > 0 && hasPodItems ? (
              <div className="mt-3 space-y-2.5 rounded-2xl border-3 border-black bg-white p-3 shadow-[3px_3px_0px_#000]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-black uppercase text-black">
                    <Truck className="h-3.5 w-3.5 text-purple-800" aria-hidden="true" />
                    Shipping Destination &amp; Live Rates
                  </span>
                  <button
                    type="button"
                    disabled={shippingLoading}
                    onClick={() => void fetchShippingQuote()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-amber-200 px-2 py-1 text-[10px] font-black uppercase text-black hover:bg-amber-300 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${shippingLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {shippingLoading ? 'Quoting...' : 'Get Rates'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="cart-ship-country"
                      className="mb-0.5 block text-[10px] font-black uppercase text-zinc-600"
                    >
                      Country
                    </label>
                    <select
                      id="cart-ship-country"
                      value={shipCountry}
                      onChange={(e) => {
                        const nextCountry = e.target.value === 'CA' ? 'CA' : 'US';
                        setShipCountryOverride(nextCountry);
                        setShipStateOverride('');
                      }}
                      className="w-full rounded-lg border-2 border-black bg-amber-50 px-2 py-1.5 text-xs font-black text-black"
                    >
                      <option value="US">US</option>
                      <option value="CA">CA</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cart-ship-state"
                      className="mb-0.5 block text-[10px] font-black uppercase text-zinc-600"
                    >
                      {shipCountry === 'CA' ? 'Province' : 'State'}
                    </label>
                    <select
                      id="cart-ship-state"
                      value={shipState}
                      onChange={(e) => setShipStateOverride(e.target.value)}
                      className="w-full rounded-lg border-2 border-black bg-amber-50 px-2 py-1.5 text-xs font-black text-black"
                    >
                      <option value="">Select</option>
                      {(shipCountry === 'CA' ? CA_PROVINCES : US_STATES).map((region) => (
                        <option key={region.code} value={region.code}>
                          {region.code} — {region.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cart-ship-postal"
                      className="mb-0.5 block text-[10px] font-black uppercase text-zinc-600"
                    >
                      {shipCountry === 'CA' ? 'Postal' : 'ZIP Code'}
                    </label>
                    <input
                      id="cart-ship-postal"
                      type="text"
                      value={shipPostal}
                      onChange={(e) => setShipPostalOverride(e.target.value.toUpperCase())}
                      placeholder={shipCountry === 'CA' ? 'M5V 3L9' : '37203'}
                      maxLength={10}
                      className="w-full rounded-lg border-2 border-black bg-amber-50 px-2 py-1.5 text-xs font-black uppercase text-black placeholder:font-semibold placeholder:text-zinc-400"
                    />
                  </div>
                </div>

                {shippingQuoteError ? (
                  <p role="alert" className="text-[11px] font-bold text-red-700">
                    {shippingQuoteError}
                  </p>
                ) : null}

                {shippingQuote?.warning ? (
                  <p className="rounded-lg border border-amber-600 bg-amber-50 px-2 py-1.5 text-[10px] font-bold text-amber-900">
                    {shippingQuote.warning}
                  </p>
                ) : null}

                {shippingQuote?.source === 'destination_required' && shippingQuote.message ? (
                  <p className="rounded-lg border border-dashed border-black/40 bg-zinc-50 px-2.5 py-2 text-[11px] font-bold text-zinc-700">
                    {shippingQuote.message}
                  </p>
                ) : null}

                {shippingQuote && shippingQuote.options.length > 0 ? (
                  <div className="space-y-1.5">
                    {shippingQuote.options.map((opt) => {
                      const active = selectedShippingOption?.id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedShippingId(opt.id)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-black px-2.5 py-2 text-left text-xs transition-colors ${
                            active
                              ? 'bg-emerald-200 text-black shadow-[2px_2px_0px_#000]'
                              : 'bg-zinc-50 text-zinc-800 hover:bg-amber-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-black">{opt.displayName}</p>
                            {opt.minDeliveryDays && opt.maxDeliveryDays ? (
                              <p className="text-[10px] font-bold text-zinc-600">
                                Est. {opt.minDeliveryDays}–{opt.maxDeliveryDays} business days
                              </p>
                            ) : null}
                          </div>
                          <span className="shrink-0 font-black text-emerald-900">
                            {opt.amountCents === 0
                              ? 'FREE'
                              : `$${(opt.amountCents / 100).toFixed(2)}`}
                          </span>
                        </button>
                      );
                    })}
                    {shippingQuote.source === 'printful_live' && shippingQuote.message ? (
                      <p className="text-[10px] font-bold text-zinc-500">
                        {shippingQuote.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Unlocked Flat Rate Panic Rewards & Promo Input */}
            <div className="mt-4 space-y-2.5 border-t-3 border-black pt-3">
              {hasHydrated && unlockedRewards.length > 0 ? (
                <div className="rounded-xl border-2 border-black bg-emerald-50 p-2.5">
                  <p className="text-[10px] font-black uppercase text-emerald-800">
                    Your Unlocked Flat Rate Panic Discounts
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {unlockedRewards.map((rw) => (
                      <button
                        key={rw.promoCode}
                        type="button"
                        onClick={() =>
                          useShopStore.getState().setAppliedPromoCode(rw.promoCode)
                        }
                        className={`cursor-pointer rounded-lg border-2 border-black px-2 py-1 text-[11px] font-black ${
                          appliedPromoCode === rw.promoCode
                            ? 'bg-emerald-500 text-white'
                            : 'bg-white text-black hover:bg-emerald-100'
                        }`}
                      >
                        {rw.promoCode} ({rw.discountPercent}% OFF)
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="cart-promo-input"
                  className="mb-1 flex items-center gap-1 text-[11px] font-black uppercase text-zinc-700"
                >
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  Promo / Shift Reward Code
                </label>
                <input
                  id="cart-promo-input"
                  type="text"
                  value={appliedPromoCode}
                  onChange={(e) =>
                    useShopStore.getState().setAppliedPromoCode(e.target.value)
                  }
                  placeholder="FLATRATE-10-XXXXXX"
                  className="w-full rounded-xl border-3 border-black bg-white px-3 py-2 text-sm font-black uppercase text-black placeholder:font-semibold placeholder:normal-case placeholder:text-zinc-400"
                />
              </div>

              {checkoutError ? (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-red-700 bg-red-50 px-3 py-2 text-xs font-bold text-red-800"
                >
                  {checkoutError}
                </div>
              ) : null}

              <div className="space-y-1 text-xs font-bold text-zinc-700">
                <div className="flex items-center justify-between">
                  <span>Subtotal</span>
                  <span className="font-black text-black">${cartSubtotal.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Shipping</span>
                  <span className="font-black text-black">
                    {shippingLoading && hasPodItems
                      ? 'Calculating...'
                      : estimatedShippingDollars === null
                        ? 'Enter State & ZIP'
                        : estimatedShippingDollars === 0
                          ? 'FREE'
                          : `$${estimatedShippingDollars.toFixed(2)}`}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-black/20 pt-1 text-sm font-black text-black">
                  <span>Estimated Total</span>
                  <span>
                    {estimatedShippingDollars === null
                      ? `$${cartSubtotal.toFixed(2)} + ship`
                      : `$${(cartSubtotal + estimatedShippingDollars).toFixed(2)}`}
                  </span>
                </div>
              </div>

              {needsDestinationBeforeCheckout ? (
                <p className="text-center text-[11px] font-bold text-purple-900">
                  Select your State/Province and ZIP/Postal Code above to unlock live Printful shipping rates.
                </p>
              ) : null}

              <button
                type="button"
                disabled={cart.length === 0 || checkoutBusy || needsDestinationBeforeCheckout}
                onClick={handleStripeCheckout}
                className="w-full cursor-pointer rounded-2xl border-4 border-black bg-emerald-400 py-3 text-sm font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checkoutBusy ? 'Connecting to Stripe...' : 'Checkout with Stripe →'}
              </button>

              <nav
                aria-label="Checkout policies"
                className="flex flex-wrap items-center justify-center gap-2.5 pt-1 text-[10px] font-black uppercase text-zinc-500"
              >
                <Link
                  href="/shop"
                  onClick={() => useShopStore.getState().setOpenDrawer(null)}
                  className="underline hover:text-black"
                >
                  Full Catalog
                </Link>
                <span>•</span>
                <Link
                  href="/about"
                  onClick={() => useShopStore.getState().setOpenDrawer(null)}
                  className="underline hover:text-black"
                >
                  About &amp; FAQ
                </Link>
                <span>•</span>
                <Link
                  href="/shipping-returns"
                  onClick={() => useShopStore.getState().setOpenDrawer(null)}
                  className="underline hover:text-black"
                >
                  Shipping &amp; Returns
                </Link>
                <span>•</span>
                <Link
                  href="/terms"
                  onClick={() => useShopStore.getState().setOpenDrawer(null)}
                  className="underline hover:text-black"
                >
                  Terms
                </Link>
                <span>•</span>
                <Link
                  href="/privacy"
                  onClick={() => useShopStore.getState().setOpenDrawer(null)}
                  className="underline hover:text-black"
                >
                  Privacy
                </Link>
              </nav>
            </div>
          </div>
        ) : (
          <>
            {/* Search & Rack Filters */}
            <search className="block border-b-3 border-black bg-amber-100 p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tees, hoodies, Dyna, Braap..."
                  aria-label="Search shop catalog"
                  className="w-full rounded-xl border-3 border-black bg-white py-2 pr-3 pl-9 text-sm font-bold text-black placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {RACK_TABS.map((tab) => {
                  const active = activeRackFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => useShopStore.getState().setActiveRackFilter(tab.id)}
                      className={`cursor-pointer rounded-lg border-2 border-black px-2.5 py-1 text-[11px] font-black uppercase transition-colors ${
                        active
                          ? 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                          : 'bg-white text-zinc-700 hover:bg-zinc-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </search>

            {/* Product List */}
            <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
              {activeRackFilter === 'vip_secret_stash' && memState.hasVipAccess ? (
                <div className="flex items-center gap-2.5 rounded-2xl border-3 border-black bg-amber-300 px-3.5 py-2.5 text-xs font-black text-black shadow-[3px_3px_0px_#000]">
                  <Sparkles className="h-4 w-4 shrink-0 text-black" aria-hidden="true" />
                  <span>
                    VIP Secret Stash Unlocked for {memState.riderName}! Dick kept the good stuff off the public floor.
                  </span>
                </div>
              ) : null}

              {highlightedDropQuery && !highlightedDropHandle ? (
                <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-black bg-amber-200 px-3 py-2 text-xs font-bold text-black shadow-[3px_3px_0px_#000]">
                  <span>
                    Drop Link: <strong>{highlightedDropQuery}</strong> — Browse the latest drops &amp; stocked gear below.
                  </span>
                  <button
                    type="button"
                    onClick={() => useShopStore.getState().setHighlightedDrop(null, null)}
                    aria-label="Dismiss drop notice"
                    className="shrink-0 cursor-pointer rounded-lg border border-black bg-white p-1 text-black hover:bg-zinc-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              {activeRackFilter === 'vip_secret_stash' && !memState.hasVipAccess ? (
                <div className="rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000]">
                  <div className="flex items-start gap-3">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-black bg-amber-200">
                      <Image
                        src={withSpriteVersion('/sprites/portraits/dick-glaring.png')}
                        alt="Dick guarding VIP Secret Stash"
                        fill
                        className="object-contain object-top pt-0.5"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-black uppercase text-red-700">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>VIP Secret Stash Locked</span>
                      </div>
                      <p className="mt-1 text-xs font-bold leading-snug text-zinc-800">
                        {memState.isSignedIn
                          ? `Dick locks the Secret Stash behind ${VIP_ORDER_THRESHOLD} verified Hard R orders or $${VIP_SPEND_THRESHOLD} total spend.`
                          : `Sign in with Google or Apple so Dick can track your orders and unlock the VIP Secret Stash.`}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-black uppercase">
                        <span className="rounded-lg border border-black bg-amber-100 px-2 py-1">
                          Orders: {memState.memory?.total_orders ?? 0} / {VIP_ORDER_THRESHOLD}
                        </span>
                        <span className="rounded-lg border border-black bg-amber-100 px-2 py-1">
                          Spend: ${Number(memState.memory?.lifetime_spend ?? 0).toFixed(2)} / ${VIP_SPEND_THRESHOLD}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!memState.isSignedIn ? (
                      <button
                        type="button"
                        onClick={() => {
                          useShopStore.getState().setOpenDrawer(null);
                          useShopStore.getState().setAccountModalOpen(true);
                        }}
                        className="flex-1 cursor-pointer rounded-xl border-3 border-black bg-emerald-400 px-4 py-2 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300"
                      >
                        Sign In with Google / Apple
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => useShopStore.getState().setActiveRackFilter('ALL')}
                      className="flex-1 cursor-pointer rounded-xl border-3 border-black bg-amber-300 px-4 py-2 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
                    >
                      Browse Open Racks
                    </button>
                  </div>
                </div>
              ) : openDrawer === 'PARTS' && activeRackFilter === 'ALL' ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 border-black bg-amber-100">
                      <Image
                        src={withSpriteVersion('/sprites/portraits/scooter-pop.png')}
                        alt="Scooter"
                        fill
                        className="object-contain object-top"
                      />
                    </div>
                    <div className="text-xs font-bold leading-snug text-zinc-800">
                      <p className="font-black uppercase text-orange-700">
                        Scooter&apos;s Parts &amp; Originals Counter
                      </p>
                      <p className="mt-0.5">
                        &ldquo;Direct shop-stocked Hard R Originals checkout right here in the Cart—and V keeps the full MotophileUSA apparel racks loaded next door!&rdquo;
                      </p>
                    </div>
                  </div>
                  {filteredProducts.map((product) => (
                    <ProductCatalogCard
                      key={product.handle}
                      product={product}
                      featured={product.handle === highlightedDropHandle}
                    />
                  ))}
                  {filteredProducts.length === 0 ? (
                    <div className="rounded-2xl border-3 border-black bg-white p-4 text-center text-xs font-bold text-zinc-600">
                      No direct Hard R Originals parts stocked yet—check back soon or add items via Admin!
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => useShopStore.getState().setOpenDrawer('APPAREL', 'ALL')}
                    className="w-full cursor-pointer rounded-2xl border-3 border-black bg-amber-300 py-3 text-sm font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200"
                  >
                    Browse All {products.length} Merch Items →
                  </button>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="rounded-2xl border-3 border-black bg-white p-6 text-center text-sm font-bold text-zinc-600">
                  {activeRackFilter === 'vip_secret_stash' && !query
                    ? 'VIP Secret Stash is unlocked — exclusive Hard R VIP drops will appear right here as soon as they hit the rack.'
                    : activeRackFilter === 'hats_beanies' && !query
                      ? 'No hats or beanies stocked yet—add headwear in Printful and sync from Admin!'
                      : activeRackFilter === 'hard_r_originals' && !query
                        ? 'No Hard R Originals stocked yet—add your first direct Stripe item in the Admin Dashboard!'
                        : `No merch matched "${query || activeRackFilter}". Clear the filter to browse all ${products.length} items.`}
                </div>
              ) : (
                filteredProducts.map((product) => (
                  <ProductCatalogCard
                    key={product.handle}
                    product={product}
                    featured={product.handle === highlightedDropHandle}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
