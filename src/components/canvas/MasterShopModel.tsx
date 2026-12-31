'use client';

import { useGLTF } from '@react-three/drei';
useGLTF.setDecoderPath('/draco/');
import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import {
  CHARACTER_MODELS,
  preloadBikeModel,
  type CharacterModelId,
  type CharacterPoseState,
} from '@/data/modelRegistry';
import { getStaffGreeting } from '@/data/staffDialogue';
import { resolveCustomerMemoryState } from '@/features/npc-memory/resolver';
import { useShopStore } from '@/store/useShopStore';
import type { BayActivityState, CameraFocusZone, StaffId } from '@/types/shop';
import { CharacterModel3D } from './CharacterModel3D';
import { MotorcycleModel3D } from './MotorcycleModel3D';
import { SafeHtml as Html } from './SafeHtml';
import {
  AirCompressor3D,
  ClothingRackProp3D,
  HelmetDisplayRack3D,
  LiftLoadingRamp3D,
  OilDrainPan3D,
  SHOP_WHITE_MATERIAL_COLORS,
  ShopRollingStool3D,
  VtwinEngineStand3D,
} from './ShopCustomProps3D';
import { TOON_GRADIENT_MAP } from './ToonMaterial';

export type InteractiveZoneId =
  | 'entry_doors'
  | 'apparel_humor'
  | 'apparel_definition'
  | 'apparel_hats'
  | 'apparel_table'
  | 'zone_apparel'
  | 'zone_parts'
  | 'counter_service'
  | 'arcade_flat_rate_panic'
  | 'bay_01'
  | 'bay_02'
  | 'bay_03'
  | 'zone_service_bays'
  | 'portal_stunt_lot'
  | 'breaker_panel'
  | 'staff_dick'
  | 'staff_scooter'
  | 'staff_v'
  | 'oneway_wall'
  | 'floor';

interface ZoneMeta {
  zone: InteractiveZoneId;
  label: string;
  targetName: string;
}

const ZONE_PRIORITY: Array<{ match: string; meta: Omit<ZoneMeta, 'targetName'> }> = [
  { match: 'trellis_arcade_flat_rate_panic', meta: { zone: 'arcade_flat_rate_panic', label: 'Flat Rate Panic • Play' } },
  { match: 'arcade_flat_rate_panic', meta: { zone: 'arcade_flat_rate_panic', label: 'Flat Rate Panic • Play' } },
  { match: 'arch_rollup_bay_door', meta: { zone: 'portal_stunt_lot', label: 'Out Back • Stunt Lot' } },
  { match: 'rollup_', meta: { zone: 'portal_stunt_lot', label: 'Out Back • Stunt Lot' } },
  { match: 'bay_01_lift', meta: { zone: 'bay_01', label: 'Bay 1 • Play' } },
  { match: 'bay_02_lift', meta: { zone: 'bay_02', label: 'Bay 2 • Play' } },
  { match: 'bay_03_lift', meta: { zone: 'bay_03', label: 'Bay 3 • Play' } },
  { match: 'bay_breaker_panel', meta: { zone: 'breaker_panel', label: '200A Breaker Panel' } },
  { match: 'trellis_bay_tool_cabinet_1', meta: { zone: 'zone_service_bays', label: 'Service Bays' } },
  { match: 'trellis_bay_tool_cabinet_2', meta: { zone: 'zone_service_bays', label: 'Service Bays' } },
  { match: 'trellis_bay_air_hose_reel', meta: { zone: 'zone_service_bays', label: 'Service Bays' } },
  { match: 'trellis_parts_chrome_shelves', meta: { zone: 'zone_parts', label: 'Parts & Oil Counter' } },
  { match: 'trellis_parts_oil_drum_stack', meta: { zone: 'zone_parts', label: 'Parts & Oil Counter' } },
  { match: 'trellis_parts_tool_chest', meta: { zone: 'zone_parts', label: 'Parts & Oil Counter' } },
  { match: 'trellis_counter_ai_diagnostic_terminal', meta: { zone: 'counter_service', label: 'Service Counter & Diagnostics' } },
  { match: 'trellis_counter_vintage_register', meta: { zone: 'counter_service', label: 'Service Counter & Diagnostics' } },
  { match: 'apparel_rack_humor', meta: { zone: 'apparel_humor', label: 'Hard R Apparel & Humor' } },
  { match: 'apparel_rack_definition', meta: { zone: 'apparel_definition', label: 'Hard R Apparel & Merch' } },
  { match: 'apparel_hat_pegboard', meta: { zone: 'apparel_hats', label: 'Hats & Beanies Wall' } },
  { match: 'apparel_sticker_table', meta: { zone: 'apparel_table', label: 'Hard R Originals & Stickers' } },
  { match: 'staff_dick', meta: { zone: 'staff_dick', label: 'Talk to Dick' } },
  { match: 'staff_scooter', meta: { zone: 'staff_scooter', label: 'Talk to Scooter' } },
  { match: 'staff_v', meta: { zone: 'staff_v', label: 'Talk to V' } },
  { match: 'entry_doors', meta: { zone: 'entry_doors', label: 'Front Entry Doors' } },
  { match: 'zone_apparel', meta: { zone: 'zone_apparel', label: 'Apparel Department' } },
  { match: 'zone_parts', meta: { zone: 'zone_parts', label: 'Parts & Oil Counter' } },
  { match: 'counter_service', meta: { zone: 'counter_service', label: 'Service Counter & Diagnostics' } },
  { match: 'zone_service_bays', meta: { zone: 'zone_service_bays', label: 'Service Bays' } },
  { match: 'walls_oneway_cutaway', meta: { zone: 'oneway_wall', label: '' } },
];

const INVISIBLE_HITBOX_SPECS: Array<{
  zone: InteractiveZoneId;
  label: string;
  pos: [number, number, number];
  size: [number, number, number];
}> = [
  {
    zone: 'staff_dick',
    label: 'Talk to Dick',
    pos: [-0.5, 0.96, -4.05],
    size: [0.92, 1.96, 0.68],
  },
  {
    zone: 'staff_scooter',
    label: 'Talk to Scooter',
    pos: [-1.7, 0.92, 0.65],
    size: [0.92, 1.88, 0.72],
  },
  {
    zone: 'staff_v',
    label: 'Talk to V',
    pos: [-4.65, 0.9, -0.55],
    size: [0.92, 1.84, 0.72],
  },
  {
    zone: 'apparel_table',
    label: 'Hard R Originals & Stickers',
    pos: [-6.15, 0.52, -5.05],
    size: [1.85, 1.04, 0.85],
  },
];

const EMISSIVE_MATS = new Set([
  'Mat_Arcade_Marquee_Tex',
  'Mat_Arcade_Screen_Tex',
  'Mat_Diag_Screen_Tex',
  'Mat_Edison_Bulb',
  'Mat_Arcade_Trim',
  'Mat_Screen_Cyan',
  'Mat_Arcade_Screen',
  'Mat_Arcade_Marquee',
  'Mat_H3_Open_Neon',
  'Mat_H3_LED_Green',
  'Mat_H3_Wall_Screen',
  'Mat_Atlas_Pin_Glow',
  'Mat_Atlas_Pin_Gold',
  'Mat_Bike_TailLight_Emissive',
]);

const BACKLIT_SIGN_MATS = new Set(['Mat_Sign_Logo', 'Mat_DP_Sign_StuntLot']);

const GLOSSY_CHROME_MATS = new Set([
  'Mat_Chrome',
  'Mat_Hero_Chrome',
  'Mat_H2_Chrome',
  'Mat_H3_Chrome',
  'Mat_DP_Chrome',
  'Mat_Brass',
  'Mat_Hero_Brass',
  'Mat_DP_Brass',
  'Mat_Bike_Gold_Fork',
  'Mat_DP_Visor_Dark',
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

const STAFF_BARK_ANCHORS: Record<StaffId, [number, number, number]> = {
  dick: [-0.5, 2.38, -4.05],
  scooter: [-1.7, 2.22, 0.65],
  v: [-4.65, 2.24, -0.55],
};

const BAY_BADGE_POSITIONS: Array<[number, number, number]> = [
  [4.95, 2.28, -3.15],
  [4.95, 2.28, 0.35],
  [4.95, 2.28, 3.85],
];

const BAY_TECH_POSITIONS: Array<[number, number, number]> = [
  [5.45, 0, -2.12],
  [5.55, 0, 1.38],
  [4.85, 0, 4.78],
];

const BAY_TECH_ROTATIONS: Array<[number, number, number]> = [
  [0, -1.15, 0],
  [0, -1.57, 0],
  [0, -2.05, 0],
];

const BAY_TECH_STATIC_POSES: CharacterPoseState[] = [
  'stance_crossed_arms',
  'stance_hands_on_hips',
  'stance_wrench_ready',
];

const BAY_LIFT_BIKE_CONFIGS: Array<{
  bayIndex: 1 | 2 | 3;
  pos: [number, number, number];
  rampPos: [number, number, number];
  deckHeight: number;
  fallbackBike: 'track-bagger' | 'bigwheel-bagger' | 'club-dyna';
}> = [
  {
    bayIndex: 1,
    pos: [4.95, 0.44, -3.15],
    rampPos: [3.68, 0, -3.15],
    deckHeight: 0.44,
    fallbackBike: 'track-bagger',
  },
  {
    bayIndex: 2,
    pos: [4.95, 0.52, 0.35],
    rampPos: [3.68, 0, 0.35],
    deckHeight: 0.52,
    fallbackBike: 'bigwheel-bagger',
  },
  {
    bayIndex: 3,
    pos: [4.95, 0.4, 3.85],
    rampPos: [3.68, 0, 3.85],
    deckHeight: 0.4,
    fallbackBike: 'club-dyna',
  },
];

const BAY_TECH_CHARACTERS: CharacterModelId[] = ['tech_dale', 'tech_johnny', 'tech_walt'];

const HIDDEN_SHOP_EXACT = new Set([
  'trellis_bay_stool_1',
  'trellis_bay_stool_2',
  'trellis_apparel_rack_humor',
  'trellis_apparel_rack_definition',
  'apparel_rack_humor_wrap',
  'apparel_rack_definition_wrap',
  'bike_01_track_bagger',
  'bike_02_bigwheel_bagger',
  'bike_03_club_dyna',
  'hero_lift_b1_ramp_slab',
  'hero_lift_b2_ramp_slab',
  'hero_lift_b3_ramp_slab',
  'hero_decal_bay01_ramp_top',
  'hero_decal_bay02_ramp_top',
  'hero_decal_bay03_ramp_top',
  'hero_lift_b1_oil_pan',
  'hero_lift_b2_oil_pan',
  'hero_lift_b3_oil_pan',
  'hero_lift_b1_oil_pool',
  'hero_lift_b2_oil_pool',
  'hero_lift_b3_oil_pool',
  'fx_sunbeam_entry_card',
]);

const HIDDEN_SHOP_PREFIXES = [
  'wall_atlas_',
  'dp_creeper_',
  'dp_oil_caddy_',
  'dp_engine_stand_',
  'dp_helmet_',
  'dp_compressor_',
];

function mapBayActivityToPose(activity: BayActivityState): CharacterPoseState {
  switch (activity) {
    case 'WRENCHING':
      return 'wrenching';
    case 'SPARKS':
    case 'BREAKER_BLOWN':
      return 'electrocuted';
    case 'CHAOS_SMOKE':
      return 'panicked';
    case 'JOB_DONE':
      return 'celebrate';
    case 'IDLE':
    default:
      return 'idle';
  }
}

function resolveZoneTag(obj: THREE.Object3D): ZoneMeta {
  const chain: THREE.Object3D[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    chain.push(cur);
    cur = cur.parent;
  }

  for (const rule of ZONE_PRIORITY) {
    for (const node of chain) {
      if (node.name === rule.match || node.name.startsWith(rule.match)) {
        return {
          ...rule.meta,
          targetName: node.name,
        };
      }
    }
  }

  return { zone: 'floor', label: '', targetName: obj.name };
}

function shouldSkipEdges(meshName: string, zone: InteractiveZoneId): boolean {
  if (zone === 'oneway_wall') return true;
  if (SKIP_EDGE_PREFIXES.some((prefix) => meshName.startsWith(prefix))) return true;
  if (meshName.startsWith('staff_')) return true;
  if (SMOOTH_ORGANIC_SUBSTRINGS.some((part) => meshName.includes(part))) return true;
  return false;
}

function convertToCartoonMaterial(
  oldMat: THREE.Material,
  zone: InteractiveZoneId,
  disposables: { materials: THREE.Material[] },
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
  if (EMISSIVE_MATS.has(matName) || EMISSIVE_MATS.has(baseMatName)) {
    const emissiveColor =
      !map && baseMatName === 'Mat_Edison_Bulb' ? new THREE.Color('#ffe896') : baseColor;
    nextMat = new THREE.MeshBasicMaterial({
      color: emissiveColor,
      map,
      toneMapped: false,
    });
  } else if (GLOSSY_CHROME_MATS.has(baseMatName)) {
    const isVisor = baseMatName === 'Mat_DP_Visor_Dark';
    nextMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      map,
      metalness: isVisor ? 0.35 : 0.82,
      roughness: isVisor ? 0.16 : 0.22,
      envMapIntensity: 1.25,
      side: zone === 'oneway_wall' ? THREE.FrontSide : std.side,
    });
  } else if (BACKLIT_SIGN_MATS.has(baseMatName)) {
    nextMat = new THREE.MeshToonMaterial({
      color: baseColor,
      map,
      gradientMap: TOON_GRADIENT_MAP,
      emissive: new THREE.Color('#fff4dc'),
      emissiveMap: map,
      emissiveIntensity: 0.35,
      side: zone === 'oneway_wall' ? THREE.FrontSide : std.side,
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
      side: zone === 'oneway_wall' ? THREE.FrontSide : std.side,
    });
  }

  disposables.materials.push(nextMat);
  return nextMat;
}

export function MasterShopModel() {
  const gltf = useGLTF('/models/hardr_shop.glb');
  const liveBays = useShopStore((s) => s.liveBays);
  const overheadBarks = useShopStore((s) => s.overheadBarks);

  const [hovered, setHovered] = useState<{
    zone: InteractiveZoneId;
    label: string;
    anchorPos: [number, number, number];
  } | null>(null);

  const { shopScene, disposables } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const createdGeometries: THREE.BufferGeometry[] = [];
    const createdMaterials: THREE.Material[] = [];
    const inkLineMat = new THREE.LineBasicMaterial({ color: '#111111' });
    createdMaterials.push(inkLineMat);

    cloned.traverse((obj) => {
      if (
        HIDDEN_SHOP_EXACT.has(obj.name) ||
        HIDDEN_SHOP_PREFIXES.some((prefix) => obj.name.startsWith(prefix))
      ) {
        obj.visible = false;
        obj.raycast = () => null;
        return;
      }
      if (!(obj instanceof THREE.Mesh)) return;
      const meta = resolveZoneTag(obj);
      obj.userData.interactiveZone = meta.zone;
      obj.userData.interactiveLabel = meta.label;
      obj.userData.interactiveTargetName = meta.targetName;

      if (meta.zone === 'oneway_wall' || obj.name.startsWith('ow_')) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        obj.raycast = () => null;
      } else {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) =>
          convertToCartoonMaterial(m, meta.zone, { materials: createdMaterials }),
        );
      } else if (obj.material) {
        obj.material = convertToCartoonMaterial(obj.material, meta.zone, {
          materials: createdMaterials,
        });
      }

      if (!shouldSkipEdges(obj.name, meta.zone) && obj.geometry) {
        const edges = new THREE.EdgesGeometry(obj.geometry, 32);
        createdGeometries.push(edges);
        const line = new THREE.LineSegments(edges, inkLineMat);
        line.raycast = () => null;
        obj.add(line);
      }
    });

    return {
      shopScene: cloned,
      disposables: { geometries: createdGeometries, materials: createdMaterials },
    };
  }, [gltf.scene]);

  useEffect(() => {
    preloadBikeModel('track-bagger');
    preloadBikeModel('bigwheel-bagger');
    preloadBikeModel('club-dyna');
    return () => {
      for (const geom of disposables.geometries) {
        geom.dispose();
      }
      for (const mat of disposables.materials) {
        mat.dispose();
      }
      document.body.style.cursor = 'auto';
    };
  }, [disposables]);

  // Auto-expire overhead staff barks
  useEffect(() => {
    const timers: number[] = [];
    (['dick', 'scooter', 'v'] as StaffId[]).forEach((staffId) => {
      const bark = overheadBarks[staffId];
      if (!bark) return;
      const ms = Math.max(50, bark.expiresAt - Date.now());
      timers.push(
        window.setTimeout(() => {
          useShopStore.getState().clearOverheadBark(staffId);
        }, ms),
      );
    });
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [overheadBarks]);

  const handleStaffChat = (staffId: StaffId, focusZone: CameraFocusZone) => {
    const store = useShopStore.getState();
    const memState = resolveCustomerMemoryState(
      store.customerMemory,
      store.userProfile,
      store.userOrders,
    );
    store.setActiveDialogue(getStaffGreeting(staffId, store.products, memState));
    store.setCameraFocus(focusZone);
  };

  const handleZoneClick = (zone: InteractiveZoneId) => {
    const store = useShopStore.getState();
    switch (zone) {
      case 'entry_doors':
        store.pushOverheadBark('dick', "Door's open, boots wiped — go buy something!", 4200);
        break;
      case 'apparel_humor':
      case 'apparel_definition':
        store.setOpenDrawer('APPAREL', 'ALL');
        store.setCameraFocus('APPAREL');
        break;
      case 'apparel_hats':
        store.setOpenDrawer('APPAREL', 'hats_beanies');
        store.setCameraFocus('HATS');
        break;
      case 'apparel_table':
        store.setOpenDrawer('APPAREL', 'hard_r_originals');
        store.setCameraFocus('HATS');
        break;
      case 'zone_apparel':
        store.setOpenDrawer('APPAREL', 'ALL');
        store.setCameraFocus('APPAREL');
        break;
      case 'zone_parts':
        store.setOpenDrawer('PARTS');
        store.setCameraFocus('PARTS');
        break;
      case 'counter_service':
        store.setOpenDrawer('SERVICE_COUNTER');
        store.setCameraFocus('SERVICE');
        break;
      case 'arcade_flat_rate_panic':
      case 'bay_01':
        store.enterGameBay(1);
        break;
      case 'bay_02':
        store.enterGameBay(2);
        break;
      case 'bay_03':
        store.enterGameBay(3);
        break;
      case 'zone_service_bays':
        store.setCameraFocus('BAYS');
        break;
      case 'portal_stunt_lot':
        store.enterStuntLot();
        break;
      case 'breaker_panel':
        store.pushOverheadBark('dick', 'Hands off the main 200A panel unless you clocked in!', 4500);
        break;
      case 'staff_dick':
        handleStaffChat('dick', 'SERVICE');
        break;
      case 'staff_scooter':
        handleStaffChat('scooter', 'STAFF_SCOOTER');
        break;
      case 'staff_v':
        handleStaffChat('v', 'STAFF_V');
        break;
      case 'floor':
      default:
        if (store.activeDialogue) {
          store.setActiveDialogue(null);
        } else if (store.cameraFocus !== 'OVERVIEW') {
          store.setCameraFocus('OVERVIEW');
        }
        break;
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const zone = e.object.userData.interactiveZone as InteractiveZoneId | undefined;
    const label = (e.object.userData.interactiveLabel as string | undefined) || '';
    if (!zone || zone === 'floor' || zone === 'oneway_wall' || !label) {
      if (hovered) {
        setHovered(null);
        document.body.style.cursor = 'auto';
      }
      return;
    }
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
    setHovered({
      zone,
      label,
      anchorPos: [e.point.x, Math.max(1.8, e.point.y + 0.55), e.point.z],
    });
  };

  const handlePointerOut = () => {
    if (hovered) setHovered(null);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    const zone = (e.object.userData.interactiveZone as InteractiveZoneId | undefined) ?? 'floor';
    e.stopPropagation();
    handleZoneClick(zone);
  };

  return (
    <group>
      <primitive
        object={shopScene}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      />

      {/* Generous invisible hitboxes for slender character meshes & sticker table */}
      {INVISIBLE_HITBOX_SPECS.map((spec) => (
        <mesh
          key={`hitbox-${spec.zone}`}
          position={spec.pos}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            handleZoneClick(spec.zone);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
            setHovered({
              zone: spec.zone,
              label: spec.label,
              anchorPos: [spec.pos[0], spec.pos[1] + spec.size[1] / 2 + 0.25, spec.pos[2]],
            });
          }}
          onPointerMove={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
            setHovered({
              zone: spec.zone,
              label: spec.label,
              anchorPos: [spec.pos[0], spec.pos[1] + spec.size[1] / 2 + 0.25, spec.pos[2]],
            });
          }}
          onPointerOut={() => {
            setHovered((prev) => (prev?.zone === spec.zone ? null : prev));
            document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={spec.size} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}

      {/* Hover Tooltip Pill */}
      {hovered ? (
        <Html center position={hovered.anchorPos} distanceFactor={14}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-amber-300 px-2.5 py-0.5 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000]">
            {hovered.label}
          </span>
        </Html>
      ) : null}

      {/* Staff Overhead Speech Barks */}
      {(['dick', 'scooter', 'v'] as StaffId[]).map((staffId) => {
        const bark = overheadBarks[staffId];
        if (!bark) return null;
        return (
          <Html key={`bark-${staffId}`} center position={STAFF_BARK_ANCHORS[staffId]} distanceFactor={14}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleStaffChat(
                  staffId,
                  staffId === 'dick' ? 'SERVICE' : staffId === 'scooter' ? 'STAFF_SCOOTER' : 'STAFF_V',
                );
              }}
              className="max-w-[190px] cursor-pointer rounded-xl border-2 border-black bg-amber-50 px-2.5 py-1 text-center text-[11px] font-black leading-tight text-black shadow-[3px_3px_0px_#000]"
            >
              {bark.text}
            </button>
          </Html>
        );
      })}

      {/* Rear Roll-Up Bay Door -> Back Stunt Lot Portal Sign */}
      <Html center position={[5.15, 3.05, -5.35]} distanceFactor={14}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            useShopStore.getState().enterStuntLot();
          }}
          className="cursor-pointer whitespace-nowrap rounded-lg border-2 border-black bg-orange-500 px-2.5 py-0.5 text-[10px] font-black uppercase text-black shadow-[3px_3px_0px_#000] transition-transform hover:scale-105 hover:bg-orange-400"
        >
          Out Back • Stunt Lot →
        </button>
      </Html>

      {/* Custom Modeled Bikes & Full-Length Rear Loading Ramps on All 3 Lifts */}
      {BAY_LIFT_BIKE_CONFIGS.map((cfg, idx) => {
        const bay = liveBays[idx];
        const bikeId = bay?.bikeSprite ?? cfg.fallbackBike;
        const bayZone: InteractiveZoneId =
          cfg.bayIndex === 1 ? 'bay_01' : cfg.bayIndex === 2 ? 'bay_02' : 'bay_03';
        const bayLabel = `Bay ${cfg.bayIndex} • Play`;
        return (
          <group key={`lift-bike-slot-${cfg.bayIndex}`}>
            <LiftLoadingRamp3D position={cfg.rampPos} deckHeight={cfg.deckHeight} />
            <group
              position={cfg.pos}
              onClick={(e) => {
                if (e.delta > 6) return;
                e.stopPropagation();
                useShopStore.getState().enterGameBay(cfg.bayIndex);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
                setHovered({
                  zone: bayZone,
                  label: bayLabel,
                  anchorPos: [cfg.pos[0], cfg.pos[1] + 1.55, cfg.pos[2]],
                });
              }}
              onPointerMove={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
                setHovered({
                  zone: bayZone,
                  label: bayLabel,
                  anchorPos: [cfg.pos[0], cfg.pos[1] + 1.55, cfg.pos[2]],
                });
              }}
              onPointerOut={() => {
                setHovered((prev) => (prev?.zone === bayZone ? null : prev));
                document.body.style.cursor = 'auto';
              }}
            >
              <MotorcycleModel3D
                bikeId={bikeId}
                rotation={[0, Math.PI / 2, 0]}
                scale={1.0}
                addEdgeOutlines
                castShadow
              />
            </group>
          </group>
        );
      })}

      {/* Upgraded / New 3D Shop Props */}
      <ClothingRackProp3D
        position={[-6.8, 0, -1.63]}
        rotationY={Math.PI / 2}
        label="Hard R Apparel & Humor"
        onClick={() => handleZoneClick('apparel_humor')}
      />
      <ClothingRackProp3D
        position={[-6.8, 0, 1.77]}
        rotationY={Math.PI / 2}
        label="Hard R Apparel & Merch"
        onClick={() => handleZoneClick('apparel_definition')}
      />
      <VtwinEngineStand3D position={[2.17, 0, -1.03]} rotationY={-0.35} />
      <ShopRollingStool3D position={[3.45, 0, -2.0]} />
      <ShopRollingStool3D position={[3.45, 0, 1.5]} />
      <OilDrainPan3D position={[4.55, 0, -2.35]} />
      <OilDrainPan3D position={[4.55, 0, 1.15]} />
      <AirCompressor3D position={[7.58, 0, -4.55]} rotationY={-0.45} />
      <HelmetDisplayRack3D
        position={[-8.04, 1.98, -1.85]}
        rotationY={Math.PI / 2}
        onClick={() => handleZoneClick('apparel_hats')}
      />

      {/* Live Bay 1–3 Status Badges & Static Filming-Friendly 3D Bay Tech Instances */}
      {liveBays.map((bay, idx) => {
        const techCharId = BAY_TECH_CHARACTERS[idx % BAY_TECH_CHARACTERS.length];
        const techGlbReady = CHARACTER_MODELS[techCharId].glbReady;
        const bayZone: InteractiveZoneId =
          bay.bayIndex === 1 ? 'bay_01' : bay.bayIndex === 2 ? 'bay_02' : 'bay_03';
        const bayLabel = `Bay ${bay.bayIndex} • Play`;
        const techPos = BAY_TECH_POSITIONS[idx] ?? BAY_TECH_POSITIONS[0];
        return (
          <group key={`bay-slot-${bay.bayIndex}`}>
            {techGlbReady ? (
              <group
                onClick={(e) => {
                  if (e.delta > 6) return;
                  e.stopPropagation();
                  useShopStore.getState().enterGameBay(bay.bayIndex);
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'pointer';
                  setHovered({
                    zone: bayZone,
                    label: bayLabel,
                    anchorPos: [techPos[0], 2.05, techPos[2]],
                  });
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'pointer';
                  setHovered({
                    zone: bayZone,
                    label: bayLabel,
                    anchorPos: [techPos[0], 2.05, techPos[2]],
                  });
                }}
                onPointerOut={() => {
                  setHovered((prev) => (prev?.zone === bayZone ? null : prev));
                  document.body.style.cursor = 'auto';
                }}
              >
                <CharacterModel3D
                  characterId={techCharId}
                  pose={
                    bay.isRealPlayer
                      ? mapBayActivityToPose(bay.activity)
                      : BAY_TECH_STATIC_POSES[idx % BAY_TECH_STATIC_POSES.length]
                  }
                  staticPose={!bay.isRealPlayer}
                  position={techPos}
                  rotation={BAY_TECH_ROTATIONS[idx] ?? BAY_TECH_ROTATIONS[0]}
                />
              </group>
            ) : null}

            <Html
              center
              position={BAY_BADGE_POSITIONS[idx] ?? BAY_BADGE_POSITIONS[0]}
              distanceFactor={12}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  useShopStore.getState().enterGameBay(bay.bayIndex);
                }}
                className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase shadow-[2px_2px_0px_#000] transition-transform hover:scale-105 ${
                  bay.isRealPlayer
                    ? 'bg-emerald-300 text-black'
                    : bay.activity === 'IDLE' || bay.bayIndex === 3
                      ? 'bg-amber-300 text-black'
                      : 'bg-zinc-900 text-white'
                }`}
              >
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    bay.activity === 'IDLE'
                      ? 'bg-amber-600'
                      : bay.activity === 'BREAKER_BLOWN'
                        ? 'animate-ping bg-red-500'
                        : 'bg-emerald-400'
                  }`}
                />
                <span>
                  {bay.isRealPlayer
                    ? `LIVE: ${bay.playerName}`
                    : bay.activity === 'IDLE' || bay.bayIndex === 3
                      ? `BAY ${bay.bayIndex} • PLAY`
                      : `BAY ${bay.bayIndex} • ${
                          bay.bayIndex === 1
                            ? 'DALE'
                            : bay.bayIndex === 2
                              ? 'JOHNNY'
                              : bay.playerName.replace('NPC: ', '')
                        }`}
                </span>
              </button>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

useGLTF.preload('/models/hardr_shop.glb');
