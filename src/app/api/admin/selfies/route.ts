import { NextRequest, NextResponse } from 'next/server';
import {
  isSelfieMigrationMissing,
  isValidUuid,
  normalizeAdminSelfieRow,
  normalizeContestRow,
} from '@/features/selfie-contest/serverHelpers';
import type {
  AdminSelfiesApiResponse,
  SelfieContestCadence,
  SelfieContestStatus,
  SelfieModerationStatus,
} from '@/features/selfie-contest/types';
import { requireAdminAuth } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

function toSlug(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient()!;
  const [contestsRes, entriesRes, profilesRes] = await Promise.all([
    adminDb
      .from('selfie_contests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(25),
    adminDb
      .from('character_selfies')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
    adminDb.from('profiles').select('id, email').limit(500),
  ]);

  if (contestsRes.error) {
    if (isSelfieMigrationMissing(contestsRes.error)) {
      return NextResponse.json({
        migrationReady: false,
        contests: [],
        entries: [],
        counts: { pending: 0, approved: 0, rejected: 0, total: 0 },
      } satisfies AdminSelfiesApiResponse);
    }
    return NextResponse.json(
      { error: contestsRes.error.message },
      { status: 500 },
    );
  }

  if (entriesRes.error) {
    return NextResponse.json(
      { error: entriesRes.error.message },
      { status: 500 },
    );
  }

  const contests = (contestsRes.data ?? []).map((row) =>
    normalizeContestRow(row as Record<string, unknown>),
  );
  const winnerIds = new Set<string>(
    contests
      .map((c) => c.winner_selfie_id)
      .filter((id): id is string => Boolean(id)),
  );
  const emailByUserId = new Map<string, string>();
  for (const p of profilesRes.data ?? []) {
    const rec = p as { id?: string; email?: string };
    if (rec.id && rec.email) {
      emailByUserId.set(rec.id, rec.email);
    }
  }

  const entries = (entriesRes.data ?? []).map((row) =>
    normalizeAdminSelfieRow(row as Record<string, unknown>, {
      emailByUserId,
      winnerIds,
    }),
  );

  const counts = {
    pending: entries.filter((e) => e.moderation_status === 'pending').length,
    approved: entries.filter((e) => e.moderation_status === 'approved').length,
    rejected: entries.filter((e) => e.moderation_status === 'rejected').length,
    total: entries.length,
  };

  return NextResponse.json({
    migrationReady: true,
    contests,
    entries,
    counts,
  } satisfies AdminSelfiesApiResponse);
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    title?: unknown;
    cadence?: unknown;
    durationDays?: unknown;
    closePreviousActive?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const title =
    typeof body.title === 'string'
      ? body.title.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120)
      : '';
  if (title.length < 3) {
    return NextResponse.json(
      { error: 'Contest title must be at least 3 characters.' },
      { status: 400 },
    );
  }

  const cadence: SelfieContestCadence =
    body.cadence === 'daily' ? 'daily' : 'weekly';
  const rawDays = Number(body.durationDays ?? (cadence === 'daily' ? 1 : 7));
  const durationDays = Number.isFinite(rawDays)
    ? Math.max(1, Math.min(30, Math.round(rawDays)))
    : 7;

  const adminDb = getSupabaseAdminClient()!;

  if (body.closePreviousActive !== false) {
    await adminDb
      .from('selfie_contests')
      .update({
        status: 'closed',
        updated_at: new Date().toISOString(),
      })
      .in('status', ['active', 'voting']);
  }

  const now = new Date();
  const endsAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
  const slug = `${toSlug(title) || 'shop-selfie'}-${Date.now().toString(36)}`;

  const { data: created, error: createErr } = await adminDb
    .from('selfie_contests')
    .insert({
      slug,
      title,
      cadence,
      starts_at: now.toISOString(),
      ends_at: endsAt.toISOString(),
      status: 'active',
    })
    .select('*')
    .single();

  if (createErr || !created) {
    return NextResponse.json(
      { error: createErr?.message ?? 'Unable to create Selfie Contest.' },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { contest: normalizeContestRow(created as Record<string, unknown>) },
    { status: 201 },
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient()!;
  const action = typeof body.action === 'string' ? body.action : '';
  const nowIso = new Date().toISOString();

  if (action === 'moderate_entry') {
    if (!isValidUuid(body.entryId)) {
      return NextResponse.json({ error: 'Invalid entryId.' }, { status: 400 });
    }
    const statusRaw = String(body.moderationStatus ?? '');
    if (!['pending', 'approved', 'rejected'].includes(statusRaw)) {
      return NextResponse.json(
        { error: 'Invalid moderationStatus.' },
        { status: 400 },
      );
    }
    const status = statusRaw as SelfieModerationStatus;
    const moderationNote =
      typeof body.moderationNote === 'string'
        ? body.moderationNote
            .replace(/[\u0000-\u001F\u007F]/g, '')
            .trim()
            .slice(0, 200)
        : '';

    const { data: updated, error: updateErr } = await adminDb
      .from('character_selfies')
      .update({
        moderation_status: status,
        moderation_note: moderationNote,
        moderated_by: auth.userId,
        moderated_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', body.entryId)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message ?? 'Unable to update entry.' },
        { status: 400 },
      );
    }

    if (status !== 'approved') {
      await adminDb
        .from('selfie_contests')
        .update({ winner_selfie_id: null, updated_at: nowIso })
        .eq('winner_selfie_id', body.entryId);
    }

    return NextResponse.json({ entry: updated });
  }

  if (action === 'set_shoutout_url') {
    if (!isValidUuid(body.entryId)) {
      return NextResponse.json({ error: 'Invalid entryId.' }, { status: 400 });
    }
    const rawUrl =
      typeof body.externalPostUrl === 'string'
        ? body.externalPostUrl.trim().slice(0, 400)
        : '';
    if (rawUrl && !/^https?:\/\/\S+$/i.test(rawUrl)) {
      return NextResponse.json(
        { error: 'Shoutout URL must start with http:// or https://.' },
        { status: 400 },
      );
    }

    const { data: updated, error: urlErr } = await adminDb
      .from('character_selfies')
      .update({
        external_post_url: rawUrl || null,
        updated_at: nowIso,
      })
      .eq('id', body.entryId)
      .select('*')
      .single();

    if (urlErr || !updated) {
      return NextResponse.json(
        { error: urlErr?.message ?? 'Unable to save shoutout URL.' },
        { status: 400 },
      );
    }

    return NextResponse.json({ entry: updated });
  }

  if (action === 'crown_winner') {
    if (!isValidUuid(body.contestId)) {
      return NextResponse.json({ error: 'Invalid contestId.' }, { status: 400 });
    }
    const contestId = body.contestId.trim();
    let winnerId: string | null = isValidUuid(body.entryId)
      ? body.entryId.trim()
      : null;

    if (winnerId) {
      const { data: candidate } = await adminDb
        .from('character_selfies')
        .select('id, contest_id, moderation_status')
        .eq('id', winnerId)
        .maybeSingle();
      if (
        !candidate ||
        candidate.contest_id !== contestId ||
        candidate.moderation_status !== 'approved'
      ) {
        return NextResponse.json(
          { error: 'Winner must be an approved entry in this contest.' },
          { status: 400 },
        );
      }
    } else {
      const { data: topEntry } = await adminDb
        .from('character_selfies')
        .select('id')
        .eq('contest_id', contestId)
        .eq('moderation_status', 'approved')
        .order('vote_count', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!topEntry) {
        return NextResponse.json(
          { error: 'No approved entries found in this contest to crown.' },
          { status: 400 },
        );
      }
      winnerId = String(topEntry.id);
    }

    const patch: Record<string, unknown> = {
      winner_selfie_id: winnerId,
      updated_at: nowIso,
    };
    if (body.closeContest === true) {
      patch.status = 'closed';
    }

    const { data: updatedContest, error: crownErr } = await adminDb
      .from('selfie_contests')
      .update(patch)
      .eq('id', contestId)
      .select('*')
      .single();

    if (crownErr || !updatedContest) {
      return NextResponse.json(
        { error: crownErr?.message ?? 'Unable to crown contest winner.' },
        { status: 400 },
      );
    }

    return NextResponse.json({
      contest: normalizeContestRow(updatedContest as Record<string, unknown>),
    });
  }

  if (action === 'set_contest_status') {
    if (!isValidUuid(body.contestId)) {
      return NextResponse.json({ error: 'Invalid contestId.' }, { status: 400 });
    }
    const statusRaw = String(body.status ?? '');
    if (!['active', 'voting', 'closed'].includes(statusRaw)) {
      return NextResponse.json(
        { error: 'Contest status must be active, voting, or closed.' },
        { status: 400 },
      );
    }
    const status = statusRaw as SelfieContestStatus;

    const { data: updatedContest, error: stErr } = await adminDb
      .from('selfie_contests')
      .update({ status, updated_at: nowIso })
      .eq('id', body.contestId)
      .select('*')
      .single();

    if (stErr || !updatedContest) {
      return NextResponse.json(
        { error: stErr?.message ?? 'Unable to update contest status.' },
        { status: 400 },
      );
    }

    return NextResponse.json({
      contest: normalizeContestRow(updatedContest as Record<string, unknown>),
    });
  }

  return NextResponse.json(
    { error: 'Unsupported admin selfie action.' },
    { status: 400 },
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const entryId = req.nextUrl.searchParams.get('entryId');
  if (!isValidUuid(entryId)) {
    return NextResponse.json({ error: 'Invalid entryId.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient()!;
  const { data: deleted, error: delErr } = await adminDb
    .from('character_selfies')
    .delete()
    .eq('id', entryId)
    .select('id, storage_path')
    .maybeSingle();

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ error: 'Entry not found.' }, { status: 404 });
  }

  if (typeof deleted.storage_path === 'string' && deleted.storage_path.trim()) {
    try {
      await adminDb.storage.from('selfies').remove([deleted.storage_path]);
    } catch (storageErr) {
      console.warn('[admin/selfies] storage cleanup warning:', storageErr);
    }
  }

  return NextResponse.json({ ok: true, id: deleted.id });
}
