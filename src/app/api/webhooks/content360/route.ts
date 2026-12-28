import { NextRequest, NextResponse } from 'next/server';
import {
  parseContent360WebhookEvent,
  verifyContent360WebhookRequest,
} from '@/lib/content360';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function POST(req: NextRequest) {
  const rawBody = Buffer.from(await req.arrayBuffer());
  const verification = verifyContent360WebhookRequest(rawBody, req.headers);
  if (!verification.ok) {
    return NextResponse.json(
      { error: verification.error },
      { status: verification.status },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON webhook payload.' },
      { status: 400 },
    );
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'SUPABASE_SECRET_KEY is not configured.' },
      { status: 503 },
    );
  }

  const event = parseContent360WebhookEvent(payload);
  const candidateIds = [event.postUuid, event.postId].filter(
    (v): v is string => Boolean(v),
  );

  if (candidateIds.length === 0) {
    return NextResponse.json({
      received: true,
      eventType: event.eventType,
      matchedCount: 0,
    });
  }

  const { data: rows, error: findErr } = await adminDb
    .from('social_dispatch_queue')
    .select('id, platform, status, provider_response')
    .in('external_post_id', candidateIds);

  if (findErr) {
    console.error('[webhook/content360] lookup error:', findErr);
    return NextResponse.json({ error: findErr.message }, { status: 500 });
  }

  const matched = rows ?? [];
  const nowIso = new Date().toISOString();

  for (const row of matched) {
    const prevResponse =
      row.provider_response && typeof row.provider_response === 'object'
        ? (row.provider_response as Record<string, unknown>)
        : {};
    const platformKey = String(row.platform ?? '');
    const externalUrl =
      event.externalUrls[platformKey] ??
      (Object.keys(event.externalUrls).length > 0 ? null : undefined);

    const nextProviderResponse: Record<string, unknown> = {
      ...prevResponse,
      lastWebhookEvent: event.eventType,
      lastWebhookAt: nowIso,
      externalUrls: {
        ...((prevResponse.externalUrls && typeof prevResponse.externalUrls === 'object'
          ? prevResponse.externalUrls
          : {}) as Record<string, string>),
        ...event.externalUrls,
      },
      ...(externalUrl ? { externalUrl } : {}),
      ...(Object.keys(event.errors).length > 0 ? { webhookErrors: event.errors } : {}),
    };

    const patch: Record<string, unknown> = {
      provider_response: nextProviderResponse,
      updated_at: nowIso,
    };
    if (event.nextDispatchStatus) {
      patch.status = event.nextDispatchStatus;
    }

    const { error: updateErr } = await adminDb
      .from('social_dispatch_queue')
      .update(patch)
      .eq('id', row.id);

    if (updateErr) {
      console.error('[webhook/content360] update error:', updateErr);
    }
  }

  return NextResponse.json({
    received: true,
    eventType: event.eventType,
    matchedCount: matched.length,
  });
}
