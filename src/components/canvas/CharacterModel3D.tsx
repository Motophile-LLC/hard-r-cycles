'use client';

import { Billboard, useAnimations, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  CHARACTER_MODELS,
  type CharacterModelConfig,
  type CharacterModelId,
  type CharacterPoseState,
} from '@/data/modelRegistry';
import { applyHardRCelMaterial } from '@/utils/celShader';
import { ModelErrorBoundary } from './ModelErrorBoundary';
import { useBikeAnchors } from './MotorcycleModel3D';
import { useCharacterSpriteTexture } from './ToonMaterial';

export interface RiderDynamics {
  /** -1 (right) to +1 (left) corner lean */
  lean: number;
  /** Signed drift slip angle in radians (drives hip/torso weight shift with the drift) */
  driftSlip: number;
  /** Active powerslide / drift flag */
  isDrifting: boolean;
  /** Bike pitch in radians (drives wheelie counterbalance & standing wheelie) */
  wheeliePitch: number;
  /** High / sustained wheelie -> standing-on-seat stunt! */
  standingWheelie: boolean;
  /** Front fork steer angle in radians */
  steerAngle: number;
  /** Forward speed in m/s */
  speedMps: number;
}

export interface SquashTrigger {
  id: number;
  type: 'jump' | 'bounce' | 'slam' | 'zap';
}

export interface CharacterModel3DProps {
  characterId: CharacterModelId;
  pose?: CharacterPoseState;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  forceLoadGlb?: boolean;
  squashTrigger?: SquashTrigger;
  frenzy?: boolean;
  showGroundShadow?: boolean;
  fallbackHeight?: number;
  riderDynamicsRef?: React.MutableRefObject<RiderDynamics>;
  /** Hold a relaxed, static, filming-friendly pose with zero idle breathing or bobbing. */
  staticPose?: boolean;
}

function applyProceduralCharacterMotion(
  target: THREE.Group,
  pose: CharacterPoseState,
  elapsed: number,
  squashTimer: number,
  squashType: SquashTrigger['type'] | null,
  frenzy: boolean,
  baseScale = 1,
  baseOffsetY = 0,
): void {
  let sx = 1;
  let sy = 1;
  let sz = 1;
  let rotZ = 0;
  let rotX = 0;

  if (squashTimer > 0) {
    const progress = 1 - squashTimer / 0.28;
    const wave = Math.sin(progress * Math.PI * 2) * (1 - progress);
    if (squashType === 'slam') {
      sx = 1 + wave * 0.24;
      sy = 1 - wave * 0.2;
      sz = sx;
    } else if (squashType === 'zap') {
      sx = 1 + Math.sin(elapsed * 65) * 0.14;
      sy = 1 + Math.cos(elapsed * 55) * 0.11;
      sz = sx;
    } else {
      sx = 1 - wave * 0.16;
      sy = 1 + wave * 0.2;
      sz = sx;
    }
  } else {
    const freq = frenzy ? 10 : 3.8;
    const breathe = Math.sin(elapsed * freq) * 0.025;
    sy = 1 + breathe;
    sx = 1 - breathe * 0.55;
    sz = sx;
  }

  let jumpY = 0;
  if (pose === 'wrenching') {
    rotX = 0.09 + Math.sin(elapsed * 12) * 0.035;
  } else if (pose === 'panicked' || pose === 'electrocuted') {
    rotZ = Math.sin(elapsed * 32) * 0.06;
  } else if (pose === 'ride_lean_left') {
    rotZ = 0.2;
  } else if (pose === 'ride_lean_right') {
    rotZ = -0.2;
  } else if (pose === 'ride_wheelie') {
    rotX = -0.14;
  } else if (pose === 'ride_air_trick') {
    rotZ = Math.sin(elapsed * 10) * 0.18;
  } else if (pose === 'celebrate') {
    jumpY = Math.abs(Math.sin(elapsed * 7)) * 0.12;
  }

  target.position.y = baseOffsetY + jumpY;
  target.scale.set(sx * baseScale, sy * baseScale, sz * baseScale);
  target.rotation.set(rotX, 0, rotZ);
}

function CharacterBillboardFallback({
  config,
  pose,
  squashTrigger,
  frenzy = false,
  fallbackHeight = 2.04,
  staticPose = false,
}: {
  config: CharacterModelConfig;
  pose: CharacterPoseState;
  squashTrigger?: SquashTrigger;
  frenzy?: boolean;
  fallbackHeight?: number;
  staticPose?: boolean;
}) {
  const spritePose = config.fallbackPoseMap[pose] ?? config.fallbackPoseMap.idle ?? 'idle';
  const { texture, aspect } = useCharacterSpriteTexture(config.fallbackCharacter, spritePose);
  const motionRef = useRef<THREE.Group>(null);
  const lastSquashId = useRef(0);
  const squashTimer = useRef(0);
  const lastSquashType = useRef<SquashTrigger['type']>('bounce');

  const spriteWidth = fallbackHeight * aspect;

  useFrame((state, delta) => {
    if (staticPose) {
      if (motionRef.current) {
        motionRef.current.position.y = 0;
        motionRef.current.scale.set(1, 1, 1);
        motionRef.current.rotation.set(0, 0, 0);
      }
      return;
    }
    if (squashTrigger && squashTrigger.id !== lastSquashId.current) {
      lastSquashId.current = squashTrigger.id;
      lastSquashType.current = squashTrigger.type;
      squashTimer.current = 0.28;
    }
    if (squashTimer.current > 0) {
      squashTimer.current = Math.max(0, squashTimer.current - delta);
    }
    if (motionRef.current) {
      applyProceduralCharacterMotion(
        motionRef.current,
        pose,
        state.clock.elapsedTime,
        squashTimer.current,
        lastSquashType.current,
        frenzy,
      );
    }
  });

  return (
    <Billboard follow lockX={false} lockY={false} lockZ={false}>
      <group ref={motionRef}>
        <mesh position={[0, fallbackHeight / 2, 0]} raycast={() => null}>
          <planeGeometry args={[spriteWidth, fallbackHeight]} />
          <meshBasicMaterial
            map={texture}
            alphaTest={0.5}
            depthWrite={true}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </Billboard>
  );
}

function isRidingPose(pose: CharacterPoseState): boolean {
  return pose.startsWith('ride_') || pose === 'bail_ragdoll';
}

const POSE_BONE_ORDER = [
  'Waist',
  'Spine01',
  'Spine02',
  'NeckTwist01',
  'Head',
  'L_Upperarm',
  'L_Forearm',
  'L_Hand',
  'R_Upperarm',
  'R_Forearm',
  'R_Hand',
  'L_Thigh',
  'L_Calf',
  'L_Foot',
  'R_Thigh',
  'R_Calf',
  'R_Foot',
] as const;

type BoneRotMap = Partial<Record<(typeof POSE_BONE_ORDER)[number], [number, number, number]>>;

function buildProceduralBoneRotations(pose: CharacterPoseState, elapsed: number): BoneRotMap {
  const breathe = Math.sin(elapsed * 3.2) * 0.03;

  if (pose === 'ride_idle' || pose === 'ride_wheelie' || pose === 'ride_wheelie_stand' || pose === 'ride_lean_left' || pose === 'ride_lean_right') {
    const leanRoll = pose === 'ride_lean_left' ? 0.18 : pose === 'ride_lean_right' ? -0.18 : 0;
    const wheelieBack = pose === 'ride_wheelie' ? -0.18 : pose === 'ride_wheelie_stand' ? 0.24 : 0;
    return {
      Waist: [0.22 + wheelieBack, 0, leanRoll],
      Spine01: [0.16 + wheelieBack * 0.5, 0, leanRoll * 0.5],
      Head: [-0.22, 0, -leanRoll * 0.5],
      L_Thigh: [-1.12, 0.14, 0.24],
      R_Thigh: [-1.12, -0.14, -0.24],
      L_Calf: [1.32, 0, 0],
      R_Calf: [1.32, 0, 0],
      L_Foot: [-0.2, 0, 0],
      R_Foot: [-0.2, 0, 0],
      L_Upperarm: [-0.95 + wheelieBack * 0.4, 0, -0.28],
      R_Upperarm: [-0.95 + wheelieBack * 0.4, 0, 0.28],
      L_Forearm: [-0.46, 0, 0],
      R_Forearm: [-0.46, 0, 0],
    };
  }

  if (pose === 'ride_air_trick') {
    return {
      Waist: [0.35, 0, 0],
      Spine01: [0.2, 0, 0],
      L_Thigh: [0.35, 0.12, 0.22],
      R_Thigh: [0.35, -0.12, -0.22],
      L_Calf: [0.45, 0, 0],
      R_Calf: [0.45, 0, 0],
      L_Upperarm: [-0.45, 0, 0.85],
      R_Upperarm: [-0.45, 0, -0.85],
      L_Forearm: [-0.25, 0, 0],
      R_Forearm: [-0.25, 0, 0],
    };
  }

  if (pose === 'bail_ragdoll') {
    return {
      Waist: [-0.25, 0.2, 0.25],
      L_Thigh: [-0.55, 0.2, 0.35],
      R_Thigh: [0.25, -0.2, -0.35],
      L_Calf: [0.95, 0, 0],
      R_Calf: [0.55, 0, 0],
      L_Upperarm: [-1.4, 0, 0.6],
      R_Upperarm: [-0.7, 0, -0.7],
    };
  }

  if (pose === 'wrenching') {
    const crank = Math.sin(elapsed * 12) * 0.16;
    return {
      Waist: [0.24, 0, 0],
      Spine01: [0.14, 0, 0],
      Head: [0.15, 0, 0],
      L_Upperarm: [-0.65, 0, -0.26],
      L_Forearm: [-0.55, 0, 0],
      R_Upperarm: [-0.95 + crank, 0, 0.24],
      R_Forearm: [-0.78 - crank * 0.4, 0, 0],
    };
  }

  if (pose === 'celebrate') {
    const pump = Math.sin(elapsed * 7) * 0.18;
    return {
      Waist: [-0.08, 0, 0],
      L_Upperarm: [-2.15 + pump, 0, -0.24],
      R_Upperarm: [-2.15 - pump, 0, 0.24],
      L_Forearm: [-0.35, 0, 0],
      R_Forearm: [-0.35, 0, 0],
    };
  }

  if (pose === 'panicked' || pose === 'electrocuted') {
    const jitter = Math.sin(elapsed * 28) * 0.24;
    return {
      Waist: [-0.06, 0, jitter * 0.25],
      L_Upperarm: [-1.55 + jitter, 0, -0.35],
      R_Upperarm: [-1.55 - jitter, 0, 0.35],
      L_Forearm: [-0.65, 0, 0],
      R_Forearm: [-0.65, 0, 0],
    };
  }

  if (pose === 'facepalm') {
    return {
      Waist: [0.12, 0, 0],
      Head: [0.26, 0, 0],
      L_Upperarm: [0, 0, -0.38],
      L_Forearm: [-0.22, 0, 0],
      R_Upperarm: [-1.42, 0, 0.36],
      R_Forearm: [-1.58, 0, 0],
    };
  }

  if (pose === 'stance_crossed_arms') {
    return {
      Waist: [0.02, 0.08, 0],
      Spine01: [-0.03, 0.06, 0],
      Head: [0.02, -0.14, 0.03],
      L_Upperarm: [-0.72, 0.35, -0.25],
      L_Forearm: [-1.18, 0.55, 0.28],
      R_Upperarm: [-0.76, -0.35, 0.25],
      R_Forearm: [-1.22, -0.55, -0.28],
      L_Thigh: [0.02, 0.06, 0.04],
      R_Thigh: [-0.02, -0.06, -0.04],
    };
  }

  if (pose === 'stance_hands_on_hips') {
    return {
      Waist: [0.02, -0.1, 0.04],
      Spine01: [-0.02, -0.05, -0.03],
      Head: [-0.02, 0.16, -0.04],
      L_Upperarm: [-0.12, -0.25, -0.68],
      L_Forearm: [-0.85, 0.45, 0.65],
      R_Upperarm: [-0.52, -0.1, 0.28],
      R_Forearm: [-0.92, -0.22, 0.1],
      L_Thigh: [0.03, 0.05, 0.05],
      R_Thigh: [-0.04, -0.05, -0.05],
    };
  }

  if (pose === 'stance_wrench_ready') {
    return {
      Waist: [0.08, 0.12, -0.02],
      Spine01: [0.05, 0.08, 0],
      Head: [-0.06, -0.18, 0.02],
      L_Upperarm: [-0.14, 0.08, -0.32],
      L_Forearm: [-0.36, 0, 0],
      R_Upperarm: [-0.62, -0.16, 0.22],
      R_Forearm: [-1.15, -0.15, -0.08],
      L_Thigh: [0.04, 0.08, 0.04],
      R_Thigh: [-0.04, -0.04, -0.04],
    };
  }

  // Default shop standing idle: relax A-pose arms down to sides
  return {
    Waist: [breathe * 0.4, 0, 0],
    L_Upperarm: [-0.06 + breathe, 0, -0.38],
    R_Upperarm: [-0.06 + breathe, 0, 0.38],
    L_Forearm: [-0.18, 0, 0],
    R_Forearm: [-0.18, 0, 0],
  };
}

function CharacterGlbInner({
  config,
  glbPath,
  pose,
  squashTrigger,
  frenzy = false,
  riderDynamicsRef,
  staticPose = false,
}: {
  config: CharacterModelConfig;
  glbPath: string;
  pose: CharacterPoseState;
  squashTrigger?: SquashTrigger;
  frenzy?: boolean;
  riderDynamicsRef?: React.MutableRefObject<RiderDynamics>;
  staticPose?: boolean;
}) {
  const bikeCtx = useBikeAnchors();
  const gltf = useGLTF(glbPath);
  const clonedScene = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const animRootRef = useRef<THREE.Group>(null);
  const { actions } = useAnimations(gltf.animations, animRootRef);
  const hasActiveClipRef = useRef(false);
  const lastSquashId = useRef(0);
  const squashTimer = useRef(0);
  const lastSquashType = useRef<SquashTrigger['type']>('bounce');

  const boneRig = useMemo(() => {
    const bones = new Map<string, THREE.Bone>();
    const restQuats = new Map<string, THREE.Quaternion>();
    clonedScene.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const b = obj as THREE.Bone;
        bones.set(b.name, b);
        restQuats.set(b.name, b.quaternion.clone());
      }
    });

    // Measure actual bind-pose character proportions so every character scales
    // accurately to config.heightMeters and sits squarely on ANCHOR_SEAT_FRONT.
    clonedScene.updateMatrixWorld(true);
    const invScene = new THREE.Matrix4().copy(clonedScene.matrixWorld).invert();
    const tmp = new THREE.Vector3();
    const getLocalPos = (name: string): THREE.Vector3 | null => {
      const b = bones.get(name);
      if (!b) return null;
      b.getWorldPosition(tmp).applyMatrix4(invScene);
      return tmp.clone();
    };
    const headPos = getLocalPos('Head');
    const footPos = getLocalPos('L_Foot');
    const hipPos = getLocalPos('Hip') ?? getLocalPos('BoneRoot');
    const measuredSpan = headPos && footPos ? Math.max(0.55, headPos.y - footPos.y) : 0.72;
    // Human Head-to-Foot bone span is ~82% of total height (boot sole to crown)
    const riderScale = THREE.MathUtils.clamp((config.heightMeters * 0.80) / measuredSpan, 1.82, 2.12);
    const hipLocalY = hipPos ? hipPos.y : 1.35;
    // Place rider pelvis right ON TOP of seat_anchor (0, 0, 0 in riderNode local space)
    const seatPelvisOffsetY = -(hipLocalY * riderScale) + 0.06;

    // Normalize standing GLB height & grounding.
    // SkinnedMesh bind-pose geometry.boundingBox is already in scene space
    // (e.g. [0.92, 1.84] for tech_dale), so avoid double-applying mesh.matrixWorld.
    let rawMinY = Infinity;
    let rawMaxY = -Infinity;
    let foundSkinned = false;
    clonedScene.traverse((obj) => {
      if (!(obj instanceof THREE.SkinnedMesh)) return;
      obj.frustumCulled = false;
      obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox;
      if (!bb) return;
      foundSkinned = true;
      if (bb.min.y < rawMinY) rawMinY = bb.min.y;
      if (bb.max.y > rawMaxY) rawMaxY = bb.max.y;
    });

    if (!foundSkinned) {
      const corner = new THREE.Vector3();
      clonedScene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh || obj.name.startsWith('Icosphere')) return;
        const mesh = obj as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        const bb = mesh.geometry.boundingBox;
        if (!bb) return;
        const m = new THREE.Matrix4().copy(invScene).multiply(mesh.matrixWorld);
        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
              corner.set(
                ix === 0 ? bb.min.x : bb.max.x,
                iy === 0 ? bb.min.y : bb.max.y,
                iz === 0 ? bb.min.z : bb.max.z,
              );
              corner.applyMatrix4(m);
              if (corner.y < rawMinY) rawMinY = corner.y;
              if (corner.y > rawMaxY) rawMaxY = corner.y;
            }
          }
        }
      });
    }

    const hasBounds =
      Number.isFinite(rawMinY) &&
      Number.isFinite(rawMaxY) &&
      rawMaxY - rawMinY > 0.2;
    const standingScale = hasBounds
      ? THREE.MathUtils.clamp(config.heightMeters / (rawMaxY - rawMinY), 0.85, 2.35)
      : 1;
    const standingOffsetY = hasBounds ? -rawMinY * standingScale : 0;

    return { bones, restQuats, riderScale, seatPelvisOffsetY, standingScale, standingOffsetY };
  }, [clonedScene, config.heightMeters]);

  const smoothStateRef = useRef({
    hipX: 0,
    hipY: 0,
    hipZ: -0.04,
    torsoRoll: 0,
    torsoPitch: 0.2,
    torsoYaw: 0,
    ikWeight: 1,
  });

  const scratchRef = useRef({
    rootWorldQ: new THREE.Quaternion(),
    rootWorldQInv: new THREE.Quaternion(),
    parentWorldQ: new THREE.Quaternion(),
    parentCharQ: new THREE.Quaternion(),
    parentCharQInv: new THREE.Quaternion(),
    deltaCharQ: new THREE.Quaternion(),
    euler: new THREE.Euler(0, 0, 0, 'XYZ'),
    // Zero-alloc 2-bone IK scratch vectors & quaternions
    aPos: new THREE.Vector3(),
    bPos: new THREE.Vector3(),
    cPos: new THREE.Vector3(),
    tPos: new THREE.Vector3(),
    poleDir: new THREE.Vector3(),
    ab: new THREE.Vector3(),
    bc: new THREE.Vector3(),
    at: new THREE.Vector3(),
    atNorm: new THREE.Vector3(),
    planeNormal: new THREE.Vector3(),
    perp: new THREE.Vector3(),
    desiredB: new THREE.Vector3(),
    desiredAB: new THREE.Vector3(),
    desiredBC: new THREE.Vector3(),
    curDir: new THREE.Vector3(),
    qStep: new THREE.Quaternion(),
    qWorld: new THREE.Quaternion(),
    qParentWorld: new THREE.Quaternion(),
    qParentInv: new THREE.Quaternion(),
    vTargetLocal: new THREE.Vector3(),
    vStandingTarget: new THREE.Vector3(),
    vPoleWorld: new THREE.Vector3(),
    steerOffset: new THREE.Vector3(),
  });

  useEffect(() => {
    const dispose = applyHardRCelMaterial(clonedScene, {
      preserveTransparent: true,
      castShadow: true,
      receiveShadow: true,
    });
    return dispose;
  }, [clonedScene]);

  useEffect(() => {
    const targetName = config.animationMap[pose] ?? pose;
    const action =
      actions[targetName] ??
      actions[pose] ??
      Object.entries(actions).find(([name]) => name.toLowerCase() === targetName.toLowerCase())?.[1] ??
      null;

    if (!action) {
      hasActiveClipRef.current = false;
      return undefined;
    }

    hasActiveClipRef.current = true;
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.reset().fadeIn(0.18).play();
    return () => {
      action.fadeOut(0.15);
    };
  }, [actions, config, pose]);

  useFrame((state, delta) => {
    if (squashTrigger && squashTrigger.id !== lastSquashId.current) {
      lastSquashId.current = squashTrigger.id;
      lastSquashType.current = squashTrigger.type;
      squashTimer.current = 0.28;
    }
    if (squashTimer.current > 0) {
      squashTimer.current = Math.max(0, squashTimer.current - delta);
    }

    const root = animRootRef.current;
    if (!root) return;

    if (!hasActiveClipRef.current) {
      const riding = isRidingPose(pose);
      const s = scratchRef.current;
      const dyn = riderDynamicsRef?.current;
      const sm = smoothStateRef.current;
      const damp = Math.min(1, delta * 9.0);

      if (riding) {
        const isBail = pose === 'bail_ragdoll';
        const isAirTrick = pose === 'ride_air_trick';
        const isStanding = pose === 'ride_wheelie_stand' || Boolean(dyn?.standingWheelie);
        const isWheelie = !isStanding && (pose === 'ride_wheelie' || (dyn ? dyn.wheeliePitch > 0.20 : false));
        const isDrifting = Boolean(dyn?.isDrifting);
        const driftSlip = dyn?.driftSlip ?? 0;
        const lean = dyn ? dyn.lean : pose === 'ride_lean_left' ? 0.8 : pose === 'ride_lean_right' ? -0.8 : 0;
        const wheeliePitch = dyn?.wheeliePitch ?? (pose === 'ride_wheelie' ? 0.52 : 0);

        // Dynamic body weight-shifting on the seat:
        // - Normal cornering: gentle hip shift inside turn
        // - Drifting: pronounced hip & torso shift with the drift while hands stay locked to bars
        // - Seated wheelie: slide slightly back & lean torso back to counterbalance
        // - Standing wheelie: lift pelvis cleanly above saddle, knees bent over pegs/seat
        let targetHipX = lean * 0.055;
        let targetHipY = 0;
        let targetHipZ = -0.04;
        let targetTorsoRoll = lean * 0.16;
        let targetTorsoPitch = 0.22;
        let targetTorsoYaw = lean * 0.06;
        const targetIkWeight = isBail || isAirTrick ? 0 : 1;

        if (isDrifting) {
          // Shift rider hips & torso smoothly into the inside of the drift while hands stay locked to bars
          const slipDir = THREE.MathUtils.clamp(driftSlip / 0.55, -1, 1);
          targetHipX = slipDir * 0.075;
          targetHipZ = -0.08;
          targetTorsoRoll = -slipDir * 0.16;
          targetTorsoYaw = slipDir * 0.2;
          targetTorsoPitch = 0.26;
        } else if (isStanding) {
          targetHipX = lean * 0.04;
          targetHipY = 0.44;
          targetHipZ = 0.02;
          targetTorsoPitch = 0.30;
          targetTorsoRoll = lean * 0.12;
        } else if (isWheelie) {
          const wAmt = THREE.MathUtils.clamp((wheeliePitch - 0.15) / 0.55, 0, 1);
          targetHipZ = -0.04 - wAmt * 0.07;
          targetTorsoPitch = 0.14 - wAmt * 0.34;
          targetHipY = wAmt * 0.02;
        }

        sm.hipX = THREE.MathUtils.lerp(sm.hipX, targetHipX, damp);
        sm.hipY = THREE.MathUtils.lerp(sm.hipY, targetHipY, damp);
        sm.hipZ = THREE.MathUtils.lerp(sm.hipZ, targetHipZ, damp);
        sm.torsoRoll = THREE.MathUtils.lerp(sm.torsoRoll, targetTorsoRoll, damp);
        sm.torsoPitch = THREE.MathUtils.lerp(sm.torsoPitch, targetTorsoPitch, damp);
        sm.torsoYaw = THREE.MathUtils.lerp(sm.torsoYaw, targetTorsoYaw, damp);
        sm.ikWeight = THREE.MathUtils.lerp(sm.ikWeight, targetIkWeight, Math.min(1, delta * 12));

        root.scale.setScalar(boneRig.riderScale);
        if (isBail) {
          root.position.set(0, boneRig.seatPelvisOffsetY + 0.18, 0);
          root.rotation.set(0, 0, 0);
        } else {
          root.position.set(sm.hipX, boneRig.seatPelvisOffsetY + sm.hipY, sm.hipZ);
          root.rotation.set(0, 0, 0);
        }
      } else if (staticPose) {
        root.scale.setScalar(boneRig.standingScale);
        root.position.set(0, boneRig.standingOffsetY, 0);
        root.rotation.set(0, 0, 0);
      } else {
        applyProceduralCharacterMotion(
          root,
          pose,
          state.clock.elapsedTime,
          squashTimer.current,
          lastSquashType.current,
          frenzy,
          boneRig.standingScale,
          boneRig.standingOffsetY,
        );
      }

      if (boneRig.bones.size > 0) {
        const rotMap = buildProceduralBoneRotations(
          pose,
          staticPose && !riding ? 0 : state.clock.elapsedTime,
        );
        if (riding && pose !== 'bail_ragdoll' && pose !== 'ride_air_trick') {
          rotMap.Waist = [sm.torsoPitch, sm.torsoYaw * 0.5, sm.torsoRoll * 0.65];
          rotMap.Spine01 = [sm.torsoPitch * 0.45, sm.torsoYaw * 0.5, sm.torsoRoll * 0.45];
          rotMap.Head = [-sm.torsoPitch * 0.65, -sm.torsoYaw * 0.35, -sm.torsoRoll * 0.75];
        }

        root.updateMatrixWorld(true);
        root.getWorldQuaternion(s.rootWorldQ);
        s.rootWorldQInv.copy(s.rootWorldQ).invert();

        for (const name of POSE_BONE_ORDER) {
          const b = boneRig.bones.get(name);
          const restQ = boneRig.restQuats.get(name);
          if (!b || !restQ) continue;
          const rot = rotMap[name];
          if (!rot) {
            b.quaternion.copy(restQ);
            b.updateMatrixWorld(true);
            continue;
          }
          if (b.parent) {
            b.parent.getWorldQuaternion(s.parentWorldQ);
            s.parentCharQ.copy(s.rootWorldQInv).multiply(s.parentWorldQ);
          } else {
            s.parentCharQ.identity();
          }
          s.parentCharQInv.copy(s.parentCharQ).invert();
          s.euler.set(rot[0], rot[1], rot[2], 'XYZ');
          s.deltaCharQ.setFromEuler(s.euler);
          b.quaternion
            .copy(s.parentCharQInv)
            .multiply(s.deltaCharQ)
            .multiply(s.parentCharQ)
            .multiply(restQ);
          b.updateMatrixWorld(true);
        }

        // Exact Analytical 2-Bone IK locking hands -> ANCHOR_BAR_L/R & feet -> ANCHOR_PEG_L/R (or seat anchors)
        const bikeSpaceGroup = bikeCtx?.bikeRootRef.current ?? null;
        if (riding && bikeCtx && bikeSpaceGroup && sm.ikWeight > 0.05) {
          bikeSpaceGroup.updateMatrixWorld(true);
          const anchors = bikeCtx.anchors;
          const steer = dyn?.steerAngle ?? bikeCtx.steerAngleRef?.current ?? 0;
          const isStanding = pose === 'ride_wheelie_stand' || Boolean(dyn?.standingWheelie);

          const solveTwoBoneIK = (
            upperName: string,
            lowerName: string,
            endName: string,
            targetBikeLocal: THREE.Vector3,
            poleBikeLocal: THREE.Vector3,
            steerPivotY = 0,
            steerOffsetX = 0,
          ) => {
            const upper = boneRig.bones.get(upperName);
            const lower = boneRig.bones.get(lowerName);
            const end = boneRig.bones.get(endName);
            if (!upper || !lower || !end) return;

            // Convert target & pole from bike-local space into world space
            s.vTargetLocal.copy(targetBikeLocal);
            if (steerPivotY !== 0) {
              s.vTargetLocal.x += Math.sin(steer) * 0.04;
              s.vTargetLocal.z += Math.sin(steer) * steerOffsetX * 0.25;
            }
            s.tPos.copy(s.vTargetLocal).applyMatrix4(bikeSpaceGroup.matrixWorld);

            s.vPoleWorld.copy(poleBikeLocal).transformDirection(bikeSpaceGroup.matrixWorld).normalize();

            upper.getWorldPosition(s.aPos);
            lower.getWorldPosition(s.bPos);
            end.getWorldPosition(s.cPos);

            const len1 = s.aPos.distanceTo(s.bPos);
            const len2 = s.bPos.distanceTo(s.cPos);
            if (len1 < 0.001 || len2 < 0.001) return;

            s.at.subVectors(s.tPos, s.aPos);
            const distRaw = s.at.length();
            if (distRaw < 0.001) return;
            const maxReach = (len1 + len2) * 0.992;
            const minReach = Math.abs(len1 - len2) + 0.01;
            const dist = THREE.MathUtils.clamp(distRaw, minReach, maxReach);

            s.atNorm.copy(s.at).divideScalar(distRaw);
            // Law of cosines for shoulder/hip angle
            const cosA = THREE.MathUtils.clamp(
              (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist),
              -1,
              1,
            );
            const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

            // Bend plane perpendicular to target axis, guided by pole vector
            s.perp.copy(s.vPoleWorld).addScaledVector(s.atNorm, -s.vPoleWorld.dot(s.atNorm));
            if (s.perp.lengthSq() < 1e-6) {
              s.perp.set(1, 0, 0).addScaledVector(s.atNorm, -s.atNorm.x);
            }
            s.perp.normalize();

            s.desiredB
              .copy(s.aPos)
              .addScaledVector(s.atNorm, len1 * cosA)
              .addScaledVector(s.perp, len1 * sinA);

            // Rotate upper bone to aim B at desiredB
            s.curDir.subVectors(s.bPos, s.aPos).normalize();
            s.desiredAB.subVectors(s.desiredB, s.aPos).normalize();
            s.qStep.setFromUnitVectors(s.curDir, s.desiredAB);
            upper.getWorldQuaternion(s.qWorld);
            s.qWorld.premultiply(s.qStep);
            if (upper.parent) {
              upper.parent.getWorldQuaternion(s.qParentWorld);
              s.qParentInv.copy(s.qParentWorld).invert();
              upper.quaternion.copy(s.qParentInv).multiply(s.qWorld);
            } else {
              upper.quaternion.copy(s.qWorld);
            }
            upper.updateMatrixWorld(true);

            // Rotate lower bone to aim C at target
            lower.getWorldPosition(s.bPos);
            end.getWorldPosition(s.cPos);
            s.curDir.subVectors(s.cPos, s.bPos).normalize();
            s.desiredBC.subVectors(s.tPos, s.bPos).normalize();
            s.qStep.setFromUnitVectors(s.curDir, s.desiredBC);
            lower.getWorldQuaternion(s.qWorld);
            s.qWorld.premultiply(s.qStep);
            if (lower.parent) {
              lower.parent.getWorldQuaternion(s.qParentWorld);
              s.qParentInv.copy(s.qParentWorld).invert();
              lower.quaternion.copy(s.qParentInv).multiply(s.qWorld);
            } else {
              lower.quaternion.copy(s.qWorld);
            }
            lower.updateMatrixWorld(true);
          };

          // Hands locked to ANCHOR_BAR_L / ANCHOR_BAR_R (in Three.js facing +Z, +X = rider LEFT, -X = rider RIGHT)
          s.steerOffset.set(0.68, -0.42, -0.48);
          solveTwoBoneIK('L_Upperarm', 'L_Forearm', 'L_Hand', anchors.barL, s.steerOffset, 1, 1);
          s.steerOffset.set(-0.68, -0.42, -0.48);
          solveTwoBoneIK('R_Upperarm', 'R_Forearm', 'R_Hand', anchors.barR, s.steerOffset, 1, -1);

          // Feet locked to ANCHOR_PEG_L/R — or ANCHOR_SEAT_FRONT/BACK during standing wheelie!
          if (isStanding) {
            s.vStandingTarget.copy(anchors.seatFront);
            s.vStandingTarget.x += 0.08;
            s.vStandingTarget.y += 0.04;
            s.steerOffset.set(0.28, 0.25, 0.85);
            solveTwoBoneIK('L_Thigh', 'L_Calf', 'L_Foot', s.vStandingTarget, s.steerOffset);

            s.vStandingTarget.copy(anchors.seatBack);
            s.vStandingTarget.x -= 0.08;
            s.vStandingTarget.y += 0.04;
            s.steerOffset.set(-0.28, 0.25, 0.85);
            solveTwoBoneIK('R_Thigh', 'R_Calf', 'R_Foot', s.vStandingTarget, s.steerOffset);
          } else {
            s.steerOffset.set(0.45, 0.26, 0.86);
            solveTwoBoneIK('L_Thigh', 'L_Calf', 'L_Foot', anchors.pegL, s.steerOffset);
            s.steerOffset.set(-0.45, 0.26, 0.86);
            solveTwoBoneIK('R_Thigh', 'R_Calf', 'R_Foot', anchors.pegR, s.steerOffset);
          }
        }
      }
    } else if (squashTimer.current > 0) {
      applyProceduralCharacterMotion(
        root,
        pose,
        state.clock.elapsedTime,
        squashTimer.current,
        lastSquashType.current,
        frenzy,
        isRidingPose(pose) ? boneRig.riderScale : boneRig.standingScale,
        isRidingPose(pose) ? boneRig.seatPelvisOffsetY : boneRig.standingOffsetY,
      );
    } else if (!isRidingPose(pose)) {
      root.scale.setScalar(boneRig.standingScale);
      root.rotation.set(0, 0, 0);
      root.position.set(0, boneRig.standingOffsetY, 0);
    } else {
      root.scale.set(1, 1, 1);
      root.rotation.set(0, 0, 0);
      root.position.set(0, 0, 0);
    }
  });

  return (
    <group ref={animRootRef}>
      <primitive object={clonedScene} scale={config.scale} />
    </group>
  );
}

export function CharacterModel3D({
  characterId,
  pose = 'idle',
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  forceLoadGlb = false,
  squashTrigger,
  frenzy = false,
  showGroundShadow = true,
  fallbackHeight = 2.04,
  riderDynamicsRef,
  staticPose = false,
}: CharacterModel3DProps) {
  const config = CHARACTER_MODELS[characterId];
  const useRiderGlb = isRidingPose(pose) && Boolean(config.riderGlbReady && config.riderGlbPath);
  const activeGlbPath = useRiderGlb && config.riderGlbPath ? config.riderGlbPath : config.glbPath;
  const shouldLoadGlb = useRiderGlb || config.glbReady || forceLoadGlb;

  const fallbackNode = (
    <CharacterBillboardFallback
      config={config}
      pose={pose}
      squashTrigger={squashTrigger}
      frenzy={frenzy}
      fallbackHeight={fallbackHeight}
      staticPose={staticPose}
    />
  );

  return (
    <group position={position} rotation={rotation} scale={scale} name={`character_${characterId}`}>
      {showGroundShadow ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} raycast={() => null}>
          <circleGeometry args={[0.52, 20]} />
          <meshBasicMaterial color="#09090b" transparent opacity={0.34} depthWrite={false} />
        </mesh>
      ) : null}

      {shouldLoadGlb ? (
        <ModelErrorBoundary
          modelId={characterId}
          modelKind="character"
          fallback={fallbackNode}
        >
          <Suspense fallback={fallbackNode}>
            <CharacterGlbInner
              key={activeGlbPath}
              config={config}
              glbPath={activeGlbPath}
              pose={pose}
              squashTrigger={squashTrigger}
              frenzy={frenzy}
              riderDynamicsRef={riderDynamicsRef}
              staticPose={staticPose}
            />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        fallbackNode
      )}
    </group>
  );
}
