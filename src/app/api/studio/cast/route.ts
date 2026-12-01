import { NextRequest, NextResponse } from 'next/server';
import { isStudioMigrationMissing } from '@/features/hardrcam/studioAuth';
import { parseStudioCharacterId } from '@/features/hardrcam/types';
import { requireAdminAuth } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function POST(req: NextRequest) {
  const admin = await requireAdminAuth(req, { requireSecretClient: true });
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase secret key not configured.' },
      { status: 503 },
    );
  }

  let body: {
    email?: string;
    displayName?: string;
    defaultCharacter?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const email = (body.email ?? '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: 'Enter a valid Google or Apple email address.' },
      { status: 400 },
    );
  }

  const defaultCharacter =
    parseStudioCharacterId(body.defaultCharacter) ?? 'v';
  const displayName = (body.displayName ?? '')
    .trim()
    .slice(0, 64);

  const { data, error } = await adminDb
    .from('studio_cast_members')
    .upsert(
      {
        email,
        display_name: displayName || email.split('@')[0] || 'Cast',
        default_character: defaultCharacter,
        added_by: admin.userId,
      },
      { onConflict: 'email' },
    )
    .select('email, display_name, default_character, created_at')
    .single();

  if (error) {
    if (isStudioMigrationMissing(error)) {
      return NextResponse.json(
        { error: 'Apply migration 009_studio_takes.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, member: data }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdminAuth(req, { requireSecretClient: true });
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase secret key not configured.' },
      { status: 503 },
    );
  }

  const email = (req.nextUrl.searchParams.get('email') ?? '')
    .trim()
    .toLowerCase();
  if (!email) {
    return NextResponse.json({ error: 'Missing email parameter.' }, { status: 400 });
  }

  const { error } = await adminDb
    .from('studio_cast_members')
    .delete()
    .eq('email', email);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
