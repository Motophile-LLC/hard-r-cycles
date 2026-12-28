import type * as THREE from 'three';

export type StuntCameraModuleId =
  | 'tremor_drift'
  | 'burnout_pit'
  | 'container_gap'
  | 'wheelie_strip'
  | 'quarter_pipe'
  | 'custom_tripod';

export type FixedStuntCameraModuleId = Exclude<StuntCameraModuleId, 'custom_tripod'>;

export type StuntClipAspect = 'auto' | '9:16' | '16:9';

export type StuntRecordingCamStyle = 'dynamic' | 'tripod';

export type StuntRecordingSourceId = StuntCameraModuleId | 'dynamic_follow';

export interface StuntCameraModuleConfig {
  id: FixedStuntCameraModuleId;
  label: string;
  shortLabel: string;
  badgeText: string;
  description: string;
  zoneCenter: [number, number, number];
  zoneRadius: number;
  tripodPos: [number, number, number];
  camHeight: number;
  anchorLookTarget: [number, number, number];
  riderLookWeight: number;
  mode: 'fixed_pan' | 'dolly_z';
  dollyZRange?: [number, number];
  spawnPos: [number, number, number];
  spawnYaw: number;
}

export const STUNT_CAMERA_MODULES: StuntCameraModuleConfig[] = [
  {
    id: 'tremor_drift',
    label: 'Ranger Drift Cam',
    shortLabel: 'Ranger Drift',
    badgeText: 'TREMOR DRIFT CAM',
    description: 'Low-angle corner pan framing slides around the Cactus Grey Ranger Tremor.',
    zoneCenter: [26, 0, -38],
    zoneRadius: 13.5,
    tripodPos: [15.5, 0, -29.5],
    camHeight: 1.35,
    anchorLookTarget: [26, 1.1, -38],
    riderLookWeight: 0.65,
    mode: 'fixed_pan',
    spawnPos: [19.2, 0.35, -34.0],
    spawnYaw: -0.6,
  },
  {
    id: 'burnout_pit',
    label: 'Burnout Pit Cam',
    shortLabel: 'Burnout Pit',
    badgeText: 'BURNOUT PIT CAM',
    description: 'Low smoky pit-side angle catching donuts and the overhead arch banner.',
    zoneCenter: [24, 0, 2],
    zoneRadius: 7.2,
    tripodPos: [18.6, 0, 7.6],
    camHeight: 1.05,
    anchorLookTarget: [24, 1.3, 2],
    riderLookWeight: 0.72,
    mode: 'fixed_pan',
    spawnPos: [24.0, 0.35, 2.0],
    spawnYaw: 2.65,
  },
  {
    id: 'container_gap',
    label: 'Container Gap Cam',
    shortLabel: 'Container Gap',
    badgeText: 'CONTAINER GAP CAM',
    description: 'Side-profile hero cam framing jumps over the HARD R shipping container.',
    zoneCenter: [-20, 0, -10.7],
    zoneRadius: 11.5,
    tripodPos: [-11.2, 0, -10.5],
    camHeight: 1.35,
    anchorLookTarget: [-20, 2.5, -10.7],
    riderLookWeight: 0.68,
    mode: 'fixed_pan',
    spawnPos: [-20.0, 0.35, 6.5],
    spawnYaw: Math.PI,
  },
  {
    id: 'wheelie_strip',
    label: 'Wheelie Dolly Cam',
    shortLabel: 'Wheelie Dolly',
    badgeText: 'WHEELIE TRACKER CAM',
    description: 'Smooth side-tracking dolly rail built for slow-crawl balance-point clips.',
    zoneCenter: [0, 0, -12],
    zoneRadius: 14.0,
    tripodPos: [6.6, 0, -4.0],
    camHeight: 1.18,
    anchorLookTarget: [0, 1.2, -12],
    riderLookWeight: 1.0,
    mode: 'dolly_z',
    dollyZRange: [-42, 10],
    spawnPos: [0.0, 0.35, 11.5],
    spawnYaw: Math.PI,
  },
  {
    id: 'quarter_pipe',
    label: 'Quarter-Pipe #261 Cam',
    shortLabel: 'Quarter-Pipe',
    badgeText: 'QUARTER-PIPE #261 CAM',
    description: 'Wide low launch angle framing big air beneath the #261 tribute banner.',
    zoneCenter: [0, 0, -70],
    zoneRadius: 11.0,
    tripodPos: [7.8, 0, -64.5],
    camHeight: 1.15,
    anchorLookTarget: [0, 3.2, -74],
    riderLookWeight: 0.72,
    mode: 'fixed_pan',
    spawnPos: [0.0, 0.35, -52.0],
    spawnYaw: Math.PI,
  },
];

export const STUNT_CAMERA_MODULE_MAP: Record<FixedStuntCameraModuleId, StuntCameraModuleConfig> = {
  tremor_drift: STUNT_CAMERA_MODULES[0],
  burnout_pit: STUNT_CAMERA_MODULES[1],
  container_gap: STUNT_CAMERA_MODULES[2],
  wheelie_strip: STUNT_CAMERA_MODULES[3],
  quarter_pipe: STUNT_CAMERA_MODULES[4],
};

export function detectNearbyStuntCamModule(
  x: number,
  z: number,
): FixedStuntCameraModuleId | null {
  let bestId: FixedStuntCameraModuleId | null = null;
  let bestDist = Infinity;

  for (const mod of STUNT_CAMERA_MODULES) {
    if (mod.id === 'wheelie_strip') {
      if (Math.abs(x) <= 7.5 && z >= -46 && z <= 14) {
        const corridorDist = Math.abs(x) * 0.9;
        if (corridorDist < bestDist) {
          bestDist = corridorDist;
          bestId = mod.id;
        }
      }
      continue;
    }

    const d = Math.hypot(x - mod.zoneCenter[0], z - mod.zoneCenter[2]);
    if (d <= mod.zoneRadius && d < bestDist) {
      bestDist = d;
      bestId = mod.id;
    }
  }

  return bestId;
}

function clampVal(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstepVal(x: number, edge0: number, edge1: number): number {
  const t = clampVal((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes the world-space rider seat / lower-torso focus point matching the
 * tiltGroupRef pitch + wheelieLift transform used across StuntBikeController,
 * TyPaceSetterAI, and RemoteRidersLayer.
 */
export function computeRiderSeatFocus(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  airborne: boolean,
  bailed: boolean,
  wheelbase: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (bailed) {
    return out.set(x, y + 0.65, z);
  }
  const clampedPitch = clampVal(pitch, -0.65, 0.85);
  const wheelieLift = airborne
    ? 0
    : clampedPitch >= 0
      ? Math.sin(Math.min(clampedPitch, 0.85)) * (wheelbase * 0.52)
      : Math.sin(Math.min(-clampedPitch, 0.6)) * (wheelbase * 0.48);
  const standBoost = !airborne ? smoothstepVal(clampedPitch, 0.55, 0.78) * 0.12 : 0;
  const localY = 1.15 + standBoost;
  const localZ = -0.24;

  const cosP = Math.cos(clampedPitch);
  const sinP = Math.sin(clampedPitch);
  const rotY = localY * cosP + localZ * sinP + wheelieLift;
  const rotZ = -localY * sinP + localZ * cosP;

  return out.set(x + Math.sin(yaw) * rotZ, y + rotY, z + Math.cos(yaw) * rotZ);
}

/**
 * Keeps the wheelie dolly rail aligned with the rider seat/torso focus with a
 * subtle 1.2 m side-profile lead in the bike's travel direction.
 */
export function computeWheelieDollyZ(
  focusZ: number,
  yaw: number,
  range: [number, number],
): number {
  return clampVal(focusZ + Math.cos(yaw) * 1.2, range[0], range[1]);
}

export function getCamModuleBadgeText(
  id: StuntRecordingSourceId | null,
  style?: StuntRecordingCamStyle,
): string | null {
  if (!id) return null;
  if (id === 'dynamic_follow') return 'DYNAMIC ACTION CAM';
  if (id === 'custom_tripod') {
    return style === 'dynamic' ? 'TRIPOD • DYNAMIC CAM' : 'CUSTOM TRIPOD CAM';
  }
  const base = STUNT_CAMERA_MODULE_MAP[id]?.badgeText ?? null;
  if (!base) return null;
  return style === 'dynamic' ? `${base} • DYNAMIC` : base;
}
