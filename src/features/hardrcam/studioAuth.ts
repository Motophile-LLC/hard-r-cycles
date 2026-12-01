import type { NextRequest } from 'next/server';
import { getAuthenticatedUser, isSuperAdminEmail } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';
import { parseStudioCharacterId, type StudioCharacterId } from './types';

export type StudioCastAuthResult =
  | {
      ok: true;
      userId: string;
      email: string;
      fullName: string;
      isAdmin: boolean;
      defaultCharacter: StudioCharacterId;
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      error: string;
      migrationReady?: boolean;
    };

export function isStudioMigrationMissing(err: {
  code?: string;
  message?: string;
} | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  return /studio_(cast_members|sessions|takes)|does not exist|schema cache/i.test(
    err.message ?? '',
  );
}

function getEnvCastAllowlist(): string[] {
  const raw = process.env.STUDIO_CAST_EMAILS ?? '';
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export async function requireStudioCastAuth(
  req: NextRequest,
): Promise<StudioCastAuthResult> {
  const { user, tokenPresent, error } = await getAuthenticatedUser(req);

  if (!tokenPresent) {
    return {
      ok: false,
      status: 401,
      error: 'Sign in with Google or Apple to enter the HardRCam Studio.',
    };
  }

  if (!user) {
    return {
      ok: false,
      status: error?.includes('not configured') ? 503 : 401,
      error: error ?? 'Invalid or expired session. Please sign in again.',
    };
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return {
      ok: false,
      status: 503,
      error: 'SUPABASE_SECRET_KEY is not configured on the server.',
    };
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  const isSuper = isSuperAdminEmail(normalizedEmail);

  const { data: profile } = await adminDb
    .from('profiles')
    .select('role, display_name, mechanic_handle')
    .eq('id', user.userId)
    .maybeSingle();

  const isAdmin = isSuper || profile?.role === 'admin';
  const envCast = getEnvCastAllowlist().includes(normalizedEmail);

  let dbCastChar: StudioCharacterId | null = null;
  let dbCastMatched = false;
  let migrationReady = true;

  const { data: castRow, error: castErr } = await adminDb
    .from('studio_cast_members')
    .select('email, default_character')
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (castErr) {
    if (isStudioMigrationMissing(castErr)) {
      migrationReady = false;
    }
  } else if (castRow) {
    dbCastMatched = true;
    dbCastChar = parseStudioCharacterId(castRow.default_character);
  }

  if (!isAdmin && !envCast && !dbCastMatched) {
    return {
      ok: false,
      status: 403,
      migrationReady,
      error:
        'Your account is not on the HardRCam Studio Cast allowlist yet. Ask the shop admin to add your email in /studio.',
    };
  }

  const actorDisplay =
    (typeof profile?.mechanic_handle === 'string' &&
      profile.mechanic_handle.trim()) ||
    (typeof profile?.display_name === 'string' &&
      profile.display_name.trim()) ||
    user.fullName ||
    normalizedEmail.split('@')[0] ||
    'Cast Member';

  return {
    ok: true,
    userId: user.userId,
    email: normalizedEmail,
    fullName: actorDisplay,
    isAdmin,
    defaultCharacter: dbCastChar ?? (isAdmin ? 'dick' : 'v'),
  };
}

export async function resolveOrCreateStudioSession(
  adminDb: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  rawSessionId: string,
  userId: string,
): Promise<{ id: string; episode_slug: string; room_code: string } | null> {
  const trimmed = rawSessionId.trim();
  if (!trimmed) return null;

  if (trimmed === 'solo') {
    const { data: existing } = await adminDb
      .from('studio_sessions')
      .select('id, episode_slug, room_code')
      .eq('room_code', 'SOLO-VAULT')
      .maybeSingle();

    if (existing) {
      return existing as { id: string; episode_slug: string; room_code: string };
    }

    const { data: created } = await adminDb
      .from('studio_sessions')
      .insert({
        room_code: 'SOLO-VAULT',
        episode_slug: 'Solo_Social',
        title: 'Solo HardRCam Clips',
        backdrop_id: 'service_bay',
        status: 'ready',
        created_by: userId,
      })
      .select('id, episode_slug, room_code')
      .single();

    return (
      (created as { id: string; episode_slug: string; room_code: string } | null) ??
      null
    );
  }

  const { data: sessionRow } = await adminDb
    .from('studio_sessions')
    .select('id, episode_slug, room_code')
    .eq('id', trimmed)
    .maybeSingle();

  return (
    (sessionRow as { id: string; episode_slug: string; room_code: string } | null) ??
    null
  );
}
