import { NextRequest, NextResponse } from 'next/server';
import {
  parsePrintfulWebhookEvent,
  verifyPrintfulWebhookRequest,
} from '@/lib/printful';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORDER_STATUS_RANK: Record<string, number> = {
  paid: 1,
  fulfilling: 2,
  shipped: 3,
  delivered: 4,
};

function canAdvanceOrderStatus(currentStatus: string, nextStatus: string): boolean {
  if (currentStatus === 'cancelled' || currentStatus === 'refunded') {
    return false;
  }
  const curRank = ORDER_STATUS_RANK[currentStatus] ?? 0;
  const nextRank = ORDER_STATUS_RANK[nextStatus] ?? 0;
  return nextRank > curRank;
}

export async function POST(req: NextRequest) {
  const rawBody = Buffer.from(await req.arrayBuffer());
  const verification = verifyPrintfulWebhookRequest(rawBody, req.headers, req.nextUrl);
  if (!verification.ok) {
    return NextResponse.json({ error: verification.error }, { status: verification.status });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return NextResponse.json({ error: 'Invalid JSON webhook payload.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'SUPABASE_SECRET_KEY is not configured.' },
      { status: 503 },
    );
  }

  const event = parsePrintfulWebhookEvent(payload);

  let matchedOrder: {
    id: string;
    status: string;
    printful_order_id: number | null;
  } | null = null;

  if (event.printfulOrderId !== null) {
    const { data } = await adminDb
      .from('orders')
      .select('id, status, printful_order_id')
      .eq('printful_order_id', event.printfulOrderId)
      .maybeSingle();
    if (data) {
      matchedOrder = data;
    }
  }

  if (!matchedOrder && event.externalId && UUID_REGEX.test(event.externalId)) {
    const { data } = await adminDb
      .from('orders')
      .select('id, status, printful_order_id')
      .eq('id', event.externalId)
      .maybeSingle();
    if (data) {
      matchedOrder = data;
    }
  }

  if (!matchedOrder) {
    return NextResponse.json({
      received: true,
      matched: false,
      eventType: event.eventType,
    });
  }

  const patch: Record<string, unknown> = {};
  if (event.printfulOrderId !== null && matchedOrder.printful_order_id === null) {
    patch.printful_order_id = event.printfulOrderId;
  }
  if (event.printfulStatus) {
    patch.printful_status = event.printfulStatus;
  }
  if (event.note) {
    patch.printful_note = event.note;
  }
  if (event.trackingNumber) {
    patch.tracking_number = event.trackingNumber;
  }
  if (event.trackingUrl) {
    patch.tracking_url = event.trackingUrl;
  }
  if (event.trackingCarrier) {
    patch.tracking_carrier = event.trackingCarrier;
  }
  if (
    event.nextOrderStatus &&
    canAdvanceOrderStatus(String(matchedOrder.status), event.nextOrderStatus)
  ) {
    patch.status = event.nextOrderStatus;
  }

  if (Object.keys(patch).length > 0) {
    const { error: updateErr } = await adminDb
      .from('orders')
      .update(patch)
      .eq('id', matchedOrder.id);

    if (updateErr) {
      console.error('[webhook/printful] DB update error:', updateErr);
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    received: true,
    matched: true,
    orderId: matchedOrder.id,
    eventType: event.eventType,
  });
}
