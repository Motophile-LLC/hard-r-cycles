'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CharacterModel3D, type RiderDynamics } from '@/components/canvas/CharacterModel3D';
import { MotorcycleModel3D } from '@/components/canvas/MotorcycleModel3D';
import {
  BIKE_MODELS,
  CHARACTER_MODELS,
  STUNT_ARENAS,
  type CharacterPoseState,
  type StuntArenaConfig,
} from '@/data/modelRegistry';
import { getStuntBailRoastBark } from '@/data/staffDialogue';
import { CartoonTireSmoke } from './CartoonTireSmoke';
import { DirtTrackRoost } from './DirtTrackRoost';
import { stuntAudio } from './stuntAudioEngine';
import {
  computeRiderSeatFocus,
  computeWheelieDollyZ,
  detectNearbyStuntCamModule,
  STUNT_CAMERA_MODULE_MAP,
} from './stuntCameraModules';
import {
  KICKER_LIP_SLOPE_TAN,
  QP_ARC_RADIUS,
  QP_BASE_Z,
  QP_COPING_Z,
  QP_HALF_WIDTH,
  QP_HEIGHT,
  quarterPipeAlphaFromZ,
  sampleQuarterPipePose,
  sampleStuntKickerContact,
} from './stuntLotRamps';
import { announceLocalRaceFinish, localRiderPose } from './stuntMultiplayer';
import { clampTrackCameraPosition, registerArenaTerrainProbe } from './trackCameraSafety';
import { sampleTrackGuide, wrapAngleRad } from './trackCenterlines';
import { BikeNightLights } from './TrackNightLights';
import { resolveDirectorTarget } from './TyPaceSetterAI';
import {
  resetStuntControls,
  stuntControls,
  type StuntTrickKind,
  useStuntStore,
} from './useStuntStore';

const BURNOUT_PIT_CENTER = new THREE.Vector2(24, 2);
const BURNOUT_PIT_RADIUS = 3.8;
const DRIFT_CAR_CENTER = new THREE.Vector2(26, -38);
const DRIFT_CAR_ORBIT_RADIUS = 11.5;

function buildDirtRutTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const imgData = ctx.createImageData(w, h);
    const px = imgData.data;

    let seed = 918273;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      // Soft feathered front/back ends so adjacent rut decals blend smoothly
      const endFade = Math.sin(v * Math.PI);
      const endAlpha = Math.pow(endFade, 0.55);
      for (let x = 0; x < w; x++) {
        const u = (x / (w - 1)) * 2 - 1; // -1..1 across rut width
        const absU = Math.abs(u);
        const grit = (rand() - 0.5) * 0.25;

        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;

        if (absU < 0.52) {
          // Dark damp carved center trough
          const t = absU / 0.52;
          r = 44 + t * 22 + grit * 26;
          g = 23 + t * 14 + grit * 16;
          b = 11 + t * 8 + grit * 10;
          a = (0.86 - t * 0.22) * endAlpha;
        } else if (absU < 0.96) {
          // Displaced lighter clay ridges flanking the carved rut
          const t = (absU - 0.52) / 0.44;
          const ridge = Math.sin(t * Math.PI);
          r = 155 + grit * 30;
          g = 99 + grit * 22;
          b = 56 + grit * 16;
          a = ridge * 0.46 * endAlpha;
        }

        const idx = (y * w + x) * 4;
        px[idx] = Math.max(0, Math.min(255, Math.round(r)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        px[idx + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function SkidMarkTrail({
  skidPosRef,
  skidNormalRef,
  skidDirRef,
  activeRef,
  clearKey,
  color = '#121215',
  surfaceKind = 'asphalt',
}: {
  skidPosRef: React.MutableRefObject<THREE.Vector3>;
  skidNormalRef: React.MutableRefObject<THREE.Vector3>;
  skidDirRef: React.MutableRefObject<THREE.Vector3>;
  activeRef: React.MutableRefObject<boolean>;
  clearKey: string;
  color?: string;
  surfaceKind?: 'asphalt' | 'dirt' | 'gp_tarmac';
}) {
  const isDirt = surfaceKind === 'dirt';
  const markLife = isDirt ? 9.5 : 7.5;
  const fadeStart = isDirt ? 7.0 : 5.5;
  const count = 150;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const marksRef = useRef(
    Array.from({ length: count }, () => ({
      pos: new THREE.Vector3(0, -40, 0),
      up: new THREE.Vector3(0, 1, 0),
      fwd: new THREE.Vector3(0, 0, 1),
      age: 99,
      life: markLife,
    })),
  );
  const cursorRef = useRef(0);
  const lastSpawnPosRef = useRef(new THREE.Vector3(9999, 9999, 9999));

  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(isDirt ? 0.4 : 0.3, isDirt ? 1.05 : 0.95);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, [isDirt]);

  const dirtRutTex = useMemo(() => (isDirt ? buildDirtRutTexture() : null), [isDirt]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    if (!dirtRutTex) return undefined;
    return () => dirtRutTex.dispose();
  }, [dirtRutTex]);

  const scratchMat = useMemo(() => new THREE.Matrix4(), []);
  const scratchRight = useMemo(() => new THREE.Vector3(), []);
  const scratchUp = useMemo(() => new THREE.Vector3(), []);
  const scratchFwd = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchHidden = useMemo(() => new THREE.Vector3(0, -40, 0), []);
  const scratchTiny = useMemo(() => new THREE.Vector3(0.001, 0.001, 0.001), []);

  useEffect(() => {
    const inst = meshRef.current;
    for (let i = 0; i < count; i++) {
      const m = marksRef.current[i];
      m.age = m.life + 1;
      m.pos.set(0, -40, 0);
      if (inst) {
        scratchMat.compose(scratchHidden, scratchQuat.identity(), scratchTiny);
        inst.setMatrixAt(i, scratchMat);
      }
    }
    if (inst) {
      inst.instanceMatrix.needsUpdate = true;
    }
    lastSpawnPosRef.current.set(9999, 9999, 9999);
  }, [clearKey, scratchMat, scratchHidden, scratchQuat, scratchTiny]);

  useFrame((_, delta) => {
    const inst = meshRef.current;
    if (!inst) return;
    const dt = Math.min(0.05, delta);

    if (activeRef.current) {
      const dist = lastSpawnPosRef.current.distanceTo(skidPosRef.current);
      if (dist >= 0.42) {
        const m = marksRef.current[cursorRef.current % count];
        cursorRef.current += 1;
        m.pos.copy(skidPosRef.current);
        m.up.copy(skidNormalRef.current).normalize();
        m.fwd.copy(skidDirRef.current);
        // Project forward direction onto plane perpendicular to surface normal
        m.fwd.addScaledVector(m.up, -m.fwd.dot(m.up));
        if (m.fwd.lengthSq() < 1e-4) {
          m.fwd.set(0, 0, 1);
        } else {
          m.fwd.normalize();
        }
        m.age = 0;
        m.life = markLife;
        lastSpawnPosRef.current.copy(skidPosRef.current);
      }
    }

    for (let i = 0; i < count; i++) {
      const m = marksRef.current[i];
      m.age += dt;
      if (m.age >= m.life) {
        scratchMat.compose(scratchHidden, scratchQuat.identity(), scratchTiny);
        inst.setMatrixAt(i, scratchMat);
      } else {
        const fade = m.age <= fadeStart ? 1 : Math.max(0, 1 - (m.age - fadeStart) / (m.life - fadeStart));
        scratchUp.copy(m.up);
        scratchFwd.copy(m.fwd);
        scratchRight.crossVectors(scratchUp, scratchFwd).normalize();
        scratchMat.makeBasis(scratchRight, scratchUp, scratchFwd);
        scratchQuat.setFromRotationMatrix(scratchMat);
        scratchScale.set(fade, 1, 1);
        scratchMat.compose(m.pos, scratchQuat, scratchScale);
        inst.setMatrixAt(i, scratchMat);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, undefined, count]}
      raycast={() => null}
      frustumCulled={false}
    >
      <meshBasicMaterial
        color={isDirt ? '#ffffff' : color}
        map={dirtRutTex ?? undefined}
        transparent
        opacity={isDirt ? 0.85 : 0.72}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </instancedMesh>
  );
}

function computeGridSpawnPos(
  cfg: StuntArenaConfig,
  gridSlot: number,
  entrantCount: number,
): [number, number, number] {
  if (entrantCount <= 1 || gridSlot < 0) return cfg.spawnPos;
  const row = Math.floor(gridSlot / 2);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const fx = Math.sin(cfg.spawnYaw);
  const fz = Math.cos(cfg.spawnYaw);
  const rx = fz;
  const rz = -fx;
  return [
    cfg.spawnPos[0] - fx * (row * 3.4) + rx * (side * 1.85),
    cfg.spawnPos[1] + 0.35,
    cfg.spawnPos[2] - fz * (row * 3.4) + rz * (side * 1.85),
  ];
}

export function StuntBikeController() {
  const arenaId = useStuntStore((s) => s.arenaId);
  const characterId = useStuntStore((s) => s.characterId);
  const bikeId = useStuntStore((s) => s.bikeId);
  const resetNonce = useStuntStore((s) => s.resetNonce);
  const raceGridNonce = useStuntStore((s) => s.raceGridNonce);
  const moduleTeleportTarget = useStuntStore((s) => s.moduleTeleportTarget);
  const arenaCfg = STUNT_ARENAS[arenaId];

  const [riderPose, setRiderPose] = useState<CharacterPoseState>('ride_idle');

  const { get } = useThree();
  const { world, rapier } = useRapier();
  const bodyRef = useRef<RapierRigidBody>(null);
  const yawGroupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const riderGroupRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const qpStateRef = useRef<{
    phase: 'climb' | 'air' | 'descend';
    alpha: number;
    speed: number;
    x: number;
    entryYaw: number;
    spinDir: number;
    airY: number;
    airVy: number;
    launchVy: number;
    airTime: number;
  } | null>(null);
  const kickerLaunchCooldownRef = useRef(0);
  const visualGroundDropRef = useRef(0);

  const wheelSpinRef = useRef(0);
  const steerAngleRef = useRef(0);
  const rearTireWorldRef = useRef(
    new THREE.Vector3(arenaCfg.spawnPos[0], arenaCfg.spawnPos[1], arenaCfg.spawnPos[2] + 0.8),
  );
  const smokeExitDirRef = useRef(new THREE.Vector3(0, 0.2, 1));
  const smokeActiveRef = useRef(false);
  const roostIntensityRef = useRef(0);
  const skidPosRef = useRef(
    new THREE.Vector3(arenaCfg.spawnPos[0], arenaCfg.spawnPos[1], arenaCfg.spawnPos[2] + 0.8),
  );
  const skidNormalRef = useRef(new THREE.Vector3(0, 1, 0));
  const skidDirRef = useRef(new THREE.Vector3(0, 0, -1));
  const skidActiveRef = useRef(false);
  const smoothedSteerRef = useRef(0);

  // Dynamic motion state refs (never triggers per-frame React renders)
  const yawRef = useRef(arenaCfg.spawnYaw);
  const pitchRef = useRef(0); // + = wheelie nose up, - = stoppie
  const rollRef = useRef(0);
  const surfacePitchRef = useRef(0);
  const surfaceRollRef = useRef(0);
  const lapLeftLineRef = useRef(false);
  const speedRef = useRef(0);
  const airTimeRef = useRef(0);
  const wasAirborneRef = useRef(false);
  const wheelieDistFtRef = useRef(0);
  const wheelieStopHoldRef = useRef(0);
  const trickActiveRef = useRef<{ kind: StuntTrickKind | null; elapsed: number; duration: number }>({
    kind: null,
    elapsed: 0,
    duration: 0.72,
  });
  const bailTimerRef = useRef(0);
  const shakeTimerRef = useRef(0);
  const telemetryAccumRef = useRef(0);
  const comboTickAccumRef = useRef(0);
  const driftMultCooldownRef = useRef(0);
  const planarVelRef = useRef(new THREE.Vector2(0, 0));
  const driftSlipRadRef = useRef(0);
  const lastPoseRef = useRef<CharacterPoseState>('ride_idle');
  const wheelieHoldTimerRef = useRef(0);
  const riderDynamicsRef = useRef<RiderDynamics>({
    lean: 0,
    driftSlip: 0,
    isDrifting: false,
    wheeliePitch: 0,
    standingWheelie: false,
    steerAngle: 0,
    speedMps: 0,
  });
  const trackStationIdxRef = useRef<number | undefined>(undefined);
  const camPosSmoothRef = useRef(new THREE.Vector3(0, 3.6, 22));
  const camLookSmoothRef = useRef(new THREE.Vector3(0, 1.4, 12));
  const camGoalPosRef = useRef(new THREE.Vector3());
  const camGoalLookRef = useRef(new THREE.Vector3());
  const interpPosRef = useRef(new THREE.Vector3());
  const riderFocusRef = useRef(new THREE.Vector3());

  useEffect(() => {
    if (arenaId === 'stunt_lot') {
      registerArenaTerrainProbe(null);
      return undefined;
    }
    const probeRay = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    registerArenaTerrainProbe((x, z, refY) => {
      try {
        const startY = Math.max(refY + 45, 110);
        probeRay.origin.x = x;
        probeRay.origin.y = startY;
        probeRay.origin.z = z;
        const hit = world.castRay(
          probeRay,
          190,
          true,
          rapier.QueryFilterFlags.ONLY_FIXED,
        );
        if (!hit) return null;
        return startY - hit.timeOfImpact;
      } catch {
        return null;
      }
    });
    return () => {
      registerArenaTerrainProbe(null);
    };
  }, [world, rapier, arenaId]);

  useEffect(() => {
    resetStuntControls();
    return () => {
      resetStuntControls();
      stuntAudio.stopAll();
      const cam = get().camera;
      if (cam instanceof THREE.PerspectiveCamera && Math.abs(cam.fov - 50) > 0.1) {
        cam.fov = 50;
        cam.updateProjectionMatrix();
      }
    };
  }, [get]);

  // Instant snap to curated camera module starting mark when user clicks "Go & Film"
  useEffect(() => {
    if (!moduleTeleportTarget) return;
    const body = bodyRef.current;
    const { pos: tp, yaw: tpYaw } = moduleTeleportTarget;
    yawRef.current = tpYaw;
    pitchRef.current = 0;
    rollRef.current = 0;
    speedRef.current = 0;
    wheelieDistFtRef.current = 0;
    wheelieStopHoldRef.current = 0;
    planarVelRef.current.set(0, 0);
    driftSlipRadRef.current = 0;
    smoothedSteerRef.current = 0;
    smokeActiveRef.current = false;
    roostIntensityRef.current = 0;
    skidActiveRef.current = false;
    qpStateRef.current = null;
    kickerLaunchCooldownRef.current = 0;
    visualGroundDropRef.current = 0;
    if (body) {
      body.setTranslation({ x: tp[0], y: tp[1], z: tp[2] }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    localRiderPose.x = tp[0];
    localRiderPose.y = tp[1];
    localRiderPose.z = tp[2];
    localRiderPose.yaw = tpYaw;
    localRiderPose.pitch = 0;
    localRiderPose.roll = 0;
    localRiderPose.speed = 0;
    localRiderPose.airborne = false;
    localRiderPose.bailed = false;
    const activeId = useStuntStore.getState().activeCamModuleId;
    if (useStuntStore.getState().cameraMode === 'module' && activeId && activeId !== 'custom_tripod') {
      const mCfg = STUNT_CAMERA_MODULE_MAP[activeId];
      const zInit = mCfg.dollyZRange
        ? computeWheelieDollyZ(tp[2], tpYaw, mCfg.dollyZRange)
        : mCfg.tripodPos[2];
      camPosSmoothRef.current.set(mCfg.tripodPos[0], mCfg.tripodPos[1] + mCfg.camHeight, zInit);
      camLookSmoothRef.current.set(tp[0], tp[1] + 1.15, tp[2]);
    } else {
      const cfx = Math.sin(tpYaw);
      const cfz = Math.cos(tpYaw);
      camPosSmoothRef.current.set(tp[0] - cfx * 6.4, tp[1] + 3.1, tp[2] - cfz * 6.4);
      camLookSmoothRef.current.set(tp[0] + cfx * 3.5, tp[1] + 1.0, tp[2] + cfz * 3.5);
    }
  }, [moduleTeleportTarget]);

  // Snap upright cleanly when resetNonce increments, arena changes, bike changes, or race grid starts
  useEffect(() => {
    const body = bodyRef.current;
    const stateNow = useStuntStore.getState();
    const cfg = STUNT_ARENAS[stateNow.arenaId];
    const activeRace = stateNow.race;
    const spawnCoords =
      activeRace && activeRace.joined && activeRace.phase === 'countdown'
        ? computeGridSpawnPos(
            cfg,
            activeRace.localGridSlot,
            Object.keys(activeRace.entrants).length,
          )
        : cfg.spawnPos;
    yawRef.current = cfg.spawnYaw;
    pitchRef.current = 0;
    rollRef.current = 0;
    surfacePitchRef.current = 0;
    surfaceRollRef.current = 0;
    lapLeftLineRef.current = false;
    speedRef.current = 0;
    airTimeRef.current = 0;
    wasAirborneRef.current = false;
    wheelieDistFtRef.current = 0;
    wheelieStopHoldRef.current = 0;
    bailTimerRef.current = 0;
    driftMultCooldownRef.current = 0;
    planarVelRef.current.set(0, 0);
    driftSlipRadRef.current = 0;
    smoothedSteerRef.current = 0;
    smokeActiveRef.current = false;
    roostIntensityRef.current = 0;
    skidActiveRef.current = false;
    qpStateRef.current = null;
    kickerLaunchCooldownRef.current = 0;
    visualGroundDropRef.current = 0;
    trackStationIdxRef.current = undefined;
    trickActiveRef.current = { kind: null, elapsed: 0, duration: 0.72 };

    if (body) {
      body.setTranslation(
        { x: spawnCoords[0], y: spawnCoords[1], z: spawnCoords[2] },
        true,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    const cfx = Math.sin(cfg.spawnYaw);
    const cfz = Math.cos(cfg.spawnYaw);
    camPosSmoothRef.current.set(
      spawnCoords[0] - cfx * 6.4,
      spawnCoords[1] + 3.1,
      spawnCoords[2] - cfz * 6.4,
    );
    camLookSmoothRef.current.set(
      spawnCoords[0] + cfx * 3.5,
      spawnCoords[1] + 1.0,
      spawnCoords[2] + cfz * 3.5,
    );
    if (stateNow.arenaId !== 'stunt_lot') {
      clampTrackCameraPosition(
        stateNow.arenaId,
        camPosSmoothRef.current,
        camLookSmoothRef.current,
        {
          minClearance: 1.85,
          clampCorridor: true,
          checkSightline: true,
        },
      );
    }
  }, [resetNonce, arenaId, raceGridNonce]);

  useFrame((state, rawDelta) => {
    const body = bodyRef.current;
    const store = useStuntStore.getState();
    if (!body) return;

    const cfg = STUNT_ARENAS[store.arenaId];
    const dt = Math.min(0.05, rawDelta);
    if (!store.clipReviewOpen) {
      store.tickTimer(dt);
      store.tickLapTimer(dt);
    }

    const pos = body.translation();
    const vel = body.linvel();
    const bikeStats = BIKE_MODELS[store.bikeId];

    // Out-of-bounds / fall-through safety net
    if (pos.y < -10) {
      body.setTranslation(
        { x: cfg.spawnPos[0], y: cfg.spawnPos[1], z: cfg.spawnPos[2] },
        true,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      yawRef.current = cfg.spawnYaw;
      pitchRef.current = 0;
      rollRef.current = 0;
      speedRef.current = 0;
      wheelieStopHoldRef.current = 0;
      planarVelRef.current.set(0, 0);
      driftSlipRadRef.current = 0;
      trackStationIdxRef.current = undefined;
      return;
    }

    const isStuntLot = store.arenaId === 'stunt_lot';
    const isFlatTrack = store.arenaId === 'flat_track';
    const isLaguna = store.arenaId === 'laguna_seca';

    // Exact track centerline guide (strictly disabled in Stunt Lot 360° free roam)
    const trackGuide = !isStuntLot
      ? sampleTrackGuide(
          isFlatTrack ? 'flat_track' : 'laguna_seca',
          pos.x,
          pos.z,
          THREE.MathUtils.clamp(12 + Math.abs(speedRef.current) * 0.42, 12, 34),
          trackStationIdxRef.current,
        )
      : null;
    if (trackGuide) {
      trackStationIdxRef.current = trackGuide.stationIdx;
    }

    let posX = pos.x;
    let posY = pos.y;
    let posZ = pos.z;

    // True downward Rapier raycast for 3D elevation & banked turn support (flat ground, 14° oval, 52m Laguna Seca)
    const ray = new rapier.Ray(
      { x: posX, y: posY + 0.9, z: posZ },
      { x: 0, y: -1, z: 0 },
    );
    const hit = world.castRayAndGetNormal(ray, 2.8, true, undefined, undefined, undefined, body);
    const rawNorm = hit?.normal ?? { x: 0, y: 1, z: 0 };
    const hitNorm =
      rawNorm.y < 0
        ? { x: -rawNorm.x, y: -rawNorm.y, z: -rawNorm.z }
        : rawNorm;
    const hitGroundY = hit ? posY + 0.9 - hit.timeOfImpact : posY;

    // Anti-under-track vertical safety guard & reliable surface height/normal fallback
    let effectiveGroundY = hitGroundY;
    let effectiveNorm = hitNorm;
    if (trackGuide) {
      if (!hit || hitGroundY < trackGuide.surfaceY - 0.85) {
        effectiveGroundY = trackGuide.surfaceY;
        effectiveNorm = {
          x: trackGuide.normalX,
          y: trackGuide.normalY,
          z: trackGuide.normalZ,
        };
      } else {
        effectiveGroundY = Math.max(hitGroundY, trackGuide.surfaceY - 0.12);
      }

      if (posY < trackGuide.surfaceY - 0.35) {
        posY = trackGuide.surfaceY + 0.16;
        body.setTranslation({ x: posX, y: posY, z: posZ }, true);
        body.setLinvel({ x: vel.x, y: Math.max(0, vel.y), z: vel.z }, true);
      }
    }

    const groundGap = trackGuide
      ? Math.max(0, posY - effectiveGroundY)
      : hit
        ? posY - hitGroundY
        : 99;

    // Live Start/Finish lap crossing detection on track arenas
    if (!isStuntLot) {
      const dStart = Math.hypot(
        pos.x - cfg.startFinishPos[0],
        pos.z - cfg.startFinishPos[2],
      );
      if (dStart > cfg.lapRadius + 8) {
        lapLeftLineRef.current = true;
      } else if (
        lapLeftLineRef.current &&
        dStart <= cfg.lapRadius &&
        store.currentLapSeconds >= cfg.minLapSeconds
      ) {
        lapLeftLineRef.current = false;
        const prevLap = store.lapCount;
        store.recordLap();
        stuntAudio.playComboChime();
        const activeRace = useStuntStore.getState().race;
        if (
          activeRace &&
          activeRace.joined &&
          activeRace.phase === 'racing' &&
          prevLap + 1 >= activeRace.totalLaps
        ) {
          const finishTimeSec = (performance.now() - activeRace.startedAtMs) / 1000;
          announceLocalRaceFinish(finishTimeSec);
        }
      }
    }

    // Apply *Flat Rate Panic* carry-over buffs
    const torqueMul = store.tuningBuff === 'tuned_engine' ? 1.15 : 1.0;
    const wheelieStabilityMul = store.tuningBuff === 'fresh_tires' ? 1.2 : 1.0;

    // Bail recovery countdown
    if (store.isBailed) {
      bailTimerRef.current -= dt;
      smokeActiveRef.current = false;
      roostIntensityRef.current = 0;
      if (bailTimerRef.current <= 0) {
        pitchRef.current = 0;
        rollRef.current = 0;
        speedRef.current *= 0.25;
        store.clearBailFlag();
      }
    }

    const raceCountdownLocked = Boolean(
      store.race && store.race.joined && store.race.phase === 'countdown',
    );
    const canControl =
      store.runActive &&
      !store.runFinished &&
      !store.isBailed &&
      !raceCountdownLocked &&
      !store.clipReviewOpen;
    if (raceCountdownLocked) {
      body.setLinvel({ x: 0, y: vel.y, z: 0 }, true);
    }
    const autoThrottle = store.autoGas && stuntControls.brake < 0.05 ? 0.92 : 0;
    const throttle = canControl ? Math.max(stuntControls.throttle, autoThrottle) : 0;
    const brake = canControl ? stuntControls.brake : 0;
    const steerInput = canControl ? stuntControls.steer : 0;
    const pitchInput = canControl ? stuntControls.pitch : 0;
    const burnoutHeld = canControl && stuntControls.burnout;

    // Auto-drop wheelie toggle only when initiating a drift (keep active on brake for slow-crawl / balance holds!)
    let wheelieToggled = canControl && store.wheelieActive;
    if (wheelieToggled && burnoutHeld) {
      store.setWheelieActive(false);
      wheelieToggled = false;
      wheelieStopHoldRef.current = 0;
    }

    // Smooth steering for fluid keyboard taps and analog slider curves
    const steerRate = Math.abs(steerInput) > 0.01 ? 9.5 : 14.5;
    smoothedSteerRef.current = THREE.MathUtils.lerp(
      smoothedSteerRef.current,
      steerInput,
      Math.min(1, dt * steerRate),
    );
    const smoothSteer = Math.abs(smoothedSteerRef.current) < 0.01 ? 0 : smoothedSteerRef.current;

    // Tick kicker launch cooldown
    kickerLaunchCooldownRef.current = Math.max(0, kickerLaunchCooldownRef.current - dt);

    // Check analytical kicker ramp contact in Stunt Lot (when not in Quarter-Pipe transition)
    const kickerContact =
      isStuntLot && !qpStateRef.current && kickerLaunchCooldownRef.current <= 0
        ? sampleStuntKickerContact(posX, posZ, yawRef.current, bikeStats.wheelbase)
        : null;
    const onKickerRamp = Boolean(
      kickerContact &&
        !kickerContact.pastLip &&
        posY <= kickerContact.centerY + 0.55 &&
        (!wasAirborneRef.current || vel.y <= 1.5),
    );

    if (onKickerRamp && kickerContact) {
      effectiveGroundY = kickerContact.centerY;
      surfacePitchRef.current = THREE.MathUtils.lerp(
        surfacePitchRef.current,
        kickerContact.pitch,
        Math.min(1, dt * 24),
      );
    }

    // Check Quarter-Pipe #261 entry when approaching straight into the ramp
    const fxEntry = Math.sin(yawRef.current);
    const fzEntry = Math.cos(yawRef.current);
    let qpActive = false;
    let airborne = false;

    if (isStuntLot && !store.isBailed) {
      if (
        !qpStateRef.current &&
        !wasAirborneRef.current &&
        Math.abs(posX) <= QP_HALF_WIDTH - 0.1 &&
        posZ <= QP_BASE_Z + 0.1 &&
        posZ >= QP_COPING_Z - 0.25 &&
        -fzEntry > 0.55 &&
        speedRef.current >= 4.0
      ) {
        if (store.wheelieActive) {
          store.setWheelieActive(false);
          wheelieToggled = false;
        }
        qpStateRef.current = {
          phase: 'climb',
          alpha: quarterPipeAlphaFromZ(posZ),
          speed: Math.max(5.5, speedRef.current),
          x: THREE.MathUtils.clamp(posX, -(QP_HALF_WIDTH - 0.2), QP_HALF_WIDTH - 0.2),
          entryYaw: yawRef.current,
          spinDir: smoothSteer >= 0 ? 1 : -1,
          airY: QP_HEIGHT,
          airVy: 0,
          launchVy: 0,
          airTime: 0,
        };
      }
    }

    // Grounded check via true Rapier raycast (launches cleanly off stunt kickers, stays planted on 18% Corkscrew drop)
    const launchingUp = isStuntLot && !onKickerRamp && vel.y > 3.6;
    airborne = onKickerRamp
      ? false
      : trackGuide
        ? groundGap > 0.65
        : !hit || groundGap > 0.45 || launchingUp;

    const qp = qpStateRef.current;
    if (qp && isStuntLot && !store.isBailed) {
      qpActive = true;
      smokeActiveRef.current = false;
      roostIntensityRef.current = 0;
      skidActiveRef.current = false;

      if (qp.phase === 'climb') {
        const theta = Math.atan2(QP_HEIGHT * Math.sin(qp.alpha), 2.35 * Math.cos(qp.alpha));
        qp.speed += (throttle * 6.5 - 13.25 * Math.sin(theta) * 0.55) * dt;
        qp.alpha += (qp.speed / QP_ARC_RADIUS) * dt;
        qp.x = THREE.MathUtils.clamp(
          qp.x - smoothSteer * 1.6 * dt,
          -(QP_HALF_WIDTH - 0.2),
          QP_HALF_WIDTH - 0.2,
        );

        if (qp.alpha >= Math.PI * 0.5) {
          qp.phase = 'air';
          qp.alpha = Math.PI * 0.5;
          qp.launchVy = THREE.MathUtils.clamp(qp.speed * 0.98, 6.0, 12.5);
          qp.airVy = qp.launchVy;
          qp.airY = QP_HEIGHT;
          qp.airTime = 0;
          airTimeRef.current = 0;
          wasAirborneRef.current = true;
          airborne = true;
        } else if (qp.speed < 0.8) {
          qp.phase = 'descend';
          qp.speed = 3.0;
          yawRef.current = 0;
        } else {
          const p = sampleQuarterPipePose(qp.alpha, 'climb');
          posX = qp.x;
          posY = p.y;
          posZ = p.z;
          effectiveGroundY = p.y;
          surfacePitchRef.current = p.pitch;
          pitchRef.current = 0;
          rollRef.current = 0;
          yawRef.current = Math.PI;
          speedRef.current = qp.speed;
          airborne = false;
          wasAirborneRef.current = false;
        }
      }

      if (qp.phase === 'air') {
        airborne = true;
        qp.airTime += dt;
        airTimeRef.current += dt;
        qp.airVy -= 13.25 * dt;
        qp.airY += qp.airVy * dt;
        const estDur = Math.max(0.6, (2 * qp.launchVy) / 13.25);
        const au = THREE.MathUtils.clamp(qp.airTime / estDur, 0, 1);
        const arc = 4 * au * (1 - au);
        qp.x = THREE.MathUtils.clamp(
          qp.x - smoothSteer * 1.4 * dt,
          -(QP_HALF_WIDTH - 0.2),
          QP_HALF_WIDTH - 0.2,
        );
        posX = qp.x;
        posZ = QP_COPING_Z + 0.35 * arc;
        posY = Math.max(QP_HEIGHT, qp.airY);
        effectiveGroundY = 0;
        const smoothAu = au * au * (3 - 2 * au);
        yawRef.current = Math.PI + qp.spinDir * smoothAu * Math.PI;
        surfacePitchRef.current = THREE.MathUtils.lerp(Math.PI * 0.48, -Math.PI * 0.48, au);
        pitchRef.current = 0;
        rollRef.current = 0;
        speedRef.current = Math.abs(qp.airVy);

        if (qp.airY <= QP_HEIGHT && qp.airVy < 0) {
          qp.phase = 'descend';
          qp.alpha = Math.PI * 0.5;
          qp.speed = Math.max(7.0, Math.abs(qp.airVy) * 0.95);
          yawRef.current = 0;
          store.addComboPoints(Math.round(airTimeRef.current * 300), 'QUARTER-PIPE 180°!', true);
          stuntAudio.playLandingThud(Math.min(1, airTimeRef.current));
          stuntAudio.playComboChime();
          store.bankCombo();
          wasAirborneRef.current = false;
          airTimeRef.current = 0;
          trickActiveRef.current.kind = null;
          airborne = false;
        }
      }

      if (qp.phase === 'descend') {
        const theta = Math.atan2(QP_HEIGHT * Math.sin(qp.alpha), 2.35 * Math.cos(qp.alpha));
        qp.speed = Math.min(18.5, qp.speed + (13.25 * Math.sin(theta) * 0.65 + throttle * 5.0) * dt);
        qp.alpha -= (qp.speed / QP_ARC_RADIUS) * dt;
        airborne = false;

        if (qp.alpha <= 0) {
          qpStateRef.current = null;
          posX = qp.x;
          posY = 0.02;
          posZ = QP_BASE_Z + 0.08;
          effectiveGroundY = 0;
          yawRef.current = 0;
          surfacePitchRef.current = 0;
          pitchRef.current = 0;
          rollRef.current = 0;
          planarVelRef.current.set(0, qp.speed);
          speedRef.current = qp.speed;
          body.setTranslation({ x: posX, y: posY, z: posZ }, true);
          body.setLinvel({ x: 0, y: 0, z: qp.speed }, true);
        } else {
          const p = sampleQuarterPipePose(qp.alpha, 'descend');
          posX = qp.x;
          posY = p.y;
          posZ = p.z;
          effectiveGroundY = p.y;
          surfacePitchRef.current = p.pitch;
          pitchRef.current = 0;
          rollRef.current = 0;
          yawRef.current = 0;
          speedRef.current = qp.speed;
          body.setTranslation({ x: posX, y: posY, z: posZ }, true);
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      } else {
        body.setTranslation({ x: posX, y: posY, z: posZ }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      // Keep unused ref happy
      void fxEntry;
    }

    if (!qpActive) {
      if (airborne) {
        airTimeRef.current += dt;
        wasAirborneRef.current = true;
      } else if (wasAirborneRef.current) {
        // Landing evaluation
        wasAirborneRef.current = false;
        const pitchDegAbs = Math.abs(THREE.MathUtils.radToDeg(pitchRef.current));
        const baseTol = 35 + ((bikeStats.wheelieStat - 70) * 0.25) * wheelieStabilityMul;
        const finishingFlip =
          trickActiveRef.current.kind === 'flip' &&
          trickActiveRef.current.elapsed < trickActiveRef.current.duration * 0.85;

        if (airTimeRef.current > 0.42) {
          if (pitchDegAbs > baseTol || finishingFlip) {
            const roast = getStuntBailRoastBark(store.characterId, store.bailCount + 1);
            store.registerBail(roast.text, roast.speaker);
            stuntAudio.playBailCrash();
            bailTimerRef.current = 2.0;
            shakeTimerRef.current = 0.45;
            speedRef.current *= 0.2;
          } else {
            store.addComboPoints(Math.round(airTimeRef.current * 260), 'CLEAN LANDING!', true);
            stuntAudio.playLandingThud(Math.min(1, airTimeRef.current));
            stuntAudio.playComboChime();
            store.bankCombo();
          }
        }
        trickActiveRef.current.kind = null;
        airTimeRef.current = 0;
      }
    }

    // Consume airborne trick input
    if (stuntControls.trickQueue) {
      const q = stuntControls.trickQueue;
      stuntControls.trickQueue = null;
      if (airborne && !store.isBailed && !trickActiveRef.current.kind) {
        trickActiveRef.current = {
          kind: q,
          elapsed: 0,
          duration: q === 'flip' ? 0.68 : 0.62,
        };
        const bonus = Math.round((q === 'flip' ? 450 : q === 'superman' ? 360 : 300) * (bikeStats.airControlStat / 80));
        const label = q === 'flip' ? 'BACKFLIP!' : q === 'superman' ? 'SUPERMAN SEAT GRAB!' : 'TAIL WHIP!';
        store.addComboPoints(bonus, label, true);
      }
    }

    // Burnout Pit & Parked Drift Car Orbit detection (only inside Back Stunt Lot)
    const distPit = Math.hypot(pos.x - BURNOUT_PIT_CENTER.x, pos.z - BURNOUT_PIT_CENTER.y);
    const inPit = isStuntLot && distPit <= BURNOUT_PIT_RADIUS && !airborne;
    const distDriftCar = Math.hypot(pos.x - DRIFT_CAR_CENTER.x, pos.z - DRIFT_CAR_CENTER.y);
    const nearCar = isStuntLot && distDriftCar <= DRIFT_CAR_ORBIT_RADIUS && !airborne;

    // Arena-scaled arcade propulsion + punchy V-twin low-end + all-in-one drift / wheelie cruise
    const maxForwardSpeed =
      (cfg.baseTopSpeedMps +
        ((bikeStats.topSpeedStat - 80) / 100) * 10.0 +
        (bikeStats.torqueStat / 100) * 4.0) *
      torqueMul;
    const accelRate = (cfg.baseAccelRate + (bikeStats.torqueStat / 100) * 9.5) * torqueMul;
    const lowEndPunch = THREE.MathUtils.lerp(
      1.48,
      1.0,
      THREE.MathUtils.clamp(Math.abs(speedRef.current) / (maxForwardSpeed * 0.45), 0, 1),
    );

    const fx = Math.sin(yawRef.current);
    const fz = Math.cos(yawRef.current);
    let isDonutBurnout = false;
    let isPowersliding = false;
    let hardLaunchSpin = false;

    if (qpActive) {
      // Quarter-pipe state machine drives exact pose & velocity
    } else if (!airborne && !store.isBailed) {
      const curSpeed = Math.hypot(vel.x, vel.z);
      const planarSpeed = vel.x * fx + vel.z * fz;
      speedRef.current = planarSpeed;

      // Project surface normal into bike's local forward/right frame for banking/slope tilt
      if (!onKickerRamp) {
        const localSlopeFwd = fx * effectiveNorm.x + fz * effectiveNorm.z;
        surfacePitchRef.current = THREE.MathUtils.lerp(
          surfacePitchRef.current,
          THREE.MathUtils.clamp(-Math.asin(THREE.MathUtils.clamp(localSlopeFwd, -0.95, 0.95)), -1.52, 1.52),
          Math.min(1, dt * 14),
        );
      }
      const rx = fz;
      const rz = -fx;
      const localBankRight = rx * effectiveNorm.x + rz * effectiveNorm.z;
      surfaceRollRef.current = THREE.MathUtils.lerp(
        surfaceRollRef.current,
        THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(localBankRight, -0.8, 0.8)), -0.4, 0.4),
        Math.min(1, dt * 8),
      );

      const dirtAutoSlide = isFlatTrack && curSpeed > 10.0 && Math.abs(smoothSteer) > 0.2 && throttle > 0.1;
      const wantsDonut =
        burnoutHeld &&
        ((inPit && curSpeed <= 4.5 && Math.abs(smoothSteer) < 0.25) ||
          (brake > 0.15 && curSpeed <= 5.0));

      if (wantsDonut) {
        // Stationary / low-speed burnout pit donut lock
        isDonutBurnout = true;
        speedRef.current = THREE.MathUtils.lerp(speedRef.current, 2.4, dt * 6);
        yawRef.current += (smoothSteer !== 0 ? smoothSteer : 1) * 3.0 * dt;
        const nfx = Math.sin(yawRef.current);
        const nfz = Math.cos(yawRef.current);
        planarVelRef.current.set(nfx * speedRef.current, nfz * speedRef.current);
        driftSlipRadRef.current = THREE.MathUtils.lerp(
          driftSlipRadRef.current,
          0.45 * (smoothSteer !== 0 ? smoothSteer : 1),
          dt * 6,
        );
        smokeActiveRef.current = true;
        roostIntensityRef.current = 1.0;
      } else if (burnoutHeld || dirtAutoSlide) {
        // All-in-one rolling powerslide drift (slower & tighter in Stunt Lot for orbiting the Ranger Tremor!)
        isPowersliding = true;
        const driftThrottle = Math.max(throttle, isStuntLot ? 0.72 : 0.88);
        const driftAccelScale = isStuntLot ? 0.58 : 0.90;
        const driftCap = isStuntLot
          ? throttle > 0.1
            ? Math.min(15.0, maxForwardSpeed * 0.52)
            : Math.min(10.5, maxForwardSpeed * 0.37)
          : throttle > 0.1
            ? maxForwardSpeed * 0.82
            : maxForwardSpeed * 0.66;
        const driftSpeedFactor = THREE.MathUtils.clamp(curSpeed / 5.5, 0.52, 1.0);
        const turnRate =
          ((isStuntLot ? 2.15 : isFlatTrack ? 1.85 : 1.95) + (bikeStats.driftStat / 100) * 0.42) *
          driftSpeedFactor;
        yawRef.current += smoothSteer * turnRate * dt;
        const nextFx = Math.sin(yawRef.current);
        const nextFz = Math.cos(yawRef.current);
        const nextRx = nextFz;
        const nextRz = -nextFx;
        const curFwd = vel.x * nextFx + vel.z * nextFz;
        const curRight = vel.x * nextRx + vel.z * nextRz;
        let nextFwd: number;
        if (brake > 0.05) {
          nextFwd = Math.max(4.5, curFwd - brake * 18 * dt);
        } else if (curFwd > driftCap) {
          nextFwd = THREE.MathUtils.lerp(curFwd, driftCap, Math.min(1, dt * 3.2));
        } else {
          nextFwd = Math.min(
            driftCap,
            Math.max(curFwd, 0) + driftThrottle * accelRate * lowEndPunch * driftAccelScale * dt,
          );
        }
        const driftLatGrip = isFlatTrack ? 2.1 : isStuntLot ? 2.25 : 2.6;
        const nextRight = curRight * Math.exp(-driftLatGrip * dt);
        planarVelRef.current.set(
          nextFx * nextFwd + nextRx * nextRight,
          nextFz * nextFwd + nextRz * nextRight,
        );
        const velAngle = Math.atan2(planarVelRef.current.x, planarVelRef.current.y);
        let slip = yawRef.current - velAngle;
        while (slip > Math.PI) slip -= Math.PI * 2;
        while (slip < -Math.PI) slip += Math.PI * 2;
        driftSlipRadRef.current = THREE.MathUtils.clamp(slip, -1.25, 1.25);
        speedRef.current = nextFwd;
        smokeActiveRef.current = true;
        roostIntensityRef.current = THREE.MathUtils.clamp(
          0.72 + Math.abs(driftSlipRadRef.current) * 0.45,
          0.72,
          1.0,
        );
      } else {
        // Normal grip riding + slow-crawl / balance-point wheelie assist
        const minSteerStrength = wheelieToggled ? 0.45 : 0.28;
        const steerStrength =
          THREE.MathUtils.clamp(Math.abs(speedRef.current) / 6.5, minSteerStrength, 1.0) *
          (speedRef.current < -0.2 ? -1 : 1);
        const highSpeedDamp = THREE.MathUtils.lerp(
          1.0,
          0.56,
          THREE.MathUtils.clamp((Math.abs(speedRef.current) - 24) / 36, 0, 1),
        );
        const turnRate =
          ((isLaguna ? 1.55 : 1.95) + (bikeStats.airControlStat / 100) * 0.65) *
          steerStrength *
          highSpeedDamp;
        yawRef.current += smoothSteer * turnRate * dt;

        const nextFx = Math.sin(yawRef.current);
        const nextFz = Math.cos(yawRef.current);
        const nextRx = nextFz;
        const nextRz = -nextFx;
        const curFwd = vel.x * nextFx + vel.z * nextFz;
        const curRight = vel.x * nextRx + vel.z * nextRz;
        let nextFwd = curFwd;

        if (wheelieToggled) {
          const wheelieCrawlSpeed = 3.8;
          const wheelieMaxSpeed = isStuntLot
            ? Math.min(13.2, maxForwardSpeed * 0.48)
            : maxForwardSpeed * 0.62;

          if (brake > 0.05) {
            nextFwd = Math.max(0, curFwd - brake * 16 * dt);
            if (nextFwd < 0.7) {
              wheelieStopHoldRef.current += dt;
            }
          } else if (throttle > 0.05) {
            wheelieStopHoldRef.current = 0;
            nextFwd = Math.min(
              wheelieMaxSpeed,
              Math.max(curFwd, 0) + throttle * accelRate * 0.56 * lowEndPunch * dt,
            );
          } else if (wheelieStopHoldRef.current > 0.04 || curFwd < 0.65) {
            // Balance-point stop hold: release brake and float stationary for video capture
            nextFwd = curFwd * Math.exp(-5.0 * dt);
            wheelieStopHoldRef.current += dt;
          } else if (curFwd < wheelieCrawlSpeed) {
            nextFwd = Math.min(
              wheelieCrawlSpeed,
              curFwd + accelRate * 0.45 * dt,
            );
          } else {
            nextFwd = THREE.MathUtils.lerp(curFwd, wheelieCrawlSpeed, Math.min(1, dt * 1.9));
          }

          if (wheelieStopHoldRef.current >= 4.5) {
            store.setWheelieActive(false);
            wheelieToggled = false;
            wheelieStopHoldRef.current = 0;
          }
        } else {
          wheelieStopHoldRef.current = 0;
          if (brake > 0.05) {
            if (curFwd > 0.8) {
              nextFwd = Math.max(0, curFwd - brake * (isLaguna ? 42 : 30) * dt);
            } else {
              nextFwd = Math.max(isStuntLot ? -7.5 : -1.2, curFwd - brake * 12 * dt);
            }
          } else if (throttle > 0.05) {
            nextFwd = Math.min(
              maxForwardSpeed,
              curFwd + throttle * accelRate * lowEndPunch * dt,
            );
          } else {
            const coastRate = isLaguna ? 0.95 : 1.7;
            nextFwd = curFwd * Math.exp(-coastRate * dt);
          }
        }

        // Rubber-chirp smoke & skid marks on hard launch holeshot
        hardLaunchSpin = throttle > 0.7 && curSpeed > 0.6 && curSpeed < 6.0;
        smokeActiveRef.current = hardLaunchSpin;
        if (hardLaunchSpin) {
          roostIntensityRef.current = 0.88;
        } else if (isFlatTrack && throttle > 0.45 && curSpeed > 2.2) {
          roostIntensityRef.current = THREE.MathUtils.clamp(
            0.26 + (throttle - 0.45) * 0.58,
            0.26,
            0.58,
          );
        } else {
          roostIntensityRef.current = 0;
        }

        const latGrip = isLaguna ? 13.0 : isFlatTrack ? 7.5 : 11.0;
        const nextRight = curRight * Math.exp(-latGrip * dt);
        planarVelRef.current.set(
          nextFx * nextFwd + nextRx * nextRight,
          nextFz * nextFwd + nextRz * nextRight,
        );
        speedRef.current = nextFwd;
        driftSlipRadRef.current = THREE.MathUtils.lerp(driftSlipRadRef.current, 0, Math.min(1, dt * 10));
      }

      // Arcade Turn Assist, Anti-Wrong-Way Guard & Seamless Lateral Track Containment
      if (trackGuide && canControl && !store.isBailed) {
        const edgeDist = Math.min(
          trackGuide.latOffset - trackGuide.minLat,
          trackGuide.maxLat - trackGuide.latOffset,
        );

        if (store.trackAssist) {
          const lookErr = wrapAngleRad(trackGuide.lookaheadYaw - yawRef.current);
          const assistSpeedFactor = THREE.MathUtils.clamp(Math.abs(speedRef.current) / 10, 0, 1);
          const manualHold = Math.min(1, Math.abs(smoothSteer));
          let assistScale = THREE.MathUtils.lerp(1.0, 0.38, manualHold);
          if (edgeDist < 2.2) {
            const edgeBoost = 1.0 - THREE.MathUtils.clamp(edgeDist / 2.2, 0, 1);
            assistScale = Math.max(assistScale, THREE.MathUtils.lerp(0.38, 1.0, edgeBoost));
          }
          yawRef.current +=
            THREE.MathUtils.clamp(lookErr, -1.1, 1.1) *
            (isLaguna ? 2.45 : 2.05) *
            assistSpeedFactor *
            assistScale *
            dt;
        }

        // Anti-Wrong-Way / No-Turn-Around Guard (allows big dirt broadslides, prevents spinning backwards)
        let headingErr = wrapAngleRad(yawRef.current - trackGuide.fwdYaw);
        const maxYawDev = isFlatTrack ? 1.18 : 1.02;
        if (Math.abs(headingErr) > maxYawDev) {
          yawRef.current = trackGuide.fwdYaw + Math.sign(headingErr) * maxYawDev;
          headingErr = Math.sign(headingErr) * maxYawDev;
        }
        if (Math.abs(headingErr) > 0.78 && Math.abs(speedRef.current) > 4.0) {
          yawRef.current -= headingErr * Math.min(1, 2.2 * dt);
        }

        // Soft edge cushion within 1.5m of either rail
        const softInner = trackGuide.minLat + 1.5;
        const softOuter = trackGuide.maxLat - 1.5;
        if (trackGuide.latOffset < softInner || trackGuide.latOffset > softOuter) {
          const isHighSide = trackGuide.latOffset > softOuter;
          const pen = isHighSide
            ? (trackGuide.latOffset - softOuter) / 1.5
            : (softInner - trackGuide.latOffset) / 1.5;
          const penClamped = THREE.MathUtils.clamp(pen, 0, 1);
          const vLat =
            planarVelRef.current.x * trackGuide.rightX +
            planarVelRef.current.y * trackGuide.rightZ;
          const pushingOut = isHighSide ? vLat > 0 : vLat < 0;
          if (pushingOut) {
            const damp = vLat * penClamped * Math.min(1, dt * 6.5);
            planarVelRef.current.x -= trackGuide.rightX * damp;
            planarVelRef.current.y -= trackGuide.rightZ * damp;
          }
          const hErrNow = wrapAngleRad(trackGuide.fwdYaw - yawRef.current);
          yawRef.current += hErrNow * penClamped * Math.min(1, dt * 3.8);
        }

        // Hard lateral containment: riders cannot leave the track surface
        if (trackGuide.latOffset < trackGuide.minLat || trackGuide.latOffset > trackGuide.maxLat) {
          const clampedLat = THREE.MathUtils.clamp(
            trackGuide.latOffset,
            trackGuide.minLat,
            trackGuide.maxLat,
          );
          const hitHighSide = trackGuide.latOffset > trackGuide.maxLat;
          posX = trackGuide.centerX + trackGuide.rightX * clampedLat;
          posZ = trackGuide.centerZ + trackGuide.rightZ * clampedLat;
          posY = Math.max(posY, trackGuide.surfaceY + 0.14);
          body.setTranslation({ x: posX, y: posY, z: posZ }, true);

          const vFwd =
            planarVelRef.current.x * trackGuide.fwdX +
            planarVelRef.current.y * trackGuide.fwdZ;
          const vRight =
            planarVelRef.current.x * trackGuide.rightX +
            planarVelRef.current.y * trackGuide.rightZ;
          const safeFwd = Math.max(0, vFwd) * 0.95;
          const safeRight = hitHighSide ? Math.min(-1.2, vRight) : Math.max(1.2, vRight);
          planarVelRef.current.set(
            trackGuide.fwdX * safeFwd + trackGuide.rightX * safeRight,
            trackGuide.fwdZ * safeFwd + trackGuide.rightZ * safeRight,
          );
          speedRef.current = safeFwd;
          const hErrClamp = wrapAngleRad(trackGuide.fwdYaw - yawRef.current);
          yawRef.current += hErrClamp * Math.min(1, dt * 2.5);
        }
      }

      // Slope-tangent vertical velocity keeps bike smoothly glued to kicker ramps, hills, banking & The Corkscrew drop!
      let finalVy: number;
      if (onKickerRamp && kickerContact) {
        const rampSpeed = planarVelRef.current.x * fx + planarVelRef.current.y * fz;
        const kickerVy = rampSpeed * Math.tan(kickerContact.pitch);
        if (kickerContact.nearLip && kickerContact.movingTowardLip && rampSpeed > 4.5) {
          finalVy = Math.max(kickerVy * 1.15, rampSpeed * KICKER_LIP_SLOPE_TAN * 1.15);
          kickerLaunchCooldownRef.current = 0.25;
        } else {
          const stickBias = (kickerContact.centerY - posY) * 14.0;
          finalVy = kickerVy + stickBias;
        }
      } else {
        const slopeVy =
          -(planarVelRef.current.x * effectiveNorm.x + planarVelRef.current.y * effectiveNorm.z) /
          Math.max(0.45, effectiveNorm.y);
        const stickBias =
          groundGap > 0.14 ? -Math.min(3.5, (groundGap - 0.14) * 12.0) : 0;
        finalVy = isStuntLot && vel.y > 2.2 ? vel.y : slopeVy + stickBias;
      }

      body.setLinvel(
        {
          x: planarVelRef.current.x,
          y: finalVy,
          z: planarVelRef.current.y,
        },
        true,
      );
    } else {
      smokeActiveRef.current = false;
      roostIntensityRef.current = 0;
      driftSlipRadRef.current = THREE.MathUtils.lerp(driftSlipRadRef.current, 0, Math.min(1, dt * 6));
      if (isStuntLot) {
        const velPitch = THREE.MathUtils.clamp(
          Math.atan2(vel.y, Math.max(6, Math.hypot(vel.x, vel.z))),
          -0.5,
          0.5,
        );
        surfacePitchRef.current = THREE.MathUtils.lerp(surfacePitchRef.current, velPitch, Math.min(1, dt * 5));
      } else {
        surfacePitchRef.current = THREE.MathUtils.lerp(surfacePitchRef.current, 0, Math.min(1, dt * 4));
      }
      surfaceRollRef.current = THREE.MathUtils.lerp(surfaceRollRef.current, 0, Math.min(1, dt * 4));
      const airTurn = 1.65 * (bikeStats.airControlStat / 85);
      yawRef.current += smoothSteer * airTurn * dt;
      let airVx = vel.x;
      let airVy = vel.y;
      let airVz = vel.z;
      if (trackGuide) {
        const headingErr = wrapAngleRad(yawRef.current - trackGuide.fwdYaw);
        const maxYawDev = isFlatTrack ? 1.18 : 1.02;
        if (Math.abs(headingErr) > maxYawDev) {
          yawRef.current = trackGuide.fwdYaw + Math.sign(headingErr) * maxYawDev;
        }
        if (trackGuide.latOffset < trackGuide.minLat || trackGuide.latOffset > trackGuide.maxLat) {
          const clampedLat = THREE.MathUtils.clamp(
            trackGuide.latOffset,
            trackGuide.minLat,
            trackGuide.maxLat,
          );
          posX = trackGuide.centerX + trackGuide.rightX * clampedLat;
          posZ = trackGuide.centerZ + trackGuide.rightZ * clampedLat;
          const vFwd = airVx * trackGuide.fwdX + airVz * trackGuide.fwdZ;
          const safeFwd = Math.max(0, vFwd) * 0.95;
          const pushIn = trackGuide.latOffset > trackGuide.maxLat ? -1.2 : 1.2;
          airVx = trackGuide.fwdX * safeFwd + trackGuide.rightX * pushIn;
          airVz = trackGuide.fwdZ * safeFwd + trackGuide.rightZ * pushIn;
          body.setTranslation({ x: posX, y: Math.max(posY, trackGuide.surfaceY + 0.16), z: posZ }, true);
          body.setLinvel({ x: airVx, y: Math.max(0, airVy), z: airVz }, true);
          posY = Math.max(posY, trackGuide.surfaceY + 0.16);
          airVy = Math.max(0, airVy);
        } else if (posY < trackGuide.surfaceY + 0.08) {
          posY = trackGuide.surfaceY + 0.16;
          airVy = Math.max(0, airVy);
          body.setTranslation({ x: posX, y: posY, z: posZ }, true);
          body.setLinvel({ x: airVx, y: airVy, z: airVz }, true);
        }
      }
      speedRef.current = Math.hypot(airVx, airVz);
      planarVelRef.current.set(airVx, airVz);
    }

    const activeDrift =
      isPowersliding &&
      (Math.abs(THREE.MathUtils.radToDeg(driftSlipRadRef.current)) > 8 || Math.abs(smoothSteer) > 0.12);

    // Spring-damped wheelie/stoppie pitch & lean roll (clamp auto-wheelie airborne for clean ramp landings!)
    const effectivePitchInput = wheelieToggled ? 1 : pitchInput;
    const rawWheelieTarget = 0.54 + (bikeStats.wheelieStat / 100) * 0.14;
    const balancePointHold = wheelieToggled && !airborne && Math.abs(speedRef.current) < 1.2;
    const targetPitch =
      effectivePitchInput > 0.1
        ? airborne && wheelieToggled
          ? 0.36
          : balancePointHold
            ? rawWheelieTarget + 0.12 + Math.sin(state.clock.elapsedTime * 4.5) * 0.032
            : rawWheelieTarget
        : effectivePitchInput < -0.1
          ? -0.34
          : 0;
    const pitchResponse = (airborne ? 5.2 : 6.4) * wheelieStabilityMul;
    pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, targetPitch, Math.min(1, dt * pitchResponse));

    const leanScale = Math.min(1, Math.abs(speedRef.current) / 10);
    const baseRoll = -smoothSteer * 0.42 * (airborne ? 0.55 : leanScale);
    const targetRoll = isPowersliding
      ? THREE.MathUtils.clamp(baseRoll - Math.sign(driftSlipRadRef.current || smoothSteer || 1) * 0.16, -0.62, 0.62)
      : baseRoll;
    rollRef.current = THREE.MathUtils.lerp(rollRef.current, targetRoll, Math.min(1, dt * 8));

    // Wheel spin & fork counter-steer visual refs
    wheelSpinRef.current += (speedRef.current / Math.max(0.2, bikeStats.wheelRadiusRear)) * dt;
    if (isDonutBurnout) {
      wheelSpinRef.current += 22 * dt;
    } else if (isPowersliding) {
      wheelSpinRef.current += 16 * dt;
    }
    const desiredFork = isPowersliding
      ? THREE.MathUtils.clamp(-driftSlipRadRef.current * 0.55, -0.45, 0.45)
      : smoothSteer * 0.36;
    steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, desiredFork, Math.min(1, dt * 12));

    // Trick visual spin offsets & combo accumulation
    let trickPitchAdd = 0;
    let trickYawAdd = 0;
    let riderLeanAdd = 0;
    if (trickActiveRef.current.kind) {
      trickActiveRef.current.elapsed += dt;
      const t = Math.min(1, trickActiveRef.current.elapsed / trickActiveRef.current.duration);
      if (trickActiveRef.current.kind === 'flip') {
        trickPitchAdd = t * Math.PI * 2;
      } else if (trickActiveRef.current.kind === 'whip') {
        trickYawAdd = Math.sin(t * Math.PI) * 1.35;
      } else if (trickActiveRef.current.kind === 'superman') {
        riderLeanAdd = -Math.sin(t * Math.PI) * 0.95;
      }
      if (t >= 1) {
        trickActiveRef.current.kind = null;
      }
    }

    // Visual ground drop so tires sit flush on sloped ramps without capsule-lift floating
    const targetGroundDrop =
      !airborne && !qpActive ? THREE.MathUtils.clamp(posY - effectiveGroundY, 0, 0.38) : 0;
    visualGroundDropRef.current = onKickerRamp
      ? targetGroundDrop
      : THREE.MathUtils.lerp(visualGroundDropRef.current, targetGroundDrop, Math.min(1, dt * 16));

    // Apply transforms to visual hierarchy
    if (yawGroupRef.current) {
      yawGroupRef.current.position.y = -visualGroundDropRef.current;
      yawGroupRef.current.rotation.y = yawRef.current + trickYawAdd;
    }
    if (shadowRef.current) {
      if (qpStateRef.current && (qpStateRef.current.phase === 'air' || Math.abs(surfacePitchRef.current) > 0.65)) {
        shadowRef.current.visible = false;
      } else {
        shadowRef.current.visible = true;
        if (airborne) {
          shadowRef.current.position.y = Math.max(-6, effectiveGroundY - posY + 0.03);
          shadowRef.current.rotation.set(-Math.PI / 2, 0, 0);
        } else {
          shadowRef.current.position.y = 0.03;
          shadowRef.current.rotation.set(-Math.PI / 2 - surfacePitchRef.current, 0, 0);
        }
      }
    }
    if (tiltGroupRef.current) {
      if (store.isBailed) {
        tiltGroupRef.current.rotation.set(0.22, 0, Math.PI * 0.44);
        tiltGroupRef.current.position.y = 0.18;
      } else {
        const totalPitch = pitchRef.current + surfacePitchRef.current + trickPitchAdd;
        const wheelieLift =
          trickActiveRef.current.kind === 'flip' || onKickerRamp || Boolean(qpStateRef.current)
            ? 0
            : pitchRef.current >= 0
              ? Math.sin(Math.min(pitchRef.current, 0.85)) * (bikeStats.wheelbase * 0.52)
              : Math.sin(Math.min(-pitchRef.current, 0.6)) * (bikeStats.wheelbase * 0.48);
        tiltGroupRef.current.rotation.set(
          -totalPitch,
          0,
          rollRef.current + surfaceRollRef.current,
        );
        tiltGroupRef.current.position.y = wheelieLift;
      }
    }
    if (riderGroupRef.current) {
      if (store.isBailed) {
        riderGroupRef.current.position.set(0.75, 0.25 + Math.abs(Math.sin(state.clock.elapsedTime * 9)) * 0.28, -0.35);
        riderGroupRef.current.rotation.set(1.25, 0.4, 0.8);
      } else {
        const seatOff = CHARACTER_MODELS[store.characterId].seatOffset;
        riderGroupRef.current.position.set(seatOff[0], seatOff[1], seatOff[2]);
        riderGroupRef.current.rotation.set(riderLeanAdd, 0, 0);
      }
    }

    // Rear tire world coordinate for burnout smoke emitter & ground rubber skid marks
    const tireX = posX - Math.sin(yawRef.current) * 0.9;
    const tireZ = posZ - Math.cos(yawRef.current) * 0.9;
    rearTireWorldRef.current.set(tireX, effectiveGroundY + 0.14, tireZ);
    const backX = -Math.sin(yawRef.current);
    const backZ = -Math.cos(yawRef.current);
    if (planarVelRef.current.lengthSq() > 1.0) {
      const invLen = 1 / planarVelRef.current.length();
      smokeExitDirRef.current
        .set(
          backX * 0.72 - planarVelRef.current.x * invLen * 0.28,
          0.22,
          backZ * 0.72 - planarVelRef.current.y * invLen * 0.28,
        )
        .normalize();
    } else {
      smokeExitDirRef.current.set(backX, 0.22, backZ).normalize();
    }
    skidPosRef.current.set(tireX, effectiveGroundY + 0.035, tireZ);
    skidNormalRef.current.set(effectiveNorm.x, effectiveNorm.y, effectiveNorm.z);
    if (planarVelRef.current.lengthSq() > 0.25) {
      skidDirRef.current.set(planarVelRef.current.x, 0, planarVelRef.current.y).normalize();
    } else {
      skidDirRef.current.set(Math.sin(yawRef.current), 0, Math.cos(yawRef.current));
    }
    skidActiveRef.current =
      !airborne && !store.isBailed && (isDonutBurnout || isPowersliding || hardLaunchSpin);

    // Continuous scoring for Wheelies, Stoppies, Drifts, Burnouts & Air Time (throttled ~10 Hz)
    if (driftMultCooldownRef.current > 0) {
      driftMultCooldownRef.current = Math.max(0, driftMultCooldownRef.current - dt);
    }
    const wheelieDeg = THREE.MathUtils.radToDeg(pitchRef.current);
    comboTickAccumRef.current += dt;
    if (comboTickAccumRef.current >= 0.15 && store.runActive && !store.runFinished && !store.isBailed) {
      const tickDt = comboTickAccumRef.current;
      comboTickAccumRef.current = 0;

      if (!airborne && wheelieDeg > 16) {
        if (Math.abs(speedRef.current) > 0.7) {
          const stepFt = Math.abs(speedRef.current) * tickDt * 3.28084;
          wheelieDistFtRef.current += stepFt;
          const label =
            Math.abs(speedRef.current) < 5.5
              ? `SLOW WHEELIE ${Math.round(wheelieDistFtRef.current)} FT`
              : `WHEELIE ${Math.round(wheelieDistFtRef.current)} FT`;
          store.addComboPoints(stepFt * 8, label);
        } else {
          store.addComboPoints(35, 'BALANCE POINT HOLD!');
        }
      } else if (!airborne && wheelieDeg < -12 && Math.abs(speedRef.current) > 3.0) {
        store.addComboPoints(45, 'ROLLING STOPPIE');
      } else if (activeDrift) {
        const bumpMult = nearCar && driftMultCooldownRef.current <= 0;
        if (bumpMult) driftMultCooldownRef.current = 1.6;
        store.addComboPoints(
          nearCar ? 145 : 75,
          isFlatTrack
            ? 'DIRT BROADSIDE!'
            : nearCar
              ? 'TREMOR DRIFT ORBIT 2X!'
              : 'POWERSLIDE DRIFT!',
          bumpMult,
        );
      } else if (isDonutBurnout) {
        store.addComboPoints(
          inPit ? 120 : 55,
          isFlatTrack
            ? 'DIRT ROOST DONUT!'
            : inPit
              ? 'BURNOUT PIT DONUT 2X!'
              : 'TIRE SMOKE BURNOUT',
        );
      } else if (airborne && airTimeRef.current > 0.35) {
        store.addComboPoints(40, 'BIG AIR!');
      } else if (!airborne && store.activeComboPoints > 0 && pitchDegSafe(wheelieDeg)) {
        wheelieDistFtRef.current = 0;
        store.bankCombo();
      }
    }

    // Discrete pose sync (only calls setRiderPose when pose actually changes)
    const isHighWheelie = !airborne && !store.isBailed && wheelieDeg > 18;
    if (isHighWheelie) {
      wheelieHoldTimerRef.current += dt;
    } else {
      wheelieHoldTimerRef.current = 0;
    }
    const isStandingWheelie =
      isHighWheelie && (balancePointHold || wheelieHoldTimerRef.current > 1.8);

    // Feed live continuous rider dynamics ref for 2-bone IK + drift weight-shifting
    const rd = riderDynamicsRef.current;
    rd.lean = THREE.MathUtils.clamp(smoothSteer, -1, 1);
    rd.driftSlip = driftSlipRadRef.current;
    rd.isDrifting = isPowersliding && !airborne && !store.isBailed;
    rd.wheeliePitch = pitchRef.current;
    rd.standingWheelie = isStandingWheelie;
    rd.steerAngle = steerAngleRef.current;
    rd.speedMps = speedRef.current;

    let nextPose: CharacterPoseState = 'ride_idle';
    if (store.isBailed) {
      nextPose = 'bail_ragdoll';
    } else if (airborne) {
      nextPose = 'ride_air_trick';
    } else if (isStandingWheelie) {
      nextPose = 'ride_wheelie_stand';
    } else if (wheelieDeg > 14) {
      nextPose = 'ride_wheelie';
    } else if (steerInput > 0.25) {
      nextPose = 'ride_lean_left';
    } else if (steerInput < -0.25) {
      nextPose = 'ride_lean_right';
    }
    if (nextPose !== lastPoseRef.current) {
      lastPoseRef.current = nextPose;
      setRiderPose(nextPose);
    }

    // Feed live procedural Web Audio engine + tire screech/roost synth
    const liveSpeedMph = Math.hypot(planarVelRef.current.x, planarVelRef.current.y) * 2.237;
    const liveMph = Math.round(liveSpeedMph);
    stuntAudio.updateFrame({
      speedMph: liveSpeedMph,
      throttle,
      brake,
      maxSpeedMph: maxForwardSpeed * 2.237,
      bikeCategory: bikeStats.category,
      dt,
      revClutch: raceCountdownLocked ? stuntControls.throttle : 0,
      isWheelie: wheelieDeg > 14,
      isDrifting: activeDrift,
      isDonut: isDonutBurnout,
      hardLaunch: hardLaunchSpin,
      airborne,
      bailed: store.isBailed,
      surfaceKind: cfg.surfaceKind,
      muted: !store.audioEnabled,
    });

    // Throttled HUD telemetry sync (~8 Hz)
    telemetryAccumRef.current += dt;
    if (telemetryAccumRef.current >= 0.12) {
      telemetryAccumRef.current = 0;
      store.updateTelemetry({
        isAirborne: airborne,
        speedMph: liveMph,
        wheelieAngleDeg: Math.round(wheelieDeg),
        inBurnoutPit: inPit,
        isDrifting: activeDrift,
        nearDriftCar: nearCar,
        longestWheelieFt: Number(wheelieDistFtRef.current.toFixed(1)),
        nearbyCamModuleId: isStuntLot ? detectNearbyStuntCamModule(pos.x, pos.z) : null,
      });
    }

    // Phase-lock camera & broadcast pose onto Rapier's smoothly interpolated bike world position
    let visX = posX;
    let visY = posY;
    let visZ = posZ;
    if (yawGroupRef.current) {
      yawGroupRef.current.getWorldPosition(interpPosRef.current);
      visX = interpPosRef.current.x;
      visY = interpPosRef.current.y;
      visZ = interpPosRef.current.z;
    }

    // Camera subject pose (switches cleanly to a friend or Ty #261 in Director Mode!)
    const directorTarget = resolveDirectorTarget(store.directorTargetPeerId);
    const subjX = directorTarget ? directorTarget.pose.x : visX;
    const subjY = directorTarget ? directorTarget.pose.y : visY;
    const subjZ = directorTarget ? directorTarget.pose.z : visZ;
    const subjYaw = directorTarget ? directorTarget.pose.yaw : yawRef.current;
    const subjPitch = directorTarget
      ? directorTarget.pose.pitch
      : pitchRef.current + surfacePitchRef.current;
    const subjBailed = directorTarget ? directorTarget.pose.bailed : store.isBailed;
    const subjSpeed = directorTarget ? directorTarget.pose.speed : speedRef.current;
    const subjAir = directorTarget ? directorTarget.pose.airborne : airborne;
    const subjWheelbase = directorTarget
      ? BIKE_MODELS[directorTarget.bikeId].wheelbase
      : bikeStats.wheelbase;

    const focus = computeRiderSeatFocus(
      subjX,
      subjY,
      subjZ,
      subjYaw,
      subjPitch,
      subjAir,
      subjBailed,
      subjWheelbase,
      riderFocusRef.current,
    );
    const isViewportPortrait = state.size.width < state.size.height;

    // Camera follow modes: Chase | Close | Cinema | Curated / Custom Tripod Module
    if (shakeTimerRef.current > 0) {
      shakeTimerRef.current = Math.max(0, shakeTimerRef.current - dt);
    }
    const camFx = Math.sin(subjYaw);
    const camFz = Math.cos(subjYaw);
    let desiredCamX: number;
    let desiredCamY: number;
    let desiredCamZ: number;
    let desiredLookX: number;
    let desiredLookY: number;
    let desiredLookZ: number;
    let desiredFov = 50;

    if (store.cameraMode === 'module' && store.activeCamModuleId) {
      if (store.activeCamModuleId === 'custom_tripod' && store.customTripodPos) {
        const [tx, ty, tz] = store.customTripodPos;
        desiredCamX = tx;
        desiredCamY = ty + 1.25;
        desiredCamZ = tz;
        desiredLookX = focus.x;
        desiredLookY = focus.y;
        desiredLookZ = focus.z;
      } else if (store.activeCamModuleId !== 'custom_tripod') {
        const mCfg = STUNT_CAMERA_MODULE_MAP[store.activeCamModuleId];
        desiredCamX = mCfg.tripodPos[0];
        desiredCamY = mCfg.tripodPos[1] + mCfg.camHeight;
        desiredCamZ =
          mCfg.mode === 'dolly_z' && mCfg.dollyZRange
            ? computeWheelieDollyZ(focus.z, subjYaw, mCfg.dollyZRange)
            : mCfg.tripodPos[2];
        desiredLookX = focus.x;
        desiredLookY = focus.y;
        desiredLookZ = focus.z;
      } else {
        desiredCamX = subjX - camFx * 6.2;
        desiredCamY = Math.max(subjY + 1.6, subjY + 3.05);
        desiredCamZ = subjZ - camFz * 6.2;
        desiredLookX = subjX + camFx * 2.8;
        desiredLookY = Math.max(subjY + 1.15, focus.y);
        desiredLookZ = subjZ + camFz * 2.8;
      }
      const distToRider = Math.hypot(
        desiredCamX - focus.x,
        desiredCamY - focus.y,
        desiredCamZ - focus.z,
      );
      desiredFov = isViewportPortrait
        ? THREE.MathUtils.clamp(
            THREE.MathUtils.mapLinear(distToRider, 6, 30, 56, 28),
            28,
            58,
          )
        : THREE.MathUtils.clamp(
            THREE.MathUtils.mapLinear(distToRider, 6, 30, 50, 24),
            24,
            50,
          );
    } else if (store.cameraMode === 'close') {
      const closeDist = 4.1 + Math.min(1.3, Math.abs(subjSpeed) * 0.03);
      const closeHeight = 1.72 + (subjAir ? 0.45 : 0);
      desiredCamX = subjX - camFx * closeDist;
      desiredCamY = Math.max(subjY + 1.05, subjY + closeHeight);
      desiredCamZ = subjZ - camFz * closeDist;
      desiredLookX = subjX + camFx * 6.5;
      desiredLookY = Math.max(subjY + 1.55, focus.y + 0.3);
      desiredLookZ = subjZ + camFz * 6.5;
    } else if (store.cameraMode === 'cinema') {
      const orbitAngle = isFlatTrack
        ? subjYaw + Math.PI - (0.55 + 0.35 * Math.sin(state.clock.elapsedTime * 0.55))
        : isLaguna
          ? subjYaw + Math.PI + Math.sin(state.clock.elapsedTime * 0.55) * 0.55
          : subjYaw + Math.PI + Math.sin(state.clock.elapsedTime * 0.55) * 0.72;
      const dist = isViewportPortrait ? 6.8 : 6.0;
      desiredCamX = focus.x + Math.sin(orbitAngle) * dist;
      desiredCamY =
        focus.y +
        (isFlatTrack ? 1.35 : isLaguna ? 1.55 : 0.95) +
        (subjAir ? 0.5 : 0);
      desiredCamZ = focus.z + Math.cos(orbitAngle) * dist;
      desiredLookX = focus.x;
      desiredLookY = focus.y;
      desiredLookZ = focus.z;
    } else {
      const followDist =
        (isLaguna ? 7.2 : 6.2) + Math.min(isLaguna ? 4.0 : 2.2, Math.abs(subjSpeed) * 0.08);
      const followHeight = (isLaguna ? 3.45 : 3.05) + (subjAir ? 0.65 : 0);
      desiredCamX = subjX - camFx * followDist;
      desiredCamY = Math.max(subjY + 1.6, subjY + followHeight);
      desiredCamZ = subjZ - camFz * followDist;
      desiredLookX = subjX + camFx * (isLaguna ? 5.2 : 2.8);
      desiredLookY = Math.max(subjY + 1.15, focus.y);
      desiredLookZ = subjZ + camFz * (isLaguna ? 5.2 : 2.8);
    }

    camGoalPosRef.current.set(desiredCamX, desiredCamY, desiredCamZ);
    const posRateXZ =
      store.cameraMode === 'module' ? 6.5 : store.cameraMode === 'cinema' ? 5.5 : 7.5;

    if (!isStuntLot) {
      const minClearance =
        store.cameraMode === 'module' || store.cameraMode === 'close'
          ? 1.45
          : store.cameraMode === 'cinema'
            ? 1.65
            : 1.85;
      const clampCorridor = store.cameraMode !== 'module';
      const maxSightlineLift = store.cameraMode === 'module' ? 4.5 : 7.5;
      clampTrackCameraPosition(store.arenaId, camGoalPosRef.current, focus, {
        minClearance,
        clampCorridor,
        checkSightline: true,
        hintIdx: trackStationIdxRef.current,
        maxSightlineLift,
      });
      const xzAlpha = Math.min(1, dt * posRateXZ);
      const yAlpha = Math.min(
        1,
        dt * (camGoalPosRef.current.y > camPosSmoothRef.current.y ? 16 : 10),
      );
      camPosSmoothRef.current.x = THREE.MathUtils.lerp(
        camPosSmoothRef.current.x,
        camGoalPosRef.current.x,
        xzAlpha,
      );
      camPosSmoothRef.current.z = THREE.MathUtils.lerp(
        camPosSmoothRef.current.z,
        camGoalPosRef.current.z,
        xzAlpha,
      );
      camPosSmoothRef.current.y = THREE.MathUtils.lerp(
        camPosSmoothRef.current.y,
        camGoalPosRef.current.y,
        yAlpha,
      );
      clampTrackCameraPosition(store.arenaId, camPosSmoothRef.current, focus, {
        minClearance: Math.max(1.25, minClearance - 0.15),
        clampCorridor,
        checkSightline: true,
        hintIdx: trackStationIdxRef.current,
        maxSightlineLift,
      });
    } else {
      camPosSmoothRef.current.lerp(
        camGoalPosRef.current,
        Math.min(1, dt * posRateXZ),
      );
    }
    camLookSmoothRef.current.lerp(
      camGoalLookRef.current.set(desiredLookX, desiredLookY, desiredLookZ),
      Math.min(
        1,
        dt * (store.cameraMode === 'module' || store.cameraMode === 'cinema' ? 18 : 10),
      ),
    );

    const activeCam = state.camera;
    if (activeCam instanceof THREE.PerspectiveCamera) {
      const nextFov = THREE.MathUtils.lerp(activeCam.fov, desiredFov, Math.min(1, dt * 6));
      if (Math.abs(nextFov - activeCam.fov) > 0.05) {
        activeCam.fov = nextFov;
        activeCam.updateProjectionMatrix();
      }
    }

    const shakeAmp = shakeTimerRef.current > 0 ? shakeTimerRef.current * 0.45 : 0;
    activeCam.position.set(
      camPosSmoothRef.current.x + (Math.random() - 0.5) * shakeAmp,
      camPosSmoothRef.current.y + (Math.random() - 0.5) * shakeAmp,
      camPosSmoothRef.current.z + (Math.random() - 0.5) * shakeAmp,
    );
    activeCam.lookAt(camLookSmoothRef.current);

    // Push latest pose snapshot + race lap progress into shared mutable ref for 10 Hz relay
    const latestState = useStuntStore.getState();
    const latestRace = latestState.race;
    localRiderPose.x = visX;
    localRiderPose.y = visY;
    localRiderPose.z = visZ;
    localRiderPose.yaw = yawRef.current;
    localRiderPose.pitch = pitchRef.current + surfacePitchRef.current;
    localRiderPose.roll = rollRef.current + surfaceRollRef.current;
    localRiderPose.steer = steerAngleRef.current;
    localRiderPose.speed = speedRef.current;
    localRiderPose.smoke = smokeActiveRef.current;
    localRiderPose.bailed = latestState.isBailed;
    localRiderPose.airborne = airborne;
    if (latestRace && latestRace.joined) {
      localRiderPose.raceId = latestRace.raceId;
      localRiderPose.raceLap = latestState.lapCount;
      localRiderPose.raceFinished = latestRace.phase === 'finished';
      localRiderPose.raceFinishTimeSec =
        latestRace.entrants[
          Object.keys(latestRace.entrants).find(
            (id) => latestRace.entrants[id].gridSlot === latestRace.localGridSlot,
          ) ?? ''
        ]?.finishTimeSec ?? null;
    } else {
      localRiderPose.raceId = undefined;
      localRiderPose.raceLap = undefined;
      localRiderPose.raceFinished = undefined;
      localRiderPose.raceFinishTimeSec = null;
    }
  });

  return (
    <>
      <RigidBody
        ref={bodyRef}
        type="dynamic"
        colliders={false}
        lockRotations
        linearDamping={0.08}
        position={arenaCfg.spawnPos}
        userData={{ isPlayerBike: true }}
      >
        <CapsuleCollider args={[0.38, 0.48]} position={[0, 0.86, 0]} friction={0} restitution={0.04} />

        <group ref={yawGroupRef} rotation={[0, arenaCfg.spawnYaw, 0]}>
          {/* Ground contact shadow disc under bike */}
          <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} raycast={() => null}>
            <circleGeometry args={[0.92, 16]} />
            <meshBasicMaterial color="#09090b" transparent opacity={0.42} depthWrite={false} />
          </mesh>

          <group ref={tiltGroupRef}>
            <BikeNightLights wheelbase={BIKE_MODELS[bikeId].wheelbase} hasLightPool />
            <MotorcycleModel3D
              bikeId={bikeId}
              wheelSpinRef={wheelSpinRef}
              steerAngleRef={steerAngleRef}
              addEdgeOutlines
              castShadow
              riderNode={
                <group ref={riderGroupRef}>
                  <CharacterModel3D
                    characterId={characterId}
                    pose={riderPose}
                    showGroundShadow={false}
                    scale={1}
                    fallbackHeight={1.21}
                    riderDynamicsRef={riderDynamicsRef}
                  />
                </group>
              }
            />
          </group>
        </group>
      </RigidBody>

      {arenaCfg.surfaceKind === 'dirt' ? (
        <DirtTrackRoost
          emitterPosRef={rearTireWorldRef}
          exitDirRef={smokeExitDirRef}
          activeRef={smokeActiveRef}
          intensityRef={roostIntensityRef}
          clearKey={`${arenaId}-${resetNonce}`}
          tier="player"
        />
      ) : (
        <CartoonTireSmoke
          emitterPosRef={rearTireWorldRef}
          exitDirRef={smokeExitDirRef}
          activeRef={smokeActiveRef}
          clearKey={`${arenaId}-${resetNonce}`}
          surfaceKind={arenaCfg.surfaceKind}
          count={72}
          spawnInterval={0.022}
        />
      )}
      <SkidMarkTrail
        skidPosRef={skidPosRef}
        skidNormalRef={skidNormalRef}
        skidDirRef={skidDirRef}
        activeRef={skidActiveRef}
        clearKey={`${arenaId}-${resetNonce}`}
        color={arenaId === 'flat_track' ? '#4a2e19' : '#121215'}
        surfaceKind={arenaCfg.surfaceKind}
      />
    </>
  );
}

function pitchDegSafe(deg: number): boolean {
  return Math.abs(deg) < 10;
}
