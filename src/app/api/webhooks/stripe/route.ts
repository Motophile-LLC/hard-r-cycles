import { NextRequest, NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { recordOrderInCustomerMemory } from '@/features/npc-memory/serverSync';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';
import { getStripeClient } from '@/lib/stripeServer';
import {
  determineFulfillmentMode,
  dispatchFulfillment,
  type FulfillableItem,
} from '@/lib/fulfillment';
import {
  PrintfulApiError,
  confirmPrintfulOrder,
  getPrintfulConfirmMode,
  isPrintfulConfigured,
} from '@/lib/printful';
import type { CheckoutMode } from '@/types/shop';

export async function POST(req: NextRequest) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!stripe || !webhookSecret) {
    return NextResponse.json(
      { error: 'Stripe webhook secret or secret key is not configured.' },
      { status: 503 },
    );
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header.' }, { status: 400 });
  }

  const rawBody = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.warn('[webhook/stripe] Invalid signature:', err);
    return NextResponse.json(
      { error: 'Webhook signature verification failed.' },
      { status: 400 },
    );
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'SUPABASE_SECRET_KEY is not configured for order persistence.' },
      { status: 503 },
    );
  }

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const eventSession = event.data.object as Stripe.Checkout.Session;
    if (eventSession.payment_status !== 'paid') {
      return NextResponse.json({ received: true, skipped: 'unpaid' });
    }

    // Ignore Checkout Sessions created by other apps sharing this Stripe account
    const isHardRSession =
      eventSession.metadata?.app === 'hardrcycles' ||
      Boolean(eventSession.metadata?.fulfillment_mode);
    if (!isHardRSession) {
      return NextResponse.json({ received: true, skipped: 'other_app_session' });
    }

    // Idempotency guard: avoid duplicating orders or Printful drafts on Stripe retries
    const { data: existingOrder } = await adminDb
      .from('orders')
      .select('id')
      .eq('stripe_session_id', eventSession.id)
      .maybeSingle();

    if (existingOrder) {
      return NextResponse.json({ received: true, idempotent: true, orderId: existingOrder.id });
    }

    const fullSession = await stripe.checkout.sessions.retrieve(eventSession.id, {
      expand: ['line_items.data.price.product', 'shipping_cost.shipping_rate'],
    });

    const shippingRateObj =
      fullSession.shipping_cost?.shipping_rate &&
      typeof fullSession.shipping_cost.shipping_rate !== 'string'
        ? fullSession.shipping_cost.shipping_rate
        : null;
    const chosenPrintfulShippingId =
      shippingRateObj?.metadata?.printful_shipping_id?.trim() || null;

    const items: FulfillableItem[] = [];
    for (const line of fullSession.line_items?.data ?? []) {
      const productObj =
        line.price?.product && typeof line.price.product !== 'string' && !('deleted' in line.price.product)
          ? line.price.product
          : null;
      const meta = productObj?.metadata ?? {};
      const qty = Math.max(1, line.quantity ?? 1);
      const unitCents = Math.round((line.amount_subtotal ?? 0) / qty);
      const mode: CheckoutMode =
        meta.checkout_mode === 'stripe_pod' || meta.checkout_mode === 'shopify_link'
          ? meta.checkout_mode
          : 'stripe_diy';
      const rawVariantId = Number(meta.printful_sync_variant_id);
      const printfulSyncVariantId =
        Number.isInteger(rawVariantId) && rawVariantId > 0 ? rawVariantId : null;

      items.push({
        handle: meta.handle || productObj?.id || 'custom-item',
        title: line.description || productObj?.name || 'Hard R Cycles Gear',
        quantity: qty,
        size: meta.size || 'One Size',
        color: meta.color || 'Standard',
        unitPriceCents: unitCents,
        checkoutMode: mode,
        printfulSyncVariantId,
        printfulShippingId: mode === 'stripe_pod' ? chosenPrintfulShippingId : null,
      });
    }

    const fulfillmentMode = determineFulfillmentMode(items.map((i) => i.checkoutMode));
    const shippingDetails = fullSession.collected_information?.shipping_details ?? null;
    const customerEmail =
      fullSession.customer_details?.email ||
      fullSession.customer_email ||
      'unknown@hardrcycles.local';

    const subtotal = Number(((fullSession.amount_subtotal ?? 0) / 100).toFixed(2));
    const shippingCost = Number(((fullSession.shipping_cost?.amount_total ?? 0) / 100).toFixed(2));
    const total = Number(((fullSession.amount_total ?? 0) / 100).toFixed(2));

    const userIdMeta = fullSession.metadata?.user_id?.trim() || null;
    const paymentIntentId =
      typeof fullSession.payment_intent === 'string'
        ? fullSession.payment_intent
        : fullSession.payment_intent?.id ?? null;

    const { data: insertedOrder, error: insertError } = await adminDb
      .from('orders')
      .insert({
        stripe_session_id: fullSession.id,
        stripe_payment_intent_id: paymentIntentId,
        user_id: userIdMeta,
        customer_email: customerEmail,
        shipping_name: shippingDetails?.name ?? fullSession.customer_details?.name ?? null,
        shipping_address: shippingDetails?.address ?? null,
        items,
        subtotal,
        shipping_cost: shippingCost,
        total,
        currency: fullSession.currency ?? 'usd',
        fulfillment_mode: fulfillmentMode,
        status: 'paid',
      })
      .select('id')
      .single();

    if (insertError) {
      // Unique violation means concurrent webhook delivery already wrote it
      if (insertError.code === '23505') {
        return NextResponse.json({ received: true, idempotent: true });
      }
      console.error('[webhook/stripe] DB insert error:', insertError);
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    // Backfill default shipping address onto the user's profile if empty
    if (userIdMeta && shippingDetails?.address?.line1) {
      const { data: prof } = await adminDb
        .from('profiles')
        .select('id, default_shipping_address')
        .eq('id', userIdMeta)
        .maybeSingle();

      if (prof && !prof.default_shipping_address) {
        await adminDb
          .from('profiles')
          .update({
            default_shipping_address: {
              name: shippingDetails.name ?? fullSession.customer_details?.name ?? '',
              line1: shippingDetails.address.line1 ?? '',
              line2: shippingDetails.address.line2 ?? '',
              city: shippingDetails.address.city ?? '',
              state: shippingDetails.address.state ?? '',
              postal_code: shippingDetails.address.postal_code ?? '',
              country: shippingDetails.address.country ?? 'US',
            },
            updated_at: new Date().toISOString(),
          })
          .eq('id', userIdMeta);
      }
    }

    // Sync paid native checkout to Dick's persistent customer_memory (pre-005 safe)
    try {
      await recordOrderInCustomerMemory(adminDb, {
        userId: userIdMeta,
        customerEmail,
        orderTotal: total,
        items,
      });
    } catch (memErr) {
      console.warn('[webhook/stripe] customer_memory sync failed:', memErr);
    }

    const dispatchResult = await dispatchFulfillment({
      orderId: insertedOrder.id,
      customerEmail,
      shipping: shippingDetails,
      items,
      printfulShippingId: chosenPrintfulShippingId,
    });

    await adminDb
      .from('orders')
      .update({
        status: dispatchResult.initialStatus,
        printful_order_id: dispatchResult.printfulOrderId,
        printful_status: dispatchResult.printfulStatus,
        printful_note: dispatchResult.podNote,
        printful_confirmed_at: dispatchResult.confirmedAt,
      })
      .eq('id', insertedOrder.id);

    const rewardClaimId = fullSession.metadata?.reward_claim_id?.trim();
    const promoCode = fullSession.metadata?.promo_code?.trim().toUpperCase();
    if (rewardClaimId) {
      await adminDb
        .from('reward_claims')
        .update({
          redeemed: true,
          redeemed_order_id: insertedOrder.id,
          redeemed_at: new Date().toISOString(),
        })
        .eq('id', rewardClaimId);
    } else if (promoCode) {
      await adminDb
        .from('reward_claims')
        .update({
          redeemed: true,
          redeemed_order_id: insertedOrder.id,
          redeemed_at: new Date().toISOString(),
        })
        .eq('promo_code', promoCode);
    }

    return NextResponse.json({
      received: true,
      orderId: insertedOrder.id,
      fulfillmentMode,
      printfulOrderId: dispatchResult.printfulOrderId,
      printfulStatus: dispatchResult.printfulStatus,
      podNote: dispatchResult.podNote,
    });
  } else if (event.type === 'payout.paid') {
    const payout = event.data.object as Stripe.Payout;
    const paymentIntentIds = new Set<string>();

    try {
      let startingAfter: string | undefined;
      for (let page = 0; page < 10; page += 1) {
        const txList = await stripe.balanceTransactions.list({
          payout: payout.id,
          type: 'charge',
          limit: 100,
          expand: ['data.source'],
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        });

        for (const txn of txList.data) {
          if (
            txn.source &&
            typeof txn.source === 'object' &&
            'object' in txn.source &&
            txn.source.object === 'charge'
          ) {
            const charge = txn.source as Stripe.Charge;
            const piId =
              typeof charge.payment_intent === 'string'
                ? charge.payment_intent
                : charge.payment_intent?.id ?? null;
            if (piId) {
              paymentIntentIds.add(piId);
            }
          }
        }

        if (!txList.has_more || txList.data.length === 0) break;
        startingAfter = txList.data[txList.data.length - 1]?.id;
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unable to list payout transactions.';
      console.warn('[webhook/stripe] payout.paid lookup skipped:', payout.id, reason);
      return NextResponse.json({
        received: true,
        payoutId: payout.id,
        payoutSkipped: true,
        reason,
      });
    }

    const piArray = Array.from(paymentIntentIds);
    if (piArray.length === 0) {
      return NextResponse.json({
        received: true,
        payoutId: payout.id,
        matchedOrders: 0,
        confirmedCount: 0,
      });
    }

    const { data: matchedOrders, error: lookupError } = await adminDb
      .from('orders')
      .select('id, status, printful_order_id, printful_status, stripe_payout_id')
      .in('stripe_payment_intent_id', piArray);

    if (lookupError) {
      console.error('[webhook/stripe] payout.paid order query failed:', lookupError);
      return NextResponse.json({ error: lookupError.message }, { status: 500 });
    }

    const ordersToProcess = matchedOrders ?? [];
    const confirmMode = getPrintfulConfirmMode();
    const printfulReady = isPrintfulConfigured();
    let confirmedCount = 0;

    for (const order of ordersToProcess) {
      const canAutoConfirm =
        confirmMode === 'on_payout' &&
        printfulReady &&
        order.printful_order_id !== null &&
        order.printful_order_id !== undefined &&
        order.printful_status === 'draft' &&
        order.status === 'paid';

      if (canAutoConfirm) {
        try {
          const confirmRes = await confirmPrintfulOrder(Number(order.printful_order_id));
          await adminDb
            .from('orders')
            .update({
              status: 'fulfilling',
              printful_status: confirmRes.status || 'pending',
              printful_confirmed_at: new Date().toISOString(),
              printful_note: `Auto-confirmed in Printful after Stripe payout ${payout.id} settled.`,
              stripe_payout_id: payout.id,
            })
            .eq('id', order.id);
          confirmedCount += 1;
        } catch (err) {
          const msg =
            err instanceof PrintfulApiError
              ? `HTTP ${err.status}: ${err.message}`
              : err instanceof Error
                ? err.message
                : 'Unknown Printful error';
          console.warn('[webhook/stripe] payout.paid Printful confirm failed:', order.id, msg);
          await adminDb
            .from('orders')
            .update({
              stripe_payout_id: payout.id,
              printful_note: `Stripe payout settled (${payout.id}), but Printful auto-confirm failed: ${msg}`,
            })
            .eq('id', order.id);
        }
      } else if (!order.stripe_payout_id) {
        await adminDb
          .from('orders')
          .update({ stripe_payout_id: payout.id })
          .eq('id', order.id);
      }
    }

    return NextResponse.json({
      received: true,
      payoutId: payout.id,
      matchedOrders: ordersToProcess.length,
      confirmedCount,
    });
  }

  return NextResponse.json({ received: true });
}
