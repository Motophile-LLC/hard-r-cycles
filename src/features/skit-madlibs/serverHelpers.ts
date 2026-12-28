import { isMissingTableError } from '../npc-memory/serverSync';
import type {
  AdminSkitSubmissionRecord,
  EpisodeKnowledgeRecord,
  EpisodeManifest,
  ShopTvBoardSummary,
  SkitBlankRecord,
  SkitContestRecord,
  SkitContestStatus,
  SkitModerationStatus,
  SkitSubmissionRecord,
  SkitTemplateBeat,
  SocialChannelId,
  SocialDispatchRecord,
  SocialDispatchStatus,
  SocialPlatformId,
} from './types';

export function isSkitMigrationMissing(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  return isMissingTableError(error);
}

export function normalizeSkitContest(
  row: Record<string, unknown>,
): SkitContestRecord {
  const statusRaw = String(row.status ?? 'submitting');
  const status: SkitContestStatus =
    statusRaw === 'voting' ||
    statusRaw === 'locked' ||
    statusRaw === 'published'
      ? statusRaw
      : 'submitting';
  const nowIso = new Date().toISOString();

  const rawBeats = Array.isArray(row.template_beats) ? row.template_beats : [];
  const template_beats: SkitTemplateBeat[] = rawBeats.map((b, idx) => {
    const rec = (b && typeof b === 'object' ? b : {}) as Record<
      string,
      unknown
    >;
    return {
      beat_id: Math.max(1, Math.floor(Number(rec.beat_id ?? idx + 1) || idx + 1)),
      duration_sec: Math.max(
        4,
        Math.min(12, Math.floor(Number(rec.duration_sec ?? 8) || 8)),
      ),
      speaker: String(rec.speaker ?? 'None'),
      scene: String(rec.scene ?? 'Assets\\BG_02_Interior_Bay.jpeg'),
      subject: String(rec.subject ?? 'Assets\\Dick_Color_Sheet.jpeg'),
      prompt_template: String(rec.prompt_template ?? ''),
    };
  });

  return {
    id: String(row.id ?? ''),
    slug: String(row.slug ?? ''),
    episode_code: String(row.episode_code ?? ''),
    title: String(row.title ?? 'Weekly Skit Contest'),
    premise: String(row.premise ?? ''),
    template_beats,
    character_appearances: Array.isArray(row.character_appearances)
      ? row.character_appearances.map(String).filter(Boolean)
      : ['Dick', 'Scooter', 'V'],
    merch_drop_sku:
      typeof row.merch_drop_sku === 'string' && row.merch_drop_sku.trim()
        ? row.merch_drop_sku.trim()
        : null,
    submission_closes_at:
      typeof row.submission_closes_at === 'string'
        ? row.submission_closes_at
        : nowIso,
    voting_closes_at:
      typeof row.voting_closes_at === 'string' ? row.voting_closes_at : nowIso,
    status,
    exported_manifest:
      row.exported_manifest && typeof row.exported_manifest === 'object'
        ? (row.exported_manifest as EpisodeManifest)
        : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : nowIso,
  };
}

export function normalizeSkitBlank(
  row: Record<string, unknown>,
): SkitBlankRecord {
  return {
    id: String(row.id ?? ''),
    contest_id: String(row.contest_id ?? ''),
    sort_order: Math.max(1, Math.floor(Number(row.sort_order ?? 1) || 1)),
    blank_key: String(row.blank_key ?? 'BLANK'),
    prompt_label: String(row.prompt_label ?? ''),
    placeholder_example: String(row.placeholder_example ?? ''),
    max_chars: Math.max(8, Math.min(120, Math.floor(Number(row.max_chars ?? 48) || 48))),
    winning_submission_id:
      typeof row.winning_submission_id === 'string'
        ? row.winning_submission_id
        : null,
  };
}

export function normalizeSkitSubmission(
  row: Record<string, unknown>,
  opts: {
    viewerUserId?: string | null;
    votedSubmissionIds?: Set<string>;
  } = {},
): SkitSubmissionRecord {
  const id = String(row.id ?? '');
  const modRaw = String(row.moderation_status ?? 'approved');
  const moderation_status: SkitModerationStatus =
    modRaw === 'flagged' || modRaw === 'rejected' ? modRaw : 'approved';
  const nowIso = new Date().toISOString();
  const rowUserId = typeof row.user_id === 'string' ? row.user_id : '';

  return {
    id,
    contest_id: String(row.contest_id ?? ''),
    blank_id: String(row.blank_id ?? ''),
    writer_handle: String(row.writer_handle ?? '@Rider'),
    entry_text: String(row.entry_text ?? ''),
    moderation_status,
    moderation_reason: String(row.moderation_reason ?? ''),
    vote_count: Math.max(0, Math.floor(Number(row.vote_count ?? 0) || 0)),
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : nowIso,
    isOwner: Boolean(opts.viewerUserId && rowUserId === opts.viewerUserId),
    hasVoted: opts.votedSubmissionIds ? opts.votedSubmissionIds.has(id) : false,
  };
}

export function normalizeAdminSkitSubmission(
  row: Record<string, unknown>,
  emailByUserId?: Map<string, string>,
): AdminSkitSubmissionRecord {
  const userId = String(row.user_id ?? '');
  return {
    ...normalizeSkitSubmission(row),
    user_id: userId,
    writer_email: emailByUserId?.get(userId) ?? '',
  };
}

export function normalizeEpisodeKnowledge(
  row: Record<string, unknown>,
): EpisodeKnowledgeRecord {
  const nowIso = new Date().toISOString();
  return {
    id: String(row.id ?? ''),
    episode_id: String(row.episode_id ?? ''),
    slug: String(row.slug ?? ''),
    title: String(row.title ?? 'Hard R Episode'),
    character_appearances: Array.isArray(row.character_appearances)
      ? row.character_appearances.map(String).filter(Boolean)
      : [],
    summary: String(row.summary ?? ''),
    catchphrases: Array.isArray(row.catchphrases)
      ? row.catchphrases.map(String).filter(Boolean)
      : [],
    keywords: Array.isArray(row.keywords)
      ? row.keywords.map(String).filter(Boolean)
      : [],
    associated_sku:
      typeof row.associated_sku === 'string' && row.associated_sku.trim()
        ? row.associated_sku.trim()
        : null,
    winning_writers: Array.isArray(row.winning_writers)
      ? row.winning_writers.map(String).filter(Boolean)
      : [],
    video_url:
      typeof row.video_url === 'string' && row.video_url.trim()
        ? row.video_url.trim()
        : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
  };
}

export function normalizeSocialDispatch(
  row: Record<string, unknown>,
): SocialDispatchRecord {
  const nowIso = new Date().toISOString();
  const chanRaw = String(row.channel_handle ?? 'hardrcycles');
  const channel_handle: SocialChannelId =
    chanRaw === 'dick' || chanRaw === 'v' || chanRaw === 'scooter'
      ? chanRaw
      : 'hardrcycles';
  const platRaw = String(row.platform ?? 'youtube');
  const platform: SocialPlatformId =
    platRaw === 'facebook' ||
    platRaw === 'instagram' ||
    platRaw === 'tiktok' ||
    platRaw === 'x' ||
    platRaw === 'multi_scheduler'
      ? platRaw
      : 'youtube';
  const stRaw = String(row.status ?? 'draft');
  const status: SocialDispatchStatus =
    stRaw === 'dry_run_ok' ||
    stRaw === 'queued' ||
    stRaw === 'published' ||
    stRaw === 'failed'
      ? stRaw
      : 'draft';

  return {
    id: String(row.id ?? ''),
    source_type:
      row.source_type === 'selfie_winner' || row.source_type === 'manual'
        ? row.source_type
        : 'episode_drop',
    source_id: typeof row.source_id === 'string' ? row.source_id : null,
    channel_handle,
    platform,
    caption: String(row.caption ?? ''),
    deep_link_url: String(row.deep_link_url ?? 'https://hardrcycles.com/'),
    media_url:
      typeof row.media_url === 'string' && row.media_url.trim()
        ? row.media_url.trim()
        : null,
    scheduled_for:
      typeof row.scheduled_for === 'string' ? row.scheduled_for : nowIso,
    status,
    external_post_id:
      typeof row.external_post_id === 'string' ? row.external_post_id : null,
    provider_response:
      row.provider_response && typeof row.provider_response === 'object'
        ? (row.provider_response as Record<string, unknown>)
        : {},
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : nowIso,
  };
}

export function buildShopTvSummary(
  contest: SkitContestRecord | null,
  episodes: EpisodeKnowledgeRecord[],
): ShopTvBoardSummary {
  return {
    activeSkitTitle: contest?.title ?? 'Weekly Mad-Libs Skit',
    activeSkitStatus: contest?.status ?? null,
    episodeCode: contest?.episode_code ?? null,
    latestEpisodeTitle: episodes[0]?.title ?? null,
    episodeCount: episodes.length,
  };
}
