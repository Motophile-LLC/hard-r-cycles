import { NextRequest, NextResponse } from 'next/server';
import {
  quoteCartShipping,
  type ShippingDestinationInput,
} from '@/lib/shippingQuotes';

export async function POST(req: NextRequest) {
  let body: {
    items?: unknown;
    destination?: ShippingDestinationInput | null;
  };
  try {
    body = (await req.json()) as {
      items?: unknown;
      destination?: ShippingDestinationInput | null;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const quote = await quoteCartShipping({
    items: body.items,
    destination: body.destination,
  });

  if (!quote.ok) {
    return NextResponse.json({ error: quote.error }, { status: quote.status });
  }

  return NextResponse.json({
    source: quote.source,
    fulfillmentMode: quote.fulfillmentMode,
    hasPodItems: quote.hasPodItems,
    hasDiyItems: quote.hasDiyItems,
    subtotalCents: quote.subtotalCents,
    destinationValid: quote.destination.isComplete,
    requiresDestinationForCheckout: quote.requiresDestinationForCheckout,
    options: quote.options,
    warning: quote.warning,
    message: quote.message,
  });
}
