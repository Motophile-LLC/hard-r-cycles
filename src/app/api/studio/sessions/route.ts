import { NextRequest, NextResponse } from 'next/server';
import {
  isStudioMigrationMissing,
  requireStudioCastAuth,
} from '@/features/hardrcam/studioAuth';
import { STUDIO_BACKDROPS } from '@/features/hardrcam/types';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

function sanitizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
}

function sanitizeEpisodeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return cleaned.length >= 2 ? cleaned : 'Ep04_Studio';
}

export async function GET(req: NextRequest) {
  const auth = await requireStudioCastAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase secret key not configured.' },
      { status: 503 },
    );
  }

  const { data: sessions, error } = await adminDb
    .from('studio_sessions')
    .select('*')
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) {
    if (isStudioMigrationMissing(error)) {
      return NextResponse.json({ migrationReady: false, sessions: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const sessionIds = (sessions ?? []).map((s) => s.id as string);
  const countBySession = new Map<string, number>();

  if (sessionIds.length > 0) {
    const { data: takes } = await adminDb
      .from('studio_takes')
      .select('session_id')
      .in('session_id', sessionIds);
    for (const t of takes ?? []) {
      const sid = String(t.session_id);
      countBySession.set(sid, (countBySession.get(sid) ?? 0) + 1);
    }
  }

  return NextResponse.json({
    migrationReady: true,
    sessions: (sessions ?? []).map((s) => ({
      ...s,
      takeCount: countBySession.get(String(s.id)) ?? 0,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireStudioCastAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase secret key not configured.' },
      { status: 503 },
    );
  }

  let body: {
    roomCode?: string;
    episodeSlug?: string;
    title?: string;
    backdropId?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const roomCode =
    sanitizeRoomCode(body.roomCode ?? '') || `EP04-${randomSuffix}`;
  if (roomCode.length < 3) {
    return NextResponse.json(
      { error: 'Room code must be at least 3 characters (A-Z, 0-9, -).' },
      { status: 400 },
    );
  }

  const episodeSlug = sanitizeEpisodeSlug(body.episodeSlug ?? 'Ep04_Studio');
  const title = (body.title ?? '').trim().slice(0, 120) || `${episodeSlug} Session`;
  const validBackdrop =
    STUDIO_BACKDROPS.find((b) => b.id === body.backdropId)?.id ?? 'service_bay';

  const { data, error } = await adminDb
    .from('studio_sessions')
    .insert({
      room_code: roomCode,
      episode_slug: episodeSlug,
      title,
      backdrop_id: validBackdrop,
      status: 'ready',
      created_by: auth.userId,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: `Room "${roomCode}" already exists. Pick it from the list or choose another code.` },
        { status: 409 },
      );
    }
    if (isStudioMigrationMissing(error)) {
      return NextResponse.json(
        { error: 'Apply migration 009_studio_takes.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, session: { ...data, takeCount: 0 } }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStudioCastAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase secret key not configured.' },
      { status: 503 },
    );
  }

  let body: {
    id?: string;
    backdropId?: string;
    status?: string;
    title?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: 'Missing session id.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body.backdropId && STUDIO_BACKDROPS.some((b) => b.id === body.backdropId)) {
    patch.backdrop_id = body.backdropId;
  }
  if (
    body.status === 'ready' ||
    body.status === 'recording' ||
    body.status === 'archived'
  ) {
    patch.status = body.status;
  }
  if (typeof body.title === 'string' && body.title.trim().length >= 2) {
    patch.title = body.title.trim().slice(0, 120);
  }

  const { data, error } = await adminDb
    .from('studio_sessions')
    .update(patch)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, session: data });
}
