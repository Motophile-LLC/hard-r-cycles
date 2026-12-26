'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ShopWallAtlas3D } from '@/features/atlas/ShopWallAtlas3D';
import { registerShopCanvasCapturer } from '@/features/selfie-contest/canvasCaptureBridge';
import { SelfieWinnerBoard3D } from '@/features/selfie-contest/SelfieWinnerBoard3D';
import { ShopTvProp3D } from '@/features/skit-madlibs/ShopTvProp3D';
import {
  ENABLE_SELFIE_STATION,
  ENABLE_SKIT_MODULE,
} from '@/lib/featureFlags';
import { useShopStore } from '@/store/useShopStore';
import type { CameraFocusZone } from '@/types/shop';
import { useCoarsePointer } from '@/utils/useCoarsePointer';
import { FlatRateMasterPoster } from './FlatRateMasterPoster';
import { MasterShopModel } from './MasterShopModel';

const CAMERA_PRESETS: Record<
  CameraFocusZone,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  OVERVIEW: { pos: [10.6, 12.2, 15.4], look: [-0.2, 0.8, -0.2] },
  APPAREL: { pos: [-1.4, 2.05, 2.6], look: [-5.8, 1.25, -0.6] },
  PARTS: { pos: [0.8, 2.1, 5.4], look: [-2.6, 1.0, 2.2] },
  SERVICE: { pos: [-0.35, 1.75, 1.0], look: [-0.5, 1.5, -3.3] },
  BAYS: { pos: [0.2, 2.2, 4.6], look: [4.8, 1.15, -0.6] },
  STUNT_LOT: { pos: [2.2, 2.5, -1.0], look: [5.2, 2.0, -5.5] },
  ATLAS: { pos: [-3.3, 2.4, 4.15], look: [-8.08, 2.2, 3.85] },
  SELFIES: { pos: [-3.4, 2.4, -3.65], look: [-8.08, 2.2, -3.95] },
  SKIT: { pos: [-0.25, 1.85, 4.6], look: [0.85, 1.4, -2.4] },
};

function ShopSnapshotBridge() {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    registerShopCanvasCapturer(() => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/jpeg', 0.9);
    });
    return () => {
      registerShopCanvasCapturer(null);
    };
  }, [gl, scene, camera]);

  return null;
}

function DealershipCameraRig() {
  const currentPos = useRef(new THREE.Vector3(...CAMERA_PRESETS.OVERVIEW.pos));
  const currentLook = useRef(new THREE.Vector3(...CAMERA_PRESETS.OVERVIEW.look));
  const lookTargetVec = useRef(new THREE.Vector3());

  useFrame((state, delta) => {
    const storeState = useShopStore.getState();
    const focus = storeState.cameraFocus;
    const preset = CAMERA_PRESETS[focus] ?? CAMERA_PRESETS.OVERVIEW;
    const aspect = state.size.width / Math.max(1, state.size.height);
    const persp = state.camera as THREE.PerspectiveCamera;
    const isPortrait = aspect < 0.9;

    const overviewBoost =
      focus === 'OVERVIEW' && isPortrait
        ? THREE.MathUtils.clamp((0.95 - aspect) * 1.4, 0, 0.68)
        : 0;
    const focusHorizontalPull =
      focus !== 'OVERVIEW' && isPortrait
        ? THREE.MathUtils.clamp((0.95 - aspect) * 0.45, 0, 0.28)
        : 0;
    const targetFov =
      focus === 'OVERVIEW' ? (isPortrait ? 44 : 34) : isPortrait ? 40 : 35;

    const baseX =
      preset.pos[0] +
      (preset.pos[0] - preset.look[0]) * (overviewBoost * 0.48 + focusHorizontalPull);
    const baseY =
      preset.pos[1] + (preset.pos[1] - preset.look[1]) * (overviewBoost * 0.42);
    const baseZ =
      preset.pos[2] +
      (preset.pos[2] - preset.look[2]) * (overviewBoost * 0.56 + focusHorizontalPull);

    const lx = preset.look[0];
    const ly =
      preset.look[1] -
      (isPortrait && storeState.activeDialogue && focus !== 'OVERVIEW' ? 0.35 : 0);
    const lz = preset.look[2];

    const zoomScale = THREE.MathUtils.clamp(1 + storeState.cameraZoomDelta * 0.085, 0.62, 1.42);
    const yaw = storeState.cameraYawOffset;
    const dx = (baseX - lx) * zoomScale;
    const dy = (baseY - ly) * zoomScale;
    const dz = (baseZ - lz) * zoomScale;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const tx = lx + dx * cosY - dz * sinY;
    const ty = Math.max(1.35, ly + dy);
    const tz = lz + dx * sinY + dz * cosY;

    const step = Math.min(1, delta * 5.2);
    currentPos.current.lerp(lookTargetVec.current.set(tx, ty, tz), step);
    currentLook.current.lerp(lookTargetVec.current.set(lx, ly, lz), step);

    if (Math.abs(persp.fov - targetFov) > 0.1) {
      persp.fov = THREE.MathUtils.lerp(persp.fov, targetFov, 0.12);
      persp.updateProjectionMatrix();
    }

    persp.position.copy(currentPos.current);
    persp.lookAt(currentLook.current);
  });

  return null;
}

export function DealershipScene() {
  const isTouch = useCoarsePointer();

  return (
    <>
      <color attach="background" args={['#1a2026']} />
      <DealershipCameraRig />
      <ShopSnapshotBridge />

      {/* Warm tungsten comic-garage lighting aligned with hardr_shop_master.blend */}
      <ambientLight intensity={0.85} color="#fff7ed" />
      <directionalLight
        position={[7, 12, 8]}
        intensity={2.0}
        color="#fff5e4"
        castShadow
        shadow-mapSize={isTouch ? [1024, 1024] : [2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-bias={-0.0005}
      />
      <pointLight position={[-5.5, 3.6, -0.5]} intensity={1.5} distance={11} color="#ffe4b5" />
      <pointLight position={[-0.5, 3.6, -3.0]} intensity={1.7} distance={11} color="#ffe4b5" />
      <pointLight position={[5.0, 3.7, 0.0]} intensity={1.8} distance={12} color="#ffe4b5" />

      <MasterShopModel />

      {/* Live interactive 3D boards & rolling CRT TV integrated into the master shop */}
      <ShopWallAtlas3D position={[-8.08, 2.42, 3.85]} rotationY={Math.PI / 2} />
      {ENABLE_SELFIE_STATION ? (
        <SelfieWinnerBoard3D position={[-8.08, 2.52, -3.95]} rotationY={Math.PI / 2} />
      ) : null}
      {ENABLE_SKIT_MODULE ? (
        <ShopTvProp3D position={[-2.15, 0.0, 4.65]} rotationY={0.42} />
      ) : null}
      <group position={[2.25, 3.12, -5.46]} scale={0.68}>
        <FlatRateMasterPoster position={[0, 0, 0]} />
      </group>
    </>
  );
}
