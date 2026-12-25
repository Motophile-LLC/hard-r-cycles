'use client';

import { Edges, useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { applyHardRCelMaterial, TOON_GRADIENT_MAP } from '@/utils/celShader';
import { ModelErrorBoundary } from './ModelErrorBoundary';
import { SafeHtml as Html } from './SafeHtml';

export const SHOP_PROP_GLBS = {
  clothingRack: '/models/props/clothing_rack.glb',
  vtwinEngineStand: '/models/props/vtwin_engine_stand.glb',
  shopTvStand: '/models/props/shop_tv_stand.glb',
  wallAtlas: '/models/props/wall_atlas.glb',
  airCompressor: '/models/props/air_compressor.glb',
} as const;

function TripoShopPropMesh({
  url,
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: {
  url: string;
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
}) {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => {
    const copy = gltf.scene.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.scale.set(1, 1, 1);
    return copy;
  }, [gltf.scene]);

  useEffect(() => {
    return applyHardRCelMaterial(cloned, {
      addEdgeOutlines: false,
      castShadow: true,
      receiveShadow: true,
    });
  }, [cloned]);

  return (
    <primitive
      object={cloned}
      position={position}
      rotation={[0, rotationY, 0]}
      scale={scale}
    />
  );
}

useGLTF.preload(SHOP_PROP_GLBS.vtwinEngineStand);
useGLTF.preload(SHOP_PROP_GLBS.clothingRack);
useGLTF.preload(SHOP_PROP_GLBS.airCompressor);

/**
 * Restores intended cel-shaded colors for all untextured Mat_DP_*, Mat_H2_*,
 * Mat_H3_*, and Mat_Hero_* materials in hardr_shop.glb that exported with
 * default white baseColorFactor.
 */
export const SHOP_WHITE_MATERIAL_COLORS: Record<string, string> = {
  // Hero 2 (counter & pegboard bins)
  Mat_H2_Red: '#dc2626',
  Mat_H2_Blue: '#2563eb',
  Mat_H2_Yellow: '#f59e0b',
  Mat_H2_Steel_Dark: '#27272a',
  Mat_H2_Steel_Mid: '#52525b',
  Mat_H2_Chrome: '#cbd5e1',
  Mat_H2_Rubber: '#18181b',
  Mat_H2_Wood_Dark: '#5c3a21',

  // Hero 3 (entry door & hat wall)
  Mat_H3_Steel_Dark: '#27272a',
  Mat_H3_Chrome: '#cbd5e1',
  Mat_H3_LED_Green: '#22c55e',

  // Detail props (lamps, conduit, oil caddy, helmets, fire ext, counter clutter)
  Mat_DP_Orange: '#ea580c',
  Mat_DP_Steel_Mid: '#52525b',
  Mat_DP_Steel_Dark: '#27272a',
  Mat_DP_Brass: '#d97706',
  Mat_DP_Ceramic: '#e7e5e4',
  Mat_DP_Rubber: '#18181b',
  Mat_DP_Red_Paint: '#dc2626',
  Mat_DP_Galvanized: '#94a3b8',
  Mat_DP_Enamel_Green: '#166534',
  Mat_DP_Chrome: '#cbd5e1',
  Mat_DP_Hazard_Yellow: '#f59e0b',
  Mat_DP_Wood_Shelf: '#7c4d2b',
  Mat_DP_Visor_Dark: '#0f172a',

  // Hero hydraulic lifts
  Mat_Hero_Lift_Orange: '#ea580c',
  Mat_Hero_Steel_Mid: '#52525b',
  Mat_Hero_Steel_Dark: '#27272a',
  Mat_Hero_Rubber: '#18181b',
  Mat_Hero_Chrome: '#cbd5e1',
  Mat_Hero_Hazard_Yellow: '#f59e0b',
  Mat_Hero_Oil_Puddle: '#09090b',
  Mat_Hero_Brass: '#d97706',
};

/**
 * Tripo HD 45-degree longitudinal American V-Twin engine mounted on a crimson
 * tubular steel H-frame engine stand with swivel casters.
 */
export function VtwinEngineStand3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]} raycast={() => null}>
      {/* Ground contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[0.68, 20]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <ModelErrorBoundary modelId="vtwin_engine_stand" modelKind="prop" fallback={null}>
        <Suspense fallback={null}>
          <TripoShopPropMesh url={SHOP_PROP_GLBS.vtwinEngineStand} />
        </Suspense>
      </ModelErrorBoundary>
    </group>
  );
}

/**
 * Tripo HD rolling black-iron motorcycle shop apparel rack with "HARD R CYCLES"
 * reclaimed-wood sign header, hanging tees/hoodies, and folded lower shelf stacks.
 */
export function ClothingRackProp3D({
  position,
  rotationY = 0,
  label,
  onClick,
}: {
  position: [number, number, number];
  rotationY?: number;
  label?: string;
  onClick?: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      onPointerOver={
        onClick
          ? (e) => {
              e.stopPropagation();
              setHovered(true);
              document.body.style.cursor = 'pointer';
            }
          : undefined
      }
      onPointerOut={
        onClick
          ? () => {
              setHovered(false);
              document.body.style.cursor = 'auto';
            }
          : undefined
      }
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} raycast={() => null}>
        <planeGeometry args={[1.95, 0.92]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <ModelErrorBoundary modelId="clothing_rack" modelKind="prop" fallback={null}>
        <Suspense fallback={null}>
          <TripoShopPropMesh url={SHOP_PROP_GLBS.clothingRack} />
        </Suspense>
      </ModelErrorBoundary>
      {hovered && label ? (
        <Html center position={[0, 1.92, 0]} distanceFactor={14}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-amber-300 px-2.5 py-0.5 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000]">
            {label}
          </span>
        </Html>
      ) : null}
    </group>
  );
}

/**
 * Grounded pneumatic rolling mechanic's shop stool with 5-star caster base,
 * red magnetic parts tray, wrenches, chrome cylinder, and padded vinyl seat.
 */
export function ShopRollingStool3D({
  position,
}: {
  position: [number, number, number];
}) {
  const starAngles = [0, 1, 2, 3, 4].map((i) => (i * Math.PI * 2) / 5);

  return (
    <group position={position} raycast={() => null}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[0.32, 18]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.32} depthWrite={false} />
      </mesh>

      {/* 5-Star Steel Base + Rubber Caster Wheels */}
      {starAngles.map((ang, i) => {
        const x = Math.cos(ang) * 0.22;
        const z = Math.sin(ang) * 0.22;
        return (
          <group key={`stool-leg-${i}`}>
            <mesh
              position={[Math.cos(ang) * 0.11, 0.09, Math.sin(ang) * 0.11]}
              rotation={[0, -ang, 0]}
              castShadow
            >
              <boxGeometry args={[0.24, 0.032, 0.038]} />
              <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
              <Edges color="#111111" />
            </mesh>
            <mesh position={[x, 0.038, z]} rotation={[0, ang, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.038, 0.038, 0.028, 10]} />
              <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
            </mesh>
          </group>
        );
      })}

      {/* Center Hub & Red Circular Lower Tool Tray */}
      <mesh position={[0, 0.11, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.065, 0.07, 12]} />
        <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      <mesh position={[0, 0.145, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.22, 0.19, 0.038, 18]} />
        <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      {/* Two chrome wrenches resting inside the tray */}
      <mesh position={[0.08, 0.17, 0.04]} rotation={[0, 0.65, 0]}>
        <boxGeometry args={[0.16, 0.014, 0.024]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      <mesh position={[-0.07, 0.17, -0.05]} rotation={[0, -0.4, 0]}>
        <boxGeometry args={[0.13, 0.014, 0.02]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>

      {/* Pneumatic Chrome Post & Height Lever */}
      <mesh position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.028, 0.032, 0.44, 12]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      <mesh position={[0.1, 0.47, 0]} rotation={[0, 0, -0.18]} castShadow>
        <boxGeometry args={[0.16, 0.018, 0.026]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>

      {/* Thick Padded Crimson-and-Black Vinyl Seat Cushion */}
      <mesh position={[0, 0.515, 0]} castShadow>
        <cylinderGeometry args={[0.195, 0.195, 0.032, 20]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.19, 0.195, 0.085, 20]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#09090b" />
      </mesh>
      <mesh position={[0, 0.606, 0]}>
        <cylinderGeometry args={[0.172, 0.182, 0.016, 20]} />
        <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
    </group>
  );
}

function buildLidsSignTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 86);

  ctx.fillStyle = '#fef08a';
  ctx.font = '900 44px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIDS • DOT / SNELL', 256, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Redesigned industrial black-iron pipe & reclaimed-oak helmet display wall rack
 * featuring 4 sculpted cel-shaded helmets and an overhead "LIDS" sign bar.
 */
export function HelmetDisplayRack3D({
  position,
  rotationY = 0,
  onClick,
}: {
  position: [number, number, number];
  rotationY?: number;
  onClick?: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const signTex = useMemo(() => buildLidsSignTexture(), []);

  useEffect(() => {
    return () => {
      signTex?.dispose();
    };
  }, [signTex]);

  const helmets: Array<{
    x: number;
    y: number;
    color: string;
    stripe?: string;
    style: 'full' | 'open' | 'aero' | 'retro';
  }> = [
    { x: -0.58, y: 0.42, color: '#18181b', style: 'full' },
    { x: -0.19, y: 0.42, color: '#b91c1c', stripe: '#f8fafc', style: 'open' },
    { x: 0.19, y: 0.42, color: '#ea580c', stripe: '#facc15', style: 'aero' },
    { x: 0.58, y: 0.42, color: '#3f6212', style: 'retro' },
  ];

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Back Iron Frame Rails & Wall Flanges */}
      {([-0.74, 0.74] as const).map((fx) => (
        <group key={`hr-post-${fx}`} position={[fx, 0.25, 0.05]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.96, 8]} />
            <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
            <Edges color="#111111" />
          </mesh>
          {/* Wall Mount Flanges */}
          {([-0.38, 0.38] as const).map((fy) => (
            <mesh key={`fl-${fx}-${fy}`} position={[0, fy, -0.04]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.048, 0.048, 0.024, 10]} />
              <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Upper & Lower Reclaimed Oak Shelves */}
      <mesh position={[0, 0.14, 0.22]} castShadow receiveShadow>
        <boxGeometry args={[1.66, 0.055, 0.38]} />
        <meshToonMaterial color={hovered ? '#a16207' : '#784824'} gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      <mesh position={[0, 0.72, 0.18]} castShadow receiveShadow>
        <boxGeometry args={[1.66, 0.045, 0.28]} />
        <meshToonMaterial color="#5c361a" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>

      {/* Diagonal Iron Shelf Brackets */}
      {([-0.74, 0.74] as const).map((bx) => (
        <mesh key={`hr-brk-${bx}`} position={[bx, 0.02, 0.19]} rotation={[0.72, 0, 0]} castShadow>
          <boxGeometry args={[0.036, 0.28, 0.036]} />
          <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
        </mesh>
      ))}

      {/* Lower Gear Hanging Hooks */}
      {([-0.54, -0.18, 0.18, 0.54] as const).map((hx) => (
        <mesh key={`hr-hk-${hx}`} position={[hx, -0.03, 0.14]} rotation={[0.35, 0, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 0.14, 6]} />
          <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        </mesh>
      ))}

      {/* Overhead "LIDS" Sign Bar */}
      <mesh position={[0, 0.9, 0.2]} castShadow>
        <boxGeometry args={[1.48, 0.26, 0.05]} />
        <meshToonMaterial color={hovered ? '#f59e0b' : '#27272a'} gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      {signTex ? (
        <mesh position={[0, 0.9, 0.23]}>
          <planeGeometry args={[1.38, 0.22]} />
          <meshBasicMaterial map={signTex} />
        </mesh>
      ) : null}

      {/* 4 Sculpted Motorcycle Helmets on Matte-Black Pedestals */}
      {helmets.map((h, i) => (
        <group key={`lid-${i}`} position={[h.x, 0, 0.23]}>
          {/* Display Pedestal */}
          <mesh position={[0, 0.18, 0]} castShadow>
            <cylinderGeometry args={[0.065, 0.075, 0.04, 10]} />
            <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
          </mesh>
          <mesh position={[0, 0.26, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.14, 8]} />
            <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
          </mesh>

          {/* Helmet Shell */}
          <group position={[0, h.y, 0]}>
            <mesh scale={[0.96, 1.0, 1.08]} castShadow>
              <sphereGeometry args={[0.145, 16, 14]} />
              <meshToonMaterial color={h.color} gradientMap={TOON_GRADIENT_MAP} />
              <Edges color="#111111" />
            </mesh>
            {/* Base Rubber Trim Ring */}
            <mesh position={[0, -0.095, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.118, 0.014, 6, 16]} />
              <meshToonMaterial color="#09090b" gradientMap={TOON_GRADIENT_MAP} />
            </mesh>
            {/* Racing Stripe */}
            {h.stripe ? (
              <mesh position={[0, 0.025, -0.01]} rotation={[0.1, 0, 0]}>
                <boxGeometry args={[0.046, 0.26, 0.29]} />
                <meshToonMaterial color={h.stripe} gradientMap={TOON_GRADIENT_MAP} />
              </mesh>
            ) : null}
            {/* Style-specific Visor / Shield / Wing */}
            {h.style === 'full' || h.style === 'aero' ? (
              <>
                <mesh position={[0, 0.01, 0.125]} castShadow>
                  <boxGeometry args={[0.2, 0.085, 0.075]} />
                  <meshToonMaterial color="#0f172a" gradientMap={TOON_GRADIENT_MAP} />
                  <Edges color="#09090b" />
                </mesh>
                {h.style === 'aero' ? (
                  <mesh position={[0, 0.055, -0.155]} rotation={[-0.25, 0, 0]}>
                    <boxGeometry args={[0.14, 0.032, 0.09]} />
                    <meshToonMaterial color="#facc15" gradientMap={TOON_GRADIENT_MAP} />
                    <Edges color="#111111" />
                  </mesh>
                ) : (
                  <mesh position={[0, -0.065, 0.14]}>
                    <boxGeometry args={[0.08, 0.028, 0.04]} />
                    <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
                  </mesh>
                )}
              </>
            ) : h.style === 'open' ? (
              <mesh position={[0, -0.01, 0.13]} rotation={[0.12, 0, 0]}>
                <boxGeometry args={[0.19, 0.11, 0.065]} />
                <meshToonMaterial
                  color="#38bdf8"
                  transparent
                  opacity={0.48}
                  gradientMap={TOON_GRADIENT_MAP}
                />
              </mesh>
            ) : (
              <>
                <mesh position={[0, 0.085, 0.14]} rotation={[0.22, 0, 0]}>
                  <boxGeometry args={[0.17, 0.022, 0.1]} />
                  <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
                </mesh>
                <mesh position={[0, 0.01, 0.145]}>
                  <boxGeometry args={[0.2, 0.065, 0.036]} />
                  <meshToonMaterial color="#1e293b" gradientMap={TOON_GRADIENT_MAP} />
                  <Edges color="#09090b" />
                </mesh>
              </>
            )}
          </group>
        </group>
      ))}

      {hovered ? (
        <Html center position={[0, 1.24, 0.2]} distanceFactor={13}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-amber-300 px-2.5 py-0.5 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000]">
            Helmet Display Rack • Gear
          </span>
        </Html>
      ) : null}
    </group>
  );
}

/**
 * Low-profile heavy-duty motorcycle oil drain pan with splash-guard rim,
 * used oil pool, drain screen, pour spout, handles, and draped shop rag.
 */
export function OilDrainPan3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]} raycast={() => null}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
        <circleGeometry args={[0.38, 18]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.32} depthWrite={false} />
      </mesh>

      {/* Outer Molded Pan Body */}
      <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.64, 0.13, 0.48]} />
        <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#09090b" />
      </mesh>
      {/* Anti-Splash Lip Rim */}
      <mesh position={[0, 0.135, 0]} castShadow>
        <boxGeometry args={[0.68, 0.025, 0.52]} />
        <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      {/* Glossy Used Oil Pool */}
      <mesh position={[0, 0.149, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.56, 0.4]} />
        <meshBasicMaterial color="#0a0a0c" />
      </mesh>
      {/* Recessed Center Drain Screen */}
      <mesh position={[0, 0.151, 0]}>
        <cylinderGeometry args={[0.1, 0.1, 0.008, 12]} />
        <meshToonMaterial color="#52525b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Molded Pour Spout */}
      <mesh position={[0.36, 0.11, 0]} rotation={[0, 0, -0.35]} castShadow>
        <boxGeometry args={[0.14, 0.055, 0.14]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#09090b" />
      </mesh>
      {/* Side Carry Handles */}
      {([-0.26, 0.26] as const).map((hz) => (
        <mesh key={`op-h-${hz}`} position={[0, 0.09, hz]}>
          <boxGeometry args={[0.18, 0.032, 0.04]} />
          <meshToonMaterial color="#475569" gradientMap={TOON_GRADIENT_MAP} />
        </mesh>
      ))}
      {/* Folded Red Shop Rag Draped on Corner */}
      <mesh position={[-0.28, 0.138, 0.14]} rotation={[0.12, 0.35, 0.15]} castShadow>
        <boxGeometry args={[0.14, 0.045, 0.18]} />
        <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
    </group>
  );
}

/**
 * Full-length hinged steel diamond-plate loading ramp attached flush to the
 * rear (-X) edge of a hydraulic motorcycle lift and meeting the floor at Y = 0.
 */
export function LiftLoadingRamp3D({
  position,
  deckHeight,
}: {
  position: [number, number, number];
  deckHeight: number;
}) {
  const rampRun = 1.08;
  const rampLength = Math.hypot(rampRun, deckHeight);
  const slopeAngle = Math.atan2(deckHeight, rampRun);

  return (
    <group position={position} raycast={() => null}>
      {/* Chrome Hinge Barrels & Rod at Top Lift Edge */}
      <mesh position={[0, deckHeight - 0.025, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.9, 10]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>

      {/* Sloped Ramp Deck Assembly */}
      <group position={[-rampRun / 2, deckHeight / 2 - 0.015, 0]} rotation={[0, 0, slopeAngle]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[rampLength, 0.055, 0.88]} />
          <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
          <Edges color="#111111" />
        </mesh>

        {/* Safety-Yellow Side Curb Rails */}
        {([-0.42, 0.42] as const).map((rz) => (
          <mesh key={`ramp-rail-${rz}`} position={[0, 0.032, rz]} castShadow>
            <boxGeometry args={[rampLength, 0.032, 0.048]} />
            <meshToonMaterial color="#f59e0b" gradientMap={TOON_GRADIENT_MAP} />
            <Edges color="#111111" />
          </mesh>
        ))}

        {/* Raised Anti-Slip Steel Cross-Tread Ribs */}
        {[-0.4, -0.24, -0.08, 0.08, 0.24, 0.4].map((tx) => (
          <mesh key={`ramp-tread-${tx}`} position={[tx, 0.031, 0]}>
            <boxGeometry args={[0.032, 0.014, 0.78]} />
            <meshToonMaterial color="#64748b" gradientMap={TOON_GRADIENT_MAP} />
          </mesh>
        ))}
      </group>

      {/* Floor Approach Lip */}
      <mesh position={[-rampRun - 0.03, 0.012, 0]} receiveShadow>
        <boxGeometry args={[0.1, 0.024, 0.88]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
    </group>
  );
}

/**
 * Tripo HD 80-gallon vertical crimson-red shop air compressor with twin-cylinder
 * pump, belt-guard cage, dual brass gauges, regulator, switch box, and coiled air hose.
 */
export function AirCompressor3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]} raycast={() => null}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[0.42, 18]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <ModelErrorBoundary modelId="air_compressor" modelKind="prop" fallback={null}>
        <Suspense fallback={null}>
          <TripoShopPropMesh url={SHOP_PROP_GLBS.airCompressor} />
        </Suspense>
      </ModelErrorBoundary>
    </group>
  );
}
