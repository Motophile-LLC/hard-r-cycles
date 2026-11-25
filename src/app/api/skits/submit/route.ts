import { NextRequest, NextResponse } from 'next/server';
import { isValidUuid } from '@/features/selfie-contest/serverHelpers';
import {
  isSkitMigrationMissing,
  normalizeSkitSubmission,
} from '@/features/skit-madlibs/serverHelpers';
import {
  sanitizeWriterHandle,
  scrubSkitEntryText,
} from '@/features/skit-madlibs/veoPolicyFilter';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

export async function POST(req: NextRequest) {
  const { user, tokenPresent, error } = await getAuthenticatedUser(req);
  if (!tokenPresent || !user) {
    return NextResponse.json(
      {
        error:
          error ??
          'Google or Apple SSO sign-in is required to submit Mad-Libs skit entries.',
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

  let body: {
    contestId?: unknown;
    blankId?: unknown;
    entryText?: unknown;
    writerHandle?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (!isValidUuid(body.contestId) || !isValidUuid(body.blankId)) {
    return NextResponse.json(
      { error: 'Invalid contestId or blankId.' },
      { status: 400 },
    );
  }

  const contestId = body.contestId.trim();
  const blankId = body.blankId.trim();

  const [contestRes, blankRes, profileRes] = await Promise.all([
    adminDb
      .from('skit_contests')
      .select('id, status, submission_closes_at')
      .eq('id', contestId)
      .maybeSingle(),
    adminDb
      .from('skit_blanks')
      .select('id, contest_id, blank_key, max_chars')
      .eq('id', blankId)
      .maybeSingle(),
    adminDb
      .from('profiles')
      .select('social_handle, display_name')
      .eq('id', user.userId)
      .maybeSingle(),
  ]);

  if (contestRes.error) {
    if (isSkitMigrationMissing(contestRes.error)) {
      return NextResponse.json(
        { error: 'Run migration 008_skit_madlibs.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: contestRes.error.message },
      { status: 500 },
    );
  }

  if (blankRes.error) {
    return NextResponse.json(
      { error: blankRes.error.message },
      { status: 500 },
    );
  }

  const contest = contestRes.data;
  const blank = blankRes.data;
  if (!contest || !blank || blank.contest_id !== contest.id) {
    return NextResponse.json(
      { error: 'Skit contest or blank not found.' },
      { status: 404 },
    );
  }

  if (contest.status !== 'submitting') {
    return NextResponse.json(
      { error: 'Submissions are closed for this week’s skit contest.' },
      { status: 400 },
    );
  }

  const rawText = typeof body.entryText === 'string' ? body.entryText : '';
  const maxChars = Math.max(8, Math.min(120, Number(blank.max_chars ?? 48)));
  const scrub = scrubSkitEntryText(rawText, maxChars);

  if (scrub.blocked) {
    return NextResponse.json(
      { error: scrub.reason ?? 'Entry rejected by moderation filter.' },
      { status: 400 },
    );
  }

  const { data: existingEntry } = await adminDb
    .from('skit_submissions')
    .select('id')
    .eq('blank_id', blank.id)
    .eq('user_id', user.userId)
    .neq('moderation_status', 'rejected')
    .maybeSingle();

  if (existingEntry) {
    return NextResponse.json(
      {
        error: `You already submitted an entry for [${blank.blank_key}] this round.`,
      },
      { status: 409 },
    );
  }

  const rawHandle =
    typeof body.writerHandle === 'string' && body.writerHandle.trim()
      ? body.writerHandle
      : typeof profileRes.data?.social_handle === 'string' &&
          profileRes.data.social_handle.trim()
        ? profileRes.data.social_handle
        : typeof profileRes.data?.display_name === 'string' &&
            profileRes.data.display_name.trim()
          ? profileRes.data.display_name
          : user.fullName || user.email.split('@')[0] || 'Rider';

  const writerHandle = sanitizeWriterHandle(rawHandle);
  const moderationStatus = scrub.flagged ? 'flagged' : 'approved';

  const { data: insertedRow, error: insertErr } = await adminDb
    .from('skit_submissions')
    .insert({
      contest_id: contest.id,
      blank_id: blank.id,
      user_id: user.userId,
      writer_handle: writerHandle,
      entry_text: scrub.cleaned,
      moderation_status: moderationStatus,
      moderation_reason: scrub.reason ?? '',
    })
    .select('*')
    .single();

  if (insertErr || !insertedRow) {
    const isDup = insertErr?.code === '23505';
    return NextResponse.json(
      {
        error: isDup
          ? `You already submitted an entry for [${blank.blank_key}] this round.`
          : insertErr?.message ?? 'Unable to save skit submission.',
      },
      { status: isDup ? 409 : 500 },
    );
  }

  try {
    await adminDb.from('analytics_events').insert({
      event_name: 'skit_blank_submit',
      user_id: user.userId,
      metadata: {
        contestId: contest.id,
        blankId: blank.id,
        blankKey: String(blank.blank_key),
        flagged: scrub.flagged,
      },
    });
  } catch (err) {
    console.warn('[skits/submit] analytics log error:', err);
  }

  return NextResponse.json(
    {
      ok: true,
      submission: normalizeSkitSubmission(
        insertedRow as Record<string, unknown>,
        { viewerUserId: user.userId },
      ),
    },
    { status: 201 },
  );
}
