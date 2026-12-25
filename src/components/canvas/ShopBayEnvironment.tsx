'use client';

import { useGLTF } from '@react-three/drei';
useGLTF.setDecoderPath('/draco/');
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '@/store/useGameStore';
import { TOON_GRADIENT_MAP } from '@/utils/celShader';
import { SafeHtml as Html } from './SafeHtml';
import {
  AirCompressor3D,
  ClothingRackProp3D,
  SHOP_WHITE_MATERIAL_COLORS,
  VtwinEngineStand3D,
} from './ShopCustomProps3D';

const EMISSIVE_MATS = new Set([
  'Mat_Arcade_Marquee_Tex',
  'Mat_Arcade_Screen_Tex',
  'Mat_Diag_Screen_Tex',
  'Mat_Edison_Bulb',
  'Mat_Arcade_Trim',
  'Mat_Screen_Cyan',
  'Mat_Arcade_Screen',
  'Mat_Arcade_Marquee',
]);

const SKIP_EDGE_PREFIXES = [
  'arch_floor_showroom_wood',
  'arch_floor_bay_concrete',
  'entry_welcome_mat',
  'bay_01_mark_',
  'bay_02_mark_',
  'bay_03_mark_',
  'ow_',
  'wall_atlas_',
  'hero_decal_',
];

const SMOOTH_ORGANIC_SUBSTRINGS = [
  '_tank',
  '_fairing',
  '_fender',
  '_tire',
  '_rim_lip',
  '_saddlebag',
  '_windscreen',
  '_exhaust',
  '_seat',
  '_chin_spoiler',
  '_shock',
  '_frame_cradle',
  '_fork_',
  '_swingarm',
  '_bagger_bars',
  '_tbar_',
  '_shirt_body_',
  'dp_helmet',
  'dp_compressor_tank',
  'dp_lamp_shade',
  'dp_oil_caddy_tank',
  'dp_fire_ext',
  'hero_shirt_',
  'hero_hoodie_',
];

const HIDDEN_NODE_EXACT = new Set([
  'bay_01_lift',
  'bay_02_lift',
  'bay_03_lift',
  'bay_stool_2',
  'bay_tool_cabinet_1',
  'bay_tool_cabinet_2',
  'trellis_bay_tool_cabinet_1',
  'trellis_bay_tool_cabinet_2',
  'trellis_bay_stool_1',
  'trellis_bay_stool_2',
  'trellis_apparel_rack_humor',
  'trellis_apparel_rack_definition',
  'apparel_rack_humor_wrap',
  'apparel_rack_definition_wrap',
  'staff_dick',
  'staff_v',
  'staff_scooter',
]);

const HIDDEN_NODE_PREFIXES = [
  'dp_creeper_',
  'dp_oil_caddy_',
  'dp_engine_stand_',
  'dp_compressor_',
  'dp_helmet_',
  'wall_atlas_',
  'ow_front_',
];

function isOneWayWall(node: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node;
  while (cur) {
    if (cur.name.startsWith('ow_') || cur.name === 'walls_oneway_cutaway') {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function shouldSkipEdges(meshName: string, oneWay: boolean): boolean {
  if (oneWay) return true;
  if (SKIP_EDGE_PREFIXES.some((prefix) => meshName.startsWith(prefix))) return true;
  if (meshName.startsWith('staff_')) return true;
  if (SMOOTH_ORGANIC_SUBSTRINGS.some((part) => meshName.includes(part))) return true;
  return false;
}

function convertToBayCartoonMaterial(
  oldMat: THREE.Material,
  oneWay: boolean,
  createdMaterials: THREE.Material[],
): THREE.Material {
  const std = oldMat as THREE.MeshStandardMaterial;
  const matName = std.name || '';
  const map = std.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;
  }

  const baseMatName = matName.replace(/\.\d+$/, '');
  const overrideHex = !map ? SHOP_WHITE_MATERIAL_COLORS[baseMatName] : undefined;
  const baseColor = map
    ? new THREE.Color('#ffffff')
    : overrideHex
      ? new THREE.Color(overrideHex)
      : (std.color?.clone() ?? new THREE.Color('#cccccc'));

  let nextMat: THREE.Material;
  if (EMISSIVE_MATS.has(matName)) {
    nextMat = new THREE.MeshBasicMaterial({
      color: baseColor,
      map,
      toneMapped: false,
    });
  } else if (matName === 'Mat_Frosted_Glass' || (std.transparent && std.opacity < 0.99)) {
    nextMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      transparent: true,
      opacity: 0.45,
      roughness: 0.25,
      metalness: 0.05,
      depthWrite: false,
    });
  } else {
    nextMat = new THREE.MeshToonMaterial({
      color: baseColor,
      map,
      gradientMap: TOON_GRADIENT_MAP,
      side: oneWay ? THREE.FrontSide : std.side,
    });
  }

  createdMaterials.push(nextMat);
  return nextMat;
}

function BreakerPanel3D() {
  const breakerBlown = useGameStore((s) => s.breakerBlown);
  const flashRef = useRef<THREE.Mesh>(null);
  const emergencyLightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (flashRef.current) {
      const pulse = breakerBlown ? 0.9 + Math.sin(t * 14) * 0.28 : 1;
      flashRef.current.scale.setScalar(pulse);
    }
    if (emergencyLightRef.current) {
      emergencyLightRef.current.intensity = breakerBlown
        ? 2.4 + Math.sin(t * 14) * 1.4
        : 0;
    }
  });

  return (
    <group
      position={[2.88, 2.05, -2.33]}
      onClick={(e) => {
        e.stopPropagation();
        useGameStore.getState().resetBreaker();
      }}
      onPointerOver={(e) => {
        if (breakerBlown) {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Generous invisible tap/click volume centered on the real 3D breaker panel */}
      <mesh>
        <boxGeometry args={[0.95, 1.15, 0.55]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Status beacon indicator LED */}
      <mesh ref={flashRef} position={[0.22, 0.28, 0.16]} raycast={() => null}>
        <sphereGeometry args={[0.072, 12, 12]} />
        <meshBasicMaterial color={breakerBlown ? '#ef4444' : '#22c55e'} />
      </mesh>

      {breakerBlown ? (
        <>
          <pointLight
            ref={emergencyLightRef}
            position={[0, 0.2, 0.45]}
            distance={5.5}
            color="#ef4444"
            intensity={2.4}
          />
          <Html center position={[0, 0.72, 0.2]}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                useGameStore.getState().resetBreaker();
              }}
              className="animate-bounce cursor-pointer touch-manipulation whitespace-nowrap rounded-lg border-3 border-black bg-red-500 px-3 py-1 text-xs font-black uppercase text-white shadow-[3px_3px_0px_#000]"
            >
              TAP TO RESET BREAKER!
            </button>
          </Html>
        </>
      ) : null}
    </group>
  );
}

export function ShopBayEnvironment() {
  const gltf = useGLTF('/models/hardr_shop.glb');
  const breakerBlown = useGameStore((s) => s.breakerBlown);
  const leverRef = useRef<THREE.Object3D | null>(null);

  const { bayScene, leverNode, disposables } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const createdGeometries: THREE.BufferGeometry[] = [];
    const createdMaterials: THREE.Material[] = [];
    const inkLineMat = new THREE.LineBasicMaterial({ color: '#111111' });
    createdMaterials.push(inkLineMat);
    let foundLever: THREE.Object3D | null = null;

    cloned.traverse((obj) => {
      if (
        HIDDEN_NODE_EXACT.has(obj.name) ||
        HIDDEN_NODE_PREFIXES.some((prefix) => obj.name.startsWith(prefix))
      ) {
        obj.visible = false;
        obj.raycast = () => null;
        return;
      }

      if (obj.name === 'breaker_shutoff_lever') {
        foundLever = obj;
      }

      if (!(obj instanceof THREE.Mesh)) return;

      const oneWay = isOneWayWall(obj);
      if (oneWay) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        obj.raycast = () => null;
      } else {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.raycast = () => null;
      }

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) =>
          convertToBayCartoonMaterial(m, oneWay, createdMaterials),
        );
      } else if (obj.material) {
        obj.material = convertToBayCartoonMaterial(obj.material, oneWay, createdMaterials);
      }

      if (!shouldSkipEdges(obj.name, oneWay) && obj.geometry) {
        const edges = new THREE.EdgesGeometry(obj.geometry, 32);
        createdGeometries.push(edges);
        const line = new THREE.LineSegments(edges, inkLineMat);
        line.raycast = () => null;
        obj.add(line);
      }
    });

    return {
      bayScene: cloned,
      leverNode: foundLever,
      disposables: { geometries: createdGeometries, materials: createdMaterials },
    };
  }, [gltf.scene]);

  useEffect(() => {
    leverRef.current = leverNode;
    return () => {
      leverRef.current = null;
      for (const geom of disposables.geometries) {
        geom.dispose();
      }
      for (const mat of disposables.materials) {
        mat.dispose();
      }
    };
  }, [leverNode, disposables]);

  useFrame((_, delta) => {
    const lever = leverRef.current;
    if (!lever) return;
    const targetRotX = breakerBlown ? 0.85 : -0.25;
    lever.rotation.x = THREE.MathUtils.lerp(
      lever.rotation.x,
      targetRotX,
      Math.min(1, delta * 12),
    );
  });

  return (
    <group>
      {/* Offset hardr_shop.glb so bay_01_lift ([4.95, 0, -3.15]) lands at [0.28, 0, 0] */}
      <group position={[-4.67, 0, 3.15]}>
        <primitive object={bayScene} />
      </group>
      <ClothingRackProp3D position={[-11.47, 0, 1.52]} rotationY={Math.PI / 2} />
      <ClothingRackProp3D position={[-11.47, 0, 4.92]} rotationY={Math.PI / 2} />
      <VtwinEngineStand3D position={[-2.5, 0, 2.12]} rotationY={-0.35} />
      <AirCompressor3D position={[2.91, 0, -1.4]} rotationY={-0.45} />
      <BreakerPanel3D />
    </group>
  );
}

useGLTF.preload('/models/hardr_shop.glb');
