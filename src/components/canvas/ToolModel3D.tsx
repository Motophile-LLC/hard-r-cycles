'use client';

import { Outlines, useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { TOOL_MODELS, type ToolModelConfig } from '@/data/modelRegistry';
import type { ToolId } from '@/types/game';
import { applyHardRCelMaterial, TOON_GRADIENT_MAP } from '@/utils/celShader';
import { ModelErrorBoundary } from './ModelErrorBoundary';

export interface ToolModel3DProps {
  toolId: ToolId;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  castShadow?: boolean;
  vfxAtTip?: ReactNode;
}

function ProceduralTorqueWrench({ castShadow }: { castShadow: boolean }) {
  return (
    <group name="procedural_torque_wrench">
      {/* Knurled blue/black grip handle at origin */}
      <mesh position={[0, -0.02, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.024, 0.027, 0.16, 10]} />
        <meshToonMaterial color="#1d4ed8" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.014} color="#111111" />
      </mesh>
      {/* Grip end cap */}
      <mesh position={[0, -0.105, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.028, 0.022, 0.03, 10]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
      {/* Red calibration locking collar */}
      <mesh position={[0, 0.068, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.029, 0.029, 0.032, 10]} />
        <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
      {/* Chrome main shaft */}
      <mesh position={[0, 0.2, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.017, 0.019, 0.25, 10]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.014} color="#111111" />
      </mesh>
      {/* Ratchet head */}
      <mesh position={[0, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.044, 0.044, 0.036, 12]} />
        <meshToonMaterial color="#94a3b8" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.016} color="#111111" />
      </mesh>
      {/* Square drive anvil */}
      <mesh position={[0, 0.34, 0.028]} castShadow={castShadow} raycast={() => null}>
        <boxGeometry args={[0.028, 0.028, 0.032]} />
        <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.01} color="#111111" />
      </mesh>
    </group>
  );
}

function ProceduralImpactGun({ castShadow }: { castShadow: boolean }) {
  return (
    <group name="procedural_impact_gun">
      {/* Pistol grip centered near origin */}
      <mesh position={[0, 0.0, -0.02]} rotation={[-0.18, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <boxGeometry args={[0.062, 0.16, 0.072]} />
        <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.015} color="#111111" />
      </mesh>
      {/* Black rubber grip inlay */}
      <mesh position={[0, -0.01, -0.036]} rotation={[-0.18, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <boxGeometry args={[0.066, 0.11, 0.04]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Bottom brass air fitting */}
      <mesh position={[0, -0.1, -0.03]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.014, 0.018, 0.05, 8]} />
        <meshToonMaterial color="#eab308" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.01} color="#111111" />
      </mesh>
      {/* Trigger */}
      <mesh position={[0, 0.045, 0.028]} rotation={[0.25, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <boxGeometry args={[0.024, 0.042, 0.026]} />
        <meshToonMaterial color="#111827" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Horizontal crimson hammer barrel */}
      <mesh position={[0, 0.13, 0.02]} rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.064, 0.058, 0.21, 12]} />
        <meshToonMaterial color="#ef4444" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.016} color="#111111" />
      </mesh>
      {/* Matte black nose cone */}
      <mesh position={[0, 0.13, 0.15]} rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.042, 0.062, 0.085, 10]} />
        <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.014} color="#111111" />
      </mesh>
      {/* Steel drive anvil */}
      <mesh position={[0, 0.13, 0.215]} rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.022, 0.022, 0.065, 8]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
    </group>
  );
}

function ProceduralPropaneTorch({ castShadow }: { castShadow: boolean }) {
  return (
    <group name="procedural_propane_torch">
      {/* Tall blue propane cylinder */}
      <mesh position={[0, 0.02, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.066, 0.066, 0.28, 12]} />
        <meshToonMaterial color="#2563eb" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.016} color="#111111" />
      </mesh>
      {/* Hazard band label */}
      <mesh position={[0, 0.04, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.068, 0.068, 0.08, 12]} />
        <meshToonMaterial color="#facc15" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Tank shoulder dome */}
      <mesh position={[0, 0.16, 0]} castShadow={castShadow} raycast={() => null}>
        <sphereGeometry args={[0.066, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshToonMaterial color="#1d4ed8" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.014} color="#111111" />
      </mesh>
      {/* Brass valve collar */}
      <mesh position={[0, 0.24, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.026, 0.032, 0.055, 8]} />
        <meshToonMaterial color="#eab308" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
      {/* Side control knob */}
      <mesh position={[-0.045, 0.25, 0]} rotation={[0, 0, Math.PI / 2]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.022, 0.022, 0.024, 8]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Angled brass burner neck */}
      <mesh position={[0, 0.31, 0.045]} rotation={[0.68, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.014, 0.018, 0.15, 8]} />
        <meshToonMaterial color="#ca8a04" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
      {/* Nozzle tip */}
      <mesh position={[0, 0.355, 0.095]} rotation={[0.68, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.024, 0.016, 0.045, 8]} />
        <meshToonMaterial color="#f59e0b" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
    </group>
  );
}

function ProceduralEzOut({ castShadow }: { castShadow: boolean }) {
  return (
    <group name="procedural_ez_out">
      {/* Yellow chunky T-handle crossbar */}
      <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.028, 0.028, 0.24, 10]} />
        <meshToonMaterial color="#facc15" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.015} color="#111111" />
      </mesh>
      {/* Center collar */}
      <mesh position={[0, -0.02, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.036, 0.03, 0.06, 8]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
      {/* Tapered dark-steel fluted extractor bit */}
      <mesh position={[0, -0.135, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.024, 0.008, 0.18, 6]} />
        <meshToonMaterial color="#475569" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.014} color="#111111" />
      </mesh>
      {/* Spiral collar accent */}
      <mesh position={[0, -0.11, 0]} rotation={[0.4, 0, 0.3]} castShadow={castShadow} raycast={() => null}>
        <torusGeometry args={[0.021, 0.006, 6, 10]} />
        <meshToonMaterial color="#e2e8f0" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
    </group>
  );
}

function ProceduralMultimeter({ castShadow }: { castShadow: boolean }) {
  return (
    <group name="procedural_multimeter">
      {/* Yellow rubber protective boot */}
      <mesh position={[0, 0.02, 0]} castShadow={castShadow} raycast={() => null}>
        <boxGeometry args={[0.145, 0.22, 0.056]} />
        <meshToonMaterial color="#eab308" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.016} color="#111111" />
      </mesh>
      {/* Dark face inset */}
      <mesh position={[0, 0.02, 0.026]} castShadow={castShadow} raycast={() => null}>
        <boxGeometry args={[0.118, 0.19, 0.014]} />
        <meshToonMaterial color="#27272a" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Backlit green/grey LCD screen */}
      <mesh position={[0, 0.078, 0.035]} raycast={() => null}>
        <boxGeometry args={[0.098, 0.052, 0.006]} />
        <meshBasicMaterial color="#86efac" />
      </mesh>
      {/* Rotary selector dial */}
      <mesh position={[0, 0.0, 0.038]} rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.034, 0.034, 0.018, 12]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.01} color="#111111" />
      </mesh>
      {/* Red probe jack & stub */}
      <mesh position={[-0.032, -0.058, 0.034]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.012, 0.012, 0.022, 8]} />
        <meshToonMaterial color="#ef4444" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Black probe jack */}
      <mesh position={[0.032, -0.058, 0.034]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.012, 0.012, 0.022, 8]} />
        <meshToonMaterial color="#09090b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Red/Black probe tips sticking up top */}
      <mesh position={[-0.05, 0.155, 0.03]} rotation={[0.15, 0, 0.25]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.007, 0.013, 0.09, 6]} />
        <meshToonMaterial color="#ef4444" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      <mesh position={[0.05, 0.155, 0.03]} rotation={[0.15, 0, -0.25]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.007, 0.013, 0.09, 6]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
    </group>
  );
}

function ProceduralBrakeCleaner({ castShadow }: { castShadow: boolean }) {
  return (
    <group name="procedural_brake_cleaner">
      {/* Tall purple/red aerosol can */}
      <mesh position={[0, 0.02, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.056, 0.056, 0.27, 12]} />
        <meshToonMaterial color="#9333ea" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.016} color="#111111" />
      </mesh>
      {/* Bold warning band */}
      <mesh position={[0, 0.035, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.058, 0.058, 0.09, 12]} />
        <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      {/* Silver rim crimp */}
      <mesh position={[0, 0.16, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.052, 0.058, 0.022, 12]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.01} color="#111111" />
      </mesh>
      {/* White spray nozzle cap */}
      <mesh position={[0, 0.192, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.024, 0.024, 0.044, 10]} />
        <meshToonMaterial color="#f8fafc" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.012} color="#111111" />
      </mesh>
      {/* Red extension straw angled forward */}
      <mesh position={[0, 0.2, 0.088]} rotation={[Math.PI / 2 - 0.12, 0, 0]} castShadow={castShadow} raycast={() => null}>
        <cylinderGeometry args={[0.005, 0.005, 0.165, 6]} />
        <meshToonMaterial color="#ef4444" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
    </group>
  );
}

function ProceduralToolFallback({
  toolId,
  config,
  castShadow,
  vfxAtTip,
}: {
  toolId: ToolId;
  config: ToolModelConfig;
  castShadow: boolean;
  vfxAtTip?: ReactNode;
}) {
  return (
    <group>
      {toolId === 'torque_wrench' ? <ProceduralTorqueWrench castShadow={castShadow} /> : null}
      {toolId === 'impact_gun' ? <ProceduralImpactGun castShadow={castShadow} /> : null}
      {toolId === 'propane_torch' ? <ProceduralPropaneTorch castShadow={castShadow} /> : null}
      {toolId === 'ez_out' ? <ProceduralEzOut castShadow={castShadow} /> : null}
      {toolId === 'multimeter' ? <ProceduralMultimeter castShadow={castShadow} /> : null}
      {toolId === 'brake_cleaner' ? <ProceduralBrakeCleaner castShadow={castShadow} /> : null}
      {vfxAtTip ? <group position={config.tipOffset}>{vfxAtTip}</group> : null}
    </group>
  );
}

function ToolGlbInner({
  config,
  castShadow,
  vfxAtTip,
}: {
  config: ToolModelConfig;
  castShadow: boolean;
  vfxAtTip?: ReactNode;
}) {
  const gltf = useGLTF(config.glbPath);

  const { clonedScene, tipPos } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.updateMatrixWorld(true);
    const tipAnchor = cloned.getObjectByName('tip_anchor');
    const resolvedTip: [number, number, number] = tipAnchor
      ? [tipAnchor.position.x, tipAnchor.position.y, tipAnchor.position.z]
      : config.tipOffset;
    return { clonedScene: cloned, tipPos: resolvedTip };
  }, [gltf.scene, config.tipOffset]);

  useEffect(() => {
    const dispose = applyHardRCelMaterial(clonedScene, {
      preserveTransparent: true,
      addEdgeOutlines: true,
      castShadow,
      receiveShadow: true,
    });
    return dispose;
  }, [clonedScene, castShadow]);

  return (
    <group scale={config.scale}>
      <primitive object={clonedScene} />
      {vfxAtTip ? <group position={tipPos}>{vfxAtTip}</group> : null}
    </group>
  );
}

export function ToolModel3D({
  toolId,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  castShadow = true,
  vfxAtTip,
}: ToolModel3DProps) {
  const config = TOOL_MODELS[toolId];
  const fallbackNode = (
    <ProceduralToolFallback
      toolId={toolId}
      config={config}
      castShadow={castShadow}
      vfxAtTip={vfxAtTip}
    />
  );

  return (
    <group position={position} rotation={rotation} scale={scale} name={`tool_${toolId}`}>
      {config.glbReady ? (
        <ModelErrorBoundary modelId={toolId} modelKind="tool" fallback={fallbackNode}>
          <Suspense fallback={fallbackNode}>
            <ToolGlbInner config={config} castShadow={castShadow} vfxAtTip={vfxAtTip} />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        fallbackNode
      )}
    </group>
  );
}
