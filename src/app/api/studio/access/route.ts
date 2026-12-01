import { NextRequest, NextResponse } from 'next/server';
import {
  isStudioMigrationMissing,
  requireStudioCastAuth,
} from '@/features/hardrcam/studioAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function GET(req: NextRequest) {
  const auth = await requireStudioCastAuth(req);
  if (!auth.ok) {
    return NextResponse.json(
      {
        authorized: false,
        error: auth.error,
        migrationReady: auth.migrationReady ?? true,
      },
      { status: auth.status },
    );
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase secret key not configured.' },
      { status: 503 },
    );
  }

  let migrationReady = true;
  let castMembers: Array<{
    email: string;
    display_name: string;
    default_character: string;
    created_at: string;
  }> = [];

  if (auth.isAdmin) {
    const { data, error } = await adminDb
      .from('studio_cast_members')
      .select('email, display_name, default_character, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      if (isStudioMigrationMissing(error)) {
        migrationReady = false;
      }
    } else {
      castMembers = data ?? [];
    }
  } else {
    const { error } = await adminDb
      .from('studio_sessions')
      .select('id')
      .limit(1);
    if (error && isStudioMigrationMissing(error)) {
      migrationReady = false;
    }
  }

  return NextResponse.json({
    authorized: true,
    migrationReady,
    user: {
      userId: auth.userId,
      email: auth.email,
      actorName: auth.fullName,
      isAdmin: auth.isAdmin,
      defaultCharacter: auth.defaultCharacter,
    },
    castMembers,
  });
}
