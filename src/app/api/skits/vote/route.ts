import { NextRequest, NextResponse } from 'next/server';
import { isValidUuid } from '@/features/selfie-contest/serverHelpers';
import { isSkitMigrationMissing } from '@/features/skit-madlibs/serverHelpers';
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

  let body: { submissionId?: unknown } = {};
  try {
    body = (await req.json()) as { submissionId?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (!isValidUuid(body.submissionId)) {
    return NextResponse.json({ error: 'Invalid submissionId.' }, { status: 400 });
  }
  const submissionId = body.submissionId.trim();

  const { data: subRow, error: subErr } = await adminDb
    .from('skit_submissions')
    .select('id, contest_id, blank_id, moderation_status, vote_count')
    .eq('id', submissionId)
    .maybeSingle();

  if (subErr) {
    if (isSkitMigrationMissing(subErr)) {
      return NextResponse.json(
        { error: 'Run migration 008_skit_madlibs.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: subErr.message }, { status: 500 });
  }

  if (!subRow) {
    return NextResponse.json(
      { error: 'Skit submission not found.' },
      { status: 404 },
    );
  }

  if (subRow.moderation_status !== 'approved') {
    return NextResponse.json(
      { error: 'Only approved skit lines can receive votes.' },
      { status: 400 },
    );
  }

  const { data: contestRow } = await adminDb
    .from('skit_contests')
    .select('id, status')
    .eq('id', subRow.contest_id)
    .maybeSingle();

  if (
    !contestRow ||
    !['submitting', 'voting'].includes(String(contestRow.status))
  ) {
    return NextResponse.json(
      { error: 'Voting is closed for this skit contest.' },
      { status: 400 },
    );
  }

  const { data: existingVote } = await adminDb
    .from('skit_votes')
    .select('id, submission_id')
    .eq('blank_id', subRow.blank_id)
    .eq('user_id', user.userId)
    .maybeSingle();

  let voted = false;

  if (existingVote && existingVote.submission_id === submissionId) {
    const { error: deleteErr } = await adminDb
      .from('skit_votes')
      .delete()
      .eq('id', existingVote.id);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }
    voted = false;
  } else {
    // 1 vote per SSO user per blank: inserts or atomically swaps submission_id via DB trigger
    const { error: upsertErr } = await adminDb.from('skit_votes').upsert(
      {
        contest_id: subRow.contest_id,
        blank_id: subRow.blank_id,
        submission_id: submissionId,
        user_id: user.userId,
      },
      { onConflict: 'blank_id,user_id' },
    );
    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }
    voted = true;
  }

  const { data: refreshed } = await adminDb
    .from('skit_submissions')
    .select('vote_count')
    .eq('id', submissionId)
    .maybeSingle();

  const voteCount = Math.max(
    0,
    Math.floor(Number(refreshed?.vote_count ?? subRow.vote_count ?? 0) || 0),
  );

  try {
    await adminDb.from('analytics_events').insert({
      event_name: 'skit_vote',
      user_id: user.userId,
      metadata: {
        contestId: String(subRow.contest_id),
        blankId: String(subRow.blank_id),
        submissionId,
        voted,
      },
    });
  } catch (err) {
    console.warn('[skits/vote] analytics log error:', err);
  }

  return NextResponse.json({
    ok: true,
    submissionId,
    blankId: String(subRow.blank_id),
    voted,
    voteCount,
  });
}
