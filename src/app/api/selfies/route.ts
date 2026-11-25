import { NextRequest, NextResponse } from 'next/server';
import { evaluateAllSelfieGates, parseSelfieCharacterParam } from '@/features/selfie-contest/gates';
import {
  buildSelfieBoardSummary,
  isSelfieMigrationMissing,
  isValidUuid,
  normalizeContestRow,
  normalizePublicSelfieRow,
  resolveServerRiderGateInfo,
} from '@/features/selfie-contest/serverHelpers';
import type { CharacterSelfieEntry, SelfiesApiResponse } from '@/features/selfie-contest/types';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

function emptyPreMigrationResponse(): SelfiesApiResponse {
  return {
    migrationReady: false,
    activeContest: null,
    contests: [],
    latestWinner: null,
    entries: [],
    myEntries: [],
    gateStatus: evaluateAllSelfieGates({
      isSignedIn: false,
      totalOrders: 0,
      isVip: false,
      vCircleOptIn: false,
    }),
    boardSummary: null,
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
  const charFilter = parseSelfieCharacterParam(
    req.nextUrl.searchParams.get('character'),
  );
  const sortMode =
    req.nextUrl.searchParams.get('sort') === 'newest' ? 'newest' : 'votes';

  const { data: contestsRaw, error: contestErr } = await adminDb
    .from('selfie_contests')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(12);

  if (contestErr) {
    if (isSelfieMigrationMissing(contestErr)) {
      return NextResponse.json(emptyPreMigrationResponse());
    }
    return NextResponse.json({ error: contestErr.message }, { status: 500 });
  }

  const contests = (contestsRaw ?? []).map((row) =>
    normalizeContestRow(row as Record<string, unknown>),
  );

  const selectedContest =
    (isValidUuid(requestedContestId)
      ? contests.find((c) => c.id === requestedContestId)
      : undefined) ??
    contests.find((c) => c.status === 'active') ??
    contests.find((c) => c.status === 'voting') ??
    contests[0] ??
    null;

  if (!selectedContest) {
    const riderInfo = await resolveServerRiderGateInfo(
      adminDb,
      user?.userId ?? null,
      user?.fullName || 'Rider',
    );
    return NextResponse.json({
      migrationReady: true,
      activeContest: null,
      contests: [],
      latestWinner: null,
      entries: [],
      myEntries: [],
      gateStatus: riderInfo.gateStatus,
      boardSummary: buildSelfieBoardSummary(null, [], null),
    } satisfies SelfiesApiResponse);
  }

  let approvedQuery = adminDb
    .from('character_selfies')
    .select('*')
    .eq('contest_id', selectedContest.id)
    .eq('moderation_status', 'approved');

  if (!summaryOnly && charFilter) {
    approvedQuery = approvedQuery.eq('character_name', charFilter);
  }

  if (sortMode === 'newest' && !summaryOnly) {
    approvedQuery = approvedQuery.order('created_at', { ascending: false });
  } else {
    approvedQuery = approvedQuery
      .order('vote_count', { ascending: false })
      .order('created_at', { ascending: true });
  }

  const [approvedRes, winnerRowRes, myEntriesRes, votesRes, riderInfo] =
    await Promise.all([
      approvedQuery.limit(summaryOnly ? 12 : 80),
      selectedContest.winner_selfie_id
        ? adminDb
            .from('character_selfies')
            .select('*')
            .eq('id', selectedContest.winner_selfie_id)
            .eq('moderation_status', 'approved')
            .maybeSingle()
        : contests.find((c) => c.winner_selfie_id)?.winner_selfie_id
          ? adminDb
              .from('character_selfies')
              .select('*')
              .eq(
                'id',
                contests.find((c) => c.winner_selfie_id)!.winner_selfie_id!,
              )
              .eq('moderation_status', 'approved')
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      !summaryOnly && user
        ? adminDb
            .from('character_selfies')
            .select('*')
            .eq('contest_id', selectedContest.id)
            .eq('user_id', user.userId)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      !summaryOnly && user
        ? adminDb
            .from('selfie_votes')
            .select('selfie_id')
            .eq('contest_id', selectedContest.id)
            .eq('user_id', user.userId)
        : Promise.resolve({ data: [], error: null }),
      summaryOnly
        ? Promise.resolve({
            gateStatus: evaluateAllSelfieGates({
              isSignedIn: Boolean(user),
              totalOrders: 0,
              isVip: false,
              vCircleOptIn: false,
            }),
            riderDisplayName: 'Rider',
            profileSocialHandle: '',
          })
        : resolveServerRiderGateInfo(
            adminDb,
            user?.userId ?? null,
            user?.fullName || 'Rider',
          ),
    ]);

  if (approvedRes.error) {
    return NextResponse.json(
      { error: approvedRes.error.message },
      { status: 500 },
    );
  }

  const votedIds = new Set<string>(
    (votesRes.data ?? []).map((v) => String((v as { selfie_id: string }).selfie_id)),
  );

  const activeWinnerId =
    selectedContest.winner_selfie_id ??
    contests.find((c) => c.winner_selfie_id)?.winner_selfie_id ??
    null;

  const entries: CharacterSelfieEntry[] = (approvedRes.data ?? []).map((row) =>
    normalizePublicSelfieRow(row as Record<string, unknown>, {
      votedIds,
      viewerUserId: user?.userId ?? null,
      winnerId: selectedContest.winner_selfie_id,
    }),
  );

  const crownedWinner: CharacterSelfieEntry | null = winnerRowRes.data
    ? normalizePublicSelfieRow(winnerRowRes.data as Record<string, unknown>, {
        votedIds,
        viewerUserId: user?.userId ?? null,
        winnerId: activeWinnerId,
      })
    : null;

  const latestWinner =
    crownedWinner ??
    [...entries].sort((a, b) => b.vote_count - a.vote_count)[0] ??
    null;

  const myEntries: CharacterSelfieEntry[] = (myEntriesRes.data ?? []).map((row) =>
    normalizePublicSelfieRow(row as Record<string, unknown>, {
      votedIds,
      viewerUserId: user?.userId ?? null,
      winnerId: selectedContest.winner_selfie_id,
    }),
  );

  const boardSummary = buildSelfieBoardSummary(
    selectedContest,
    entries,
    crownedWinner,
  );

  if (summaryOnly) {
    return NextResponse.json({
      migrationReady: true,
      activeContest: selectedContest,
      contests: [],
      latestWinner,
      entries: [],
      myEntries: [],
      gateStatus: riderInfo.gateStatus,
      boardSummary,
    } satisfies SelfiesApiResponse);
  }

  return NextResponse.json({
    migrationReady: true,
    activeContest: selectedContest,
    contests,
    latestWinner,
    entries,
    myEntries,
    gateStatus: riderInfo.gateStatus,
    boardSummary,
  } satisfies SelfiesApiResponse);
}
