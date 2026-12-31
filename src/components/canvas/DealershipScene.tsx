'use client';

import { ContactShadows } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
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
  HATS: { pos: [-2.9, 2.05, -0.55], look: [-5.65, 1.55, -4.85] },
  PARTS: { pos: [1.1, 2.2, 5.6], look: [-2.75, 0.95, 2.55] },
  SERVICE: { pos: [-0.35, 1.75, 1.0], look: [-0.5, 1.5, -3.3] },
  STAFF_SCOOTER: { pos: [-0.15, 1.68, 4.55], look: [-1.7, 1.05, 0.65] },
  STAFF_V: { pos: [-2.05, 1.68, 1.95], look: [-4.65, 1.05, -0.55] },
  BAYS: { pos: [0.2, 2.2, 4.6], look: [4.8, 1.15, -0.6] },
  STUNT_LOT: { pos: [2.2, 2.5, -1.0], look: [5.2, 2.0, -5.5] },
  ATLAS: { pos: [-3.3, 2.4, 4.15], look: [-8.08, 2.2, 3.85] },
  SELFIES: { pos: [-3.4, 2.4, -3.65], look: [-8.08, 2.2, -3.95] },
  SKIT: { pos: [-0.45, 1.85, 8.05], look: [-2.15, 1.05, 4.65] },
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

const LAMP_HALO_SPECS: Array<{
  pos: [number, number, number];
  color: string;
  scale: number;
  opacity: number;
}> = [
  { pos: [4.95, 3.64, -3.15], color: '#fff2cc', scale: 0.85, opacity: 0.22 },
  { pos: [4.95, 3.64, 0.35], color: '#fff2cc', scale: 0.85, opacity: 0.22 },
  { pos: [4.95, 3.64, 3.85], color: '#fff2cc', scale: 0.85, opacity: 0.22 },
  { pos: [-1.45, 3.6, -2.95], color: '#fff2cc', scale: 0.78, opacity: 0.2 },
  { pos: [0.55, 3.6, -2.95], color: '#fff2cc', scale: 0.78, opacity: 0.2 },
  { pos: [-7.18, 1.66, 5.45], color: '#ff5b36', scale: 0.65, opacity: 0.34 },
];

function ShopGarageEnv() {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const { gl, scene } = get();
    const prevEnv = scene.environment;
    const prevExposure = gl.toneMappingExposure;

    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const disposables: Array<{ dispose: () => void }> = [];

    const skyGeo = new THREE.SphereGeometry(20, 16, 12);
    const skyMat = new THREE.MeshBasicMaterial({ color: '#161b24', side: THREE.BackSide });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));
    disposables.push(skyGeo, skyMat);

    const cardSpecs: Array<{
      size: [number, number];
      pos: [number, number, number];
      rot: [number, number, number];
      color: string;
    }> = [
      // Cool daylight bay-door fill card
      { size: [24, 8], pos: [12, 4.0, 2], rot: [0, -Math.PI / 2, 0], color: '#cfe3ff' },
      // Soft neutral-cool side bounce card
      { size: [22, 8], pos: [-10, 7.5, 4], rot: [Math.PI / 6, Math.PI / 2, 0], color: '#94b0d4' },
      // Overhead fluorescent/bay light strip
      { size: [20, 5], pos: [0, 11, -1], rot: [Math.PI / 2, 0, 0], color: '#f8fafc' },
    ];

    for (const card of cardSpecs) {
      const geo = new THREE.PlaneGeometry(card.size[0], card.size[1]);
      const mat = new THREE.MeshBasicMaterial({ color: card.color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(card.pos[0], card.pos[1], card.pos[2]);
      mesh.rotation.set(card.rot[0], card.rot[1], card.rot[2]);
      envScene.add(mesh);
      disposables.push(geo, mat);
    }

    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    gl.toneMappingExposure = 1.04;

    return () => {
      scene.environment = prevEnv;
      gl.toneMappingExposure = prevExposure;
      envRT.dispose();
      pmrem.dispose();
      for (const d of disposables) d.dispose();
    };
  }, [get]);

  return null;
}

function ShopLampHalos() {
  const { texture, materials } = useMemo(() => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.28, 'rgba(255,255,255,0.42)');
      grad.addColorStop(0.65, 'rgba(255,255,255,0.1)');
      grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const mats = LAMP_HALO_SPECS.map(
      (spec) =>
        new THREE.SpriteMaterial({
          map: tex,
          color: spec.color,
          transparent: true,
          opacity: spec.opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
    );

    return { texture: tex, materials: mats };
  }, []);

  useEffect(() => {
    return () => {
      texture.dispose();
      for (const m of materials) m.dispose();
    };
  }, [texture, materials]);

  return (
    <group>
      {LAMP_HALO_SPECS.map((spec, idx) => (
        <sprite
          key={`lamp-halo-${idx}`}
          position={spec.pos}
          scale={[spec.scale, spec.scale, 1]}
          material={materials[idx]}
          raycast={() => null}
        />
      ))}
    </group>
  );
}

export function DealershipScene() {
  const isTouch = useCoarsePointer();

  return (
    <>
      <color attach="background" args={['#141922']} />
      <DealershipCameraRig />
      <ShopSnapshotBridge />
      <ShopGarageEnv />

      {/* Crisp neutral comic-garage lighting aligned with hardr_shop_master.blend */}
      <hemisphereLight args={['#e8f1ff', '#3a4252', 0.82]} />
      <directionalLight
        position={[9, 13, 10]}
        intensity={2.25}
        color="#fffbf5"
        castShadow
        shadow-mapSize={isTouch ? [1024, 1024] : [2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={36}
        shadow-camera-left={-11.5}
        shadow-camera-right={11.5}
        shadow-camera-top={10.5}
        shadow-camera-bottom={-10.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-radius={1.5}
      />
      <directionalLight position={[-9, 7, 6]} intensity={0.48} color="#c2dbff" />
      <directionalLight position={[10, 5.5, -5]} intensity={0.42} color="#e2ecff" />
      <pointLight
        position={[-5.5, 3.6, -0.5]}
        intensity={1.5}
        distance={11}
        decay={1.6}
        color="#fff5e4"
      />
      <pointLight
        position={[-0.5, 3.6, -3.0]}
        intensity={1.65}
        distance={11}
        decay={1.6}
        color="#fff5e4"
      />
      <pointLight
        position={[5.0, 3.7, 0.0]}
        intensity={1.85}
        distance={11}
        decay={1.6}
        color="#fff5e4"
      />

      <MasterShopModel />
      <ShopLampHalos />

      <ContactShadows
        position={[0, 0.022, 0]}
        opacity={0.42}
        scale={20}
        blur={1.6}
        far={2.4}
        resolution={isTouch ? 256 : 512}
        frames={1}
        color="#0c1018"
      />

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
