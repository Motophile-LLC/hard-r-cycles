import type * as THREE from 'three';
import type { StuntArenaId } from '@/data/modelRegistry';
import { sampleTrackGuide, type TrackGuideSample } from './trackCenterlines';

export type ArenaTerrainRayProbe = (x: number, z: number, refY: number) => number | null;

let activeTerrainProbe: ArenaTerrainRayProbe | null = null;

export function registerArenaTerrainProbe(probe: ArenaTerrainRayProbe | null): void {
  activeTerrainProbe = probe;
}

export function sampleTrackSurfaceY(
  arenaId: 'flat_track' | 'laguna_seca',
  x: number,
  z: number,
  refY: number,
  hintIdx?: number,
): { surfaceY: number; guide: TrackGuideSample } {
  const guide = sampleTrackGuide(arenaId, x, z, 12, hintIdx);
  const analyticY =
    arenaId === 'laguna_seca' && Math.abs(guide.latOffset) > 15.5
      ? guide.centerY + (guide.surfaceY - guide.centerY) * (15.5 / Math.abs(guide.latOffset))
      : guide.surfaceY;
  const physicsY = activeTerrainProbe?.(x, z, Math.max(refY, analyticY)) ?? null;
  const surfaceY =
    physicsY !== null && Number.isFinite(physicsY) ? Math.max(analyticY, physicsY) : analyticY;
  return { surfaceY, guide };
}

export interface TrackCameraSafetyOptions {
  minClearance?: number;
  clampCorridor?: boolean;
  checkSightline?: boolean;
  hintIdx?: number;
  maxSightlineLift?: number;
}

/**
 * Keeps a track camera inside the safe viewing corridor, above both analytic
 * track banking and Rapier terrain colliders, and clears convex hill crests
 * between the camera and rider focus point. Zero allocations per call.
 */
export function clampTrackCameraPosition(
  arenaId: StuntArenaId,
  camPos: THREE.Vector3,
  focusPos: THREE.Vector3,
  options?: TrackCameraSafetyOptions,
): number {
  if (arenaId === 'stunt_lot') return 0;

  const minClearance = options?.minClearance ?? 1.5;
  const clampCorridor = options?.clampCorridor ?? true;
  const checkSightline = options?.checkSightline ?? true;
  const hintIdx = options?.hintIdx;
  const maxSightlineLift = options?.maxSightlineLift ?? 7.5;

  if (clampCorridor) {
    const guide = sampleTrackGuide(arenaId, camPos.x, camPos.z, 12, hintIdx);
    if (arenaId === 'flat_track') {
      const maxCamLat = guide.maxLat + 0.25;
      if (guide.latOffset > maxCamLat) {
        camPos.x = guide.centerX + guide.rightX * maxCamLat;
        camPos.z = guide.centerZ + guide.rightZ * maxCamLat;
      }
    } else if (guide.latOffset < -10.2 || guide.latOffset > 10.2) {
      const clampedLat = guide.latOffset < -10.2 ? -10.2 : 10.2;
      camPos.x = guide.centerX + guide.rightX * clampedLat;
      camPos.z = guide.centerZ + guide.rightZ * clampedLat;
    }
  }

  const camSurfaceY = sampleTrackSurfaceY(
    arenaId,
    camPos.x,
    camPos.z,
    Math.max(camPos.y, focusPos.y),
    hintIdx,
  ).surfaceY;

  if (camPos.y < camSurfaceY + minClearance) {
    camPos.y = camSurfaceY + minClearance;
  }

  if (checkSightline) {
    const distXZ = Math.hypot(camPos.x - focusPos.x, camPos.z - focusPos.z);
    if (distXZ > 1.5 && distXZ < 26) {
      const maxCapY = Math.max(camSurfaceY, focusPos.y) + maxSightlineLift;
      const tSamples = [0.35, 0.65] as const;
      for (let i = 0; i < tSamples.length; i++) {
        const t = tSamples[i];
        const mx = camPos.x + (focusPos.x - camPos.x) * t;
        const mz = camPos.z + (focusPos.z - camPos.z) * t;
        const midSurfaceY = sampleTrackSurfaceY(
          arenaId,
          mx,
          mz,
          Math.max(camPos.y, focusPos.y),
          hintIdx,
        ).surfaceY;
        const reqY = (midSurfaceY + 0.65 - t * focusPos.y) / (1 - t);
        const cappedReqY = reqY > maxCapY ? maxCapY : reqY;
        if (camPos.y < cappedReqY) {
          camPos.y = cappedReqY;
        }
      }
    }
  }

  return camSurfaceY;
}

/**
 * Resolves a safe ground-level placement for the portable tripod camera.
 * Keeps Stunt Lot behavior identical while clamping track drops inside the
 * safe track corridor and snapping height to the true banked/hill surface.
 */
export function resolvePortableTripodPos(
  arenaId: StuntArenaId,
  riderX: number,
  riderY: number,
  riderZ: number,
  riderYaw: number,
): [number, number, number] {
  const fx = Math.sin(riderYaw);
  const fz = Math.cos(riderYaw);
  const rx = fz;
  const rz = -fx;
  let dropX = riderX + fx * 3.0 + rx * 2.9;
  let dropZ = riderZ + fz * 3.0 + rz * 2.9;

  if (arenaId === 'stunt_lot') {
    return [dropX, riderY, dropZ];
  }

  const guide = sampleTrackGuide(arenaId, dropX, dropZ, 12);
  if (arenaId === 'flat_track') {
    const maxDropLat = guide.maxLat + 0.15;
    if (guide.latOffset > maxDropLat) {
      dropX = guide.centerX + guide.rightX * maxDropLat;
      dropZ = guide.centerZ + guide.rightZ * maxDropLat;
    }
  } else if (guide.latOffset < -10.0 || guide.latOffset > 10.0) {
    const clampedLat = guide.latOffset < -10.0 ? -10.0 : 10.0;
    dropX = guide.centerX + guide.rightX * clampedLat;
    dropZ = guide.centerZ + guide.rightZ * clampedLat;
  }

  const dropY = sampleTrackSurfaceY(arenaId, dropX, dropZ, riderY).surfaceY;
  return [dropX, dropY, dropZ];
}
