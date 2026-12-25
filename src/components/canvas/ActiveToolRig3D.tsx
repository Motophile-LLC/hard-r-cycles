'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { TOOL_MODELS } from '@/data/modelRegistry';
import { HOTSPOT_POSITIONS } from '@/data/shiftJobs';
import { useGameStore } from '@/store/useGameStore';
import type { ToolId } from '@/types/game';
import { ToolModel3D } from './ToolModel3D';

function TorchTipFlame() {
  const outerRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    const { holdingActive, holdProgress } = useGameStore.getState();
    const firing = holdingActive || holdProgress > 0;
    const t = state.clock.elapsedTime;

    if (outerRef.current) {
      outerRef.current.visible = firing;
      if (firing) {
        const flicker = 0.88 + Math.sin(t * 42) * 0.18 + Math.cos(t * 67) * 0.08;
        outerRef.current.scale.set(0.95 + Math.sin(t * 36) * 0.1, flicker, 0.95 + Math.cos(t * 31) * 0.1);
      }
    }
    if (innerRef.current) {
      innerRef.current.visible = firing;
      if (firing) {
        const flicker = 0.92 + Math.cos(t * 53) * 0.14;
        innerRef.current.scale.set(1, flicker, 1);
      }
    }
    if (lightRef.current) {
      lightRef.current.intensity = firing ? 3.2 + Math.sin(t * 44) * 1.1 : 0;
    }
  });

  return (
    <group rotation={[0.68, 0, 0]}>
      <mesh ref={outerRef} position={[0, 0.12, 0]} visible={false} raycast={() => null}>
        <coneGeometry args={[0.055, 0.24, 10]} />
        <meshBasicMaterial color="#f97316" transparent opacity={0.88} />
      </mesh>
      <mesh ref={innerRef} position={[0, 0.08, 0]} visible={false} raycast={() => null}>
        <coneGeometry args={[0.028, 0.14, 8]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} />
      </mesh>
      <pointLight ref={lightRef} distance={2.8} color="#fb923c" intensity={0} />
    </group>
  );
}

function BrakeCleanerTipMist() {
  const mistRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const { holdingActive, holdProgress } = useGameStore.getState();
    const spraying = holdingActive || holdProgress > 0;
    const t = state.clock.elapsedTime;

    if (mistRef.current) {
      mistRef.current.visible = spraying;
      if (spraying) {
        const pulse = 0.9 + Math.sin(t * 34) * 0.14;
        mistRef.current.scale.set(pulse, 1 + Math.cos(t * 28) * 0.08, pulse);
      }
    }
    if (coreRef.current) {
      coreRef.current.visible = spraying;
    }
  });

  return (
    <group rotation={[-Math.PI / 2 - 0.12, 0, 0]}>
      <mesh ref={mistRef} position={[0, 0.18, 0]} visible={false} raycast={() => null}>
        <coneGeometry args={[0.14, 0.34, 12, 1, true]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0.42} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh ref={coreRef} position={[0, 0.12, 0]} visible={false} raycast={() => null}>
        <coneGeometry args={[0.055, 0.22, 8]} />
        <meshBasicMaterial color="#f8fafc" transparent opacity={0.62} depthWrite={false} />
      </mesh>
    </group>
  );
}

function MultimeterTipArc() {
  const sparkRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const pulse = Math.sin(t * 26) > 0.25 ? 1 : 0.4;
    if (sparkRef.current) {
      sparkRef.current.scale.setScalar(0.8 + Math.abs(Math.sin(t * 38)) * 0.7);
      sparkRef.current.rotation.z = t * 14;
      sparkRef.current.visible = pulse > 0.5;
    }
    if (lightRef.current) {
      lightRef.current.intensity = pulse > 0.5 ? 2.4 : 0.5;
    }
  });

  return (
    <group>
      <mesh ref={sparkRef} raycast={() => null}>
        <octahedronGeometry args={[0.06, 0]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
      <pointLight ref={lightRef} distance={2.2} color="#38bdf8" intensity={1.2} />
    </group>
  );
}

function HeatedStudOrb({ position }: { position: [number, number, number] }) {
  const orbRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (!orbRef.current) return;
    const { holdProgress, holdingActive, torquePhase } = useGameStore.getState();
    const heat = torquePhase === 'extract_turn' ? 1 : Math.max(0, Math.min(1, holdProgress / 100));
    const show = heat > 0.04 || holdingActive || torquePhase === 'extract_turn';
    orbRef.current.visible = show;
    if (show) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 16) * 0.14;
      orbRef.current.scale.setScalar(pulse * (0.7 + heat * 0.55));
      const mat = orbRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.25 + heat * 0.6;
    }
  });

  return (
    <mesh ref={orbRef} position={position} visible={false} raycast={() => null}>
      <sphereGeometry args={[0.11, 12, 12]} />
      <meshBasicMaterial color="#ef4444" transparent opacity={0.45} depthWrite={false} />
    </mesh>
  );
}

export function ActiveToolRig3D() {
  const phase = useGameStore((s) => s.phase);
  const torqueActive = useGameStore((s) => s.torqueActive);
  const wiringActive = useGameStore((s) => s.wiringActive);
  const activeHazard = useGameStore((s) => s.activeHazard);
  const torquePhase = useGameStore((s) => s.torquePhase);
  const equippedTool = useGameStore((s) => s.equippedTool);
  const shiftJobs = useGameStore((s) => s.shiftJobs);
  const currentJobIndex = useGameStore((s) => s.currentJobIndex);
  const currentStepIndex = useGameStore((s) => s.currentStepIndex);

  const animRef = useRef<THREE.Group>(null);

  const isActive = phase === 'playing' && (torqueActive || wiringActive);
  const job = shiftJobs[currentJobIndex] ?? shiftJobs[0];
  const step = job?.steps[currentStepIndex];

  const activeToolId: ToolId =
    activeHazard === 'BOLT_STRIPPED'
      ? torquePhase === 'extract_heat'
        ? 'propane_torch'
        : 'ez_out'
      : (equippedTool ?? step?.requiredTool ?? 'torque_wrench');

  useFrame((state) => {
    if (!animRef.current || !isActive) return;
    const t = state.clock.elapsedTime;
    const { torqueNeedle, holdingActive, holdProgress } = useGameStore.getState();

    animRef.current.position.set(0, 0, 0);
    animRef.current.rotation.set(0, 0, 0);

    if (activeToolId === 'torque_wrench') {
      // Swing wrench directly in sync with the live torque gauge needle (0..100 -> -0.55..+0.55 rad)
      const norm = (torqueNeedle - 50) / 50;
      animRef.current.rotation.z = norm * 0.55;
      animRef.current.position.y = Math.abs(norm) * 0.025;
    } else if (activeToolId === 'impact_gun') {
      // Rapid axial ugga-dugga vibration + subtle kick
      const buzz = Math.sin(t * 75) * 0.018;
      animRef.current.position.z = buzz;
      animRef.current.rotation.x = Math.cos(t * 75) * 0.04;
      animRef.current.rotation.z = Math.sin(t * 38) * 0.03;
    } else if (activeToolId === 'propane_torch') {
      const heating = holdingActive || holdProgress > 0;
      animRef.current.position.y = Math.sin(t * (heating ? 12 : 4)) * (heating ? 0.015 : 0.008);
      animRef.current.rotation.z = Math.cos(t * 8) * 0.03;
    } else if (activeToolId === 'ez_out') {
      const norm = (torqueNeedle - 50) / 50;
      animRef.current.rotation.z = norm * 0.45 + Math.sin(t * 28) * 0.03;
      animRef.current.position.z = -Math.abs(Math.sin(t * 18)) * 0.012;
    } else if (activeToolId === 'brake_cleaner') {
      const spraying = holdingActive || holdProgress > 0;
      animRef.current.position.z = spraying ? Math.sin(t * 24) * 0.012 + 0.015 : 0;
      animRef.current.rotation.x = spraying ? -0.14 : 0;
    } else if (activeToolId === 'multimeter') {
      animRef.current.position.y = Math.sin(t * 5) * 0.022;
      animRef.current.rotation.z = Math.sin(t * 3.5) * 0.06;
    }
  });

  if (!isActive || !step) return null;

  const hotspotPos = HOTSPOT_POSITIONS[step.hotspot];
  const cfg = TOOL_MODELS[activeToolId];
  const showHeatOrb = activeToolId === 'propane_torch' || activeHazard === 'BOLT_STRIPPED';

  return (
    <group>
      {showHeatOrb ? <HeatedStudOrb position={hotspotPos} /> : null}

      <group
        position={[
          hotspotPos[0] + cfg.workOffset[0],
          hotspotPos[1] + cfg.workOffset[1],
          hotspotPos[2] + cfg.workOffset[2],
        ]}
      >
        <group ref={animRef}>
          <ToolModel3D
            toolId={activeToolId}
            rotation={cfg.workRotation}
            scale={1.32}
            castShadow
            vfxAtTip={
              activeToolId === 'propane_torch' ? (
                <TorchTipFlame />
              ) : activeToolId === 'brake_cleaner' ? (
                <BrakeCleanerTipMist />
              ) : activeToolId === 'multimeter' && wiringActive ? (
                <MultimeterTipArc />
              ) : undefined
            }
          />
        </group>
      </group>
    </group>
  );
}
