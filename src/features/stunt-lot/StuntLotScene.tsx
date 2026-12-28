'use client';

import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { CuboidCollider, Physics, RigidBody, TrimeshCollider } from '@react-three/rapier';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ModelErrorBoundary } from '@/components/canvas/ModelErrorBoundary';
import {
  FLAT_TRACK_ENV_GLB,
  LAGUNA_SECA_ENV_GLB,
  preloadBikeModel,
  preloadCharacterModel,
  STUNT_ARENAS,
  STUNT_LOT_ENV_GLB,
  STUNT_LOT_PROPS_GLB,
} from '@/data/modelRegistry';
import {
  registerShopCanvasCapturer,
  registerShopCanvasElement,
} from '@/features/selfie-contest/canvasCaptureBridge';
import { buildBatchedStaticScene } from '@/utils/batchStaticScene';
import { applyHardRCelMaterial } from '@/utils/celShader';
import { RemoteRidersLayer } from './RemoteRidersLayer';
import { upgradeFlatTrackSurfaces } from './flatTrackDirtMaterial';
import { StuntBikeController } from './StuntBikeController';
import { StuntCameraModulesLayer } from './StuntCameraModulesLayer';
import { StuntMultiplayerBridge } from './stuntMultiplayer';
import { StuntClipCaptureRig } from './stuntVirtualCamera';
import { TyPaceSetterAI } from './TyPaceSetterAI';
import { useStuntStore } from './useStuntStore';

function StuntSnapshotBridge() {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    registerShopCanvasElement(gl.domElement);
    registerShopCanvasCapturer(() => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/jpeg', 0.9);
    });
    return () => {
      registerShopCanvasCapturer(null);
      registerShopCanvasElement(null);
    };
  }, [gl, scene, camera]);

  return null;
}

function ClonedStuntProp({
  name,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  addEdgeOutlines = true,
}: {
  name: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  addEdgeOutlines?: boolean;
}) {
  const gltf = useGLTF(STUNT_LOT_PROPS_GLB);

  const cloned = useMemo(() => {
    const src = gltf.scene.getObjectByName(name);
    if (!src) return null;
    const copy = src.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.scale.set(1, 1, 1);
    return copy;
  }, [gltf.scene, name]);

  useEffect(() => {
    if (!cloned) return undefined;
    return applyHardRCelMaterial(cloned, {
      addEdgeOutlines,
      castShadow: true,
      receiveShadow: true,
      skipEdgeSubstrings: ['tire', 'burnout', 'cone_body', 'drum_body', 'container_door_face', 'mon_plaque', 'side_decal'],
    });
  }, [cloned, addEdgeOutlines]);

  if (!cloned) return null;

  return <primitive object={cloned} position={position} rotation={rotation} scale={scale} />;
}

const PALLET_TRELLIS_SCALE: [number, number, number] = [1.15, 0.55, 1.0];

function ClonedEnvTrellisProp({
  name,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scaleOverride,
}: {
  name: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scaleOverride?: [number, number, number];
}) {
  const gltf = useGLTF(STUNT_LOT_ENV_GLB);

  const cloned = useMemo(() => {
    const src = gltf.scene.getObjectByName(name);
    if (!src) return null;
    const copy = src.clone(true);
    copy.visible = true;
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    if (scaleOverride) {
      copy.scale.set(scaleOverride[0], scaleOverride[1], scaleOverride[2]);
    }
    return copy;
  }, [gltf.scene, name, scaleOverride]);

  useEffect(() => {
    if (!cloned) return undefined;
    return applyHardRCelMaterial(cloned, {
      addEdgeOutlines: false,
      castShadow: true,
      receiveShadow: true,
    });
  }, [cloned]);

  if (!cloned) return null;

  return <primitive object={cloned} position={position} rotation={rotation} />;
}

const CONCRETE_DIVIDER_GLB = '/models/props/concrete_divider.glb';

const JERSEY_DIVIDER_PLACEMENTS: Array<{ pos: [number, number, number]; rotY: number }> = [
  // North wall (8 barriers facing +Z inward)
  { pos: [-46, 0, -80.6], rotY: 0 },
  { pos: [-36, 0, -80.6], rotY: 0 },
  { pos: [-22, 0, -80.6], rotY: 0 },
  { pos: [-14, 0, -80.6], rotY: 0 },
  { pos: [14, 0, -80.6], rotY: 0 },
  { pos: [22, 0, -80.6], rotY: 0 },
  { pos: [36, 0, -80.6], rotY: 0 },
  { pos: [46, 0, -80.6], rotY: 0 },
  // East wall (2 barriers facing -X inward)
  { pos: [54.6, 0, -62], rotY: -Math.PI / 2 },
  { pos: [54.6, 0, -72], rotY: -Math.PI / 2 },
  // West wall (2 barriers facing +X inward)
  { pos: [-54.6, 0, -62], rotY: Math.PI / 2 },
  { pos: [-54.6, 0, -72], rotY: Math.PI / 2 },
];

function StuntLotConcreteDividers() {
  const gltf = useGLTF(CONCRETE_DIVIDER_GLB);
  const instRef = useRef<THREE.InstancedMesh>(null);

  const instAsset = useMemo(() => {
    const copy = gltf.scene.clone(true);
    const cleanupCel = applyHardRCelMaterial(copy, {
      addEdgeOutlines: false,
      castShadow: false,
      receiveShadow: true,
    });
    let foundMesh: THREE.Mesh | null = null;
    copy.traverse((obj) => {
      if (!foundMesh && obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
        foundMesh = obj;
      }
    });
    if (!foundMesh) {
      cleanupCel();
      return null;
    }
    const mesh = foundMesh as THREE.Mesh;
    return {
      geometry: mesh.geometry,
      material: mesh.material as THREE.Material,
      dispose: cleanupCel,
    };
  }, [gltf.scene]);

  useEffect(() => {
    if (!instAsset) return undefined;
    return () => instAsset.dispose();
  }, [instAsset]);

  useEffect(() => {
    const inst = instRef.current;
    if (!inst || !instAsset) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < JERSEY_DIVIDER_PLACEMENTS.length; i++) {
      const p = JERSEY_DIVIDER_PLACEMENTS[i];
      dummy.position.set(p.pos[0], p.pos[1], p.pos[2]);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }, [instAsset]);

  if (!instAsset) return null;

  return (
    <instancedMesh
      ref={instRef}
      args={[instAsset.geometry, instAsset.material, JERSEY_DIVIDER_PLACEMENTS.length]}
      castShadow={false}
      receiveShadow
      raycast={() => null}
      frustumCulled={false}
    />
  );
}

/**
 * Static prop duplicates baked inside stunt_lot_env.glb that are already
 * spawned as active RigidBody / interactive props in StuntLotScene.
 * Preserves non-prop Trellis showcase assets (trellis_env_bleachers,
 * trellis_env_drift_car_parked, trellis_staging_shop_truck_placeholder).
 */
const HIDDEN_ENV_PROP_PREFIXES = [
  'env_jersey_',
  'trellis_prop_oil_drum',
  'trellis_prop_wood_pallet',
  'trellis_prop_traffic_cone',
  'trellis_prop_shipping_container',
  'trellis_prop_quarter_pipe',
  'trellis_prop_dumpster',
  'prop_oil_drum',
  'prop_wood_pallet',
  'prop_traffic_cone',
  'prop_parts_crate',
  'prop_shipping_container',
  'prop_quarter_pipe',
  'prop_dumpster',
  'prop_kicker_ramp',
  'prop_tire_stack',
  'prop_burnout_pad',
] as const;

/**
 * Restores intended cel-shaded colors for all untextured Mat_Stunt_* materials
 * in stunt_lot_env.glb that exported with default white baseColorFactor.
 */
const STUNT_ENV_MATERIAL_COLORS: Record<string, string> = {
  Mat_Stunt_Hazard_Yellow: '#f59e0b',
  Mat_Stunt_Lane_Dark: '#1f2228',
  Mat_Stunt_Concrete_Dark: '#333840',
  Mat_Stunt_Concrete: '#6b7280',
  Mat_Stunt_Skid_Black: '#141418',
  Mat_Stunt_White: '#f1f5f9',
  Mat_Stunt_Orange: '#ea580c',
  Mat_Stunt_Drum_Red: '#dc2626',
  Mat_Stunt_Fire_Red: '#dc2626',
  Mat_Stunt_Galvanized: '#64748b',
  Mat_Stunt_Steel_Dark: '#27272a',
  Mat_Stunt_Steel_Mid: '#52525b',
  Mat_Stunt_Wall_Metal: '#64748b',
  Mat_Stunt_Wall_Rib: '#475569',
  Mat_Stunt_Wainscot: '#334155',
  Mat_Stunt_Bay_Interior: '#0f172a',
  Mat_Stunt_Window_Dark: '#1e293b',
  Mat_Stunt_Wood_Dark: '#6b4423',
  Mat_Stunt_Wood_Light: '#a16c3e',
  Mat_Stunt_Rubber: '#18181b',
  Mat_Stunt_Chrome: '#cbd5e1',
  Mat_Stunt_Aluminum: '#cbd5e1',
  Mat_Stunt_Brick_Trim: '#8c4332',
  Mat_Stunt_Horizon_A: '#475569',
  Mat_Stunt_Foothill: '#4a6741',
  Mat_Stunt_Ty_Teal: '#0d9488',
  Mat_Stunt_Rust_Red: '#991b1b',
  Mat_Stunt_Cardboard: '#b47b44',
};

const TRACK_ENV_MATERIAL_COLORS: Record<string, string> = {
  // 1/4-Mile Dirt Track
  Mat_FT_Pad_Red: '#dc2626',
  Mat_FT_Yellow: '#f59e0b',
  Mat_FT_Aluminum: '#94a3b8',
  Mat_FT_Wall_White: '#d4d4d8',
  Mat_FT_Steel_Dark: '#27272a',
  Mat_FT_Concrete: '#6b7280',
  // Nashville GP
  Mat_LS_Awning_Orange: '#ea580c',
  Mat_LS_Awning_Red: '#dc2626',
  Mat_LS_Awning_Teal: '#0d9488',
  Mat_LS_Steel_Dark: '#27272a',
  Mat_LS_Concrete: '#6b7280',
  Mat_LS_White: '#e2e8f0',
  Mat_LS_Pit_Asphalt: '#27272a',
  Mat_LS_Oak_Green: '#3f6212',
  Mat_LS_Pine_Green: '#166534',
  Mat_LS_Wood: '#784824',
  Mat_LS_Urban_Plaza: '#71717a',
  Mat_LS_River_Blue: '#0284c7',
  Mat_LS_Steel_Mid: '#52525b',
  Mat_LS_Alum_Tower: '#94a3b8',
};

const ENV_PRESERVE_EMISSIVE = new Set([
  'Mat_Stunt_Flood_Glow',
  'Mat_Stunt_Bay_Glow',
  'Mat_Stunt_Headlight_Glow',
]);
const ENV_SKIP_EDGE_SUBSTRINGS = [
  'asphalt',
  'gravel',
  'apron',
  'wheelie',
  'stripe',
  'skid',
  'drift_ring',
  'circuit_',
  'fence_mesh',
  'horizon',
  'foothill',
  'parking_line',
  'sign_',
  'banner_',
  'dist_face',
  'burnout',
  'lamp_bulb',
  'light_strip',
  'lens_',
  'facade_uv',
  'chevron_face',
  'decal_',
];

const STUNT_NO_SHADOW_SUBSTRINGS = [
  'asphalt',
  'gravel',
  'apron',
  'wheelie_',
  'drift_pad',
  'drift_ring',
  'drift_skid',
  'circuit_',
  'parking_line',
  'skid',
  'fence',
  'wire',
  'post',
  'foot',
  'env_gr_',
  'env_perim_',
  'env_flood_',
  'env_circuit_',
  'kicker_rail',
  'kicker_strut',
  'sign_',
  'banner_',
  'horizon',
  'foothill',
];

function StuntLotEnvironment() {
  const gltf = useGLTF(STUNT_LOT_ENV_GLB);

  const batched = useMemo(() => {
    const copy = gltf.scene.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.scale.set(1, 1, 1);

    copy.traverse((obj) => {
      if (obj.name && HIDDEN_ENV_PROP_PREFIXES.some((prefix) => obj.name.startsWith(prefix))) {
        obj.visible = false;
        obj.raycast = () => null;
      }
    });

    const cleanupCel = applyHardRCelMaterial(copy, {
      addEdgeOutlines: true,
      edgeThresholdAngle: 30,
      castShadow: true,
      receiveShadow: true,
      preserveMaterialNames: ENV_PRESERVE_EMISSIVE,
      skipEdgeSubstrings: ENV_SKIP_EDGE_SUBSTRINGS,
      materialColorOverrides: STUNT_ENV_MATERIAL_COLORS,
    });

    // Configure alpha-cutout chain-link fence panels, non-shadow ground/clutter meshes, and emissive lenses
    copy.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
      if (obj.userData.__hardrOutlineHelper) return;

      const lower = obj.name.toLowerCase();
      if (STUNT_NO_SHADOW_SUBSTRINGS.some((sub) => lower.includes(sub))) {
        obj.castShadow = false;
        obj.receiveShadow = true;
      }
      obj.raycast = () => null;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.name.toLowerCase().includes('chainlink')) {
          m.transparent = false;
          m.alphaTest = 0.45;
          m.depthWrite = true;
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
          obj.castShadow = false;
        } else if (ENV_PRESERVE_EMISSIVE.has(m.name)) {
          const matAny = m as THREE.Material & { toneMapped?: boolean };
          matAny.toneMapped = false;
          matAny.needsUpdate = true;
        }
      }
    });

    const result = buildBatchedStaticScene(copy);
    return {
      group: result.group,
      dispose: () => {
        result.dispose();
        cleanupCel();
      },
    };
  }, [gltf.scene]);

  useEffect(() => {
    return () => batched.dispose();
  }, [batched]);

  return <primitive object={batched.group} />;
}

function BurnoutPitTargetRing() {
  const inBurnoutPit = useStuntStore((s) => s.inBurnoutPit);

  return (
    <group position={[24, 0.032, 2]} raycast={() => null}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.15, 3.65, 32]} />
        <meshBasicMaterial color={inBurnoutPit ? '#4ade80' : '#facc15'} />
      </mesh>
    </group>
  );
}

function DriftCarTargetRing() {
  const nearDriftCar = useStuntStore((s) => s.nearDriftCar);
  const isDrifting = useStuntStore((s) => s.isDrifting);

  const color = nearDriftCar && isDrifting ? '#4ade80' : nearDriftCar ? '#f97316' : '#facc15';

  return (
    <group position={[26, 0.032, -38]} raycast={() => null}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[7.2, 7.8, 40]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

const DRUM_SPOTS: Array<[number, number, number]> = [
  [-10.5, 0, 2.5],
  [-9.7, 0, 2.5],
  [-10.1, 0.85, 2.5],
  [14.5, 0, -8.5],
  [15.3, 0, -8.5],
  [14.9, 0.85, -8.5],
  [-32.0, 0, -28.0],
  [-31.2, 0, -28.0],
  [-31.6, 0.85, -28.0],
];

const CONE_SPOTS: Array<[number, number, number]> = [
  // Burnout Pit corners
  [20.2, 0, 6.0],
  [27.8, 0, 6.0],
  [27.8, 0, -2.0],
  [20.2, 0, -2.0],
  // Drift Car Pad outer corners
  [16.0, 0, -28.0],
  [36.0, 0, -28.0],
  [36.0, 0, -48.0],
  [16.0, 0, -48.0],
  // Wheelie Strip edges
  [-3.6, 0, 9.0],
  [3.6, 0, 9.0],
  [-3.6, 0, -26.0],
  [3.6, 0, -26.0],
];

const PALLET_SPOTS: Array<[number, number, number]> = [
  [10.5, 0, 14.5],
  [-11.5, 0, 18.0],
  [42.0, 0, -24.0],
];

const CRATE_SPOTS: Array<[number, number, number]> = [
  [10.3, 0.16, 14.5],
  [-11.4, 0.16, 18.0],
  [32.0, 0, 20.0],
  [32.8, 0, 20.0],
];

const TRACK_PRESERVE_EMISSIVE = new Set([
  'Mat_FT_Flood_Glow',
  'Mat_FT_Race_Light',
  'Mat_LS_Neon_Pink',
  'Mat_LS_Neon_Cyan',
  'Mat_LS_Neon_Gold',
  'Mat_LS_Race_Light',
]);
const TRACK_SKIP_EDGE_SUBSTRINGS = [
  'track_surface',
  'track_asphalt',
  'gravel',
  'hills',
  'infield',
  'foothill',
  'banner',
  'sign',
  'gantry_banner',
  'light_bank',
  'sf_check',
  'pit_lane',
  'rumble_curbs',
  'inner_apron',
  'tree_canopy',
  'river',
  'plaza',
  'neon_',
  'marquee',
  'grid_slot',
  'grid_line',
  'chevron',
  'sponsor_board',
  'sponsor_face',
  'marker_face',
  'scoreboard_face',
  'tower_sign',
  'valance',
  'light_glow',
];

const TRACK_COLLIDER_SUBSTRINGS = [
  'track_surface',
  'track_asphalt',
  'gravel',
  'rumble_curbs',
  'pit_lane',
  'inner_apron',
  'infield_floor',
  'monterey_hills',
  'outer_wall',
  'barrier_armco',
  'airfence',
];

function TrackArenaEnvironment({ glbPath }: { glbPath: string }) {
  const gltf = useGLTF(glbPath);
  const gl = useThree((s) => s.gl);
  const maxAnisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());

  const batched = useMemo(() => {
    const copy = gltf.scene.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.scale.set(1, 1, 1);

    const dirtUpgrade =
      glbPath === FLAT_TRACK_ENV_GLB
        ? upgradeFlatTrackSurfaces(copy, maxAnisotropy)
        : null;
    const preserveMaterialNames = dirtUpgrade
      ? new Set([...TRACK_PRESERVE_EMISSIVE, ...dirtUpgrade.preserveMaterialNames])
      : TRACK_PRESERVE_EMISSIVE;

    const cleanupCel = applyHardRCelMaterial(copy, {
      addEdgeOutlines: true,
      edgeThresholdAngle: 34,
      castShadow: true,
      receiveShadow: true,
      preserveMaterialNames,
      skipEdgeSubstrings: TRACK_SKIP_EDGE_SUBSTRINGS,
      materialColorOverrides: TRACK_ENV_MATERIAL_COLORS,
    });

    copy.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.__hardrOutlineHelper) return;
      const lower = obj.name.toLowerCase();
      if (
        lower.includes('track_') ||
        lower.includes('gravel') ||
        lower.includes('hills') ||
        lower.includes('infield') ||
        lower.includes('foothill') ||
        lower.includes('pit_lane') ||
        lower.includes('inner_apron') ||
        lower.includes('river') ||
        lower.includes('plaza')
      ) {
        obj.castShadow = false;
        obj.receiveShadow = true;
      }
      obj.raycast = () => null;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && TRACK_PRESERVE_EMISSIVE.has(m.name)) {
          const matAny = m as THREE.Material & { toneMapped?: boolean };
          matAny.toneMapped = false;
          matAny.needsUpdate = true;
        }
      }
    });

    const result = buildBatchedStaticScene(copy);
    return {
      group: result.group,
      dispose: () => {
        result.dispose();
        cleanupCel();
        dirtUpgrade?.dispose();
      },
    };
  }, [gltf.scene, glbPath, maxAnisotropy]);

  useEffect(() => {
    return () => batched.dispose();
  }, [batched]);

  const colliderGeos = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const results: Array<{ key: string; vertices: Float32Array; indices: Uint32Array }> = [];
    const tmp = new THREE.Vector3();
    let idxCounter = 0;

    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const lower = obj.name.toLowerCase();
      if (!TRACK_COLLIDER_SUBSTRINGS.some((sub) => lower.includes(sub))) return;

      const geo = obj.geometry;
      const posAttr = geo.attributes.position;
      if (!posAttr || posAttr.count === 0) return;

      const vertices = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        tmp.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        vertices[i * 3] = tmp.x;
        vertices[i * 3 + 1] = tmp.y;
        vertices[i * 3 + 2] = tmp.z;
      }

      let indices: Uint32Array;
      if (geo.index) {
        indices = Uint32Array.from(geo.index.array);
      } else {
        indices = new Uint32Array(posAttr.count);
        for (let i = 0; i < posAttr.count; i++) {
          indices[i] = i;
        }
      }

      results.push({
        key: `${obj.name || 'mesh'}-${idxCounter}`,
        vertices,
        indices,
      });
      idxCounter += 1;
    });

    return results;
  }, [gltf.scene]);

  return (
    <>
      <primitive object={batched.group} />
      <RigidBody type="fixed" colliders={false} friction={0} restitution={0.05}>
        {colliderGeos.map((c) => (
          <TrimeshCollider
            key={c.key}
            args={[c.vertices, c.indices]}
            friction={0}
            restitution={0.05}
          />
        ))}
      </RigidBody>
    </>
  );
}

function ArenaCameraFarSync({ far }: { far: number }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const cam = get().camera;
    if (!(cam instanceof THREE.PerspectiveCamera)) return undefined;
    const prev = cam.far;
    cam.far = far;
    cam.updateProjectionMatrix();
    return () => {
      cam.far = prev;
      cam.updateProjectionMatrix();
    };
  }, [get, far]);
  return null;
}

export function StuntLotScene() {
  const arenaId = useStuntStore((s) => s.arenaId);
  const bikeId = useStuntStore((s) => s.bikeId);
  const characterId = useStuntStore((s) => s.characterId);
  const arenaCfg = STUNT_ARENAS[arenaId];

  useEffect(() => {
    preloadBikeModel(bikeId);
    preloadCharacterModel(characterId);
    useGLTF.preload(arenaCfg.glbPath);
    if (arenaId === 'stunt_lot') {
      preloadCharacterModel('ty');
      preloadBikeModel('bike-blue-261');
      useGLTF.preload(STUNT_LOT_PROPS_GLB);
      useGLTF.preload(CONCRETE_DIVIDER_GLB);
    }
  }, [arenaId, arenaCfg.glbPath, bikeId, characterId]);

  const isStuntLot = arenaId === 'stunt_lot';
  const isLaguna = arenaId === 'laguna_seca';

  return (
    <>
      <color attach="background" args={['#38bdf8']} />
      <fog attach="fog" args={['#bae6fd', arenaCfg.fogNear, arenaCfg.fogFar]} />
      <ArenaCameraFarSync far={arenaCfg.cameraFar} />
      <StuntSnapshotBridge />
      <StuntMultiplayerBridge />
      <RemoteRidersLayer />
      {isStuntLot ? <TyPaceSetterAI /> : null}
      <StuntCameraModulesLayer />

      {/* Crisp late-afternoon outdoor California sun & shadows */}
      <ambientLight intensity={0.85} color="#fff7ed" />
      <hemisphereLight args={['#bae6fd', '#3f3f46', 0.55]} />
      <directionalLight
        position={isLaguna ? [280, 320, 260] : [36, 54, 30]}
        intensity={2.2}
        color="#fffbeb"
        castShadow={!isLaguna}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={isStuntLot ? 190 : 320}
        shadow-camera-left={isStuntLot ? -68 : -110}
        shadow-camera-right={isStuntLot ? 68 : 110}
        shadow-camera-top={isStuntLot ? 68 : 110}
        shadow-camera-bottom={isStuntLot ? -68 : -110}
        shadow-bias={-0.0004}
      />

      {isStuntLot ? (
        <>
          <StuntLotEnvironment />
          <ModelErrorBoundary modelId="concrete_divider" modelKind="prop" fallback={null}>
            <Suspense fallback={null}>
              <StuntLotConcreteDividers />
            </Suspense>
          </ModelErrorBoundary>
          <BurnoutPitTargetRing />
          <DriftCarTargetRing />
        </>
      ) : null}

      <Physics key={`physics-${arenaId}`} gravity={[0, -13.25, 0]}>
        {arenaId === 'flat_track' ? (
          <TrackArenaEnvironment glbPath={FLAT_TRACK_ENV_GLB} />
        ) : arenaId === 'laguna_seca' ? (
          <TrackArenaEnvironment glbPath={LAGUNA_SECA_ENV_GLB} />
        ) : null}

        {isStuntLot ? (
          <>
            {/* Fixed Ground Floor, Perimeter Containment (112x112m) & Static Structure Colliders */}
            <RigidBody type="fixed" friction={0} restitution={0.05}>
              <CuboidCollider args={[62, 0.5, 62]} position={[0, -0.5, -26]} />
              <CuboidCollider args={[58, 3, 0.5]} position={[0, 2.5, -82.5]} />
              <CuboidCollider args={[58, 3, 0.5]} position={[0, 2.5, 30.0]} />
              <CuboidCollider args={[0.5, 3, 58]} position={[-56.5, 2.5, -26]} />
              <CuboidCollider args={[0.5, 3, 58]} position={[56.5, 2.5, -26]} />
              {/* Parked Drift Car Gymkhana Obstacle */}
              <CuboidCollider args={[2.12, 0.72, 0.92]} position={[26.0, 0.72, -38.0]} />
              {/* East Spectator Bleachers */}
              <CuboidCollider args={[1.55, 1.15, 1.35]} position={[47.46, 1.15, 2.0]} />
              {/* SW Shop Pickup Truck */}
              <CuboidCollider args={[0.9, 1.0, 1.9]} position={[-34.0, 1.0, 22.77]} />
              {/* Burnout Pit Arch Columns */}
              <CuboidCollider args={[0.3, 1.95, 0.3]} position={[20.0, 1.95, -3.0]} />
              <CuboidCollider args={[0.3, 1.95, 0.3]} position={[28.0, 1.95, -3.0]} />
              {/* Ty #261 Ground-Level Memorial Monument Plinth */}
              <CuboidCollider args={[1.35, 0.95, 0.85]} position={[8.5, 0.95, -76.5]} />
              {/* Rear Bay Safety Bollards */}
              <CuboidCollider args={[0.18, 0.55, 0.18]} position={[0.35, 0.55, 29.3]} />
              <CuboidCollider args={[0.18, 0.55, 0.18]} position={[5.65, 0.55, 29.3]} />
            </RigidBody>

            {/* Hero Stunt Obstacles (Trimesh Ramps + Container Gap + NW Practice Kicker + Quarter-Pipe) */}
            <RigidBody type="fixed" colliders="trimesh" position={[-20, 0, -4]} friction={0.08}>
              <ClonedStuntProp name="prop_kicker_ramp" />
            </RigidBody>

            <RigidBody type="fixed" colliders="cuboid" position={[-20, 0, -10.7]}>
              <ClonedStuntProp name="prop_shipping_container" />
            </RigidBody>

            <RigidBody
              type="fixed"
              colliders="trimesh"
              position={[-20, 0, -17.3]}
              rotation={[0, Math.PI, 0]}
              friction={0.08}
            >
              <ClonedStuntProp name="prop_kicker_ramp" />
            </RigidBody>

            {/* Bonus NW Free-Ride Practice Kicker */}
            <RigidBody
              type="fixed"
              colliders="trimesh"
              position={[-34, 0, -52]}
              rotation={[0, -0.45, 0]}
              friction={0.08}
            >
              <ClonedStuntProp name="prop_kicker_ramp" />
            </RigidBody>

            <RigidBody type="fixed" colliders="trimesh" position={[0, 0, -74]} friction={0.08}>
              <ClonedStuntProp name="prop_quarter_pipe" />
            </RigidBody>

            {/* Burnout Pit Visual Pad */}
            <group position={[24, 0, 2]}>
              <ClonedStuntProp name="prop_burnout_pad" addEdgeOutlines={false} />
            </group>

            {/* Perimeter Static Shop Dumpster & Tire Stack Barriers */}
            <RigidBody type="fixed" colliders="cuboid" position={[34, 0, 25]} rotation={[0, -0.35, 0]}>
              <ClonedEnvTrellisProp name="trellis_prop_dumpster" />
            </RigidBody>

            {([-26, -11, 11, 26] as const).map((xPos) => (
              <RigidBody
                key={`tire-wall-${xPos}`}
                type="fixed"
                colliders="hull"
                position={[xPos, 0, -76.5]}
              >
                <ClonedStuntProp name="prop_tire_stack" />
              </RigidBody>
            ))}

            {/* Destructible Low-Mass Physics Props (Scatter Without Stalling the Bike) */}
            {DRUM_SPOTS.map((pos, idx) => (
              <RigidBody
                key={`drum-${idx}`}
                type="dynamic"
                colliders="hull"
                mass={0.75}
                linearDamping={0.6}
                angularDamping={0.4}
                restitution={0.45}
                position={pos}
              >
                <ClonedEnvTrellisProp name="trellis_prop_oil_drum" />
              </RigidBody>
            ))}

            {CONE_SPOTS.map((pos, idx) => (
              <RigidBody
                key={`cone-${idx}`}
                type="dynamic"
                colliders="hull"
                mass={0.25}
                linearDamping={0.7}
                angularDamping={0.5}
                restitution={0.35}
                position={pos}
              >
                <ClonedStuntProp name="prop_traffic_cone" />
              </RigidBody>
            ))}

            {PALLET_SPOTS.map((pos, idx) => (
              <RigidBody
                key={`pallet-${idx}`}
                type="dynamic"
                colliders="cuboid"
                mass={0.85}
                linearDamping={0.75}
                position={pos}
              >
                <ClonedEnvTrellisProp
                  name="trellis_prop_wood_pallet"
                  scaleOverride={PALLET_TRELLIS_SCALE}
                />
              </RigidBody>
            ))}

            {CRATE_SPOTS.map((pos, idx) => (
              <RigidBody
                key={`crate-${idx}`}
                type="dynamic"
                colliders="cuboid"
                mass={0.55}
                linearDamping={0.65}
                position={pos}
              >
                <ClonedStuntProp name="prop_parts_crate" />
              </RigidBody>
            ))}
          </>
        ) : null}

        {/* Arcade Rider + Bike Controller */}
        <StuntBikeController />
      </Physics>
      <StuntClipCaptureRig />
    </>
  );
}
