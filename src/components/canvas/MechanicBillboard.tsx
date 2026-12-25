'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '@/store/useGameStore';
import { CharacterModel3D } from './CharacterModel3D';

const FOCUS_STAND_POSITIONS: Record<string, { pos: [number, number]; look: [number, number] }> = {
  engine: { pos: [0.42, -0.98], look: [0.42, 0.18] },
  handlebars: { pos: [1.18, -0.96], look: [0.88, 0.16] },
  exhaust: { pos: [-0.22, -0.98], look: [-0.22, 0.22] },
  oil_pan: { pos: [0.44, -0.98], look: [0.38, 0.2] },
  rear_wheel: { pos: [-0.72, -0.96], look: [-0.66, 0.18] },
  tool_chest: { pos: [-1.12, -1.16], look: [-1.92, -1.04] },
  breaker: { pos: [2.32, -1.82], look: [2.88, -2.33] },
};

const LIFT_ASIDE_TARGET: { pos: [number, number]; look: [number, number] } = {
  pos: [0.35, -1.35],
  look: [0.28, 0.0],
};

function shortestAngleLerp(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function MechanicBillboard() {
  const pose = useGameStore((s) => s.mechanicPose);
  const frenzyActive = useGameStore((s) => s.frenzyActive);
  const squashEvent = useGameStore((s) => s.squashEvent);
  const playerCharacterId = useGameStore((s) => s.playerCharacterId);

  const rootRef = useRef<THREE.Group>(null);
  const shockRingRef = useRef<THREE.Mesh>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const currentPos = useRef(new THREE.Vector3(0.44, 0, -0.98));
  const currentYaw = useRef(0);

  const isZapOrPanic = pose === 'electrocuted' || pose === 'panicked';

  useFrame((state, delta) => {
    const store = useGameStore.getState();
    const bayKind = store.bayAnim.kind;
    const hideForRideOut = bayKind === 'ride_out' && store.bayAnim.elapsed >= 0.6;
    const stepAsideForLift =
      bayKind === 'roll_on' ||
      bayKind === 'roll_off_next' ||
      (bayKind === 'ride_out' && store.bayAnim.elapsed < 0.6);

    const target = stepAsideForLift
      ? LIFT_ASIDE_TARGET
      : (FOCUS_STAND_POSITIONS[store.activeHotspotFocus] ?? FOCUS_STAND_POSITIONS.oil_pan);

    if (rootRef.current) {
      rootRef.current.visible = !hideForRideOut;
      const lerpAlpha = Math.min(1, delta * 7);
      currentPos.current.x = THREE.MathUtils.lerp(
        currentPos.current.x,
        target.pos[0],
        lerpAlpha,
      );
      currentPos.current.z = THREE.MathUtils.lerp(
        currentPos.current.z,
        target.pos[1],
        lerpAlpha,
      );
      const targetYaw = Math.atan2(
        target.look[0] - currentPos.current.x,
        target.look[1] - currentPos.current.z,
      );
      currentYaw.current = shortestAngleLerp(currentYaw.current, targetYaw, lerpAlpha);
      rootRef.current.position.set(currentPos.current.x, 0, currentPos.current.z);
      rootRef.current.rotation.y = currentYaw.current;
    }

    if (shockRingRef.current) {
      const pulse = 0.85 + Math.abs(Math.sin(state.clock.elapsedTime * 18)) * 0.45;
      shockRingRef.current.scale.set(pulse, pulse, 1);
    }

    if (flashLightRef.current) {
      flashLightRef.current.intensity =
        store.mechanicPose === 'electrocuted'
          ? 2.8 + Math.sin(state.clock.elapsedTime * 38) * 1.8
          : store.mechanicPose === 'panicked'
            ? 1.6 + Math.sin(state.clock.elapsedTime * 14) * 0.8
            : 0;
    }
  });

  return (
    <group ref={rootRef} position={[0.44, 0, -0.98]}>
      {/* Ground anchor shadow disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} raycast={() => null}>
        <circleGeometry args={[0.55, 20]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.35} depthWrite={false} />
      </mesh>

      {/* Shared 3D/Fallback Player Tech */}
      <CharacterModel3D
        characterId={playerCharacterId}
        pose={pose}
        squashTrigger={squashEvent}
        frenzy={frenzyActive}
        showGroundShadow={false}
        fallbackHeight={2.08}
      />

      {/* Soot/Spark failure-state flash on zap or panic */}
      {isZapOrPanic ? (
        <>
          <mesh
            ref={shockRingRef}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.06, 0]}
            raycast={() => null}
          >
            <ringGeometry args={[0.42, 0.62, 16]} />
            <meshBasicMaterial
              color={pose === 'electrocuted' ? '#38bdf8' : '#ef4444'}
              transparent
              opacity={0.78}
              side={THREE.DoubleSide}
            />
          </mesh>
          <pointLight
            ref={flashLightRef}
            position={[0, 1.35, 0.25]}
            distance={3.5}
            color={pose === 'electrocuted' ? '#38bdf8' : '#f97316'}
            intensity={2.2}
          />
        </>
      ) : null}
    </group>
  );
}
