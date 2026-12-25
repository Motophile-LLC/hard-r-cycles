'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { STUNT_ARENAS } from '@/data/modelRegistry';
import {
  STUNT_CAMERA_MODULE_MAP,
  type StuntCameraModuleId,
  type StuntRecordingCamStyle,
  type StuntRecordingSourceId,
} from './stuntCameraModules';
import { localRiderPose } from './stuntMultiplayer';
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

function resetVirtualCamState(): void {
  vState.initialized = false;
}

function getStartingSpotPos(
  sourceCamId: StuntRecordingSourceId,
  subjX: number,
  subjY: number,
  subjZ: number,
  subjYaw: number,
  customTripodPos: [number, number, number] | null,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (sourceCamId === 'custom_tripod' && customTripodPos) {
    return out.set(customTripodPos[0], customTripodPos[1] + 1.25, customTripodPos[2]);
  }
  if (sourceCamId !== 'dynamic_follow' && sourceCamId !== 'custom_tripod') {
    const mCfg = STUNT_CAMERA_MODULE_MAP[sourceCamId];
    const zInit =
      mCfg.mode === 'dolly_z' && mCfg.dollyZRange
        ? THREE.MathUtils.clamp(subjZ - 2.6, mCfg.dollyZRange[0], mCfg.dollyZRange[1])
        : mCfg.tripodPos[2];
    return out.set(mCfg.tripodPos[0], mCfg.tripodPos[1] + mCfg.camHeight, zInit);
  }
  const fx = Math.sin(subjYaw);
  const fz = Math.cos(subjYaw);
  const rx = fz;
  const rz = -fx;
  return out.set(
    subjX + fx * 4.5 + rx * 5.8,
    subjY + 1.35,
    subjZ + fz * 4.5 + rz * 5.8,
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

  const safeDt = Math.max(0.001, Math.min(0.08, dt));
  const fx = Math.sin(subjYaw);
  const fz = Math.cos(subjYaw);
  const rx = fz;
  const rz = -fx;

  if (!vState.initialized) {
    getStartingSpotPos(
      sourceCamId,
      subjX,
      subjY,
      subjZ,
      subjYaw,
      store.customTripodPos,
      vState.startPos,
    );
    vState.camPos.copy(vState.startPos);
    vState.camLook.set(subjX, subjY + 1.05, subjZ);
    vState.prevSubjPos.set(subjX, subjY, subjZ);
    vState.camFov = sourceCamId === 'dynamic_follow' ? 46 : 48;
    const relX = vState.startPos.x - subjX;
    const relZ = vState.startPos.z - subjZ;
    const sideDot = relX * rx + relZ * rz;
    vState.sideSign = sideDot < 0 ? -1 : 1;
    vState.initialized = true;
    return;
  }

  // Real planar velocity from position delta (accurate even during sideways powerslides)
  const rawVx = (subjX - vState.prevSubjPos.x) / safeDt;
  const rawVz = (subjZ - vState.prevSubjPos.z) / safeDt;
  const velX = Math.abs(rawVx) > 65 ? 0 : rawVx;
  const velZ = Math.abs(rawVz) > 65 ? 0 : rawVz;
  vState.prevSubjPos.set(subjX, subjY, subjZ);

  const leadX = THREE.MathUtils.clamp(velX * 0.16, -1.4, 1.4);
  const leadZ = THREE.MathUtils.clamp(velZ * 0.16, -1.4, 1.4);
  const lookY = subjY + (subjAir ? 1.2 : 1.05);
  _goalLook.set(subjX + leadX, lookY, subjZ + leadZ);

  let goalFov = 46;

  if (sink.camStyle === 'tripod' && sourceCamId !== 'dynamic_follow') {
    if (sourceCamId === 'custom_tripod' && store.customTripodPos) {
      const [tx, ty, tz] = store.customTripodPos;
      _goalPos.set(tx, ty + 1.25, tz);
    } else if (sourceCamId !== 'custom_tripod') {
      const mCfg = STUNT_CAMERA_MODULE_MAP[sourceCamId];
      const zPos =
        mCfg.mode === 'dolly_z' && mCfg.dollyZRange
          ? THREE.MathUtils.clamp(subjZ - 2.6, mCfg.dollyZRange[0], mCfg.dollyZRange[1])
          : mCfg.tripodPos[2];
      _goalPos.set(mCfg.tripodPos[0], mCfg.tripodPos[1] + mCfg.camHeight, zPos);
    } else {
      _goalPos.copy(vState.startPos);
    }

    const dist = _goalPos.distanceTo(_goalLook);
    goalFov = THREE.MathUtils.clamp(
      THREE.MathUtils.mapLinear(dist, 5, 32, 50, 22),
      22,
      52,
    );
  } else {
    // Dynamic follow mode (default for all spots, custom tripod, and dynamic_follow)
    const distFromStart = Math.hypot(
      subjX - vState.startPos.x,
      subjZ - vState.startPos.z,
    );
    const followBlend =
      sourceCamId === 'dynamic_follow'
        ? 1
        : Math.max(
            THREE.MathUtils.smoothstep(elapsedSec, 0.7, 2.4),
            THREE.MathUtils.smoothstep(distFromStart, 9, 14),
          );

    const isWheelie = store.wheelieAngleDeg > 14 && !subjAir;
    const isActionDrift = store.isDrifting || store.inBurnoutPit;

    let desiredX: number;
    let desiredY: number;
    let desiredZ: number;

    if (isActionDrift) {
      const orbitAngle = subjYaw + vState.sideSign * 1.15 + elapsedSec * 0.55;
      const radius = 5.5;
      desiredX = subjX + Math.sin(orbitAngle) * radius;
      desiredY = subjY + 1.05;
      desiredZ = subjZ + Math.cos(orbitAngle) * radius;
      goalFov = 48;
    } else if (isWheelie) {
      const angle = subjYaw + vState.sideSign * 1.1;
      const radius = 5.8;
      desiredX = subjX + Math.sin(angle) * radius;
      desiredY = subjY + 0.85;
      desiredZ = subjZ + Math.cos(angle) * radius;
      goalFov = 50;
    } else if (subjAir) {
      const angle = subjYaw + Math.PI + vState.sideSign * 1.05;
      const radius = 7.6;
      desiredX = subjX + Math.sin(angle) * radius;
      desiredY = Math.max(0.75, Math.max(0.85, subjY - 0.35));
      desiredZ = subjZ + Math.cos(angle) * radius;
      goalFov = 54;
    } else {
      const absSpeed = Math.abs(subjSpeed);
      const angle =
        subjYaw +
        Math.PI +
        vState.sideSign * (0.95 + 0.5 * Math.sin(elapsedSec * 0.65));
      const radius = 6.2 + Math.min(2.4, absSpeed * 0.08);
      desiredX = subjX + Math.sin(angle) * radius;
      desiredY = subjY + 1.2 + 0.38 * Math.sin(elapsedSec * 0.9);
      desiredZ = subjZ + Math.cos(angle) * radius;
      goalFov = THREE.MathUtils.clamp(46 - absSpeed * 0.2, 36, 48);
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
        anchorZ = THREE.MathUtils.clamp(subjZ - 2.6, range[0], range[1]);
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
      const dx = _goalPos.x - subjX;
      const dz = _goalPos.z - subjZ;
      const r = Math.hypot(dx, dz);
      if (r > 6.8 && r > 0.001) {
        const scale = 6.8 / r;
        _goalPos.x = subjX + dx * scale;
        _goalPos.z = subjZ + dz * scale;
      }
      _goalPos.y = Math.max(subjY + 0.95, _goalPos.y);
    }
  }

  const posAlpha = 1 - Math.exp(-5.5 * safeDt);
  const lookAlpha = 1 - Math.exp(-12 * safeDt);
  const fovAlpha = 1 - Math.exp(-5 * safeDt);

  vState.camPos.lerp(_goalPos, posAlpha);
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
