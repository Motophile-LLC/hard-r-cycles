import { NextRequest, NextResponse } from 'next/server';
import {
  isSelfieMigrationMissing,
  isValidUuid,
} from '@/features/selfie-contest/serverHelpers';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function POST(req: NextRequest) {
  const { user, tokenPresent, error } = await getAuthenticatedUser(req);
  if (!tokenPresent || !user) {
    return NextResponse.json(
      {
        error:
          error ?? 'Google or Apple SSO sign-in is required to cast a vote.',
      },
      { status: 401 },
    );
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase server credentials are not configured.' },
      { status: 503 },
    );
  }

  let body: { selfieId?: unknown; action?: unknown } = {};
  try {
    body = (await req.json()) as { selfieId?: unknown; action?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (!isValidUuid(body.selfieId)) {
    return NextResponse.json({ error: 'Invalid selfieId.' }, { status: 400 });
  }
  const selfieId = body.selfieId.trim();

  const { data: selfieRow, error: selfieErr } = await adminDb
    .from('character_selfies')
    .select('id, contest_id, moderation_status, vote_count')
    .eq('id', selfieId)
    .maybeSingle();

  if (selfieErr) {
    if (isSelfieMigrationMissing(selfieErr)) {
      return NextResponse.json(
        { error: 'Run migration 007_selfie_contests.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: selfieErr.message }, { status: 500 });
  }

  if (!selfieRow) {
    return NextResponse.json(
      { error: 'Selfie entry not found.' },
      { status: 404 },
    );
  }

  if (selfieRow.moderation_status !== 'approved') {
    return NextResponse.json(
      { error: 'Only approved gallery entries can receive votes.' },
      { status: 400 },
    );
  }

  const { data: contestRow } = await adminDb
    .from('selfie_contests')
    .select('id, status')
    .eq('id', selfieRow.contest_id)
    .maybeSingle();

  if (!contestRow || !['active', 'voting'].includes(String(contestRow.status))) {
    return NextResponse.json(
      { error: 'Voting is closed for this Selfie Contest.' },
      { status: 400 },
    );
  }

  const { data: existingVote } = await adminDb
    .from('selfie_votes')
    .select('id')
    .eq('selfie_id', selfieId)
    .eq('user_id', user.userId)
    .maybeSingle();

  const requestedAction =
    body.action === 'vote' || body.action === 'unvote' ? body.action : null;
  const shouldVote =
    requestedAction !== null ? requestedAction === 'vote' : !existingVote;

  let voted = Boolean(existingVote);

  if (shouldVote && !existingVote) {
    const { error: insertErr } = await adminDb.from('selfie_votes').insert({
      contest_id: selfieRow.contest_id,
      selfie_id: selfieId,
      user_id: user.userId,
    });
    if (insertErr && insertErr.code !== '23505') {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }
    voted = true;
  } else if (!shouldVote && existingVote) {
    const { error: deleteErr } = await adminDb
      .from('selfie_votes')
      .delete()
      .eq('id', existingVote.id);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }
    voted = false;
  }

  // Read authoritative trigger-synced vote_count
  const { data: refreshed } = await adminDb
    .from('character_selfies')
    .select('vote_count')
    .eq('id', selfieId)
    .maybeSingle();

  const voteCount = Math.max(
    0,
    Math.floor(Number(refreshed?.vote_count ?? selfieRow.vote_count ?? 0) || 0),
  );

  try {
    await adminDb.from('analytics_events').insert({
      event_name: 'selfie_contest_vote',
      user_id: user.userId,
      metadata: {
        contestId: String(selfieRow.contest_id),
        selfieId,
        voted,
      },
    });
  } catch (err) {
    console.warn('[selfies/vote] analytics log error:', err);
  }

  return NextResponse.json({
    ok: true,
    selfieId,
    voted,
    voteCount,
  });
}
