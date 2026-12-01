export type SelfieCharacterId = 'scooter' | 'v' | 'dick';

export type SelfieAspect = 'square' | 'story';

export type SelfieContestCadence = 'daily' | 'weekly';

export type SelfieContestStatus = 'active' | 'voting' | 'closed';

export type SelfieModerationStatus = 'pending' | 'approved' | 'rejected';

export type SelfieSocialPlatform =
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'youtube'
  | 'facebook'
  | 'none';

export type SelfieBackdropId =
  | 'live_3d'
  | 'service_bay'
  | 'showroom_wood'
  | 'exterior_shop'
  | 'shop_stage'
  | 'apparel_racks'
  | 'parts_tv_lounge'
  | 'lift_track_bagger'
  | 'lift_bigwheel_bagger'
  | 'lift_club_dyna'
  | 'neon_night';

export type ArInkStyle = 'classic' | 'bold' | 'heavy';

export type ArCharacterSide = 'right' | 'left' | 'center';

export type ArCharacterDepth = 'behind_user' | 'side_by_side';

export type ArBikePropId =
  | 'none'
  | 'club-dyna'
  | 'track-bagger'
  | 'bigwheel-bagger';

export interface ArSceneConfig {
  inkStyle: ArInkStyle;
  cutoutEnabled: boolean;
  mirrorCamera: boolean;
  characterSide: ArCharacterSide;
  characterDepth: ArCharacterDepth;
  characterScale: number;
  userScale: number;
  userOffsetX: number;
  bikeProp: ArBikePropId;
}

export interface SelfiePoseOption {
  id: string;
  label: string;
  spriteUrl: string;
}

export type SelfieGateReason =
  | 'open_sso'
  | 'v_circle_opted_in'
  | 'dick_verified_buyer'
  | 'unauthenticated'
  | 'v_circle_required'
  | 'dick_purchase_required';

export interface SelfieGateEvaluation {
  character: SelfieCharacterId;
  unlocked: boolean;
  reason: SelfieGateReason;
  badge: string;
  headline: string;
  roastLine: string;
  declineRoast?: string;
  ctaLabel?: string;
}

export interface SelfieGateStatusSummary {
  isSignedIn: boolean;
  totalOrders: number;
  isVip: boolean;
  vCircleOptIn: boolean;
  characters: Record<SelfieCharacterId, SelfieGateEvaluation>;
}

export interface SelfieContestRecord {
  id: string;
  slug: string;
  title: string;
  cadence: SelfieContestCadence;
  starts_at: string;
  ends_at: string;
  status: SelfieContestStatus;
  winner_selfie_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CharacterSelfieEntry {
  id: string;
  contest_id: string;
  character_name: SelfieCharacterId;
  pose_id: string;
  aspect: SelfieAspect;
  rider_display_name: string;
  caption: string;
  social_platform: SelfieSocialPlatform;
  user_social_handle: string;
  image_url: string;
  moderation_status: SelfieModerationStatus;
  moderation_note: string;
  vote_count: number;
  external_post_url: string | null;
  created_at: string;
  updated_at: string;
  hasVoted?: boolean;
  isOwner?: boolean;
  isWinner?: boolean;
}

export interface AdminCharacterSelfieEntry extends CharacterSelfieEntry {
  user_id: string;
  storage_path: string;
  rider_email: string;
  moderated_by: string | null;
  moderated_at: string | null;
}

export interface SelfieBoardSummary {
  contestId: string | null;
  contestTitle: string;
  contestStatus: SelfieContestStatus | null;
  endsAt: string | null;
  approvedCount: number;
  featuredSelfie: {
    id: string;
    characterName: SelfieCharacterId;
    riderDisplayName: string;
    socialHandle: string;
    imageUrl: string;
    voteCount: number;
    isCrownedWinner: boolean;
  } | null;
}

export interface SelfiesApiResponse {
  migrationReady: boolean;
  activeContest: SelfieContestRecord | null;
  contests: SelfieContestRecord[];
  latestWinner: CharacterSelfieEntry | null;
  entries: CharacterSelfieEntry[];
  myEntries: CharacterSelfieEntry[];
  gateStatus: SelfieGateStatusSummary;
  boardSummary: SelfieBoardSummary | null;
}

export interface AdminSelfiesApiResponse {
  migrationReady: boolean;
  contests: SelfieContestRecord[];
  entries: AdminCharacterSelfieEntry[];
  counts: {
    pending: number;
    approved: number;
    rejected: number;
    total: number;
  };
}
