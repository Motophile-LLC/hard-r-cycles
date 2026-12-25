import * as THREE from 'three';

// Exact geometry verified from public/models/environments/stunt_lot_props.glb
export const QP_CENTER_X = 0;
export const QP_HALF_WIDTH = 2.65;
export const QP_BASE_Z = -72.4;
export const QP_RUN_Z = 2.35;
export const QP_HEIGHT = 2.7;
export const QP_COPING_Z = -74.75;
export const QP_ARC_RADIUS = 2.53;

export const KICKER_HALF_WIDTH = 1.6;
export const KICKER_HALF_LENGTH = 2.2;
export const KICKER_HEIGHT = 1.55;
export const KICKER_LIP_SLOPE_TAN = (1.55 * 1.55) / 4.4; // ~0.5460227

export interface KickerRampPlacement {
  x: number;
  z: number;
  rotY: number;
}

export const STUNT_KICKER_RAMPS: readonly KickerRampPlacement[] = [
  { x: -20, z: -4, rotY: 0 }, // Container Launch
  { x: -20, z: -17.3, rotY: Math.PI }, // Container Landing
  { x: -34, z: -52, rotY: -0.45 }, // NW Practice Kicker
];

export interface QuarterPipePose {
  z: number;
  y: number;
  pitch: number;
  theta: number;
  normalY: number;
  normalZ: number;
}

/**
 * Sample the elliptical transition of the Quarter-Pipe #261.
 * alpha = 0 at flat base (z = -72.40, y = 0), alpha = pi/2 at vertical coping (z = -74.75, y = 2.70).
 */
export function sampleQuarterPipePose(
  rawAlpha: number,
  direction: 'climb' | 'descend',
): QuarterPipePose {
  const alpha = THREE.MathUtils.clamp(rawAlpha, 0, Math.PI * 0.5);
  const baseZ = QP_BASE_Z - QP_RUN_Z * Math.sin(alpha);
  const baseY = QP_HEIGHT * (1 - Math.cos(alpha));
  const theta = Math.atan2(QP_HEIGHT * Math.sin(alpha), QP_RUN_Z * Math.cos(alpha));
  const normalY = Math.cos(theta);
  const normalZ = Math.sin(theta);
  // Chord sagitta offset so both tires kiss the concave transition without clipping inside
  const sagitta = 0.1 * Math.sin(alpha * 2);
  return {
    z: baseZ + normalZ * sagitta,
    y: baseY + normalY * sagitta,
    pitch: direction === 'climb' ? theta : -theta,
    theta,
    normalY,
    normalZ,
  };
}

export function quarterPipeAlphaFromZ(z: number): number {
  return Math.asin(THREE.MathUtils.clamp((QP_BASE_Z - z) / QP_RUN_Z, 0, 1));
}

/**
 * Evaluate exact height of prop_kicker_ramp surface at localZ.
 * localZ = +2.20 is the ground base (y = 0); localZ = -2.20 is the launch lip (y = 1.55).
 * For localZ < -2.20, extends linearly along the lip tangent for single-wheel overhang transitions.
 */
export function evalKickerLocalHeight(localZ: number): number {
  if (localZ >= KICKER_HALF_LENGTH) return 0;
  if (localZ <= -KICKER_HALF_LENGTH) {
    return KICKER_HEIGHT + (-KICKER_HALF_LENGTH - localZ) * KICKER_LIP_SLOPE_TAN;
  }
  const u = (KICKER_HALF_LENGTH - localZ) / (KICKER_HALF_LENGTH * 2);
  return KICKER_HEIGHT * Math.pow(u, 1.55);
}

export interface StuntKickerContact {
  rampIdx: number;
  localX: number;
  localZ: number;
  centerY: number;
  exactCenterY: number;
  pitch: number;
  slopeRad: number;
  lipDirWorldX: number;
  lipDirWorldZ: number;
  movingTowardLip: boolean;
  nearLip: boolean;
  pastLip: boolean;
}

/**
 * Sample bike two-wheel contact against the 3 Stunt Lot kicker ramps.
 * Returns null if the bike is not currently aligned with any kicker ramp.
 */
export function sampleStuntKickerContact(
  x: number,
  z: number,
  yaw: number,
  wheelbase: number,
): StuntKickerContact | null {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const halfWb = wheelbase * 0.5;
  const maxLocalZ = KICKER_HALF_LENGTH + 0.15 + wheelbase * 0.45;

  for (let i = 0; i < STUNT_KICKER_RAMPS.length; i++) {
    const r = STUNT_KICKER_RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;

    // Transform world delta into ramp local frame (rotate by -rotY)
    const cos = Math.cos(-r.rotY);
    const sin = Math.sin(-r.rotY);
    const localX = dx * cos + dz * sin;
    const localZ = -dx * sin + dz * cos;

    if (Math.abs(localX) > 1.55 || localZ < -2.35 || localZ > maxLocalZ) {
      continue;
    }

    // Transform bike forward vector into ramp local frame
    const lfz = -fx * sin + fz * cos;

    const localZFront = localZ + lfz * halfWb;
    const localZRear = localZ - lfz * halfWb;

    const yFront = evalKickerLocalHeight(localZFront);
    const yRear = evalKickerLocalHeight(localZRear);

    if (yFront <= 0.0001 && yRear <= 0.0001) {
      continue;
    }

    const clampedZ = THREE.MathUtils.clamp(localZ, -KICKER_HALF_LENGTH, KICKER_HALF_LENGTH);
    const u = (KICKER_HALF_LENGTH - clampedZ) / (KICKER_HALF_LENGTH * 2);
    const slopeRad = Math.atan(KICKER_LIP_SLOPE_TAN * Math.pow(Math.max(0, u), 0.55));

    return {
      rampIdx: i,
      localX,
      localZ,
      centerY: 0.5 * (yFront + yRear),
      exactCenterY: evalKickerLocalHeight(clampedZ),
      pitch: Math.atan2(yFront - yRear, wheelbase),
      slopeRad,
      lipDirWorldX: -Math.sin(r.rotY),
      lipDirWorldZ: -Math.cos(r.rotY),
      movingTowardLip: lfz < -0.25,
      nearLip: localZ <= -1.95 && localZ >= -2.35,
      pastLip: localZ < -KICKER_HALF_LENGTH,
    };
  }

  return null;
}
