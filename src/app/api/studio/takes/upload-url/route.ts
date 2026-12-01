import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireStudioCastAuth } from '@/features/hardrcam/studioAuth';
import { parseStudioCharacterId } from '@/features/hardrcam/types';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

function sanitizeExt(raw: string | undefined, allowed: string[], fallback: string): string {
  const norm = (raw ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return allowed.includes(norm) ? norm : fallback;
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
    includeAudio?: boolean;
    includeVideo?: boolean;
    audioExt?: string;
    videoExt?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const sessionId = (body.sessionId ?? '').trim();
  const characterId = parseStudioCharacterId(body.characterId);
  const takeNumber = Math.max(1, Math.floor(Number(body.takeNumber) || 1));

  if (!sessionId || !characterId) {
    return NextResponse.json(
      { error: 'sessionId and valid characterId are required.' },
      { status: 400 },
    );
  }

  const { data: sessionRow, error: sessErr } = await adminDb
    .from('studio_sessions')
    .select('id, episode_slug, room_code')
    .eq('id', sessionId)
    .maybeSingle();

  if (sessErr || !sessionRow) {
    return NextResponse.json(
      { error: 'Studio session not found.' },
      { status: 404 },
    );
  }

  const stamp = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const takeDir = `${sessionRow.id}/take-${String(takeNumber).padStart(2, '0')}/${characterId}-${stamp}`;

  const motionPath = `${takeDir}/motion.json`;
  const motionRes = await adminDb.storage
    .from('studio-takes')
    .createSignedUploadUrl(motionPath);

  if (motionRes.error || !motionRes.data) {
    return NextResponse.json(
      { error: motionRes.error?.message ?? 'Unable to create motion upload URL.' },
      { status: 500 },
    );
  }

  let audioUpload: { path: string; token: string; signedUrl: string } | null = null;
  if (body.includeAudio !== false) {
    const ext = sanitizeExt(body.audioExt, ['webm', 'mp4', 'm4a', 'ogg', 'wav'], 'webm');
    const audioPath = `${takeDir}/audio.${ext}`;
    const audioRes = await adminDb.storage
      .from('studio-takes')
      .createSignedUploadUrl(audioPath);
    if (audioRes.error || !audioRes.data) {
      return NextResponse.json(
        { error: audioRes.error?.message ?? 'Unable to create audio upload URL.' },
        { status: 500 },
      );
    }
    audioUpload = {
      path: audioRes.data.path,
      token: audioRes.data.token,
      signedUrl: audioRes.data.signedUrl,
    };
  }

  let videoUpload: { path: string; token: string; signedUrl: string } | null = null;
  if (body.includeVideo) {
    const ext = sanitizeExt(body.videoExt, ['webm', 'mp4'], 'webm');
    const videoPath = `${takeDir}/video.${ext}`;
    const videoRes = await adminDb.storage
      .from('studio-takes')
      .createSignedUploadUrl(videoPath);
    if (videoRes.error || !videoRes.data) {
      return NextResponse.json(
        { error: videoRes.error?.message ?? 'Unable to create video upload URL.' },
        { status: 500 },
      );
    }
    videoUpload = {
      path: videoRes.data.path,
      token: videoRes.data.token,
      signedUrl: videoRes.data.signedUrl,
    };
  }

  return NextResponse.json({
    ok: true,
    motion: {
      path: motionRes.data.path,
      token: motionRes.data.token,
      signedUrl: motionRes.data.signedUrl,
    },
    audio: audioUpload,
    video: videoUpload,
  });
}
