import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/adminAuth';
import {
  PrintfulApiError,
  confirmPrintfulOrder,
  createPrintfulOrder,
  findMatchingPrintfulVariant,
  isPrintfulConfigured,
  parsePrintfulVariants,
} from '@/lib/printful';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

interface StoredOrderItem {
  handle?: string;
  title?: string;
  quantity?: number;
  size?: string;
  color?: string;
  unitPriceCents?: number;
  checkoutMode?: string;
  printfulSyncVariantId?: number | null;
  printfulShippingId?: string | null;
}

interface StoredShippingAddress {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!isPrintfulConfigured()) {
    return NextResponse.json(
      { error: 'PRINTFUL_API_TOKEN is not configured on the server.' },
      { status: 503 },
    );
  }

  let body: { orderId?: unknown; action?: unknown };
  try {
    body = (await req.json()) as { orderId?: unknown; action?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const action = body.action === 'create_draft' || body.action === 'confirm' ? body.action : null;

  if (!orderId || !action) {
    return NextResponse.json(
      { error: 'orderId and action ("create_draft" | "confirm") are required.' },
      { status: 400 },
    );
  }

  const adminDb = getSupabaseAdminClient()!;
  const { data: order, error: orderErr } = await adminDb
    .from('orders')
    .select(
      'id, customer_email, shipping_name, shipping_address, items, status, fulfillment_mode, printful_order_id, printful_status, printful_note, printful_confirmed_at, stripe_payout_id',
    )
    .eq('id', orderId)
    .maybeSingle();

  if (orderErr) {
    return NextResponse.json({ error: orderErr.message }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  }

  try {
    if (action === 'create_draft') {
      if (order.printful_order_id !== null && order.printful_order_id !== undefined) {
        return NextResponse.json(
          { error: `Order already linked to Printful order #${order.printful_order_id}.` },
          { status: 400 },
        );
      }

      const rawItems = Array.isArray(order.items) ? (order.items as StoredOrderItem[]) : [];
      const podItems = rawItems.filter((item) => item.checkoutMode === 'stripe_pod');
      if (podItems.length === 0) {
        return NextResponse.json(
          { error: 'Order has no Printful POD (stripe_pod) line items.' },
          { status: 400 },
        );
      }

      const addr = (order.shipping_address ?? null) as StoredShippingAddress | null;
      if (!addr?.line1 || !addr?.city || !addr?.country || !addr?.postal_code) {
        return NextResponse.json(
          { error: 'Order is missing a complete shipping address required by Printful.' },
          { status: 400 },
        );
      }

      // Resolve any missing sync_variant_id by looking up the current product record
      const missingHandles = Array.from(
        new Set(
          podItems
            .filter(
              (item) =>
                typeof item.printfulSyncVariantId !== 'number' ||
                !Number.isInteger(item.printfulSyncVariantId) ||
                item.printfulSyncVariantId <= 0,
            )
            .map((item) => (typeof item.handle === 'string' ? item.handle.trim() : ''))
            .filter(Boolean),
        ),
      );

      const variantsByHandle = new Map<string, ReturnType<typeof parsePrintfulVariants>>();
      if (missingHandles.length > 0) {
        const { data: prodRows } = await adminDb
          .from('products')
          .select('handle, printful_variants')
          .in('handle', missingHandles);
        for (const p of prodRows ?? []) {
          variantsByHandle.set(String(p.handle), parsePrintfulVariants(p.printful_variants));
        }
      }

      const resolvedItems: Array<{
        syncVariantId: number;
        quantity: number;
        retailPrice: string;
      }> = [];

      for (const item of podItems) {
        let syncVariantId =
          typeof item.printfulSyncVariantId === 'number' &&
          Number.isInteger(item.printfulSyncVariantId) &&
          item.printfulSyncVariantId > 0
            ? item.printfulSyncVariantId
            : null;

        if (!syncVariantId && item.handle) {
          const matched = findMatchingPrintfulVariant(
            variantsByHandle.get(item.handle.trim()) ?? [],
            item.size ?? 'One Size',
            item.color ?? 'Standard',
          );
          if (matched) {
            syncVariantId = matched.sync_variant_id;
          }
        }

        if (!syncVariantId) {
          return NextResponse.json(
            {
              error: `Could not resolve Printful sync_variant_id for "${item.title ?? item.handle ?? 'POD item'}" (${item.size ?? 'One Size'} / ${item.color ?? 'Standard'}). Re-sync products from Printful in Products tab.`,
            },
            { status: 400 },
          );
        }

        const qty = Math.max(1, Math.floor(Number(item.quantity ?? 1)));
        const unitCents = Math.max(0, Math.round(Number(item.unitPriceCents ?? 0)));
        resolvedItems.push({
          syncVariantId,
          quantity: qty,
          retailPrice: (unitCents / 100).toFixed(2),
        });
      }

      const chosenShipping =
        podItems
          .find((i) => typeof i.printfulShippingId === 'string' && i.printfulShippingId.trim())
          ?.printfulShippingId?.trim() || undefined;

      const created = await createPrintfulOrder({
        externalId: String(order.id),
        recipient: {
          name: String(order.shipping_name || order.customer_email || 'Hard R Customer'),
          email: String(order.customer_email || ''),
          address1: String(addr.line1),
          address2: addr.line2 ? String(addr.line2) : undefined,
          city: String(addr.city),
          state_code: addr.state ? String(addr.state) : undefined,
          country_code: String(addr.country),
          zip: String(addr.postal_code),
        },
        items: resolvedItems,
        confirm: false,
        shipping: chosenShipping,
      });

      const note = 'Draft created in Printful from /admin ($0 charged until confirmed).';
      const { data: updated, error: updateErr } = await adminDb
        .from('orders')
        .update({
          printful_order_id: created.id,
          printful_status: created.status || 'draft',
          printful_note: note,
        })
        .eq('id', orderId)
        .select()
        .single();

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      return NextResponse.json({ order: updated, note });
    }

    // action === 'confirm'
    if (order.printful_order_id === null || order.printful_order_id === undefined) {
      return NextResponse.json(
        { error: 'Create a Printful draft before confirming production.' },
        { status: 400 },
      );
    }
    if (order.printful_status !== 'draft') {
      return NextResponse.json(
        { error: `Only Printful draft orders can be confirmed (current status: "${order.printful_status ?? 'unknown'}").` },
        { status: 400 },
      );
    }

    const confirmed = await confirmPrintfulOrder(Number(order.printful_order_id));
    const note = 'Confirmed for Printful production from /admin.';
    const { data: updated, error: updateErr } = await adminDb
      .from('orders')
      .update({
        status: 'fulfilling',
        printful_status: confirmed.status || 'pending',
        printful_confirmed_at: new Date().toISOString(),
        printful_note: note,
      })
      .eq('id', orderId)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ order: updated, note });
  } catch (err) {
    if (err instanceof PrintfulApiError) {
      return NextResponse.json(
        { error: `Printful API HTTP ${err.status}: ${err.message}` },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Printful operation failed.' },
      { status: 500 },
    );
  }
}
