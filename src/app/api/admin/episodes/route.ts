import { NextRequest, NextResponse } from 'next/server';
import { isValidUuid } from '@/features/selfie-contest/serverHelpers';
import {
  isSkitMigrationMissing,
  normalizeEpisodeKnowledge,
} from '@/features/skit-madlibs/serverHelpers';
import type { EpisodeManifest } from '@/features/skit-madlibs/types';
import { extractKeywordsFromEpisode } from '@/features/skit-madlibs/veoPolicyFilter';
import { requireAdminAuth } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient()!;
  const { data, error } = await adminDb
    .from('episode_knowledge')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    if (isSkitMigrationMissing(error)) {
      return NextResponse.json({ migrationReady: false, episodes: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    migrationReady: true,
    episodes: (data ?? []).map((row) =>
      normalizeEpisodeKnowledge(row as Record<string, unknown>),
    ),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    manifest?: Partial<EpisodeManifest>;
    contestId?: unknown;
    videoUrl?: unknown;
    associatedSku?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const manifest = body.manifest;
  const episodeId =
    typeof manifest?.episode_id === 'string' ? manifest.episode_id.trim() : '';
  const title =
    typeof manifest?.title === 'string' ? manifest.title.trim() : '';
  const slug =
    (typeof manifest?.slug === 'string' ? manifest.slug.trim() : '') ||
    episodeId.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  if (!episodeId || !title || !slug) {
    return NextResponse.json(
      { error: 'EpisodeManifest requires episode_id, slug, and title.' },
      { status: 400 },
    );
  }

  const summary =
    typeof manifest?.npc_memory_summary === 'string' &&
    manifest.npc_memory_summary.trim()
      ? manifest.npc_memory_summary.trim()
      : `${title} starring Dick, Scooter & V.`;

  const characterAppearances = Array.isArray(manifest?.character_appearances)
    ? manifest.character_appearances.map(String).filter(Boolean)
    : ['Dick', 'Scooter', 'V'];

  const catchphrases = Array.isArray(manifest?.catchphrases)
    ? manifest.catchphrases.map(String).filter(Boolean)
    : [];

  const keywords =
    Array.isArray(manifest?.keywords) && manifest.keywords.length > 0
      ? manifest.keywords.map(String).filter(Boolean)
      : extractKeywordsFromEpisode({
          title,
          summary,
          catchphrases,
          characterAppearances,
          slug,
        });

  const winningWriters = Array.isArray(manifest?.winning_writers)
    ? manifest.winning_writers.map(String).filter(Boolean)
    : ['@HardRCrew'];

  const rawVideoUrl =
    typeof body.videoUrl === 'string' && body.videoUrl.trim()
      ? body.videoUrl.trim()
      : null;

  if (
    rawVideoUrl &&
    !/^(?:https?:\/\/|\/)/i.test(rawVideoUrl)
  ) {
    return NextResponse.json(
      { error: 'videoUrl must be an https:// URL or relative / path.' },
      { status: 400 },
    );
  }

  const associatedSku =
    typeof body.associatedSku === 'string' && body.associatedSku.trim()
      ? body.associatedSku.trim()
      : typeof manifest?.merch_drop_sku === 'string' &&
          manifest.merch_drop_sku.trim()
        ? manifest.merch_drop_sku.trim()
        : null;

  const adminDb = getSupabaseAdminClient()!;
  const { data: epRow, error: upsertErr } = await adminDb
    .from('episode_knowledge')
    .upsert(
      {
        episode_id: episodeId,
        slug,
        title,
        character_appearances: characterAppearances,
        summary,
        catchphrases,
        keywords,
        associated_sku: associatedSku,
        winning_writers: winningWriters,
        video_url: rawVideoUrl,
      },
      { onConflict: 'episode_id' },
    )
    .select('*')
    .single();

  if (upsertErr || !epRow) {
    return NextResponse.json(
      { error: upsertErr?.message ?? 'Unable to save episode lore.' },
      { status: 500 },
    );
  }

  if (isValidUuid(body.contestId)) {
    await adminDb
      .from('skit_contests')
      .update({
        status: 'published',
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.contestId.trim());
  }

  return NextResponse.json(
    {
      ok: true,
      episode: normalizeEpisodeKnowledge(epRow as Record<string, unknown>),
    },
    { status: 201 },
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const id = req.nextUrl.searchParams.get('id');
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: 'Invalid episode id.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient()!;
  const { error } = await adminDb
    .from('episode_knowledge')
    .delete()
    .eq('id', id.trim());

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
