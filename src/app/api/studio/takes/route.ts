import { NextRequest, NextResponse } from 'next/server';
import {
  isStudioMigrationMissing,
  requireStudioCastAuth,
  resolveOrCreateStudioSession,
} from '@/features/hardrcam/studioAuth';
import { parseStudioCharacterId } from '@/features/hardrcam/types';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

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

  const sessionId = (req.nextUrl.searchParams.get('sessionId') ?? '').trim();
  if (!sessionId) {
    return NextResponse.json(
      { error: 'Missing sessionId parameter.' },
      { status: 400 },
    );
  }

  const { data: rows, error } = await adminDb
    .from('studio_takes')
    .select('*')
    .eq('session_id', sessionId)
    .order('take_number', { ascending: false })
    .order('created_at', { ascending: true });

  if (error) {
    if (isStudioMigrationMissing(error)) {
      return NextResponse.json({ migrationReady: false, takes: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const pathsToSign: string[] = [];
  for (const row of rows ?? []) {
    if (row.motion_storage_path) pathsToSign.push(String(row.motion_storage_path));
    if (row.audio_storage_path) pathsToSign.push(String(row.audio_storage_path));
    if (row.video_storage_path) pathsToSign.push(String(row.video_storage_path));
  }

  const signedUrlMap = new Map<string, string>();
  if (pathsToSign.length > 0) {
    const { data: signedList } = await adminDb.storage
      .from('studio-takes')
      .createSignedUrls(pathsToSign, 3600);
    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlMap.set(item.path, item.signedUrl);
      }
    }
  }

  const takes = (rows ?? []).map((row) => ({
    ...row,
    motionUrl: row.motion_storage_path
      ? signedUrlMap.get(String(row.motion_storage_path)) ?? null
      : null,
    audioUrl: row.audio_storage_path
      ? signedUrlMap.get(String(row.audio_storage_path)) ?? null
      : null,
    videoUrl: row.video_storage_path
      ? signedUrlMap.get(String(row.video_storage_path)) ?? null
      : null,
  }));

  return NextResponse.json({ migrationReady: true, takes });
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
    sessionId?: string;
    takeNumber?: number;
    characterId?: string;
    actorName?: string;
    scheduledStartMs?: number;
    actualStartMs?: number;
    clockOffsetMs?: number;
    durationMs?: number;
    backdropId?: string;
    audioStoragePath?: string | null;
    audioMime?: string | null;
    videoStoragePath?: string | null;
    videoMime?: string | null;
    motionStoragePath?: string;
    frameCount?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const rawSessionId = (body.sessionId ?? '').trim();
  const characterId = parseStudioCharacterId(body.characterId);
  const motionStoragePath = (body.motionStoragePath ?? '').trim();

  if (!rawSessionId || !characterId || !motionStoragePath) {
    return NextResponse.json(
      { error: 'sessionId, characterId, and motionStoragePath are required.' },
      { status: 400 },
    );
  }

  const resolvedSession = await resolveOrCreateStudioSession(
    adminDb,
    rawSessionId,
    auth.userId,
  );
  if (!resolvedSession) {
    return NextResponse.json(
      { error: 'Studio session not found.' },
      { status: 404 },
    );
  }
  const sessionId = resolvedSession.id;

  const expectedPrefix = `${sessionId}/`;
  if (!motionStoragePath.startsWith(expectedPrefix)) {
    return NextResponse.json(
      { error: 'Invalid storage path prefix for session.' },
      { status: 400 },
    );
  }

  const takeNumber = Math.max(1, Math.floor(Number(body.takeNumber) || 1));
  const scheduledStartMs = Math.max(0, Math.round(Number(body.scheduledStartMs) || 0));
  const actualStartMs = Math.max(0, Math.round(Number(body.actualStartMs) || scheduledStartMs));
  const clockOffsetMs = Math.round(Number(body.clockOffsetMs) || 0);
  const durationMs = Math.max(0, Math.round(Number(body.durationMs) || 0));
  const frameCount = Math.max(0, Math.round(Number(body.frameCount) || 0));

  const { data, error } = await adminDb
    .from('studio_takes')
    .insert({
      session_id: sessionId,
      take_number: takeNumber,
      character_id: characterId,
      user_id: auth.userId,
      actor_name: (body.actorName ?? auth.fullName).trim().slice(0, 64),
      scheduled_start_ms: scheduledStartMs,
      actual_start_ms: actualStartMs,
      clock_offset_ms: clockOffsetMs,
      duration_ms: durationMs,
      backdrop_id: (body.backdropId ?? 'service_bay').trim().slice(0, 48),
      audio_storage_path: body.audioStoragePath || null,
      audio_mime: body.audioMime || null,
      video_storage_path: body.videoStoragePath || null,
      video_mime: body.videoMime || null,
      motion_storage_path: motionStoragePath,
      frame_count: frameCount,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await adminDb
    .from('studio_sessions')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', sessionId);

  return NextResponse.json({ ok: true, take: data }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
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

  const takeId = (req.nextUrl.searchParams.get('id') ?? '').trim();
  if (!takeId) {
    return NextResponse.json({ error: 'Missing take id.' }, { status: 400 });
  }

  const { data: existing } = await adminDb
    .from('studio_takes')
    .select('id, user_id, motion_storage_path, audio_storage_path, video_storage_path')
    .eq('id', takeId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Take not found.' }, { status: 404 });
  }

  if (!auth.isAdmin && existing.user_id !== auth.userId) {
    return NextResponse.json(
      { error: 'Only the uploader or an Admin can delete this take.' },
      { status: 403 },
    );
  }

  const paths = [
    existing.motion_storage_path,
    existing.audio_storage_path,
    existing.video_storage_path,
  ].filter((p): p is string => Boolean(p));

  if (paths.length > 0) {
    await adminDb.storage.from('studio-takes').remove(paths);
  }

  const { error } = await adminDb
    .from('studio_takes')
    .delete()
    .eq('id', takeId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
