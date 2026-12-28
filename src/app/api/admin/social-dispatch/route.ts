import { NextRequest, NextResponse } from 'next/server';
import {
  isSkitMigrationMissing,
  normalizeSocialDispatch,
} from '@/features/skit-madlibs/serverHelpers';
import {
  buildOfficialSocialBatch,
  executeOfficialSocialDispatch,
} from '@/features/skit-madlibs/socialPublisher';
import {
  getContent360AccountSummary,
  isContent360Configured,
} from '@/lib/content360';
import { requireAdminAuth } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient()!;
  const { data, error } = await adminDb
    .from('social_dispatch_queue')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) {
    if (isSkitMigrationMissing(error)) {
      return NextResponse.json({ migrationReady: false, dispatches: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    migrationReady: true,
    content360Configured: isContent360Configured(),
    content360WebhookConfigured: Boolean(process.env.CONTENT360_WEBHOOK_SECRET?.trim()),
    content360Accounts: getContent360AccountSummary(),
    dispatches: (data ?? []).map((row) =>
      normalizeSocialDispatch(row as Record<string, unknown>),
    ),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    mode?: unknown;
    sourceType?: unknown;
    sourceId?: unknown;
    title?: unknown;
    summary?: unknown;
    writers?: unknown;
    dropSku?: unknown;
    selfieWinnerHandle?: unknown;
    selfieCharacter?: unknown;
    mediaUrl?: unknown;
    siteUrl?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const mode: 'dry_run' | 'draft' | 'live' =
    body.mode === 'live' ? 'live' : body.mode === 'draft' ? 'draft' : 'dry_run';
  const sourceType =
    body.sourceType === 'selfie_winner' || body.sourceType === 'manual'
      ? body.sourceType
      : 'episode_drop';
  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : 'Hard R Cycles Shop Update';
  const summary =
    typeof body.summary === 'string' && body.summary.trim()
      ? body.summary.trim()
      : 'Check out the latest episode & community action in the 3D dealership.';

  const siteUrl =
    typeof body.siteUrl === 'string' && body.siteUrl.trim()
      ? body.siteUrl.trim()
      : process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;

  const selfieCharacter =
    body.selfieCharacter === 'v' || body.selfieCharacter === 'dick'
      ? body.selfieCharacter
      : 'scooter';

  const batch = buildOfficialSocialBatch({
    sourceType,
    sourceId: typeof body.sourceId === 'string' ? body.sourceId.trim() : null,
    title,
    summary,
    writers: Array.isArray(body.writers) ? body.writers.map(String) : [],
    dropSku: typeof body.dropSku === 'string' ? body.dropSku.trim() : null,
    selfieWinnerHandle:
      typeof body.selfieWinnerHandle === 'string'
        ? body.selfieWinnerHandle.trim()
        : null,
    selfieCharacter,
    mediaUrl: typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : null,
    siteUrl,
  });

  const results = await executeOfficialSocialDispatch(batch, mode, { title });

  const adminDb = getSupabaseAdminClient()!;
  const rowsToInsert = results.map((res) => ({
    source_type: sourceType,
    source_id:
      typeof body.sourceId === 'string' && body.sourceId.trim()
        ? body.sourceId.trim()
        : null,
    channel_handle: res.item.channel_handle,
    platform: res.item.platform,
    caption: res.item.caption,
    deep_link_url: res.item.deep_link_url,
    media_url: res.item.media_url,
    status: res.status,
    external_post_id: res.external_post_id,
    provider_response: res.provider_response,
    created_by: auth.userId,
  }));

  const { data: insertedRows, error: insertErr } = await adminDb
    .from('social_dispatch_queue')
    .insert(rowsToInsert)
    .select('*');

  if (insertErr) {
    if (isSkitMigrationMissing(insertErr)) {
      return NextResponse.json(
        { error: 'Run migration 008_skit_madlibs.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    mode,
    results,
    dispatches: (insertedRows ?? []).map((row) =>
      normalizeSocialDispatch(row as Record<string, unknown>),
    ),
  });
}
