import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';
import {
  getShippingPolicy,
  getStripeClient,
  resolveSiteOrigin,
} from '@/lib/stripeServer';
import {
  orderShippingOptions,
  quoteCartShipping,
  truncateStripeDisplayName,
  type ShippingDestinationInput,
} from '@/lib/shippingQuotes';

function resolveAbsoluteImageUrl(origin: string, imageUrl: string | undefined): string[] {
  if (!imageUrl) return [];
  if (imageUrl.startsWith('https://') || imageUrl.startsWith('http://')) {
    return [imageUrl];
  }
  if (imageUrl.startsWith('/')) {
    return [`${origin}${imageUrl}`];
  }
  return [];
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const bodyObj = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const rawPromoCode =
    typeof bodyObj.promoCode === 'string'
      ? bodyObj.promoCode.trim().toUpperCase()
      : '';
  const shippingDestination =
    bodyObj.shippingDestination && typeof bodyObj.shippingDestination === 'object'
      ? (bodyObj.shippingDestination as ShippingDestinationInput)
      : null;
  const selectedShippingId =
    typeof bodyObj.selectedShippingId === 'string'
      ? bodyObj.selectedShippingId.trim()
      : '';

  const quote = await quoteCartShipping({
    items: bodyObj.items,
    destination: shippingDestination,
  });

  if (!quote.ok) {
    return NextResponse.json({ error: quote.error }, { status: quote.status });
  }

  if (quote.source === 'destination_required') {
    return NextResponse.json(
      {
        error:
          'Enter your shipping State/Province and ZIP/Postal Code in your bag first to calculate live Printful shipping rates.',
        requiresDestination: true,
      },
      { status: 400 },
    );
  }

  const stripe = getStripeClient();
  if (!stripe) {
    return NextResponse.json(
      {
        error:
          'Stripe Checkout is not configured yet on this deployment. Add STRIPE_SECRET_KEY in .env.local to accept direct payments.',
        stripeConfigured: false,
      },
      { status: 503 },
    );
  }

  const origin = resolveSiteOrigin(req);
  const { automaticTax } = getShippingPolicy();
  const { resolvedLineSpecs, fulfillmentMode } = quote;
  const orderedShippingOptions = orderShippingOptions(quote.options, selectedShippingId);
  const allowedCountries: ('US' | 'CA')[] =
    quote.source === 'printful_live' ? [quote.destination.country] : ['US', 'CA'];

  // Optional promo code verification against server reward_claims or active Stripe promotion codes
  let matchedRewardClaimId = '';
  let stripePromotionCodeId = '';

  if (rawPromoCode) {
    const adminDb = getSupabaseAdminClient();
    if (adminDb) {
      const { data: claim } = await adminDb
        .from('reward_claims')
        .select('id, stripe_promo_id, redeemed')
        .eq('promo_code', rawPromoCode)
        .maybeSingle();

      if (claim) {
        if (claim.redeemed) {
          return NextResponse.json(
            { error: `Promo code "${rawPromoCode}" has already been redeemed.` },
            { status: 400 },
          );
        }
        matchedRewardClaimId = claim.id;
        if (claim.stripe_promo_id) {
          stripePromotionCodeId = claim.stripe_promo_id;
        }
      }
    }

    if (!stripePromotionCodeId) {
      const promoList = await stripe.promotionCodes.list({
        code: rawPromoCode,
        active: true,
        limit: 1,
      });
      const found = promoList.data[0];
      if (!found) {
        return NextResponse.json(
          { error: `Promo code "${rawPromoCode}" is invalid or expired.` },
          { status: 400 },
        );
      }
      stripePromotionCodeId = found.id;
    }
  }

  const authResult = await getAuthenticatedUser(req);
  const authenticatedUserId = authResult.user?.userId ?? '';
  const authenticatedEmail = authResult.user?.email || undefined;

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(authenticatedEmail ? { customer_email: authenticatedEmail } : {}),
      shipping_address_collection: {
        allowed_countries: allowedCountries,
      },
      shipping_options: orderedShippingOptions.map((opt) => ({
        shipping_rate_data: {
          type: 'fixed_amount' as const,
          fixed_amount: { amount: opt.amountCents, currency: 'usd' },
          display_name: truncateStripeDisplayName(opt.displayName),
          ...(opt.minDeliveryDays && opt.maxDeliveryDays
            ? {
                delivery_estimate: {
                  minimum: { unit: 'business_day' as const, value: opt.minDeliveryDays },
                  maximum: { unit: 'business_day' as const, value: opt.maxDeliveryDays },
                },
              }
            : {}),
          metadata: {
            shipping_source: quote.source,
            ...(opt.printfulShippingId
              ? { printful_shipping_id: opt.printfulShippingId }
              : {}),
          },
        },
      })),
      ...(automaticTax ? { automatic_tax: { enabled: true } } : {}),
      ...(stripePromotionCodeId
        ? { discounts: [{ promotion_code: stripePromotionCodeId }] }
        : { allow_promotion_codes: true }),
      line_items: resolvedLineSpecs.map((line) => ({
        quantity: line.quantity,
        price_data: {
          currency: 'usd',
          unit_amount: line.unitPriceCents,
          product_data: {
            name: `${line.product.title} (${line.size} / ${line.color})`,
            description: `${line.product.collection} — Hard R Cycles`,
            images: resolveAbsoluteImageUrl(origin, line.imageUrl),
            metadata: {
              handle: line.product.handle,
              checkout_mode: line.product.checkout_mode,
              size: line.size,
              color: line.color,
              ...(line.printfulSyncVariantId
                ? { printful_sync_variant_id: String(line.printfulSyncVariantId) }
                : {}),
            },
          },
        },
      })),
      metadata: {
        app: 'hardrcycles',
        fulfillment_mode: fulfillmentMode,
        reward_claim_id: matchedRewardClaimId,
        promo_code: rawPromoCode,
        user_id: authenticatedUserId,
      },
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?checkout=cancelled`,
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      fulfillmentMode,
      shippingSource: quote.source,
    });
  } catch (err) {
    console.error('[api/checkout] Stripe create session failed:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to initialize Stripe Checkout session.',
      },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('session_id')?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: 'Missing session_id query parameter.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient();
  if (adminDb) {
    const { data: orderRow } = await adminDb
      .from('orders')
      .select(
        'id, stripe_session_id, subtotal, shipping_cost, total, currency, fulfillment_mode, status, tracking_number, items, created_at',
      )
      .eq('stripe_session_id', sessionId)
      .maybeSingle();

    if (orderRow) {
      return NextResponse.json({ source: 'database', order: orderRow });
    }
  }

  const stripe = getStripeClient();
  if (!stripe) {
    return NextResponse.json(
      {
        source: 'pending',
        message: 'Order confirmation recorded; Stripe detail lookup unavailable until keys are set.',
      },
      { status: 200 },
    );
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['line_items'],
    });

    return NextResponse.json({
      source: 'stripe',
      order: {
        stripe_session_id: session.id,
        status: session.payment_status === 'paid' ? 'paid' : session.payment_status,
        subtotal: ((session.amount_subtotal ?? 0) / 100).toFixed(2),
        shipping_cost: (((session.shipping_cost?.amount_total ?? 0) as number) / 100).toFixed(2),
        total: ((session.amount_total ?? 0) / 100).toFixed(2),
        currency: session.currency ?? 'usd',
        fulfillment_mode: session.metadata?.fulfillment_mode ?? 'diy',
        items:
          session.line_items?.data.map((li) => ({
            title: li.description ?? 'Hard R Cycles Item',
            quantity: li.quantity ?? 1,
            amountTotal: (li.amount_total ?? 0) / 100,
          })) ?? [],
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Checkout session not found.',
      },
      { status: 404 },
    );
  }
}
