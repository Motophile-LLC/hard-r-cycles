export type SkitContestStatus = 'submitting' | 'voting' | 'locked' | 'published';

export type SkitModerationStatus = 'approved' | 'flagged' | 'rejected';

export interface SkitTemplateBeat {
  beat_id: number;
  duration_sec: number;
  speaker: string;
  scene: string;
  subject: string;
  prompt_template: string;
}

export interface SkitContestRecord {
  id: string;
  slug: string;
  episode_code: string;
  title: string;
  premise: string;
  template_beats: SkitTemplateBeat[];
  character_appearances: string[];
  merch_drop_sku: string | null;
  submission_closes_at: string;
  voting_closes_at: string;
  status: SkitContestStatus;
  exported_manifest: EpisodeManifest | null;
  created_at: string;
  updated_at: string;
}

export interface SkitBlankRecord {
  id: string;
  contest_id: string;
  sort_order: number;
  blank_key: string;
  prompt_label: string;
  placeholder_example: string;
  max_chars: number;
  winning_submission_id: string | null;
}

export interface SkitSubmissionRecord {
  id: string;
  contest_id: string;
  blank_id: string;
  writer_handle: string;
  entry_text: string;
  moderation_status: SkitModerationStatus;
  moderation_reason: string;
  vote_count: number;
  created_at: string;
  updated_at: string;
  isOwner?: boolean;
  hasVoted?: boolean;
}

export interface AdminSkitSubmissionRecord extends SkitSubmissionRecord {
  user_id: string;
  writer_email: string;
}

export interface EpisodeManifestBeat {
  beat_id: number;
  duration_sec: number;
  prompt: string;
}

export interface HardRToonsShotSpec {
  shot_number: number;
  output_file: string;
  duration_seconds: number;
  speaker: string;
  ingredients: Array<{ slot: number; role: string; file: string }>;
  prompt: string;
}

export interface EpisodeManifest {
  episode_id: string;
  slug: string;
  title: string;
  winning_writers: string[];
  hard_cut_beats: EpisodeManifestBeat[];
  character_appearances: string[];
  catchphrases: string[];
  keywords: string[];
  merch_drop_sku: string | null;
  npc_memory_summary: string;
  hardrtoons_prompt_pack: {
    episode: string;
    title: string;
    aspect_ratio: '9:16';
    duration_per_shot_seconds: 8;
    model: 'Veo 3.1 - Lite';
    mode: 'Frames to Video';
    shots: HardRToonsShotSpec[];
  };
}

export interface EpisodeKnowledgeRecord {
  id: string;
  episode_id: string;
  slug: string;
  title: string;
  character_appearances: string[];
  summary: string;
  catchphrases: string[];
  keywords: string[];
  associated_sku: string | null;
  winning_writers: string[];
  video_url: string | null;
  created_at: string;
}

export type SocialChannelId = 'hardrcycles' | 'dick' | 'v' | 'scooter';

export type SocialPlatformId =
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'multi_scheduler';

export type SocialDispatchStatus =
  | 'draft'
  | 'dry_run_ok'
  | 'queued'
  | 'published'
  | 'failed';

export interface SocialDispatchRecord {
  id: string;
  source_type: 'episode_drop' | 'selfie_winner' | 'manual';
  source_id: string | null;
  channel_handle: SocialChannelId;
  platform: SocialPlatformId;
  caption: string;
  deep_link_url: string;
  media_url: string | null;
  scheduled_for: string;
  status: SocialDispatchStatus;
  external_post_id: string | null;
  provider_response: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ShopTvBoardSummary {
  activeSkitTitle: string;
  activeSkitStatus: SkitContestStatus | null;
  episodeCode: string | null;
  latestEpisodeTitle: string | null;
  episodeCount: number;
}

export interface SkitsApiResponse {
  migrationReady: boolean;
  activeContest: SkitContestRecord | null;
  contests: SkitContestRecord[];
  blanks: SkitBlankRecord[];
  submissions: SkitSubmissionRecord[];
  mySubmissions: SkitSubmissionRecord[];
  myVotesByBlank: Record<string, string>;
  episodes: EpisodeKnowledgeRecord[];
  shopTvSummary: ShopTvBoardSummary | null;
}

export interface AdminSkitsApiResponse {
  migrationReady: boolean;
  contests: SkitContestRecord[];
  blanks: SkitBlankRecord[];
  submissions: AdminSkitSubmissionRecord[];
  episodes: EpisodeKnowledgeRecord[];
}
