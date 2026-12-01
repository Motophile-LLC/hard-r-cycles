import { withSpriteVersion } from '@/utils/spriteVersion';

export const HARDRCAM_RIG_VERSION = 'v5';

export type StudioCharacterId = 'dick' | 'v' | 'scooter' | 'dynabro';

export type VisemeCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'X';

export type StudioMouthStyle = 'gruff' | 'feminine' | 'cartoon';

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

export interface StudioMouthAnchor {
  x: number;
  y: number;
  w: number;
  h: number;
  tiltRad?: number;
}

export interface StudioEyeAnchor {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle?: number;
}

export interface StudioBrowAnchor {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  arch: number;
}

export interface StudioMoodOption {
  id: string;
  label: string;
  portraitUrl: string;
  headScale: number;
  mouthAnchor: StudioMouthAnchor;
  eyeAnchors: StudioEyeAnchor[];
  browAnchors?: StudioBrowAnchor[];
  skipMouthAnim?: boolean;
  mouthStyle?: StudioMouthStyle;
}

export interface StudioCharacterRigMeta {
  id: StudioCharacterId;
  displayName: string;
  roleTitle: string;
  accentHex: string;
  badgeBg: string;
  eyelidSkinHex: string;
  eyeWhiteHex: string;
  irisHex: string;
  foreheadSkinHex: string;
  browColorHex: string;
  mouthPatchHex: string;
  mouthShadowHex: string;
  mouthStyle: StudioMouthStyle;
  lipColorHex?: string;
  lipSkinHex?: string;
  hasBeard?: boolean;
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
    eyelidSkinHex: '#c29b83',
    eyeWhiteHex: '#ede6da',
    irisHex: '#48545c',
    foreheadSkinHex: '#c7a48c',
    browColorHex: '#181513',
    mouthPatchHex: '#8d857b',
    mouthShadowHex: '#5c554e',
    mouthStyle: 'gruff',
    lipSkinHex: '#c69a81',
    hasBeard: true,
    moods: [
      {
        id: 'glaring',
        label: 'Glaring',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-glaring.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.5, y: 0.602, w: 0.23, h: 0.095, tiltRad: 0 },
        eyeAnchors: [
          { x: 0.39, y: 0.412, rx: 0.068, ry: 0.023, angle: 0.1 },
          { x: 0.61, y: 0.412, rx: 0.068, ry: 0.023, angle: -0.1 },
        ],
        browAnchors: [
          { x: 0.388, y: 0.374, w: 0.175, h: 0.021, angle: 0.24, arch: 0.25 },
          { x: 0.612, y: 0.374, w: 0.175, h: 0.021, angle: -0.24, arch: 0.25 },
        ],
      },
      {
        id: 'smartass',
        label: 'Smartass',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-smartass.png'),
        headScale: 1.0,
        mouthStyle: 'cartoon',
        mouthAnchor: { x: 0.568, y: 0.595, w: 0.31, h: 0.1, tiltRad: -0.04 },
        eyeAnchors: [
          { x: 0.475, y: 0.395, rx: 0.062, ry: 0.026, angle: 0.04 },
          { x: 0.675, y: 0.398, rx: 0.058, ry: 0.026, angle: -0.04 },
        ],
        browAnchors: [
          { x: 0.468, y: 0.338, w: 0.155, h: 0.024, angle: -0.16, arch: 0.4 },
          { x: 0.675, y: 0.342, w: 0.155, h: 0.024, angle: 0.12, arch: 0.35 },
        ],
      },
      {
        id: 'front',
        label: 'Deadpan',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-front.png'),
        headScale: 1.18,
        mouthAnchor: { x: 0.455, y: 0.455, w: 0.21, h: 0.085, tiltRad: -0.04 },
        eyeAnchors: [
          { x: 0.375, y: 0.29, rx: 0.048, ry: 0.022, angle: 0.05 },
          { x: 0.535, y: 0.285, rx: 0.048, ry: 0.022, angle: -0.05 },
        ],
        browAnchors: [
          { x: 0.375, y: 0.258, w: 0.12, h: 0.018, angle: 0.15, arch: 0.3 },
          { x: 0.535, y: 0.254, w: 0.12, h: 0.018, angle: -0.15, arch: 0.3 },
        ],
      },
      {
        id: 'furious',
        label: 'Furious',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-furious.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.535, y: 0.64, w: 0.26, h: 0.16, tiltRad: 0 },
        eyeAnchors: [
          { x: 0.45, y: 0.4, rx: 0.062, ry: 0.036, angle: 0.1 },
          { x: 0.64, y: 0.405, rx: 0.062, ry: 0.036, angle: -0.1 },
        ],
        browAnchors: [
          { x: 0.445, y: 0.348, w: 0.15, h: 0.024, angle: 0.28, arch: 0.3 },
          { x: 0.645, y: 0.352, w: 0.15, h: 0.024, angle: -0.28, arch: 0.3 },
        ],
      },
      {
        id: 'eyeroll',
        label: 'Eye Roll',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-eyeroll.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.54, y: 0.615, w: 0.25, h: 0.1, tiltRad: -0.02 },
        eyeAnchors: [
          { x: 0.46, y: 0.415, rx: 0.06, ry: 0.026, angle: 0.04 },
          { x: 0.66, y: 0.415, rx: 0.06, ry: 0.026, angle: -0.04 },
        ],
        browAnchors: [
          { x: 0.46, y: 0.362, w: 0.15, h: 0.022, angle: 0.12, arch: 0.35 },
          { x: 0.66, y: 0.362, w: 0.15, h: 0.022, angle: -0.12, arch: 0.35 },
        ],
      },
      {
        id: 'stoked',
        label: 'Stoked',
        portraitUrl: withSpriteVersion('/sprites/portraits/dick-stoked.png'),
        headScale: 1.0,
        mouthStyle: 'cartoon',
        mouthAnchor: { x: 0.54, y: 0.615, w: 0.3, h: 0.13, tiltRad: -0.02 },
        eyeAnchors: [
          { x: 0.455, y: 0.415, rx: 0.062, ry: 0.032, angle: 0.02 },
          { x: 0.655, y: 0.415, rx: 0.062, ry: 0.032, angle: -0.02 },
        ],
        browAnchors: [
          { x: 0.455, y: 0.348, w: 0.155, h: 0.022, angle: -0.12, arch: 0.45 },
          { x: 0.655, y: 0.348, w: 0.155, h: 0.022, angle: 0.12, arch: 0.45 },
        ],
      },
    ],
  },
  v: {
    id: 'v',
    displayName: 'V',
    roleTitle: 'Apparel & Merch Boss',
    accentHex: '#34d399',
    badgeBg: '#059669',
    eyelidSkinHex: '#a27255',
    eyeWhiteHex: '#f6f1e8',
    irisHex: '#3d2319',
    foreheadSkinHex: '#ab7551',
    browColorHex: '#171110',
    mouthPatchHex: '#8d5f49',
    mouthShadowHex: '#633f2e',
    mouthStyle: 'feminine',
    lipColorHex: '#8b4942',
    moods: [
      {
        id: 'smirk',
        label: 'Smirk',
        portraitUrl: withSpriteVersion('/sprites/portraits/v-smirk.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.335, y: 0.635, w: 0.24, h: 0.09, tiltRad: -0.02 },
        eyeAnchors: [
          { x: 0.252, y: 0.452, rx: 0.052, ry: 0.022, angle: 0.04 },
          { x: 0.455, y: 0.448, rx: 0.06, ry: 0.022, angle: -0.06 },
        ],
        browAnchors: [
          { x: 0.242, y: 0.402, w: 0.135, h: 0.017, angle: 0.16, arch: 0.45 },
          { x: 0.445, y: 0.394, w: 0.175, h: 0.018, angle: -0.14, arch: 0.45 },
        ],
      },
      {
        id: 'eyeroll',
        label: 'Eye Roll',
        portraitUrl: withSpriteVersion('/sprites/portraits/v-eyeroll.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.57, y: 0.605, w: 0.21, h: 0.078, tiltRad: -0.02 },
        eyeAnchors: [
          { x: 0.495, y: 0.412, rx: 0.056, ry: 0.025, angle: 0.03 },
          { x: 0.672, y: 0.41, rx: 0.056, ry: 0.025, angle: -0.03 },
        ],
        browAnchors: [
          { x: 0.49, y: 0.356, w: 0.15, h: 0.018, angle: 0.1, arch: 0.4 },
          { x: 0.675, y: 0.355, w: 0.15, h: 0.018, angle: -0.1, arch: 0.4 },
        ],
      },
    ],
  },
  scooter: {
    id: 'scooter',
    displayName: 'Scooter',
    roleTitle: 'Shop Apprentice',
    accentHex: '#38bdf8',
    badgeBg: '#0284c7',
    eyelidSkinHex: '#9d8c81',
    eyeWhiteHex: '#f3efe6',
    irisHex: '#3f4247',
    foreheadSkinHex: '#9f8878',
    browColorHex: '#3a2b20',
    mouthPatchHex: '#9d8676',
    mouthShadowHex: '#735f51',
    mouthStyle: 'cartoon',
    moods: [
      {
        id: 'clueless',
        label: 'Clueless',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-clueless.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.555, y: 0.602, w: 0.34, h: 0.095, tiltRad: -0.05 },
        eyeAnchors: [
          { x: 0.44, y: 0.438, rx: 0.092, ry: 0.048, angle: 0 },
          { x: 0.648, y: 0.436, rx: 0.086, ry: 0.048, angle: 0 },
        ],
        browAnchors: [
          { x: 0.45, y: 0.358, w: 0.165, h: 0.02, angle: -0.14, arch: 0.35 },
          { x: 0.67, y: 0.358, w: 0.145, h: 0.02, angle: 0.16, arch: 0.35 },
        ],
      },
      {
        id: 'hyped',
        label: 'Hyped',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-hyped.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.545, y: 0.625, w: 0.34, h: 0.125, tiltRad: -0.03 },
        eyeAnchors: [
          { x: 0.455, y: 0.422, rx: 0.072, ry: 0.04, angle: 0 },
          { x: 0.655, y: 0.42, rx: 0.068, ry: 0.04, angle: 0 },
        ],
        browAnchors: [
          { x: 0.455, y: 0.345, w: 0.15, h: 0.022, angle: -0.14, arch: 0.4 },
          { x: 0.665, y: 0.345, w: 0.14, h: 0.022, angle: 0.14, arch: 0.4 },
        ],
      },
      {
        id: 'whoa',
        label: 'Whoa!',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-whoa.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.6, y: 0.682, w: 0.21, h: 0.13, tiltRad: 0 },
        eyeAnchors: [
          { x: 0.49, y: 0.445, rx: 0.085, ry: 0.06, angle: 0 },
          { x: 0.68, y: 0.445, rx: 0.085, ry: 0.06, angle: 0 },
        ],
      },
      {
        id: 'busted',
        label: 'Busted',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-busted.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.54, y: 0.688, w: 0.26, h: 0.1, tiltRad: -0.08 },
        eyeAnchors: [
          { x: 0.445, y: 0.445, rx: 0.085, ry: 0.055, angle: 0 },
          { x: 0.64, y: 0.445, rx: 0.085, ry: 0.055, angle: 0 },
        ],
      },
      {
        id: 'duh',
        label: 'Duh',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-duh.png'),
        headScale: 1.0,
        skipMouthAnim: true,
        mouthAnchor: { x: 0.56, y: 0.64, w: 0.18, h: 0.08, tiltRad: 0 },
        eyeAnchors: [
          { x: 0.445, y: 0.445, rx: 0.075, ry: 0.038, angle: 0 },
          { x: 0.625, y: 0.44, rx: 0.075, ry: 0.038, angle: 0 },
        ],
      },
      {
        id: 'pop',
        label: '*POP!*',
        portraitUrl: withSpriteVersion('/sprites/portraits/scooter-pop.png'),
        headScale: 1.0,
        skipMouthAnim: true,
        mouthAnchor: { x: 0.58, y: 0.64, w: 0.18, h: 0.08, tiltRad: 0 },
        eyeAnchors: [
          { x: 0.47, y: 0.445, rx: 0.075, ry: 0.038, angle: 0 },
          { x: 0.655, y: 0.44, rx: 0.075, ry: 0.038, angle: 0 },
        ],
      },
    ],
  },
  dynabro: {
    id: 'dynabro',
    displayName: 'Dyna-Bro',
    roleTitle: 'Canyon Carver',
    accentHex: '#f97316',
    badgeBg: '#ea580c',
    eyelidSkinHex: '#c2967a',
    eyeWhiteHex: '#f3efe6',
    irisHex: '#222222',
    foreheadSkinHex: '#dea985',
    browColorHex: '#181513',
    mouthPatchHex: '#c2967a',
    mouthShadowHex: '#956b50',
    mouthStyle: 'cartoon',
    skipEyeBlink: true,
    moods: [
      {
        id: 'smug',
        label: 'Smug',
        portraitUrl: withSpriteVersion('/sprites/portraits/dynabro.png'),
        headScale: 1.0,
        mouthAnchor: { x: 0.505, y: 0.672, w: 0.3, h: 0.1, tiltRad: -0.1 },
        eyeAnchors: [],
        browAnchors: [
          { x: 0.34, y: 0.432, w: 0.145, h: 0.02, angle: 0.18, arch: 0.2 },
          { x: 0.56, y: 0.398, w: 0.22, h: 0.022, angle: -0.22, arch: 0.25 },
        ],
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
  eyeGazeX?: number;
  eyeGazeY?: number;
  browL?: number;
  browR?: number;
  jawOpen: number;
  headRoll: number;
  headYaw: number;
  headPitch: number;
  mood: string;
}

export interface StudioMotionTrack {
  version: 1;
  rigVersion?: string;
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
