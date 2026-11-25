import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingTableError } from '../npc-memory/serverSync';
import { evaluateAllSelfieGates, parseSelfieCharacterParam, parseSelfieSocialPlatform } from './gates';
import type {
  AdminCharacterSelfieEntry,
  CharacterSelfieEntry,
  SelfieAspect,
  SelfieBoardSummary,
  SelfieContestCadence,
  SelfieContestRecord,
  SelfieContestStatus,
  SelfieGateStatusSummary,
  SelfieModerationStatus,
} from './types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function detectImageMagicBytes(
  buffer: Buffer,
): { mime: 'image/png' | 'image/jpeg' | 'image/webp'; ext: 'png' | 'jpg' | 'webp' } | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function normalizeContestRow(
  row: Record<string, unknown>,
): SelfieContestRecord {
  const cadenceRaw = String(row.cadence ?? 'weekly');
  const cadence: SelfieContestCadence =
    cadenceRaw === 'daily' ? 'daily' : 'weekly';
  const statusRaw = String(row.status ?? 'active');
  const status: SelfieContestStatus =
    statusRaw === 'voting' || statusRaw === 'closed' ? statusRaw : 'active';
  const nowIso = new Date().toISOString();

  return {
    id: String(row.id ?? ''),
    slug: String(row.slug ?? ''),
    title: String(row.title ?? 'Hard R Selfie Showdown'),
    cadence,
    starts_at: typeof row.starts_at === 'string' ? row.starts_at : nowIso,
    ends_at: typeof row.ends_at === 'string' ? row.ends_at : nowIso,
    status,
    winner_selfie_id:
      typeof row.winner_selfie_id === 'string' ? row.winner_selfie_id : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : nowIso,
  };
}

export function normalizePublicSelfieRow(
  row: Record<string, unknown>,
  opts: {
    votedIds?: Set<string>;
    viewerUserId?: string | null;
    winnerId?: string | null;
  } = {},
): CharacterSelfieEntry {
  const id = String(row.id ?? '');
  const charName = parseSelfieCharacterParam(
    typeof row.character_name === 'string' ? row.character_name : null,
  ) ?? 'scooter';
  const aspectRaw = String(row.aspect ?? 'square');
  const aspect: SelfieAspect = aspectRaw === 'story' ? 'story' : 'square';
  const modRaw = String(row.moderation_status ?? 'pending');
  const moderation_status: SelfieModerationStatus =
    modRaw === 'approved' || modRaw === 'rejected' ? modRaw : 'pending';
  const nowIso = new Date().toISOString();
  const rowUserId = typeof row.user_id === 'string' ? row.user_id : '';

  return {
    id,
    contest_id: String(row.contest_id ?? ''),
    character_name: charName,
    pose_id: String(row.pose_id ?? 'default'),
    aspect,
    rider_display_name: String(row.rider_display_name ?? 'Rider'),
    caption: String(row.caption ?? ''),
    social_platform: parseSelfieSocialPlatform(
      typeof row.social_platform === 'string' ? row.social_platform : null,
    ),
    user_social_handle: String(row.user_social_handle ?? ''),
    image_url: String(row.image_url ?? ''),
    moderation_status,
    moderation_note: String(row.moderation_note ?? ''),
    vote_count: Math.max(0, Math.floor(Number(row.vote_count ?? 0) || 0)),
    external_post_url:
      typeof row.external_post_url === 'string' && row.external_post_url.trim()
        ? row.external_post_url.trim()
        : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : nowIso,
    hasVoted: opts.votedIds ? opts.votedIds.has(id) : false,
    isOwner: Boolean(opts.viewerUserId && rowUserId === opts.viewerUserId),
    isWinner: Boolean(opts.winnerId && id === opts.winnerId),
  };
}

export function normalizeAdminSelfieRow(
  row: Record<string, unknown>,
  opts: {
    emailByUserId?: Map<string, string>;
    winnerIds?: Set<string>;
  } = {},
): AdminCharacterSelfieEntry {
  const id = String(row.id ?? '');
  const userId = String(row.user_id ?? '');
  const base = normalizePublicSelfieRow(row, {
    winnerId: opts.winnerIds?.has(id) ? id : null,
  });

  return {
    ...base,
    user_id: userId,
    storage_path: String(row.storage_path ?? ''),
    rider_email: opts.emailByUserId?.get(userId) ?? '',
    moderated_by:
      typeof row.moderated_by === 'string' ? row.moderated_by : null,
    moderated_at:
      typeof row.moderated_at === 'string' ? row.moderated_at : null,
  };
}

export interface ServerRiderGateInfo {
  gateStatus: SelfieGateStatusSummary;
  riderDisplayName: string;
  profileSocialHandle: string;
}

export async function resolveServerRiderGateInfo(
  adminDb: SupabaseClient,
  userId: string | null,
  fallbackName = 'Rider',
): Promise<ServerRiderGateInfo> {
  if (!userId) {
    return {
      gateStatus: evaluateAllSelfieGates({
        isSignedIn: false,
        totalOrders: 0,
        isVip: false,
        vCircleOptIn: false,
      }),
      riderDisplayName: fallbackName,
      profileSocialHandle: '',
    };
  }

  const [profileRes, memoryRes, ordersCountRes] = await Promise.all([
    adminDb
      .from('profiles')
      .select(
        'mechanic_handle, display_name, full_name, social_handle, v_circle_opt_in',
      )
      .eq('id', userId)
      .maybeSingle(),
    adminDb
      .from('customer_memory')
      .select('total_orders, lifetime_spend')
      .eq('user_id', userId)
      .maybeSingle(),
    adminDb
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .in('status', ['paid', 'fulfilling', 'shipped', 'delivered']),
  ]);

  const prof = (profileRes.data ?? null) as Record<string, unknown> | null;
  const mem =
    !memoryRes.error && memoryRes.data
      ? (memoryRes.data as Record<string, unknown>)
      : null;

  const totalOrders = Math.max(
    Math.floor(Number(mem?.total_orders ?? 0) || 0),
    ordersCountRes.count ?? 0,
  );
  const lifetimeSpend = Number(mem?.lifetime_spend ?? 0) || 0;
  const isVip = totalOrders >= 3 || lifetimeSpend >= 150;
  const vCircleOptIn = Boolean(prof?.v_circle_opt_in);

  const riderDisplayName =
    (typeof prof?.mechanic_handle === 'string' && prof.mechanic_handle.trim()) ||
    (typeof prof?.display_name === 'string' && prof.display_name.trim()) ||
    (typeof prof?.full_name === 'string' && prof.full_name.trim()) ||
    fallbackName;

  const profileSocialHandle =
    typeof prof?.social_handle === 'string' ? prof.social_handle.trim() : '';

  return {
    gateStatus: evaluateAllSelfieGates({
      isSignedIn: true,
      totalOrders,
      isVip,
      vCircleOptIn,
    }),
    riderDisplayName: riderDisplayName.slice(0, 48),
    profileSocialHandle,
  };
}

export function buildSelfieBoardSummary(
  contest: SelfieContestRecord | null,
  approvedEntries: CharacterSelfieEntry[],
  crownedWinner: CharacterSelfieEntry | null,
): SelfieBoardSummary {
  const leader =
    crownedWinner ??
    [...approvedEntries].sort((a, b) => b.vote_count - a.vote_count)[0] ??
    null;

  return {
    contestId: contest?.id ?? null,
    contestTitle: contest?.title ?? 'Hard R Selfie Showdown',
    contestStatus: contest?.status ?? null,
    endsAt: contest?.ends_at ?? null,
    approvedCount: approvedEntries.length,
    featuredSelfie: leader
      ? {
          id: leader.id,
          characterName: leader.character_name,
          riderDisplayName: leader.rider_display_name,
          socialHandle: leader.user_social_handle,
          imageUrl: leader.image_url,
          voteCount: leader.vote_count,
          isCrownedWinner: Boolean(
            contest?.winner_selfie_id && leader.id === contest.winner_selfie_id,
          ),
        }
      : null,
  };
}

export function isSelfieMigrationMissing(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  return isMissingTableError(error);
}
