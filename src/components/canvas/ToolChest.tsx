'use client';

import { Outlines, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { TOOL_MODELS } from '@/data/modelRegistry';
import { TOOLS } from '@/data/shiftJobs';
import { useGameStore } from '@/store/useGameStore';
import type { ToolDefinition } from '@/types/game';
import { applyHardRCelMaterial, TOON_GRADIENT_MAP } from '@/utils/celShader';
import { SafeHtml as Html } from './SafeHtml';
import { ToolModel3D } from './ToolModel3D';

const CHEST_SKIP_EDGE_SUBSTRINGS = [
  'whl_',
  'yoke_',
  'decal_',
  'hero_decal_',
  'lock',
  'push_bar',
  'side_can_',
];

const CHEST_CLUTTER_SUBSTRINGS = ['_impact_', '_cleaner_', '_towel_roll', '_rag'];

function ToolChestCabinet3D() {
  const gltf = useGLTF('/models/hardr_shop.glb');

  const { cabinetClone } = useMemo(() => {
    const hasMesh = (node: THREE.Object3D | undefined): node is THREE.Object3D => {
      if (!node) return false;
      let found = false;
      node.traverse((obj) => {
        if (obj instanceof THREE.Mesh) found = true;
      });
      return found;
    };

    const trellisSrc = gltf.scene.getObjectByName('trellis_bay_tool_cabinet_1');
    const fallbackSrc = gltf.scene.getObjectByName('bay_tool_cabinet_1');
    const src = hasMesh(trellisSrc) ? trellisSrc : hasMesh(fallbackSrc) ? fallbackSrc : null;
    if (!src) return { cabinetClone: null };

    const cloned = src.clone(true);
    cloned.position.set(0, 0, 0);
    // Turn front drawer face (+X in local trellis mesh) toward camera (+Z)
    cloned.rotation.set(0, -Math.PI / 2, 0);
    cloned.scale.set(1, 1, 1);

    cloned.traverse((obj) => {
      if (!obj.name) return;
      if (CHEST_CLUTTER_SUBSTRINGS.some((sub) => obj.name.includes(sub))) {
        obj.visible = false;
      }
      if (obj instanceof THREE.Mesh) {
        obj.raycast = () => null;
      }
    });

    return { cabinetClone: cloned };
  }, [gltf.scene]);

  useEffect(() => {
    if (!cabinetClone) return undefined;
    const dispose = applyHardRCelMaterial(cabinetClone, {
      preserveTransparent: true,
      addEdgeOutlines: true,
      edgeThresholdAngle: 30,
      skipEdgeSubstrings: CHEST_SKIP_EDGE_SUBSTRINGS,
      castShadow: true,
      receiveShadow: true,
    });
    return dispose;
  }, [cabinetClone]);

  if (!cabinetClone) {
    return (
      <group>
        <mesh position={[0, 0.56, 0]} castShadow receiveShadow raycast={() => null}>
          <boxGeometry args={[1.04, 1.02, 0.56]} />
          <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.025} color="#111111" />
        </mesh>
        <mesh position={[0, 1.09, 0]} castShadow receiveShadow raycast={() => null}>
          <boxGeometry args={[1.08, 0.05, 0.6]} />
          <meshToonMaterial color="#1f2937" gradientMap={TOON_GRADIENT_MAP} />
        </mesh>
      </group>
    );
  }

  return <primitive object={cabinetClone} />;
}

function ToolPickup3D({
  tool,
  selected,
  hovered,
  onHoverChange,
}: {
  tool: ToolDefinition;
  selected: boolean;
  hovered: boolean;
  onHoverChange: (id: string | null) => void;
}) {
  const cfg = TOOL_MODELS[tool.id];
  const floatRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const baseX = cfg.chestOffset[0];
  const baseY = 1.22 + cfg.chestOffset[1];
  const baseZ = cfg.chestOffset[2];

  useFrame((state, delta) => {
    if (floatRef.current) {
      const targetY = baseY + (selected ? 0.09 : hovered ? 0.055 : 0);
      floatRef.current.position.y = THREE.MathUtils.lerp(
        floatRef.current.position.y,
        targetY,
        Math.min(1, delta * 12),
      );
      const bob = selected ? Math.sin(state.clock.elapsedTime * 6.5) * 0.02 : 0;
      floatRef.current.position.y += bob;
      floatRef.current.rotation.y =
        selected || hovered
          ? Math.sin(state.clock.elapsedTime * (selected ? 3.2 : 2.2)) * 0.22
          : 0;
    }

    if (ringRef.current && (selected || hovered)) {
      const pulse = 0.94 + Math.sin(state.clock.elapsedTime * 7) * 0.08;
      ringRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group
      position={[baseX, 0, baseZ]}
      onClick={(e) => {
        e.stopPropagation();
        useGameStore.getState().equipTool(tool.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHoverChange(tool.id);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        onHoverChange(null);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Generous invisible hitbox so small tools are effortless to tap/click */}
      <mesh position={[0, 1.36, 0]}>
        <boxGeometry args={[0.26, 0.34, 0.24]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Amber selection/hover halo ring flush on the rubber top mat */}
      {selected || hovered ? (
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.225, 0]} raycast={() => null}>
          <ringGeometry args={[0.105, 0.145, 20]} />
          <meshBasicMaterial
            color={selected ? '#facc15' : '#fde047'}
            transparent
            opacity={selected ? 0.92 : 0.6}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}

      {/* Floating interactive 3D tool mesh */}
      <group ref={floatRef} position={[0, baseY, 0]}>
        <ToolModel3D toolId={tool.id} rotation={cfg.chestRotation} scale={0.94} castShadow />
      </group>

      {hovered ? (
        <Html center position={[0, 1.64, 0]} style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded border-2 border-black bg-amber-100 px-2 py-0.5 text-xs font-black text-black shadow-[2px_2px_0px_#000]">
            [{tool.hotkey}] {tool.shortName}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

export function ToolChest() {
  const equippedTool = useGameStore((s) => s.equippedTool);
  const [hoveredTool, setHoveredTool] = useState<string | null>(null);

  return (
    <group position={[-1.92, 0, -1.04]} rotation={[0, 0.28, 0]}>
      {/* Ground contact shadow under rolling casters */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.015, 0]}
        scale={[1.08, 0.62, 1]}
        raycast={() => null}
      >
        <circleGeometry args={[0.68, 22]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.36} depthWrite={false} />
      </mesh>

      {/* Cloned 3D Snap-On crimson tool chest from hardr_shop.glb */}
      <group scale={1.08}>
        <ToolChestCabinet3D />
      </group>

      {/* Interactive 3D tools arranged in two staggered rows on the top mat */}
      {TOOLS.map((tool) => (
        <ToolPickup3D
          key={tool.id}
          tool={tool}
          selected={equippedTool === tool.id}
          hovered={hoveredTool === tool.id}
          onHoverChange={setHoveredTool}
        />
      ))}
    </group>
  );
}

useGLTF.preload('/models/hardr_shop.glb');
