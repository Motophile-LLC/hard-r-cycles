import { useGLTF } from '@react-three/drei';
useGLTF.setDecoderPath('/draco/');
import type { BikeSpriteId, MechanicPose, ToolId } from '@/types/game';
import type { CharacterId } from '@/utils/proceduralSprites';

export type CharacterModelId =
  | 'scooter'
  | 'tech_dale'
  | 'tech_johnny'
  | 'tech_walt'
  | 'ty'
  | 'v'
  | 'dick';

export type CharacterPoseState =
  | MechanicPose
  | 'stance_crossed_arms'
  | 'stance_hands_on_hips'
  | 'stance_wrench_ready'
  | 'ride_idle'
  | 'ride_wheelie'
  | 'ride_wheelie_stand'
  | 'ride_lean_left'
  | 'ride_lean_right'
  | 'ride_air_trick'
  | 'bail_ragdoll';

export type BikeModelId =
  | BikeSpriteId
  | 'bike-red-261'
  | 'bike-blue-261'
  | 'knucklehead-red-patina'
  | 'knucklehead-maroon-patina'
  | 'indian-red-patina'
  | 'harley-green-patina'
  | 'harley-blue-patina'
  | 'harley-blue-sidecar'
  | 'sportster-flattrack'
  | 'sportster-spokes'
  | 'xr1200-tracker-97'
  | 'fxdr-114-black-orange'
  | 'low-rider-st-black'
  | 'road-glide-st-fast-johnnie'
  | 'electra-glide-police-black'
  | 'fxrt-touring-black'
  | 'confederate-p51-combat-fighter';

export type BikeUnlockRequirement = 'free' | 'vip_secret_stash' | 'high_score';

export type CharacterUnlockKind = 'free' | 'career' | 'vip';

export interface CharacterUnlockCriteria {
  minJobs?: number;
  minShifts?: number;
  minBestEfficiency?: number;
}

export interface CharacterModelConfig {
  id: CharacterModelId;
  displayName: string;
  roleTitle: string;
  tagline: string;
  portraitSrc: string;
  unlockKind: CharacterUnlockKind;
  unlockTierLabel: 'Starter' | 'Tier 1' | 'Tier 2' | 'Tier 3' | 'VIP';
  unlockHint: string;
  unlockCriteria?: CharacterUnlockCriteria;
  glbPath: string;
  /** Flip to true once the post-23rd Tripo .glb export lands in public/models/characters/. */
  glbReady: boolean;
  /** Optional seated motorcycle rider rig exported separately from standing shop staff. */
  riderGlbPath?: string;
  riderGlbReady?: boolean;
  scale: number;
  heightMeters: number;
  seatOffset: [number, number, number];
  accentColor: string;
  animationMap: Record<CharacterPoseState, string>;
  fallbackCharacter: CharacterId;
  fallbackPoseMap: Record<CharacterPoseState, string>;
}

export type BikeCategory = 'bagger' | 'dyna' | 'flattrack' | 'vintage' | 'chopper';

export interface BikeModelConfig {
  id: BikeModelId;
  displayName: string;
  tagline: string;
  glbPath: string;
  glbReady: boolean;
  scale: number;
  wheelbase: number;
  wheelRadiusFront: number;
  wheelRadiusRear: number;
  weightClass: 'agile' | 'heavy';
  category: BikeCategory;
  status: 'ready' | 'coming_soon';
  torqueStat: number;
  wheelieStat: number;
  driftStat: number;
  topSpeedStat: number;
  airControlStat: number;
  unlockRequirement: BikeUnlockRequirement;
  accentColor: string;
  fallbackSpriteId: BikeSpriteId;
  /** Rendered studio orthographic transparent PNG icon for selection cards. */
  iconSrc?: string;
}

export const STUNT_LOT_ENV_GLB = '/models/environments/stunt_lot_env.glb';
export const STUNT_LOT_PROPS_GLB = '/models/environments/stunt_lot_props.glb';
export const FLAT_TRACK_ENV_GLB = '/models/environments/flat_track_env.glb?v=2';
export const LAGUNA_SECA_ENV_GLB = '/models/environments/laguna_seca_env.glb';

export type StuntArenaId = 'stunt_lot' | 'flat_track' | 'laguna_seca';

export interface StuntArenaConfig {
  id: StuntArenaId;
  label: string;
  shortLabel: string;
  tagline: string;
  glbPath: string;
  spawnPos: [number, number, number];
  spawnYaw: number;
  startFinishPos: [number, number, number];
  lapRadius: number;
  minLapSeconds: number;
  baseTopSpeedMps: number;
  baseAccelRate: number;
  cameraFar: number;
  fogNear: number;
  fogFar: number;
  smokeColor: string;
  surfaceKind: 'asphalt' | 'dirt' | 'gp_tarmac';
}

export const STUNT_ARENAS: Record<StuntArenaId, StuntArenaConfig> = {
  stunt_lot: {
    id: 'stunt_lot',
    label: 'Back Stunt Lot',
    shortLabel: 'Stunt Lot',
    tagline: '112×112m freestyle lot, burnout pit, drift car & container gap.',
    glbPath: STUNT_LOT_ENV_GLB,
    spawnPos: [0, 0.85, 18],
    spawnYaw: Math.PI,
    startFinishPos: [0, 0, 14],
    lapRadius: 8,
    minLapSeconds: 999,
    baseTopSpeedMps: 26.5,
    baseAccelRate: 30.0,
    cameraFar: 280,
    fogNear: 95,
    fogFar: 250,
    smokeColor: '#e4e4e7',
    surfaceKind: 'asphalt',
  },
  flat_track: {
    id: 'flat_track',
    label: '1/4-Mile Dirt Track',
    shortLabel: 'Dirt Track',
    tagline: '402m progressive 4°–14° banked clay dirt oval built for broadslides.',
    glbPath: FLAT_TRACK_ENV_GLB,
    spawnPos: [51.0, 1.45, 8.0],
    spawnYaw: Math.PI,
    startFinishPos: [52.0, 0.56, 0.0],
    lapRadius: 12,
    minLapSeconds: 10.0,
    baseTopSpeedMps: 34.0,
    baseAccelRate: 35.0,
    cameraFar: 520,
    fogNear: 160,
    fogFar: 460,
    smokeColor: '#c29568',
    surfaceKind: 'dirt',
  },
  laguna_seca: {
    id: 'laguna_seca',
    label: 'Nashville GP (2.2 mi)',
    shortLabel: 'Nashville GP',
    tagline: 'Full-scale 2.2 mi hilly GP circuit + Corkscrew set in cartoon Nashville.',
    glbPath: LAGUNA_SECA_ENV_GLB,
    spawnPos: [4.62, 23.29, -10.4],
    spawnYaw: -0.4148,
    startFinishPos: [0.0, 23.1, 0.0],
    lapRadius: 14,
    minLapSeconds: 45.0,
    baseTopSpeedMps: 58.0,
    baseAccelRate: 46.0,
    cameraFar: 2400,
    fogNear: 520,
    fogFar: 2100,
    smokeColor: '#e4e4e7',
    surfaceKind: 'gp_tarmac',
  },
};

const DEFAULT_ANIMATION_MAP: Record<CharacterPoseState, string> = {
  idle: 'idle',
  wrenching: 'wrenching',
  panicked: 'panicked',
  electrocuted: 'electrocuted',
  facepalm: 'facepalm',
  celebrate: 'celebrate',
  stance_crossed_arms: 'stance_crossed_arms',
  stance_hands_on_hips: 'stance_hands_on_hips',
  stance_wrench_ready: 'stance_wrench_ready',
  ride_idle: 'ride_idle',
  ride_wheelie: 'ride_wheelie',
  ride_wheelie_stand: 'ride_wheelie_stand',
  ride_lean_left: 'ride_lean_left',
  ride_lean_right: 'ride_lean_right',
  ride_air_trick: 'ride_air_trick',
  bail_ragdoll: 'bail_ragdoll',
};

const BAY_TECH_FALLBACK_POSE_MAP: Record<CharacterPoseState, string> = {
  idle: 'at-lift',
  wrenching: 'wrenching',
  panicked: 'wrenching',
  electrocuted: 'wrenching',
  facepalm: 'wrenching',
  celebrate: 'at-lift',
  stance_crossed_arms: 'at-lift',
  stance_hands_on_hips: 'at-lift',
  stance_wrench_ready: 'wrenching',
  ride_idle: 'at-lift',
  ride_wheelie: 'at-lift',
  ride_wheelie_stand: 'at-lift',
  ride_lean_left: 'wrenching',
  ride_lean_right: 'wrenching',
  ride_air_trick: 'wrenching',
  bail_ragdoll: 'wrenching',
};

export const CHARACTER_MODELS: Record<CharacterModelId, CharacterModelConfig> = {
  scooter: {
    id: 'scooter',
    displayName: 'Scooter',
    roleTitle: 'Parts Apprentice',
    tagline: 'Shop rookie on the clock — free starter tech & rider.',
    portraitSrc: '/sprites/portraits/scooter-hyped.png',
    unlockKind: 'free',
    unlockTierLabel: 'Starter',
    unlockHint: 'Unlocked from day one',
    glbPath: '/models/characters/scooter.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/scooter.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.78,
    seatOffset: [0, 0, 0],
    accentColor: '#38bdf8',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'scooter',
    fallbackPoseMap: {
      idle: 'parts-pitch',
      wrenching: 'sweeping',
      panicked: 'dropped-it',
      electrocuted: 'dropped-it',
      facepalm: 'dropped-it',
      celebrate: 'parts-pitch',
      stance_crossed_arms: 'parts-pitch',
      stance_hands_on_hips: 'parts-pitch',
      stance_wrench_ready: 'sweeping',
      ride_idle: 'parts-pitch',
      ride_wheelie: 'parts-pitch',
      ride_wheelie_stand: 'parts-pitch',
      ride_lean_left: 'sweeping',
      ride_lean_right: 'sweeping',
      ride_air_trick: 'dropped-it',
      bail_ragdoll: 'dropped-it',
    },
  },
  tech_dale: {
    id: 'tech_dale',
    displayName: 'Big Dale',
    roleTitle: 'Bay 1 Lead Tech',
    tagline: 'Steady hands, zero comeback panic. Drop-in 3D rig ready.',
    portraitSrc: '/sprites/portraits/tech-dale.png',
    unlockKind: 'career',
    unlockTierLabel: 'Tier 1',
    unlockHint: 'Finish 1 shift or 4 repair jobs',
    unlockCriteria: { minJobs: 4, minShifts: 1 },
    glbPath: '/models/characters/tech_dale.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/tech_dale.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.84,
    seatOffset: [0, 0, 0],
    accentColor: '#22c55e',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'bay-tech-a',
    fallbackPoseMap: { ...BAY_TECH_FALLBACK_POSE_MAP },
  },
  tech_johnny: {
    id: 'tech_johnny',
    displayName: '10mm Johnny',
    roleTitle: 'Electrical & Diag Tech',
    tagline: 'Multimeter wizard still hunting that lost socket.',
    portraitSrc: '/sprites/portraits/tech-johnny.png',
    unlockKind: 'career',
    unlockTierLabel: 'Tier 2',
    unlockHint: 'Finish 3 shifts or 10 repair jobs',
    unlockCriteria: { minJobs: 10, minShifts: 3 },
    glbPath: '/models/characters/tech_johnny.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/tech_johnny.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.8,
    seatOffset: [0, 0, 0],
    accentColor: '#a855f7',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'bay-tech-b',
    fallbackPoseMap: { ...BAY_TECH_FALLBACK_POSE_MAP },
  },
  tech_walt: {
    id: 'tech_walt',
    displayName: "Wrenchin' Walt",
    roleTitle: 'Master Engine Builder',
    tagline: 'Builds high-compression sleds before lunch.',
    portraitSrc: '/sprites/portraits/tech-walt.png',
    unlockKind: 'career',
    unlockTierLabel: 'Tier 3',
    unlockHint: 'Hit 120%+ shift efficiency or 20 jobs',
    unlockCriteria: { minJobs: 20, minBestEfficiency: 120 },
    glbPath: '/models/characters/tech_walt.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/tech_walt.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.86,
    seatOffset: [0, 0, 0],
    accentColor: '#f97316',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'bay-tech-c',
    fallbackPoseMap: { ...BAY_TECH_FALLBACK_POSE_MAP },
  },
  ty: {
    id: 'ty',
    displayName: 'Ty (@sender261)',
    roleTitle: 'Stunt Lot Tribute Rider',
    tagline: 'Sender 261 — wheelies, burnouts & 12-o’clock balance point.',
    portraitSrc: '/sprites/portraits/ty-front.png',
    unlockKind: 'free',
    unlockTierLabel: 'Starter',
    unlockHint: 'Unlocked from day one',
    glbPath: '/models/characters/ty.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/ty.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.8,
    seatOffset: [0, 0, 0],
    accentColor: '#14b8a6',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'scooter',
    fallbackPoseMap: { ...BAY_TECH_FALLBACK_POSE_MAP },
  },
  v: {
    id: 'v',
    displayName: 'V',
    roleTitle: 'Apparel & Merch Queen',
    tagline: 'VIP Supporter unlock — style & throttle in one package.',
    portraitSrc: '/sprites/portraits/v-smirk.png',
    unlockKind: 'vip',
    unlockTierLabel: 'VIP',
    unlockHint: 'VIP Supporter (3 Hard R orders or $150 spend)',
    glbPath: '/models/characters/v.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/v.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.74,
    seatOffset: [0, 0, 0],
    accentColor: '#f43f5e',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'v',
    fallbackPoseMap: {
      idle: 'front',
      wrenching: 'action',
      panicked: 'three-quarter',
      electrocuted: 'action',
      facepalm: 'profile',
      celebrate: 'action',
      stance_crossed_arms: 'front',
      stance_hands_on_hips: 'three-quarter',
      stance_wrench_ready: 'action',
      ride_idle: 'profile',
      ride_wheelie: 'action',
      ride_wheelie_stand: 'action',
      ride_lean_left: 'three-quarter',
      ride_lean_right: 'three-quarter',
      ride_air_trick: 'action',
      bail_ragdoll: 'back-three-quarter',
    },
  },
  dick: {
    id: 'dick',
    displayName: 'Dick',
    roleTitle: 'Master Tech & Owner',
    tagline: 'VIP Supporter unlock — the boss himself hits the lift & lot.',
    portraitSrc: '/sprites/portraits/dick-front.png',
    unlockKind: 'vip',
    unlockTierLabel: 'VIP',
    unlockHint: 'VIP Supporter (3 Hard R orders or $150 spend)',
    glbPath: '/models/characters/dick.glb',
    glbReady: true,
    riderGlbPath: '/models/characters/dick.glb',
    riderGlbReady: true,
    scale: 1,
    heightMeters: 1.88,
    seatOffset: [0, 0, 0],
    accentColor: '#f59e0b',
    animationMap: { ...DEFAULT_ANIMATION_MAP },
    fallbackCharacter: 'mechanic',
    fallbackPoseMap: {
      idle: 'idle',
      wrenching: 'wrenching',
      panicked: 'panicked',
      electrocuted: 'electrocuted',
      facepalm: 'facepalm',
      celebrate: 'celebrate',
      stance_crossed_arms: 'idle',
      stance_hands_on_hips: 'idle',
      stance_wrench_ready: 'wrenching',
      ride_idle: 'idle',
      ride_wheelie: 'celebrate',
      ride_wheelie_stand: 'celebrate',
      ride_lean_left: 'wrenching',
      ride_lean_right: 'wrenching',
      ride_air_trick: 'celebrate',
      bail_ragdoll: 'panicked',
    },
  },
};

export const CHARACTER_MODEL_LIST: CharacterModelConfig[] = [
  CHARACTER_MODELS.scooter,
  CHARACTER_MODELS.ty,
  CHARACTER_MODELS.tech_dale,
  CHARACTER_MODELS.tech_johnny,
  CHARACTER_MODELS.tech_walt,
  CHARACTER_MODELS.v,
  CHARACTER_MODELS.dick,
];

export type ShopBuddyId = 'dynabro' | CharacterModelId;

export interface ShopBuddyMeta {
  id: ShopBuddyId;
  displayName: string;
  portraitSrc: string;
  is3D: boolean;
}

export function getServiceWriterCharacterId(playerCharacterId: CharacterModelId): CharacterModelId {
  return playerCharacterId === 'v' ? 'dick' : 'v';
}

export function getShopBuddyMeta(id: ShopBuddyId): ShopBuddyMeta {
  if (id === 'dynabro') {
    return {
      id: 'dynabro',
      displayName: 'Dyna Bro',
      portraitSrc: '/sprites/portraits/dynabro.png',
      is3D: false,
    };
  }
  const cfg = CHARACTER_MODELS[id];
  return {
    id,
    displayName: cfg.displayName,
    portraitSrc: cfg.portraitSrc,
    is3D: true,
  };
}

const SHOP_BUDDY_POOL: ShopBuddyId[] = [
  'dynabro',
  'tech_dale',
  'tech_johnny',
  'tech_walt',
  'ty',
  'dick',
  'scooter',
];

export function pickNextShopBuddyId(
  playerCharacterId: CharacterModelId,
  previousId?: ShopBuddyId,
): ShopBuddyId {
  const writerId = getServiceWriterCharacterId(playerCharacterId);
  const eligible = SHOP_BUDDY_POOL.filter(
    (id) => id !== playerCharacterId && id !== writerId,
  );
  const nonRepeat = eligible.filter((id) => id !== previousId);
  const pool = nonRepeat.length > 0 ? nonRepeat : eligible;
  return pool[Math.floor(Math.random() * pool.length)] ?? 'dynabro';
}

export const BIKE_MODELS: Record<BikeModelId, BikeModelConfig> = {
  'track-bagger': {
    id: 'track-bagger',
    displayName: 'Track Bagger',
    tagline: 'Race-cut touring sled built to clear container gaps on sheer torque.',
    glbPath: '/models/bikes/track_bagger.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.58,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'bagger',
    status: 'ready',
    torqueStat: 92,
    wheelieStat: 78,
    driftStat: 82,
    topSpeedStat: 95,
    airControlStat: 74,
    unlockRequirement: 'free',
    accentColor: '#dc2626',
    fallbackSpriteId: 'track-bagger',
    iconSrc: '/sprites/bikes/icons/track-bagger.png',
  },
  'bigwheel-bagger': {
    id: 'bigwheel-bagger',
    displayName: 'Big-Wheel Bagger',
    tagline: 'Custom 26-inch front hoop — turns heads on the strip, heavy in the air.',
    glbPath: '/models/bikes/bigwheel_bagger.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.64,
    wheelRadiusFront: 0.363,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'bagger',
    status: 'ready',
    torqueStat: 84,
    wheelieStat: 70,
    driftStat: 76,
    topSpeedStat: 84,
    airControlStat: 68,
    unlockRequirement: 'free',
    accentColor: '#7c3aed',
    fallbackSpriteId: 'bigwheel-bagger',
    iconSrc: '/sprites/bikes/icons/bigwheel-bagger.png',
  },
  'club-dyna': {
    id: 'club-dyna',
    displayName: 'T-Bar Club Dyna',
    tagline: 'Lightweight quarter-fairing wheelie weapon with razor air control.',
    glbPath: '/models/bikes/club_dyna.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.58,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'dyna',
    status: 'ready',
    torqueStat: 86,
    wheelieStat: 95,
    driftStat: 92,
    topSpeedStat: 89,
    airControlStat: 94,
    unlockRequirement: 'free',
    accentColor: '#0ea5e9',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/club-dyna.png',
  },
  'bike-red-261': {
    id: 'bike-red-261',
    displayName: 'Burgundy #261 Bagger',
    tagline: 'Ty’s signature burgundy #261 stunt bagger — built for long wheelies.',
    glbPath: '/models/bikes/bike_red_261.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.58,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'bagger',
    status: 'ready',
    torqueStat: 94,
    wheelieStat: 92,
    driftStat: 86,
    topSpeedStat: 93,
    airControlStat: 84,
    unlockRequirement: 'free',
    accentColor: '#991b1b',
    fallbackSpriteId: 'track-bagger',
    iconSrc: '/sprites/bikes/icons/bike-red-261.png',
  },
  'bike-blue-261': {
    id: 'bike-blue-261',
    displayName: 'Teal-Blue #261 Pace-Setter',
    tagline: 'Permanent #1 pace-setter #261 bagger — sharp teal fairing & whitewall rear.',
    glbPath: '/models/bikes/bike_blue_261.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.58,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'bagger',
    status: 'ready',
    torqueStat: 95,
    wheelieStat: 94,
    driftStat: 88,
    topSpeedStat: 96,
    airControlStat: 86,
    unlockRequirement: 'free',
    accentColor: '#0f766e',
    fallbackSpriteId: 'track-bagger',
    iconSrc: '/sprites/bikes/icons/bike-blue-261.png',
  },
  'knucklehead-red-patina': {
    id: 'knucklehead-red-patina',
    displayName: 'Red Patina Knucklehead',
    tagline: '1940s springer Knucklehead with weathered red patina & solo saddle.',
    glbPath: '/models/bikes/knucklehead_red_patina.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.52,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'vintage',
    status: 'ready',
    torqueStat: 78,
    wheelieStat: 74,
    driftStat: 80,
    topSpeedStat: 76,
    airControlStat: 78,
    unlockRequirement: 'free',
    accentColor: '#b91c1c',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/knucklehead-red-patina.png',
  },
  'knucklehead-maroon-patina': {
    id: 'knucklehead-maroon-patina',
    displayName: 'Maroon Patina Knucklehead',
    tagline: 'Deep maroon shop-built Knucklehead — classic ironhead thump.',
    glbPath: '/models/bikes/knucklehead_maroon_patina.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.52,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'vintage',
    status: 'ready',
    torqueStat: 79,
    wheelieStat: 75,
    driftStat: 81,
    topSpeedStat: 77,
    airControlStat: 79,
    unlockRequirement: 'free',
    accentColor: '#881337',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/knucklehead-maroon-patina.png',
  },
  'indian-red-patina': {
    id: 'indian-red-patina',
    displayName: 'Red Patina Indian Chief',
    tagline: 'Skirted-fender vintage Indian with cream primary & saddlebags.',
    glbPath: '/models/bikes/indian_red_patina.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.56,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'vintage',
    status: 'ready',
    torqueStat: 81,
    wheelieStat: 68,
    driftStat: 76,
    topSpeedStat: 78,
    airControlStat: 72,
    unlockRequirement: 'free',
    accentColor: '#dc2626',
    fallbackSpriteId: 'bigwheel-bagger',
    iconSrc: '/sprites/bikes/icons/indian-red-patina.png',
  },
  'harley-green-patina': {
    id: 'harley-green-patina',
    displayName: 'Olive Patina Panhead',
    tagline: 'Army-olive vintage touring rig with worn leather saddlebags.',
    glbPath: '/models/bikes/harley_green_patina.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.55,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'vintage',
    status: 'ready',
    torqueStat: 80,
    wheelieStat: 70,
    driftStat: 77,
    topSpeedStat: 77,
    airControlStat: 74,
    unlockRequirement: 'free',
    accentColor: '#4d7c0f',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/harley-green-patina.png',
  },
  'harley-blue-patina': {
    id: 'harley-blue-patina',
    displayName: 'Sky-Blue Patina Cruiser',
    tagline: 'Sun-faded powder-blue vintage twin with chrome fishtails.',
    glbPath: '/models/bikes/harley_blue_patina.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.55,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'vintage',
    status: 'ready',
    torqueStat: 80,
    wheelieStat: 71,
    driftStat: 78,
    topSpeedStat: 78,
    airControlStat: 74,
    unlockRequirement: 'free',
    accentColor: '#0284c7',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/harley-blue-patina.png',
  },
  'harley-blue-sidecar': {
    id: 'harley-blue-sidecar',
    displayName: 'Blue Sidecar Rig',
    tagline: 'Two-tone vintage cruiser + hack — planted on dirt, wild in the air.',
    glbPath: '/models/bikes/harley_blue_sidecar.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.56,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'vintage',
    status: 'ready',
    torqueStat: 85,
    wheelieStat: 55,
    driftStat: 84,
    topSpeedStat: 79,
    airControlStat: 62,
    unlockRequirement: 'free',
    accentColor: '#38bdf8',
    fallbackSpriteId: 'bigwheel-bagger',
    iconSrc: '/sprites/bikes/icons/harley-blue-sidecar.png',
  },
  'sportster-flattrack': {
    id: 'sportster-flattrack',
    displayName: '#13 Sportster Flat-Tracker',
    tagline: 'Stripped #13 clay-oval tracker built to pitch sideways into Turn 1.',
    glbPath: '/models/bikes/sportster_flattrack.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.48,
    wheelRadiusFront: 0.28,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'flattrack',
    status: 'ready',
    torqueStat: 84,
    wheelieStat: 90,
    driftStat: 97,
    topSpeedStat: 88,
    airControlStat: 93,
    unlockRequirement: 'free',
    accentColor: '#e11d48',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/sportster-flattrack.png',
  },
  'sportster-spokes': {
    id: 'sportster-spokes',
    displayName: 'Spoked Street Sportster',
    tagline: 'High-bar lane-splitter on laced spokes — flickable stunt-lot scalpel.',
    glbPath: '/models/bikes/sportster_spokes.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.5,
    wheelRadiusFront: 0.28,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'dyna',
    status: 'ready',
    torqueStat: 82,
    wheelieStat: 93,
    driftStat: 90,
    topSpeedStat: 86,
    airControlStat: 95,
    unlockRequirement: 'free',
    accentColor: '#52525b',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/sportster-spokes.png',
  },
  'xr1200-tracker-97': {
    id: 'xr1200-tracker-97',
    displayName: 'XR1200 #97 Street Tracker',
    tagline: 'Inverted forks, dual-pipe punch, and #97 race tail for GP apexes.',
    glbPath: '/models/bikes/xr1200_tracker_97.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.51,
    wheelRadiusFront: 0.28,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'flattrack',
    status: 'ready',
    torqueStat: 88,
    wheelieStat: 91,
    driftStat: 95,
    topSpeedStat: 92,
    airControlStat: 94,
    unlockRequirement: 'free',
    accentColor: '#f97316',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/xr1200-tracker-97.png',
  },
  'fxdr-114-black-orange': {
    id: 'fxdr-114-black-orange',
    displayName: 'FXDR 114 Black & Orange',
    tagline: 'Drag-bar Milwaukee-Eight 114 power cruiser with fat rear rubber.',
    glbPath: '/models/bikes/fxdr_114_black_orange.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.62,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'dyna',
    status: 'ready',
    torqueStat: 96,
    wheelieStat: 84,
    driftStat: 85,
    topSpeedStat: 94,
    airControlStat: 80,
    unlockRequirement: 'free',
    accentColor: '#ea580c',
    fallbackSpriteId: 'track-bagger',
    iconSrc: '/sprites/bikes/icons/fxdr-114-black-orange.png',
  },
  'low-rider-st-black': {
    id: 'low-rider-st-black',
    displayName: 'Low Rider ST (Black)',
    tagline: 'FXRT-inspired frame-mounted fairing & high-output 117 club weapon.',
    glbPath: '/models/bikes/low_rider_st_black.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.58,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'dyna',
    status: 'ready',
    torqueStat: 93,
    wheelieStat: 94,
    driftStat: 91,
    topSpeedStat: 93,
    airControlStat: 92,
    unlockRequirement: 'free',
    accentColor: '#27272a',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/low-rider-st-black.png',
  },
  'road-glide-st-fast-johnnie': {
    id: 'road-glide-st-fast-johnnie',
    displayName: 'Road Glide ST (Fast Johnnie)',
    tagline: 'Celestial-blue & white racing stripes — factory King of the Baggers.',
    glbPath: '/models/bikes/road_glide_st_fast_johnnie.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.6,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'bagger',
    status: 'ready',
    torqueStat: 96,
    wheelieStat: 86,
    driftStat: 85,
    topSpeedStat: 97,
    airControlStat: 82,
    unlockRequirement: 'free',
    accentColor: '#2563eb',
    fallbackSpriteId: 'track-bagger',
    iconSrc: '/sprites/bikes/icons/road-glide-st-fast-johnnie.png',
  },
  'electra-glide-police-black': {
    id: 'electra-glide-police-black',
    displayName: 'Electra Glide Police Special',
    tagline: 'Full tour-pack pursuit dresser — heavy armor, unstoppable momentum.',
    glbPath: '/models/bikes/electra_glide_police_black.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.61,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'bagger',
    status: 'ready',
    torqueStat: 90,
    wheelieStat: 72,
    driftStat: 78,
    topSpeedStat: 90,
    airControlStat: 70,
    unlockRequirement: 'free',
    accentColor: '#334155',
    fallbackSpriteId: 'bigwheel-bagger',
    iconSrc: '/sprites/bikes/icons/electra-glide-police-black.png',
  },
  'fxrt-touring-black': {
    id: 'fxrt-touring-black',
    displayName: 'FXRT Sport Glide (Black & Gold)',
    tagline: 'Classic 80s FXRT fairing + gold pinstripes — the original club-style icon.',
    glbPath: '/models/bikes/fxrt_touring_black.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.58,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'heavy',
    category: 'dyna',
    status: 'ready',
    torqueStat: 91,
    wheelieStat: 88,
    driftStat: 88,
    topSpeedStat: 92,
    airControlStat: 86,
    unlockRequirement: 'free',
    accentColor: '#ca8a04',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/fxrt-touring-black.png',
  },
  'confederate-p51-combat-fighter': {
    id: 'confederate-p51-combat-fighter',
    displayName: 'Confederate P51 Black Flag',
    tagline: '1 of 30 solid 6061 billet monsters — 132 ci V-twin & 160 lb-ft torque.',
    glbPath: '/models/bikes/confederate_p51_combat_fighter.glb',
    glbReady: true,
    scale: 1,
    wheelbase: 1.6,
    wheelRadiusFront: 0.285,
    wheelRadiusRear: 0.275,
    weightClass: 'agile',
    category: 'dyna',
    status: 'ready',
    torqueStat: 99,
    wheelieStat: 93,
    driftStat: 91,
    topSpeedStat: 98,
    airControlStat: 90,
    unlockRequirement: 'free',
    accentColor: '#c92832',
    fallbackSpriteId: 'club-dyna',
    iconSrc: '/sprites/bikes/icons/confederate-p51-combat-fighter.png',
  },
};

export const BIKE_MODEL_LIST: BikeModelConfig[] = Object.values(BIKE_MODELS);

export function resolveCharacterModelId(raw: string | null | undefined): CharacterModelId {
  if (
    raw === 'scooter' ||
    raw === 'tech_dale' ||
    raw === 'tech_johnny' ||
    raw === 'tech_walt' ||
    raw === 'ty' ||
    raw === 'v' ||
    raw === 'dick'
  ) {
    return raw;
  }
  return 'scooter';
}

const ALL_BIKE_IDS: readonly BikeModelId[] = [
  'track-bagger',
  'bigwheel-bagger',
  'club-dyna',
  'bike-red-261',
  'bike-blue-261',
  'knucklehead-red-patina',
  'knucklehead-maroon-patina',
  'indian-red-patina',
  'harley-green-patina',
  'harley-blue-patina',
  'harley-blue-sidecar',
  'sportster-flattrack',
  'sportster-spokes',
  'xr1200-tracker-97',
  'fxdr-114-black-orange',
  'low-rider-st-black',
  'road-glide-st-fast-johnnie',
  'electra-glide-police-black',
  'fxrt-touring-black',
  'confederate-p51-combat-fighter',
];

export function resolveBikeModelId(raw: string | null | undefined): BikeModelId {
  if (!raw) return 'bike-red-261';
  const normalized = raw.replace(/_/g, '-') as BikeModelId;
  if (ALL_BIKE_IDS.includes(normalized)) {
    return normalized;
  }
  return 'bike-red-261';
}

export function preloadCharacterModel(id: CharacterModelId): void {
  const cfg = CHARACTER_MODELS[id];
  if (cfg?.glbReady) {
    useGLTF.preload(cfg.glbPath);
  }
  if (cfg?.riderGlbReady && cfg.riderGlbPath) {
    useGLTF.preload(cfg.riderGlbPath);
  }
}

export function preloadBikeModel(id: BikeModelId): void {
  const cfg = BIKE_MODELS[id];
  if (cfg?.glbReady) {
    useGLTF.preload(cfg.glbPath);
  }
}

export interface ToolModelConfig {
  id: ToolId;
  displayName: string;
  glbPath: string;
  /** Flip to true once the custom Blender .glb export lands in public/models/tools/. */
  glbReady: boolean;
  scale: number;
  chestOffset: [number, number, number];
  chestRotation: [number, number, number];
  workOffset: [number, number, number];
  workRotation: [number, number, number];
  /** Fallback local tip offset for flames/spray/sparks if the .glb lacks a `tip_anchor` Empty. */
  tipOffset: [number, number, number];
}

export const SOCKET_10MM_GLB = '/models/tools/10mm_socket.glb';
export const SOCKET_10MM_READY = false;

export const TOOL_MODELS: Record<ToolId, ToolModelConfig> = {
  torque_wrench: {
    id: 'torque_wrench',
    displayName: 'Click Torque Wrench',
    glbPath: '/models/tools/torque_wrench.glb',
    glbReady: false,
    scale: 1,
    chestOffset: [-0.39, 0.04, 0.13],
    chestRotation: [-Math.PI / 2, 0.14, 0],
    workOffset: [0.06, 0.02, 0.3],
    workRotation: [0, 0, Math.PI / 2],
    tipOffset: [0, 0.34, 0],
  },
  impact_gun: {
    id: 'impact_gun',
    displayName: '1/2" Air Impact Gun',
    glbPath: '/models/tools/impact_gun.glb',
    glbReady: false,
    scale: 1,
    chestOffset: [-0.13, 0.12, -0.09],
    chestRotation: [0, -0.35, 0],
    workOffset: [-0.04, -0.04, 0.34],
    workRotation: [0, Math.PI, 0],
    tipOffset: [0, 0.13, 0.24],
  },
  propane_torch: {
    id: 'propane_torch',
    displayName: 'Propane Torch',
    glbPath: '/models/tools/propane_torch.glb',
    glbReady: false,
    scale: 1,
    chestOffset: [0.13, 0.15, -0.08],
    chestRotation: [0, 0.32, 0],
    workOffset: [0.22, -0.14, 0.34],
    workRotation: [0.35, -0.52, 0.42],
    tipOffset: [0, 0.36, 0.11],
  },
  ez_out: {
    id: 'ez_out',
    displayName: 'EZ-Out Extractor',
    glbPath: '/models/tools/ez_out.glb',
    glbReady: false,
    scale: 1,
    chestOffset: [0.02, 0.05, 0.14],
    chestRotation: [Math.PI / 2, -0.18, 0.22],
    workOffset: [0.02, 0.02, 0.31],
    workRotation: [Math.PI / 2, 0, 0],
    tipOffset: [0, -0.22, 0],
  },
  multimeter: {
    id: 'multimeter',
    displayName: 'Shop Multimeter',
    glbPath: '/models/tools/multimeter.glb',
    glbReady: false,
    scale: 1,
    chestOffset: [0.37, 0.06, 0.11],
    chestRotation: [-1.18, -0.18, 0],
    workOffset: [0.28, -0.02, 0.32],
    workRotation: [-0.25, -0.35, 0.08],
    tipOffset: [-0.05, 0.18, 0.05],
  },
  brake_cleaner: {
    id: 'brake_cleaner',
    displayName: 'Brake Kleen Can',
    glbPath: '/models/tools/brake_cleaner.glb',
    glbReady: false,
    scale: 1,
    chestOffset: [-0.36, 0.14, -0.09],
    chestRotation: [0, 0.25, 0],
    workOffset: [0.24, -0.06, 0.3],
    workRotation: [0.18, -0.55, 0.28],
    tipOffset: [0, 0.21, 0.17],
  },
};

export function preloadToolModel(id: ToolId): void {
  const cfg = TOOL_MODELS[id];
  if (cfg?.glbReady) {
    useGLTF.preload(cfg.glbPath);
  }
}

export function preloadAllToolModels(): void {
  for (const cfg of Object.values(TOOL_MODELS)) {
    if (cfg.glbReady) {
      useGLTF.preload(cfg.glbPath);
    }
  }
  if (SOCKET_10MM_READY) {
    useGLTF.preload(SOCKET_10MM_GLB);
  }
}

export function preloadStuntLotProps(): void {
  useGLTF.preload(STUNT_LOT_ENV_GLB);
  useGLTF.preload(STUNT_LOT_PROPS_GLB);
  useGLTF.preload(FLAT_TRACK_ENV_GLB);
  useGLTF.preload(LAGUNA_SECA_ENV_GLB);
}
