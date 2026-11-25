import { NextRequest, NextResponse } from 'next/server';
import { isValidUuid } from '@/features/selfie-contest/serverHelpers';
import {
  buildShopTvSummary,
  isSkitMigrationMissing,
  normalizeEpisodeKnowledge,
  normalizeSkitBlank,
  normalizeSkitContest,
  normalizeSkitSubmission,
} from '@/features/skit-madlibs/serverHelpers';
import type { SkitsApiResponse } from '@/features/skit-madlibs/types';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

function emptyPreMigrationResponse(): SkitsApiResponse {
  return {
    migrationReady: false,
    activeContest: null,
    contests: [],
    blanks: [],
    submissions: [],
    mySubmissions: [],
    myVotesByBlank: {},
    episodes: [],
    shopTvSummary: null,
  };
}

export async function GET(req: NextRequest) {
  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(emptyPreMigrationResponse());
  }

  const { user } = await getAuthenticatedUser(req);
  const summaryOnly = req.nextUrl.searchParams.get('summary') === '1';
  const requestedContestId = req.nextUrl.searchParams.get('contestId');

  const [contestsRes, episodesRes] = await Promise.all([
    adminDb
      .from('skit_contests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(12),
    adminDb
      .from('episode_knowledge')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(24),
  ]);

  if (contestsRes.error) {
    if (isSkitMigrationMissing(contestsRes.error)) {
      return NextResponse.json(emptyPreMigrationResponse());
    }
    return NextResponse.json(
      { error: contestsRes.error.message },
      { status: 500 },
    );
  }

  if (episodesRes.error && !isSkitMigrationMissing(episodesRes.error)) {
    return NextResponse.json(
      { error: episodesRes.error.message },
      { status: 500 },
    );
  }

  const contests = (contestsRes.data ?? []).map((row) =>
    normalizeSkitContest(row as Record<string, unknown>),
  );
  const episodes = (episodesRes.data ?? []).map((row) =>
    normalizeEpisodeKnowledge(row as Record<string, unknown>),
  );

  const activeContest =
    (isValidUuid(requestedContestId)
      ? contests.find((c) => c.id === requestedContestId)
      : undefined) ??
    contests.find((c) => c.status === 'submitting') ??
    contests.find((c) => c.status === 'voting') ??
    contests.find((c) => c.status === 'locked') ??
    contests[0] ??
    null;

  const shopTvSummary = buildShopTvSummary(activeContest, episodes);

  if (summaryOnly || !activeContest) {
    return NextResponse.json({
      migrationReady: true,
      activeContest,
      contests: summaryOnly ? [] : contests,
      blanks: [],
      submissions: [],
      mySubmissions: [],
      myVotesByBlank: {},
      episodes,
      shopTvSummary,
    } satisfies SkitsApiResponse);
  }

  const [blanksRes, approvedSubsRes, mySubsRes, myVotesRes] = await Promise.all([
    adminDb
      .from('skit_blanks')
      .select('*')
      .eq('contest_id', activeContest.id)
      .order('sort_order', { ascending: true }),
    adminDb
      .from('skit_submissions')
      .select('*')
      .eq('contest_id', activeContest.id)
      .eq('moderation_status', 'approved')
      .order('vote_count', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(200),
    user
      ? adminDb
          .from('skit_submissions')
          .select('*')
          .eq('contest_id', activeContest.id)
          .eq('user_id', user.userId)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    user
      ? adminDb
          .from('skit_votes')
          .select('blank_id, submission_id')
          .eq('contest_id', activeContest.id)
          .eq('user_id', user.userId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (blanksRes.error) {
    return NextResponse.json(
      { error: blanksRes.error.message },
      { status: 500 },
    );
  }
  if (approvedSubsRes.error) {
    return NextResponse.json(
      { error: approvedSubsRes.error.message },
      { status: 500 },
    );
  }

  const myVotesByBlank: Record<string, string> = {};
  const votedSubmissionIds = new Set<string>();
  for (const row of myVotesRes.data ?? []) {
    const rec = row as { blank_id?: string; submission_id?: string };
    if (rec.blank_id && rec.submission_id) {
      myVotesByBlank[rec.blank_id] = rec.submission_id;
      votedSubmissionIds.add(rec.submission_id);
    }
  }

  const blanks = (blanksRes.data ?? []).map((row) =>
    normalizeSkitBlank(row as Record<string, unknown>),
  );
  const submissions = (approvedSubsRes.data ?? []).map((row) =>
    normalizeSkitSubmission(row as Record<string, unknown>, {
      viewerUserId: user?.userId ?? null,
      votedSubmissionIds,
    }),
  );
  const mySubmissions = (mySubsRes.data ?? []).map((row) =>
    normalizeSkitSubmission(row as Record<string, unknown>, {
      viewerUserId: user?.userId ?? null,
      votedSubmissionIds,
    }),
  );

  return NextResponse.json({
    migrationReady: true,
    activeContest,
    contests,
    blanks,
    submissions,
    mySubmissions,
    myVotesByBlank,
    episodes,
    shopTvSummary,
  } satisfies SkitsApiResponse);
}
