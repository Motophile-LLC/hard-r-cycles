import { withSpriteVersion } from '@/utils/spriteVersion';

export type StudioCharacterId = 'dick' | 'v' | 'scooter' | 'dynabro';

export type VisemeCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'X';

export interface StudioBackdropOption {
  id: string;
  label: string;
  subtitle: string;
  imageUrl: string | null;
  solidColor?: string;
}

export const STUDIO_BACKDROPS: StudioBackdropOption[] = [
  {
    id: 'service_bay',
    label: 'Work Bay',
    subtitle: 'Hydraulic lifts & roll-up door',
    imageUrl: withSpriteVersion('/backgrounds/interior-bay.jpg'),
  },
  {
    id: 'service_counter',
    label: 'Service Counter',
    subtitle: 'Diamond-plate desk & cash only',
    imageUrl: withSpriteVersion('/backgrounds/service-counter.jpg'),
  },
  {
    id: 'apparel_racks',
    label: 'Apparel Racks',
    subtitle: 'Merch racks & hat wall',
    imageUrl: withSpriteVersion('/backgrounds/apparel-racks.jpg'),
  },
  {
    id: 'parts_tv_lounge',
    label: 'Parts & Shop TV',
    subtitle: 'Atlas, TV cart & parts',
    imageUrl: withSpriteVersion('/backgrounds/parts-tv-lounge.jpg'),
  },
  {
    id: 'exterior_storefront',
    label: 'Storefront',
    subtitle: 'Outside 18+ doors & bay',
    imageUrl: withSpriteVersion('/backgrounds/exterior-storefront.jpg'),
  },
  {
    id: 'shop_stage_wide',
    label: 'Wide Floor',
    subtitle: 'Full cartoon shop wall',
    imageUrl: withSpriteVersion('/backgrounds/shop-stage-wide.jpg'),
  },
  {
    id: 'lift_track_bagger',
    label: 'Track Bagger Lift',
    subtitle: 'Orange bagger on lift',
    imageUrl: withSpriteVersion('/backgrounds/lift-track-bagger.jpg'),
  },
  {
    id: 'lift_bigwheel_bagger',
    label: 'Big-Wheel Lift',
    subtitle: '26" red bagger on lift',
    imageUrl: withSpriteVersion('/backgrounds/lift-bigwheel-bagger.jpg'),
  },
  {
    id: 'lift_club_dyna',
    label: 'Club Dyna Lift',
    subtitle: 'T-bar Dyna on lift',
    imageUrl: withSpriteVersion('/backgrounds/lift-club-dyna.jpg'),
  },
  {
    id: 'chroma_green',
    label: 'Green Screen',
    subtitle: 'Clean key for external edits',
    imageUrl: null,
    solidColor: '#00b140',
  },
];

export interface StudioMoodOption {
  id: string;
  label: string;
  portraitUrl: string;
}

export interface StudioCharacterRigMeta {
  id: StudioCharacterId;
  displayName: string;
  roleTitle: string;
  accentHex: string;
  badgeBg: string;
  skinPatchHex: string;
  mouthShadowHex: string;
  // Normalized within drawn portrait bounding box (0..1)
  mouthAnchor: { x: number; y: number; w: number; h: number };
  eyeAnchors: Array<{ x: number; y: number; w: number }>;
  skipEyeBlink?: boolean;
  moods: StudioMoodOption[];
}

export const STUDIO_CHARACTER_RIGS: Record<
  StudioCharacterId,
  StudioCharacterRigMeta
> = {
  dick: {
    id: 'dick',
    displayName: 'Dick',
    roleTitle: 'Owner & Master Mechanic',
    accentHex: '#fbbf24',
    badgeBg: '#dc2626',
    skinPatchHex: '#6c6864',
    mouthShadowHex: '#3f3d3a',
    mouthAnchor: { x: 0.48, y: 0.565, w: 0.21, h: 0.085 },
    eyeAnchors: [
      { x: 0.39, y: 0.405, w: 0.11 },
      { x: 0.565, y: 0.405, w: 0.11 },
    ],
    moods: [
      {
        id: 'front',
        label: 'Deadpan',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-front.png'),
      },
      {
        id: 'smartass',
        label: 'Smartass',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-smartass.png'),
      },
      {
        id: 'glaring',
        label: 'Glaring',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-glaring.png'),
      },
      {
        id: 'furious',
        label: 'Furious',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-furious.png'),
      },
      {
        id: 'eyeroll',
        label: 'Eye Roll',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-eyeroll.png'),
      },
      {
        id: 'stoked',
        label: 'Stoked',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-stoked.png'),
      },
    ],
  },
  v: {
    id: 'v',
    displayName: 'V',
    roleTitle: 'Apparel & Merch Boss',
    accentHex: '#34d399',
    badgeBg: '#059669',
    skinPatchHex: '#946247',
    mouthShadowHex: '#6c422c',
    mouthAnchor: { x: 0.465, y: 0.62, w: 0.19, h: 0.08 },
    eyeAnchors: [
      { x: 0.395, y: 0.42, w: 0.105 },
      { x: 0.565, y: 0.42, w: 0.105 },
    ],
    moods: [
      {
        id: 'smirk',
        label: 'Smirk',
        portraitUrl: withSpriteVersion('/sprites/portraits/v-smirk.png'),
      },
      {
        id: 'eyeroll',
        label: 'Eye Roll',
        portraitUrl: withSpriteVersion('/sprites/portraits/v-eyeroll.png'),
      },
    ],
  },
  scooter: {
    id: 'scooter',
    displayName: 'Scooter',
    roleTitle: 'Shop Apprentice',
    accentHex: '#38bdf8',
    badgeBg: '#0284c7',
    skinPatchHex: '#cfa182',
    mouthShadowHex: '#a47559',
    mouthAnchor: { x: 0.505, y: 0.625, w: 0.21, h: 0.095 },
    eyeAnchors: [
      { x: 0.415, y: 0.435, w: 0.12 },
      { x: 0.585, y: 0.435, w: 0.12 },
    ],
    moods: [
      {
        id: 'hyped',
        label: 'Hyped',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-hyped.png'),
      },
      {
        id: 'duh',
        label: 'Duh',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-duh.png'),
      },
      {
        id: 'clueless',
        label: 'Clueless',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-clueless.png'),
      },
      {
        id: 'whoa',
        label: 'Whoa!',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-whoa.png'),
      },
      {
        id: 'busted',
        label: 'Busted',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-busted.png'),
      },
      {
        id: 'pop',
        label: '*POP!*',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-pop.png'),
      },
    ],
  },
  dynabro: {
    id: 'dynabro',
    displayName: 'Dyna-Bro',
    roleTitle: 'Canyon Carver',
    accentHex: '#f97316',
    badgeBg: '#ea580c',
    skinPatchHex: '#d49d76',
    mouthShadowHex: '#a57150',
    mouthAnchor: { x: 0.455, y: 0.635, w: 0.19, h: 0.085 },
    eyeAnchors: [],
    skipEyeBlink: true,
    moods: [
      {
        id: 'smug',
        label: 'Smug',
        portraitUrl: withSpriteVersion('/sprites/portraits/dynabro.png'),
      },
    ],
  },
};

export function parseStudioCharacterId(
  raw: string | null | undefined,
): StudioCharacterId | null {
  const norm = (raw ?? '').trim().toLowerCase();
  if (norm === 'dick' || norm === 'v' || norm === 'scooter' || norm === 'dynabro') {
    return norm;
  }
  return null;
}

export interface StudioMotionFrame {
  tMs: number;
  viseme: VisemeCode;
  blinkL: number;
  blinkR: number;
  jawOpen: number;
  headRoll: number;
  headYaw: number;
  headPitch: number;
  mood: string;
}

export interface StudioMotionTrack {
  version: 1;
  sessionId: string | null;
  roomCode: string;
  episodeSlug: string;
  takeNumber: number;
  characterId: StudioCharacterId;
  actorName: string;
  backdropId: string;
  scheduledStartMs: number;
  actualStartMs: number;
  clockOffsetMs: number;
  durationMs: number;
  fps: number;
  frames: StudioMotionFrame[];
}

export interface StudioCastMemberRecord {
  email: string;
  display_name: string;
  default_character: StudioCharacterId;
  created_at: string;
}

export interface StudioSessionRecord {
  id: string;
  room_code: string;
  episode_slug: string;
  title: string;
  backdrop_id: string;
  status: 'ready' | 'recording' | 'archived';
  created_at: string;
  updated_at: string;
  takeCount?: number;
}

export interface StudioTakeRecord {
  id: string;
  session_id: string;
  take_number: number;
  character_id: StudioCharacterId;
  user_id: string;
  actor_name: string;
  scheduled_start_ms: number;
  actual_start_ms: number;
  clock_offset_ms: number;
  duration_ms: number;
  backdrop_id: string;
  audio_storage_path: string | null;
  audio_mime: string | null;
  video_storage_path: string | null;
  video_mime: string | null;
  motion_storage_path: string;
  frame_count: number;
  created_at: string;
  audioUrl?: string | null;
  videoUrl?: string | null;
  motionUrl?: string | null;
}
