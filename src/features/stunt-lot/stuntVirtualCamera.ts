'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { BIKE_MODELS, STUNT_ARENAS, type StuntArenaId } from '@/data/modelRegistry';
import {
  computeRiderSeatFocus,
  computeWheelieDollyZ,
  STUNT_CAMERA_MODULE_MAP,
  type StuntCameraModuleId,
  type StuntRecordingCamStyle,
  type StuntRecordingSourceId,
} from './stuntCameraModules';
import { localRiderPose } from './stuntMultiplayer';
import { clampTrackCameraPosition, sampleTrackSurfaceY } from './trackCameraSafety';
import { resolveDirectorTarget } from './TyPaceSetterAI';
import { useStuntStore } from './useStuntStore';

export interface ClipFrameCaptureSink {
  sourceCamId: StuntRecordingSourceId | null;
  camStyle: StuntRecordingCamStyle;
  outW: number;
  outH: number;
  startedAtMs: number;
  onFrame: (
    sourceCanvas: HTMLCanvasElement,
    elapsedSec: number,
    srcW: number,
    srcH: number,
  ) => void;
}

const tripodMeshRegistry = new Map<StuntCameraModuleId, THREE.Group>();
let activeCaptureSink: ClipFrameCaptureSink | null = null;

export function registerTripodMesh(
  id: StuntCameraModuleId,
  group: THREE.Group | null,
): void {
  if (group) {
    tripodMeshRegistry.set(id, group);
  } else {
    tripodMeshRegistry.delete(id);
  }
}

export function registerClipFrameCapture(sink: ClipFrameCaptureSink | null): void {
  activeCaptureSink = sink;
  if (sink) {
    resetVirtualCamState();
  }
}

export function getClipFrameCapture(): ClipFrameCaptureSink | null {
  return activeCaptureSink;
}

interface VirtualCamState {
  initialized: boolean;
  startPos: THREE.Vector3;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  camFov: number;
  prevSubjPos: THREE.Vector3;
  sideSign: 1 | -1;
}

const vState: VirtualCamState = {
  initialized: false,
  startPos: new THREE.Vector3(),
  camPos: new THREE.Vector3(),
  camLook: new THREE.Vector3(),
  camFov: 46,
  prevSubjPos: new THREE.Vector3(),
  sideSign: 1,
};

const _goalPos = new THREE.Vector3();
const _goalLook = new THREE.Vector3();
const _focusPos = new THREE.Vector3();

function resetVirtualCamState(): void {
  vState.initialized = false;
}

function getStartingSpotPos(
  arenaId: StuntArenaId,
  sourceCamId: StuntRecordingSourceId,
  focusX: number,
  focusY: number,
  focusZ: number,
  subjYaw: number,
  customTripodPos: [number, number, number] | null,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (sourceCamId === 'custom_tripod' && customTripodPos) {
    if (arenaId !== 'stunt_lot') {
      const safeY = Math.max(
        customTripodPos[1] + 1.45,
        sampleTrackSurfaceY(arenaId, customTripodPos[0], customTripodPos[2], customTripodPos[1])
          .surfaceY + 1.45,
      );
      return out.set(customTripodPos[0], safeY, customTripodPos[2]);
    }
    return out.set(customTripodPos[0], customTripodPos[1] + 1.25, customTripodPos[2]);
  }
  if (sourceCamId !== 'dynamic_follow' && sourceCamId !== 'custom_tripod') {
    const mCfg = STUNT_CAMERA_MODULE_MAP[sourceCamId];
    const zInit =
      mCfg.mode === 'dolly_z' && mCfg.dollyZRange
        ? computeWheelieDollyZ(focusZ, subjYaw, mCfg.dollyZRange)
        : mCfg.tripodPos[2];
    return out.set(mCfg.tripodPos[0], mCfg.tripodPos[1] + mCfg.camHeight, zInit);
  }
  const fx = Math.sin(subjYaw);
  const fz = Math.cos(subjYaw);
  const rx = fz;
  const rz = -fx;
  if (arenaId !== 'stunt_lot') {
    if (arenaId === 'flat_track') {
      out.set(
        focusX - fx * 5.2 + rx * 3.6,
        focusY + 1.5,
        focusZ - fz * 5.2 + rz * 3.6,
      );
    } else {
      out.set(
        focusX - fx * 5.8 + rx * 2.8,
        focusY + 1.75,
        focusZ - fz * 5.8 + rz * 2.8,
      );
    }
    clampTrackCameraPosition(arenaId, out, _focusPos, {
      minClearance: arenaId === 'laguna_seca' ? 2.0 : 1.8,
    });
    return out;
  }
  return out.set(
    focusX + fx * 4.0 + rx * 5.8,
    focusY + 0.25,
    focusZ + fz * 4.0 + rz * 5.8,
  );
}

export function stepVirtualClipCamera(
  sink: ClipFrameCaptureSink,
  dt: number,
  elapsedSec: number,
): void {
  const sourceCamId = sink.sourceCamId;
  if (!sourceCamId) return;

  const store = useStuntStore.getState();
  const directorTarget = resolveDirectorTarget(store.directorTargetPeerId);
  const pose = directorTarget ? directorTarget.pose : localRiderPose;
  const subjX = pose.x;
  const subjY = pose.y;
  const subjZ = pose.z;
  const subjYaw = pose.yaw;
  const subjSpeed = pose.speed;
  const subjAir = pose.airborne;
  const subjBikeId = directorTarget ? directorTarget.bikeId : store.bikeId;
  const subjWheelbase = BIKE_MODELS[subjBikeId].wheelbase;

  computeRiderSeatFocus(
    subjX,
    subjY,
    subjZ,
    subjYaw,
    pose.pitch,
    subjAir,
    pose.bailed,
    subjWheelbase,
    _focusPos,
  );

  const isPortrait = sink.outW < sink.outH;
  const safeDt = Math.max(0.001, Math.min(0.08, dt));
  const fx = Math.sin(subjYaw);
  const fz = Math.cos(subjYaw);
  const rx = fz;
  const rz = -fx;

  const teleported =
    vState.initialized && _focusPos.distanceTo(vState.prevSubjPos) > 10;

  if (!vState.initialized || teleported) {
    getStartingSpotPos(
      store.arenaId,
      sourceCamId,
      _focusPos.x,
      _focusPos.y,
      _focusPos.z,
      subjYaw,
      store.customTripodPos,
      vState.startPos,
    );
    vState.camPos.copy(vState.startPos);
    vState.camLook.copy(_focusPos);
    vState.prevSubjPos.copy(_focusPos);
    vState.camFov = isPortrait
      ? 54
      : sourceCamId === 'dynamic_follow'
        ? 46
        : 48;
    const relX = vState.startPos.x - _focusPos.x;
    const relZ = vState.startPos.z - _focusPos.z;
    const sideDot = relX * rx + relZ * rz;
    vState.sideSign =
      store.arenaId === 'flat_track' ? -1 : sideDot < 0 ? -1 : 1;
    vState.initialized = true;
    return;
  }

  // Real planar velocity from seat/rider focus delta
  const rawVx = (_focusPos.x - vState.prevSubjPos.x) / safeDt;
  const rawVz = (_focusPos.z - vState.prevSubjPos.z) / safeDt;
  const velX = Math.abs(rawVx) > 65 ? 0 : rawVx;
  const velZ = Math.abs(rawVz) > 65 ? 0 : rawVz;
  vState.prevSubjPos.copy(_focusPos);

  // Lag-compensated lock onto the rider seat/torso (no forward front-wheel lead)
  const lookRate = 26;
  const compX = THREE.MathUtils.clamp(velX / lookRate, -0.55, 0.55);
  const compZ = THREE.MathUtils.clamp(velZ / lookRate, -0.55, 0.55);
  _goalLook.set(_focusPos.x + compX, _focusPos.y, _focusPos.z + compZ);

  let goalFov = isPortrait ? 54 : 46;
  const isTrackArena = store.arenaId !== 'stunt_lot';
  const isLaguna = store.arenaId === 'laguna_seca';
  const isTripodMode =
    sink.camStyle === 'tripod' && sourceCamId !== 'dynamic_follow';

  if (isTripodMode) {
    if (sourceCamId === 'custom_tripod' && store.customTripodPos) {
      const [tx, ty, tz] = store.customTripodPos;
      _goalPos.set(tx, ty + 1.25, tz);
    } else if (sourceCamId !== 'custom_tripod') {
      const mCfg = STUNT_CAMERA_MODULE_MAP[sourceCamId];
      const zPos =
        mCfg.mode === 'dolly_z' && mCfg.dollyZRange
          ? computeWheelieDollyZ(_focusPos.z, subjYaw, mCfg.dollyZRange)
          : mCfg.tripodPos[2];
      _goalPos.set(mCfg.tripodPos[0], mCfg.tripodPos[1] + mCfg.camHeight, zPos);
    } else {
      _goalPos.copy(vState.startPos);
    }

    if (isTrackArena) {
      clampTrackCameraPosition(store.arenaId, _goalPos, _focusPos, {
        minClearance: 1.45,
        clampCorridor: false,
        checkSightline: true,
        maxSightlineLift: 4.5,
      });
    }

    const dist = _goalPos.distanceTo(_focusPos);
    goalFov = isPortrait
      ? THREE.MathUtils.clamp(
          THREE.MathUtils.mapLinear(dist, 5, 32, 56, 28),
          28,
          58,
        )
      : THREE.MathUtils.clamp(
          THREE.MathUtils.mapLinear(dist, 5, 32, 50, 22),
          22,
          52,
        );
  } else {
    // Dynamic follow mode (default for all spots, custom tripod, and dynamic_follow)
    const distFromStart = Math.hypot(
      _focusPos.x - vState.startPos.x,
      _focusPos.z - vState.startPos.z,
    );
    const followBlend =
      sourceCamId === 'dynamic_follow'
        ? 1
        : Math.max(
            THREE.MathUtils.smoothstep(elapsedSec, 0.7, 2.4),
            THREE.MathUtils.smoothstep(distFromStart, 9, 14),
          );

    const subjectWheelieDeg = directorTarget
      ? THREE.MathUtils.radToDeg(pose.pitch)
      : store.wheelieAngleDeg;
    const isWheelie = subjectWheelieDeg > 14 && !subjAir;
    const isActionDrift = store.isDrifting || store.inBurnoutPit;

    let desiredX: number;
    let desiredY: number;
    let desiredZ: number;

    if (store.arenaId === 'flat_track') {
      if (isActionDrift) {
        const orbitAngle =
          subjYaw + Math.PI - (0.85 + 0.3 * Math.sin(elapsedSec * 0.7));
        const radius = isPortrait ? 6.6 : 5.8;
        desiredX = _focusPos.x + Math.sin(orbitAngle) * radius;
        desiredY = _focusPos.y + 1.25;
        desiredZ = _focusPos.z + Math.cos(orbitAngle) * radius;
        goalFov = isPortrait ? 54 : 48;
      } else if (isWheelie) {
        const angle = subjYaw + Math.PI - 1.05;
        const radius = isPortrait ? 7.0 : 6.2;
        desiredX = _focusPos.x + Math.sin(angle) * radius;
        desiredY = _focusPos.y + 1.05;
        desiredZ = _focusPos.z + Math.cos(angle) * radius;
        goalFov = isPortrait ? 56 : 50;
      } else if (subjAir) {
        const angle = subjYaw + Math.PI - 0.9;
        const radius = isPortrait ? 7.6 : 6.8;
        desiredX = _focusPos.x + Math.sin(angle) * radius;
        desiredY = _focusPos.y + 1.0;
        desiredZ = _focusPos.z + Math.cos(angle) * radius;
        goalFov = isPortrait ? 58 : 54;
      } else {
        const absSpeed = Math.abs(subjSpeed);
        const angle =
          subjYaw + Math.PI - (0.62 + 0.34 * Math.sin(elapsedSec * 0.65));
        const radius =
          (isPortrait ? 6.6 : 6.0) + Math.min(1.8, absSpeed * 0.05);
        desiredX = _focusPos.x + Math.sin(angle) * radius;
        desiredY = _focusPos.y + 1.35 + 0.28 * Math.sin(elapsedSec * 0.85);
        desiredZ = _focusPos.z + Math.cos(angle) * radius;
        goalFov = THREE.MathUtils.clamp(
          (isPortrait ? 52 : 46) - absSpeed * 0.18,
          isPortrait ? 42 : 36,
          isPortrait ? 56 : 48,
        );
      }
    } else if (isLaguna) {
      if (isActionDrift) {
        const orbitAngle =
          subjYaw +
          Math.PI +
          vState.sideSign * (0.62 + 0.28 * Math.sin(elapsedSec * 0.65));
        const radius = isPortrait ? 6.6 : 5.8;
        desiredX = _focusPos.x + Math.sin(orbitAngle) * radius;
        desiredY = _focusPos.y + 1.45;
        desiredZ = _focusPos.z + Math.cos(orbitAngle) * radius;
        goalFov = isPortrait ? 54 : 48;
      } else if (isWheelie) {
        const angle = subjYaw + Math.PI + vState.sideSign * 0.78;
        const radius = isPortrait ? 7.0 : 6.2;
        desiredX = _focusPos.x + Math.sin(angle) * radius;
        desiredY = _focusPos.y + 1.25;
        desiredZ = _focusPos.z + Math.cos(angle) * radius;
        goalFov = isPortrait ? 56 : 50;
      } else if (subjAir) {
        const angle = subjYaw + Math.PI + vState.sideSign * 0.65;
        const radius = isPortrait ? 7.8 : 7.0;
        desiredX = _focusPos.x + Math.sin(angle) * radius;
        desiredY = _focusPos.y + 1.2;
        desiredZ = _focusPos.z + Math.cos(angle) * radius;
        goalFov = isPortrait ? 58 : 54;
      } else {
        const absSpeed = Math.abs(subjSpeed);
        const angle =
          subjYaw +
          Math.PI +
          vState.sideSign * (0.42 + 0.32 * Math.sin(elapsedSec * 0.6));
        const radius =
          (isPortrait ? 6.8 : 6.2) + Math.min(1.6, absSpeed * 0.04);
        desiredX = _focusPos.x + Math.sin(angle) * radius;
        desiredY = _focusPos.y + 1.65 + 0.3 * Math.sin(elapsedSec * 0.85);
        desiredZ = _focusPos.z + Math.cos(angle) * radius;
        goalFov = THREE.MathUtils.clamp(
          (isPortrait ? 52 : 46) - absSpeed * 0.18,
          isPortrait ? 42 : 36,
          isPortrait ? 56 : 48,
        );
      }
    } else if (isActionDrift) {
      const orbitAngle = subjYaw + vState.sideSign * 1.15 + elapsedSec * 0.55;
      const radius = isPortrait ? 6.4 : 5.5;
      desiredX = _focusPos.x + Math.sin(orbitAngle) * radius;
      desiredY = Math.max(subjY + 1.0, _focusPos.y);
      desiredZ = _focusPos.z + Math.cos(orbitAngle) * radius;
      goalFov = isPortrait ? 54 : 48;
    } else if (isWheelie) {
      const angle = subjYaw + vState.sideSign * 1.38;
      const radius = isPortrait ? 7.2 : 6.4;
      desiredX = _focusPos.x + Math.sin(angle) * radius;
      desiredY = Math.max(subjY + 0.95, _focusPos.y - 0.12);
      desiredZ = _focusPos.z + Math.cos(angle) * radius;
      goalFov = isPortrait ? 56 : 50;
    } else if (subjAir) {
      const angle = subjYaw + Math.PI + vState.sideSign * 1.05;
      const radius = isPortrait ? 8.4 : 7.6;
      desiredX = _focusPos.x + Math.sin(angle) * radius;
      desiredY = Math.max(0.85, _focusPos.y - 0.6);
      desiredZ = _focusPos.z + Math.cos(angle) * radius;
      goalFov = isPortrait ? 58 : 54;
    } else {
      const absSpeed = Math.abs(subjSpeed);
      const angle =
        subjYaw +
        Math.PI +
        vState.sideSign * (0.95 + 0.5 * Math.sin(elapsedSec * 0.65));
      const radius = (isPortrait ? 7.0 : 6.2) + Math.min(2.4, absSpeed * 0.08);
      desiredX = _focusPos.x + Math.sin(angle) * radius;
      desiredY = _focusPos.y + 0.18 + 0.32 * Math.sin(elapsedSec * 0.9);
      desiredZ = _focusPos.z + Math.cos(angle) * radius;
      goalFov = THREE.MathUtils.clamp(
        (isPortrait ? 52 : 46) - absSpeed * 0.18,
        isPortrait ? 42 : 36,
        isPortrait ? 56 : 48,
      );
    }

    // Also update dolly base along Z if starting from a dolly spot while still blending
    const anchorX = vState.startPos.x;
    const anchorY = vState.startPos.y;
    let anchorZ = vState.startPos.z;
    if (
      sourceCamId !== 'dynamic_follow' &&
      sourceCamId !== 'custom_tripod' &&
      STUNT_CAMERA_MODULE_MAP[sourceCamId].mode === 'dolly_z'
    ) {
      const range = STUNT_CAMERA_MODULE_MAP[sourceCamId].dollyZRange;
      if (range) {
        anchorZ = computeWheelieDollyZ(_focusPos.z, subjYaw, range);
      }
    }

    _goalPos.set(
      THREE.MathUtils.lerp(anchorX, desiredX, followBlend),
      THREE.MathUtils.lerp(anchorY, desiredY, followBlend),
      THREE.MathUtils.lerp(anchorZ, desiredZ, followBlend),
    );

    if (store.arenaId === 'stunt_lot') {
      _goalPos.x = THREE.MathUtils.clamp(_goalPos.x, -52, 52);
      _goalPos.z = THREE.MathUtils.clamp(_goalPos.z, -78, 26);
      _goalPos.y = Math.max(0.75, _goalPos.y);
    } else {
      const maxR = isLaguna ? 7.8 : 7.4;
      const dx = _goalPos.x - _focusPos.x;
      const dz = _goalPos.z - _focusPos.z;
      const r = Math.hypot(dx, dz);
      if (r > maxR && r > 0.001) {
        const scale = maxR / r;
        _goalPos.x = _focusPos.x + dx * scale;
        _goalPos.z = _focusPos.z + dz * scale;
      }
      clampTrackCameraPosition(store.arenaId, _goalPos, _focusPos, {
        minClearance: isLaguna ? 1.95 : 1.75,
        clampCorridor: true,
        checkSightline: true,
      });
    }
  }

  const lookAlpha = 1 - Math.exp(-lookRate * safeDt);
  const fovAlpha = 1 - Math.exp(-5 * safeDt);

  if (isTrackArena) {
    const posAlphaXZ = 1 - Math.exp(-7.5 * safeDt);
    const posAlphaY =
      1 - Math.exp((_goalPos.y > vState.camPos.y ? -18 : -11) * safeDt);
    vState.camPos.x = THREE.MathUtils.lerp(vState.camPos.x, _goalPos.x, posAlphaXZ);
    vState.camPos.z = THREE.MathUtils.lerp(vState.camPos.z, _goalPos.z, posAlphaXZ);
    vState.camPos.y = THREE.MathUtils.lerp(vState.camPos.y, _goalPos.y, posAlphaY);
    clampTrackCameraPosition(store.arenaId, vState.camPos, _focusPos, {
      minClearance: isTripodMode ? 1.35 : isLaguna ? 1.75 : 1.55,
      clampCorridor: !isTripodMode,
      checkSightline: true,
      maxSightlineLift: isTripodMode ? 4.5 : 7.5,
    });
  } else {
    const posAlpha = 1 - Math.exp(-5.5 * safeDt);
    vState.camPos.lerp(_goalPos, posAlpha);
  }
  vState.camLook.lerp(_goalLook, lookAlpha);
  vState.camFov = THREE.MathUtils.lerp(vState.camFov, goalFov, fovAlpha);
}

const CAPTURE_INTERVAL_MS = 1000 / 30;
const MAX_VIRTUAL_PHYS_LONG = 960;

export function StuntClipCaptureRig() {
  const virtualCamRef = useRef<THREE.PerspectiveCamera | null>(null);
  const nextCaptureAtMsRef = useRef(0);
  const tmpSizeRef = useRef(new THREE.Vector2());

  useEffect(() => {
    virtualCamRef.current = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 280);
    return () => {
      virtualCamRef.current = null;
    };
  }, []);

  useFrame((state, rawDelta) => {
    const sink = activeCaptureSink;
    if (!sink) {
      nextCaptureAtMsRef.current = 0;
      return;
    }

    const nowMs = performance.now();
    const dt = Math.min(0.08, rawDelta);
    const elapsedSec = Math.max(0, (nowMs - sink.startedAtMs) / 1000);

    if (sink.sourceCamId) {
      stepVirtualClipCamera(sink, dt, elapsedSec);
    }

    if (nextCaptureAtMsRef.current > 0 && nowMs < nextCaptureAtMsRef.current) {
      return;
    }
    nextCaptureAtMsRef.current = Math.max(
      nowMs,
      (nextCaptureAtMsRef.current || nowMs) + CAPTURE_INTERVAL_MS,
    );

    const { gl, scene } = state;
    const sourceCanvas = gl.domElement;
    const bufW = sourceCanvas.width || 1280;
    const bufH = sourceCanvas.height || 720;
    const size = gl.getSize(tmpSizeRef.current);
    const dpr = gl.getPixelRatio() || 1;
    const prevShadowAuto = gl.shadowMap.autoUpdate;

    const hiddenTripod =
      sink.sourceCamId && sink.sourceCamId !== 'dynamic_follow'
        ? tripodMeshRegistry.get(sink.sourceCamId)
        : undefined;
    const prevVisible = hiddenTripod ? hiddenTripod.visible : true;

    try {
      gl.shadowMap.autoUpdate = false;
      if (hiddenTripod) hiddenTripod.visible = false;

      if (sink.sourceCamId) {
        const vCam = virtualCamRef.current;
        if (!vCam) return;
        const dstRatio = sink.outW / sink.outH;
        let physW: number;
        let physH: number;
        if (dstRatio >= 1) {
          physW = Math.min(MAX_VIRTUAL_PHYS_LONG, bufW);
          physH = Math.round(physW / dstRatio);
          if (physH > bufH) {
            physH = bufH;
            physW = Math.round(physH * dstRatio);
          }
        } else {
          physH = Math.min(MAX_VIRTUAL_PHYS_LONG, bufH);
          physW = Math.round(physH * dstRatio);
          if (physW > bufW) {
            physW = bufW;
            physH = Math.round(physW / dstRatio);
          }
        }
        physW = Math.max(2, physW);
        physH = Math.max(2, physH);
        const logW = physW / dpr;
        const logH = physH / dpr;
        const logY = Math.max(0, size.y - logH);

        const arenaId = useStuntStore.getState().arenaId;
        vCam.far = STUNT_ARENAS[arenaId].cameraFar;
        vCam.aspect = physW / physH;
        vCam.fov = vState.camFov;
        vCam.position.copy(vState.camPos);
        vCam.lookAt(vState.camLook);
        vCam.updateProjectionMatrix();

        gl.setScissorTest(true);
        gl.setScissor(0, logY, logW, logH);
        gl.setViewport(0, logY, logW, logH);
        gl.render(scene, vCam);
        sink.onFrame(sourceCanvas, elapsedSec, physW, physH);
      } else {
        gl.render(scene, state.camera);
        sink.onFrame(sourceCanvas, elapsedSec, bufW, bufH);
      }
    } finally {
      if (hiddenTripod) hiddenTripod.visible = prevVisible;
      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.x, size.y);
      gl.shadowMap.autoUpdate = prevShadowAuto;
    }
  });

  return null;
}
