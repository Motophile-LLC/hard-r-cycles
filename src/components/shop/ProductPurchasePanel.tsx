'use client';

import {
  CheckCircle2,
  ExternalLink,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  findMatchingPrintfulVariant,
  getAvailableSizesForColor,
  getVariantPreviewImage,
} from '@/lib/printfulVariants';
import { useShopStore } from '@/store/useShopStore';
import type { ShopProduct } from '@/types/shop';

const DEFAULT_MERCH_LOGO = '/brand/hard-r-cycles-logo.png';

export function ProductPurchasePanel({ product }: { product: ShopProduct }) {
  const addToCart = useShopStore((s) => s.addToCart);
  const cart = useShopStore((s) => s.cart);
  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const variants = useMemo(
    () =>
      Array.isArray(product.printful_variants) ? product.printful_variants : [],
    [product.printful_variants],
  );

  const defaultColor = product.colors[0] ?? variants[0]?.color ?? 'Standard';
  const defaultSizes =
    variants.length > 0
      ? getAvailableSizesForColor(variants, defaultColor)
      : product.sizes;
  const defaultSize = defaultSizes[0] ?? product.sizes[0] ?? 'One Size';

  const [selectedColor, setSelectedColor] = useState(defaultColor);
  const [selectedSize, setSelectedSize] = useState(defaultSize);
  const [addedPulse, setAddedPulse] = useState(false);
  const [brokenImgUrl, setBrokenImgUrl] = useState<string | null>(null);

  const isDirectStripe =
    product.checkout_mode === 'stripe_diy' ||
    product.checkout_mode === 'stripe_pod';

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
      ? getVariantPreviewImage(
          variants,
          selectedSize,
          selectedColor,
          fallbackImg,
        )
      : fallbackImg;
  const imgSrc =
    candidateImg && candidateImg !== brokenImgUrl
      ? candidateImg
      : DEFAULT_MERCH_LOGO;
  const isDefaultLogo = imgSrc === DEFAULT_MERCH_LOGO;

  const displayPrice = activeVariant
    ? activeVariant.retail_price
    : product.price_min;
  const variantUnavailable =
    isDirectStripe && variants.length > 0 && !activeVariant;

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
    window.setTimeout(() => setAddedPulse(false), 1800);
  };

  const priceLabel = activeVariant
    ? `$${displayPrice.toFixed(2)}`
    : product.price_min === product.price_max
      ? `$${product.price_min.toFixed(2)}`
      : `$${product.price_min.toFixed(2)}–$${product.price_max.toFixed(2)}`;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div
        className={`relative aspect-square w-full overflow-hidden rounded-3xl border-4 border-black shadow-[6px_6px_0px_#000] ${
          isDefaultLogo ? 'bg-black' : 'bg-zinc-100'
        }`}
      >
        <Image
          src={imgSrc}
          alt={product.title}
          fill
          priority
          onError={() => setBrokenImgUrl(candidateImg)}
          className={isDefaultLogo ? 'object-contain p-6' : 'object-cover'}
        />
      </div>

      <div className="flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-2xl font-black text-emerald-700 sm:text-3xl">
              {priceLabel}
            </span>
            <span className="rounded-xl border-2 border-black bg-amber-200 px-2.5 py-1 text-[11px] font-black uppercase text-black">
              {product.checkout_mode === 'stripe_diy'
                ? 'Shop Stocked (DIY)'
                : product.checkout_mode === 'stripe_pod'
                  ? 'Made to Order (POD)'
                  : 'MotophileUSA Partner'}
            </span>
          </div>

          {product.colors.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-xs font-black uppercase text-zinc-600">
                Color:{' '}
                <span className="text-black">{selectedColor}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {product.colors.map((clr) =>
                  isDirectStripe ? (
                    <button
                      key={clr}
                      type="button"
                      aria-pressed={selectedColor === clr}
                      onClick={() => handleSelectColor(clr)}
                      className={`cursor-pointer rounded-xl border-2 px-3 py-1.5 text-xs font-black uppercase transition-colors ${
                        selectedColor === clr
                          ? 'border-black bg-black text-amber-300 shadow-[2px_2px_0px_#000]'
                          : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:border-black hover:bg-amber-100'
                      }`}
                    >
                      {clr}
                    </button>
                  ) : (
                    <span
                      key={clr}
                      className="rounded-xl border-2 border-zinc-300 bg-zinc-100 px-2.5 py-1 text-[11px] font-bold uppercase text-zinc-800"
                    >
                      {clr}
                    </span>
                  ),
                )}
              </div>
            </div>
          ) : null}

          {availableSizes.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-xs font-black uppercase text-zinc-600">
                Size:{' '}
                {isDirectStripe ? (
                  <span className="text-black">{selectedSize}</span>
                ) : (
                  <span className="text-zinc-500">Available on Shopify</span>
                )}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableSizes.map((sz) =>
                  isDirectStripe ? (
                    <button
                      key={sz}
                      type="button"
                      aria-pressed={selectedSize === sz}
                      onClick={() => setSelectedSize(sz)}
                      className={`cursor-pointer rounded-xl border-2 px-3 py-1.5 text-xs font-black uppercase transition-colors ${
                        selectedSize === sz
                          ? 'border-black bg-black text-amber-300 shadow-[2px_2px_0px_#000]'
                          : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:border-black hover:bg-amber-100'
                      }`}
                    >
                      {sz}
                    </button>
                  ) : (
                    <span
                      key={sz}
                      className="rounded-xl border-2 border-zinc-300 bg-zinc-100 px-2.5 py-1 text-[11px] font-black text-zinc-800"
                    >
                      {sz}
                    </span>
                  ),
                )}
              </div>
            </div>
          ) : null}

          {variantUnavailable ? (
            <p className="rounded-xl border-2 border-red-400 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
              That color and size combo is currently unavailable. Pick another
              option above.
            </p>
          ) : null}
        </div>

        <div className="space-y-2.5 pt-2">
          {isDirectStripe ? (
            <>
              <button
                type="button"
                disabled={variantUnavailable}
                onClick={handleAdd}
                className="flex min-h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-4 border-black bg-emerald-400 px-5 py-3 text-sm font-black uppercase text-black shadow-[5px_5px_0px_#000] transition-transform hover:bg-emerald-300 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {addedPulse ? (
                  <>
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    Added to Shop Cart!
                  </>
                ) : (
                  <>
                    <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                    Add to Cart — ${displayPrice.toFixed(2)}
                  </>
                )}
              </button>

              {cartCount > 0 ? (
                <Link
                  href="/?dept=cart"
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-3 border-black bg-black px-5 py-2.5 text-xs font-black uppercase text-amber-300 shadow-[4px_4px_0px_#000] hover:bg-zinc-800"
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  Checkout in Shop Cart ({cartCount}) →
                </Link>
              ) : null}
            </>
          ) : product.external_url ? (
            <a
              href={product.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl border-4 border-black bg-emerald-400 px-5 py-3 text-sm font-black uppercase text-black shadow-[5px_5px_0px_#000] hover:bg-emerald-300"
            >
              Buy on Shopify (MotophileUSA)
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          ) : null}

          <Link
            href={`/?drop=${encodeURIComponent(product.handle)}`}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-3 border-black bg-amber-300 px-5 py-2.5 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            View in 3D Shop Floor
          </Link>
        </div>
      </div>
    </div>
  );
}
