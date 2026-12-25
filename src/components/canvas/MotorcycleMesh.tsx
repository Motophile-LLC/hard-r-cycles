'use client';

import { Outlines } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { HOTSPOT_LABELS, HOTSPOT_POSITIONS, TOOL_MAP } from '@/data/shiftJobs';
import { useGameStore } from '@/store/useGameStore';
import type { BikeHotspot, ToolId } from '@/types/game';
import { TOON_GRADIENT_MAP } from '@/utils/celShader';
import { CharacterModel3D } from './CharacterModel3D';
import { MotorcycleModel3D } from './MotorcycleModel3D';
import { SafeHtml as Html } from './SafeHtml';

const LIFT_DECK_UP = 1.06;
const LIFT_DECK_DOWN = 0.24;

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
}

function sampleCubicBezier2D(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): { x: number; z: number; dx: number; dz: number; yaw: number } {
  const c = Math.max(0, Math.min(1, t));
  const u = 1 - c;
  const x = u * u * u * p0[0] + 3 * u * u * c * p1[0] + 3 * u * c * c * p2[0] + c * c * c * p3[0];
  const z = u * u * u * p0[1] + 3 * u * u * c * p1[1] + 3 * u * c * c * p2[1] + c * c * c * p3[1];
  const dx =
    3 * u * u * (p1[0] - p0[0]) +
    6 * u * c * (p2[0] - p1[0]) +
    3 * c * c * (p3[0] - p2[0]);
  const dz =
    3 * u * u * (p1[1] - p0[1]) +
    6 * u * c * (p2[1] - p1[1]) +
    3 * c * c * (p3[1] - p2[1]);
  return { x, z, dx, dz, yaw: Math.atan2(-dz, dx) };
}

function HotspotBeacon({
  hotspot,
  active,
  showCallout,
  requiredTool,
  hasRightTool,
  size,
}: {
  hotspot: BikeHotspot;
  active: boolean;
  showCallout: boolean;
  requiredTool: ToolId | null;
  hasRightTool: boolean;
  size: [number, number, number];
}) {
  const [hovered, setHovered] = useState(false);
  const beaconRef = useRef<THREE.Mesh>(null);
  const pos = HOTSPOT_POSITIONS[hotspot];
  const toolInfo = requiredTool ? TOOL_MAP[requiredTool] : null;

  useFrame((state) => {
    if (!beaconRef.current) return;
    if (active) {
      const bob = Math.sin(state.clock.elapsedTime * 6.5) * 0.11;
      beaconRef.current.position.y = pos[1] + 0.56 + bob;
      beaconRef.current.rotation.y = state.clock.elapsedTime * 2.5;
    }
  });

  return (
    <group>
      {/* Clickable hit volume */}
      <mesh
        position={pos}
        onClick={(e) => {
          e.stopPropagation();
          useGameStore.getState().interactHotspot(hotspot);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={size} />
        <meshBasicMaterial
          color={active ? (hasRightTool ? '#4ade80' : '#facc15') : '#38bdf8'}
          transparent
          opacity={hovered ? 0.26 : active ? 0.1 : 0}
          depthWrite={false}
        />
      </mesh>

      {active ? (
        <mesh ref={beaconRef} position={[pos[0], pos[1] + 0.56, pos[2]]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.16, 0.3, 6]} />
          <meshToonMaterial
            color={hasRightTool ? '#4ade80' : '#facc15'}
            gradientMap={TOON_GRADIENT_MAP}
            emissive={hasRightTool ? '#16a34a' : '#ca8a04'}
            emissiveIntensity={0.45}
          />
          <Outlines thickness={0.04} color="#111111" />
        </mesh>
      ) : null}

      {active && showCallout ? (
        <Html center position={[pos[0], pos[1] + 0.96, pos[2]]} zIndexRange={[15, 0]}>
          <button
            type="button"
            onClick={() => useGameStore.getState().interactHotspot(hotspot)}
            className={`w-max max-w-[min(84dvw,240px)] cursor-pointer touch-manipulation whitespace-normal rounded-xl border-3 border-black px-3 py-1.5 text-center text-[11px] font-black uppercase leading-tight shadow-[3px_3px_0px_#000] transition-transform hover:scale-105 active:translate-y-0.5 sm:max-w-none sm:whitespace-nowrap ${
              hasRightTool
                ? 'animate-bounce bg-emerald-400 text-black'
                : 'bg-amber-300 text-black'
            }`}
          >
            {hasRightTool
              ? `▼ TAP: ${HOTSPOT_LABELS[hotspot]}`
              : `▼ ${HOTSPOT_LABELS[hotspot]} (Need [${toolInfo?.hotkey ?? '?'}] ${toolInfo?.shortName ?? 'Tool'})`}
          </button>
        </Html>
      ) : null}
    </group>
  );
}

function HydraulicLift3D({
  deckGroupRef,
  scissorRearGroupRef,
  scissorRearPosRef,
  scissorRearNegRef,
  scissorFrontGroupRef,
  scissorFrontPosRef,
  scissorFrontNegRef,
  pistonRef,
  rampHingeRef,
  chockRef,
  tireShadowsRef,
}: {
  deckGroupRef: React.RefObject<THREE.Group | null>;
  scissorRearGroupRef: React.RefObject<THREE.Group | null>;
  scissorRearPosRef: React.RefObject<THREE.Mesh | null>;
  scissorRearNegRef: React.RefObject<THREE.Mesh | null>;
  scissorFrontGroupRef: React.RefObject<THREE.Group | null>;
  scissorFrontPosRef: React.RefObject<THREE.Mesh | null>;
  scissorFrontNegRef: React.RefObject<THREE.Mesh | null>;
  pistonRef: React.RefObject<THREE.Mesh | null>;
  rampHingeRef: React.RefObject<THREE.Group | null>;
  chockRef: React.RefObject<THREE.Mesh | null>;
  tireShadowsRef: React.RefObject<THREE.Group | null>;
}) {
  const defaultDeckY = LIFT_DECK_UP;
  const scissorMidY = defaultDeckY * 0.5;
  const defaultAngle = Math.asin(THREE.MathUtils.clamp((defaultDeckY - 0.1) / 1.56, 0.09, 0.92));

  return (
    <group>
      {/* Heavy floor base frame */}
      <mesh position={[0, 0.04, 0]} receiveShadow castShadow raycast={() => null}>
        <boxGeometry args={[2.7, 0.08, 0.98]} />
        <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
        <Outlines thickness={0.025} color="#111111" />
      </mesh>

      {/* Red hydraulic X-scissor legs (front & rear pairs) */}
      <group ref={scissorRearGroupRef} position={[0, scissorMidY, -0.4]}>
        <mesh ref={scissorRearPosRef} rotation={[0, 0, defaultAngle]} castShadow raycast={() => null}>
          <boxGeometry args={[1.62, 0.09, 0.08]} />
          <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.02} color="#111111" />
        </mesh>
        <mesh ref={scissorRearNegRef} rotation={[0, 0, -defaultAngle]} castShadow raycast={() => null}>
          <boxGeometry args={[1.62, 0.09, 0.08]} />
          <meshToonMaterial color="#b91c1c" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.02} color="#111111" />
        </mesh>
      </group>

      <group ref={scissorFrontGroupRef} position={[0, scissorMidY, 0.4]}>
        <mesh ref={scissorFrontPosRef} rotation={[0, 0, defaultAngle]} castShadow raycast={() => null}>
          <boxGeometry args={[1.62, 0.09, 0.08]} />
          <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.02} color="#111111" />
        </mesh>
        <mesh ref={scissorFrontNegRef} rotation={[0, 0, -defaultAngle]} castShadow raycast={() => null}>
          <boxGeometry args={[1.62, 0.09, 0.08]} />
          <meshToonMaterial color="#b91c1c" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.02} color="#111111" />
        </mesh>
      </group>

      {/* Hydraulic center piston ram */}
      <mesh
        ref={pistonRef}
        position={[-0.18, scissorMidY, 0]}
        rotation={[0, 0, -0.45]}
        castShadow
        raycast={() => null}
      >
        <cylinderGeometry args={[0.055, 0.07, 1.05, 10]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>

      {/* Moving deck assembly */}
      <group ref={deckGroupRef} position={[0, defaultDeckY, 0]}>
        {/* Main steel diamond-plate lift deck */}
        <mesh position={[0, -0.055, 0]} castShadow receiveShadow raycast={() => null}>
          <boxGeometry args={[3.36, 0.11, 1.18]} />
          <meshToonMaterial color="#475569" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.03} color="#111111" />
        </mesh>

        {/* Yellow hazard side trim rails */}
        {[-0.58, 0.58].map((zRail) => (
          <mesh key={`rail-${zRail}`} position={[0, -0.05, zRail]} castShadow raycast={() => null}>
            <boxGeometry args={[3.38, 0.08, 0.05]} />
            <meshToonMaterial color="#facc15" gradientMap={TOON_GRADIENT_MAP} />
          </mesh>
        ))}

        {/* Hinged rear diamond-plate loading ramp at x = -1.68 */}
        <group ref={rampHingeRef} position={[-1.68, -0.03, 0]} rotation={[0, 0, 0.85]}>
          <mesh position={[-0.55, 0, 0]} castShadow receiveShadow raycast={() => null}>
            <boxGeometry args={[1.1, 0.06, 0.94]} />
            <meshToonMaterial color="#64748b" gradientMap={TOON_GRADIENT_MAP} />
            <Outlines thickness={0.022} color="#111111" />
          </mesh>
          {/* Yellow anti-slip grip strips */}
          {[-0.36, 0.36].map((rz) => (
            <mesh key={`ramp-strip-${rz}`} position={[-0.55, 0.033, rz]} raycast={() => null}>
              <boxGeometry args={[1.04, 0.012, 0.05]} />
              <meshToonMaterial color="#facc15" gradientMap={TOON_GRADIENT_MAP} />
            </mesh>
          ))}
        </group>

        {/* Front wheel chock clamp at +X */}
        <mesh ref={chockRef} position={[1.45, 0.18, 0]} castShadow raycast={() => null}>
          <boxGeometry args={[0.24, 0.36, 0.42]} />
          <meshToonMaterial color="#dc2626" gradientMap={TOON_GRADIENT_MAP} />
          <Outlines thickness={0.025} color="#111111" />
        </mesh>

        {/* Tire-to-deck contact shadows */}
        <group ref={tireShadowsRef}>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[-0.9, 0.008, 0]}
            scale={[0.36, 0.18, 1]}
            raycast={() => null}
          >
            <circleGeometry args={[1, 20]} />
            <meshBasicMaterial color="#09090b" transparent opacity={0.5} depthWrite={false} />
          </mesh>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0.92, 0.008, 0]}
            scale={[0.36, 0.18, 1]}
            raycast={() => null}
          >
            <circleGeometry args={[1, 20]} />
            <meshBasicMaterial color="#09090b" transparent opacity={0.5} depthWrite={false} />
          </mesh>
        </group>

        {/* Pure-3D Greasy Oil Drain Pan tucked on deck below engine cradle */}
        <group position={[0.14, 0.04, 0.16]}>
          <mesh castShadow raycast={() => null}>
            <cylinderGeometry args={[0.24, 0.2, 0.08, 14]} />
            <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
            <Outlines thickness={0.02} color="#111111" />
          </mesh>
          <mesh position={[0, 0.036, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.2, 0.2, 0.015, 14]} />
            <meshToonMaterial color="#09090b" gradientMap={TOON_GRADIENT_MAP} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

export function MotorcycleMesh() {
  const shiftJobs = useGameStore((s) => s.shiftJobs);
  const currentJobIndex = useGameStore((s) => s.currentJobIndex);
  const currentStepIndex = useGameStore((s) => s.currentStepIndex);
  const phase = useGameStore((s) => s.phase);
  const activeHazard = useGameStore((s) => s.activeHazard);
  const torquePhase = useGameStore((s) => s.torquePhase);
  const torqueActive = useGameStore((s) => s.torqueActive);
  const wiringActive = useGameStore((s) => s.wiringActive);
  const buddyActive = useGameStore((s) => s.buddy.active);
  const equippedTool = useGameStore((s) => s.equippedTool);
  const bayAnimKind = useGameStore((s) => s.bayAnim.kind);
  const playerCharacterId = useGameStore((s) => s.playerCharacterId);

  const job = shiftJobs[currentJobIndex] ?? shiftJobs[0];
  const step = job.steps[currentStepIndex];
  const isAnimatingBay = bayAnimKind !== 'idle';
  const activeHotspot =
    !isAnimatingBay &&
    phase === 'playing' &&
    activeHazard !== 'MISSING_SOCKET' &&
    activeHazard !== 'BREAKER_BLOWN'
      ? step?.hotspot
      : null;

  const requiredTool: ToolId | null =
    activeHazard === 'BOLT_STRIPPED'
      ? torquePhase === 'extract_heat'
        ? 'propane_torch'
        : 'ez_out'
      : step?.requiredTool ?? null;

  const showCallout =
    !isAnimatingBay &&
    phase === 'playing' &&
    !torqueActive &&
    !wiringActive &&
    !buddyActive &&
    activeHazard !== 'MISSING_SOCKET' &&
    activeHazard !== 'BREAKER_BLOWN';

  const hasRightTool = Boolean(requiredTool && equippedTool === requiredTool);
  const hasBoltOrWiringHazard =
    activeHazard === 'BOLT_STRIPPED' || activeHazard === 'WIRING_SHORT';

  const deckGroupRef = useRef<THREE.Group | null>(null);
  const scissorRearGroupRef = useRef<THREE.Group | null>(null);
  const scissorRearPosRef = useRef<THREE.Mesh | null>(null);
  const scissorRearNegRef = useRef<THREE.Mesh | null>(null);
  const scissorFrontGroupRef = useRef<THREE.Group | null>(null);
  const scissorFrontPosRef = useRef<THREE.Mesh | null>(null);
  const scissorFrontNegRef = useRef<THREE.Mesh | null>(null);
  const pistonRef = useRef<THREE.Mesh | null>(null);
  const rampHingeRef = useRef<THREE.Group | null>(null);
  const chockRef = useRef<THREE.Mesh | null>(null);
  const tireShadowsRef = useRef<THREE.Group | null>(null);

  const bikeDriveGroupRef = useRef<THREE.Group>(null);
  const bikeBounceRef = useRef<THREE.Group>(null);
  const riderMountRef = useRef<THREE.Group>(null);
  const hazardRingRef = useRef<THREE.Mesh>(null);
  const wheelSpinRef = useRef(0);
  const steerAngleRef = useRef(0);
  const lastSquashId = useRef(0);
  const bounceTime = useRef(0);

  useFrame((state, delta) => {
    const store = useGameStore.getState();
    const { kind, elapsed, duration } = store.bayAnim;

    if (store.squashEvent.id !== lastSquashId.current) {
      lastSquashId.current = store.squashEvent.id;
      bounceTime.current = 0.25;
    }

    // Compute hydraulic lift deck height, ramp angle, chock tilt & bike drive transform
    let deckY = LIFT_DECK_UP;
    let rampAngle = 0.85;
    let chockTilt = 0;
    let bikeX = 0;
    let bikeY = LIFT_DECK_UP;
    let bikeZ = 0;
    let bikeYaw = 0;
    let bikePitchZ = 0;
    let steerAngle = 0;
    let showTireShadows = true;
    let showSeatedRider = false;

    if (kind === 'roll_on') {
      const rollPhaseDur = 0.85;
      if (elapsed < rollPhaseDur) {
        deckY = LIFT_DECK_DOWN;
        rampAngle = Math.asin(THREE.MathUtils.clamp((deckY - 0.03) / 1.1, 0, 0.95));
        chockTilt = -0.34;
        const p = easeOutCubic(elapsed / rollPhaseDur);
        const prevP = easeOutCubic(Math.max(0, elapsed - delta) / rollPhaseDur);
        const cur = sampleCubicBezier2D([-4.5, 1.35], [-3.2, 1.05], [-2.2, 0], [0, 0], p);
        const prev = sampleCubicBezier2D([-4.5, 1.35], [-3.2, 1.05], [-2.2, 0], [0, 0], prevP);
        bikeX = cur.x;
        bikeZ = cur.z;
        bikeYaw = cur.yaw;
        steerAngle = THREE.MathUtils.clamp(-cur.yaw * 0.4, -0.25, 0.25);
        // Smooth climb up rear hinged ramp from floor (x <= -2.75) to deck (x >= -1.65)
        const rampP = THREE.MathUtils.clamp((bikeX + 2.75) / 1.1, 0, 1);
        bikeY = THREE.MathUtils.lerp(0, deckY, rampP);
        // Subtle front nose tilt climbing ramp, then slight brake dive entering chock
        bikePitchZ =
          rampP > 0 && rampP < 1
            ? Math.sin(rampP * Math.PI) * 0.14
            : p > 0.82
              ? -Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.045
              : 0;
        wheelSpinRef.current += Math.hypot(cur.x - prev.x, cur.z - prev.z) / 0.28;
        showTireShadows = bikeX > -0.45;
      } else {
        const liftP = easeInOutQuad((elapsed - rollPhaseDur) / Math.max(0.01, duration - rollPhaseDur));
        deckY = THREE.MathUtils.lerp(LIFT_DECK_DOWN, LIFT_DECK_UP, liftP);
        const lowRamp = Math.asin(THREE.MathUtils.clamp((LIFT_DECK_DOWN - 0.03) / 1.1, 0, 0.95));
        rampAngle = THREE.MathUtils.lerp(lowRamp, 0.85, liftP);
        chockTilt = THREE.MathUtils.lerp(-0.34, 0, Math.min(1, liftP * 3));
        bikeX = 0;
        bikeY = deckY;
        showTireShadows = true;
      }
    } else if (kind === 'roll_off_next') {
      const lowerDur = 0.48;
      const lowRamp = Math.asin(THREE.MathUtils.clamp((LIFT_DECK_DOWN - 0.03) / 1.1, 0, 0.95));
      if (elapsed < lowerDur) {
        const p = easeInOutQuad(elapsed / lowerDur);
        deckY = THREE.MathUtils.lerp(LIFT_DECK_UP, LIFT_DECK_DOWN, p);
        rampAngle = THREE.MathUtils.lerp(0.85, lowRamp, p);
        chockTilt = THREE.MathUtils.lerp(0, -0.34, p);
        bikeX = 0;
        bikeY = deckY;
        showTireShadows = true;
      } else {
        deckY = LIFT_DECK_DOWN;
        rampAngle = lowRamp;
        chockTilt = -0.34;
        const p = easeInOutQuad((elapsed - lowerDur) / Math.max(0.01, duration - lowerDur));
        const prevP = easeInOutQuad(Math.max(0, elapsed - delta - lowerDur) / Math.max(0.01, duration - lowerDur));
        const cur = sampleCubicBezier2D([0, 0], [1.6, 0], [1.9, 1.5], [1.4, 6.4], p);
        const prev = sampleCubicBezier2D([0, 0], [1.6, 0], [1.9, 1.5], [1.4, 6.4], prevP);
        bikeX = cur.x;
        bikeZ = cur.z;
        bikeYaw = cur.yaw;
        steerAngle = -0.22 * Math.sin(Math.min(1, p * 1.6) * Math.PI);
        const dropP = THREE.MathUtils.clamp(p / 0.36, 0, 1);
        bikeY = THREE.MathUtils.lerp(deckY, 0, dropP);
        bikePitchZ = dropP > 0 && dropP < 1 ? -Math.sin(dropP * Math.PI) * 0.1 : 0;
        wheelSpinRef.current += Math.hypot(cur.x - prev.x, cur.z - prev.z) / 0.28;
        showTireShadows = p < 0.08;
      }
    } else if (kind === 'ride_out') {
      const lowerDur = 0.55;
      const mountDur = 0.65;
      const lowRamp = Math.asin(THREE.MathUtils.clamp((LIFT_DECK_DOWN - 0.03) / 1.1, 0, 0.95));
      showSeatedRider = elapsed >= 0.6;

      if (elapsed < lowerDur) {
        const p = easeInOutQuad(elapsed / lowerDur);
        deckY = THREE.MathUtils.lerp(LIFT_DECK_UP, LIFT_DECK_DOWN, p);
        rampAngle = THREE.MathUtils.lerp(0.85, lowRamp, p);
        chockTilt = THREE.MathUtils.lerp(0, -0.36, p);
        bikeY = deckY;
        showTireShadows = true;
      } else if (elapsed < mountDur) {
        deckY = LIFT_DECK_DOWN;
        rampAngle = lowRamp;
        chockTilt = -0.36;
        bikeY = deckY;
        showTireShadows = true;
        // Quick throttle blip suspension squat before launch
        bikePitchZ = Math.sin(((elapsed - lowerDur) / (mountDur - lowerDur)) * Math.PI) * 0.04;
      } else {
        deckY = LIFT_DECK_DOWN;
        rampAngle = lowRamp;
        chockTilt = -0.36;
        const p = THREE.MathUtils.clamp((elapsed - mountDur) / Math.max(0.01, duration - mountDur), 0, 1);
        const tCurve = p * p * (1.5 - 0.5 * p);
        const cur = sampleCubicBezier2D([0, 0], [1.65, 0], [1.95, 1.6], [1.4, 7.6], tCurve);
        bikeX = cur.x;
        bikeZ = cur.z;
        bikeYaw = cur.yaw;
        const dropP = THREE.MathUtils.clamp(tCurve / 0.34, 0, 1);
        bikeY = THREE.MathUtils.lerp(deckY, 0, dropP);
        steerAngle = -0.24 * Math.sin(Math.min(1, tCurve * 2.0) * Math.PI);
        // Playful wheelie nose-lift as the bike straightens into the open concrete aisle (+Z)
        const wheelieEnv = Math.sin(THREE.MathUtils.clamp((tCurve - 0.22) / 0.65, 0, 1) * Math.PI);
        bikePitchZ = wheelieEnv * 0.2 + (dropP > 0 && dropP < 1 ? -0.05 : 0);
        wheelSpinRef.current += (4.5 + p * 11) * delta / 0.28;
        showTireShadows = tCurve < 0.08;
      }
    }

    steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, steerAngle, Math.min(1, delta * 12));

    // Apply lift scissor & deck transforms directly via refs (zero React re-renders)
    const scissorMidY = deckY * 0.5;
    const scissorAngle = Math.asin(THREE.MathUtils.clamp((deckY - 0.1) / 1.56, 0.09, 0.92));

    if (deckGroupRef.current) {
      deckGroupRef.current.position.y = deckY;
    }
    if (scissorFrontGroupRef.current) {
      scissorFrontGroupRef.current.position.y = scissorMidY;
    }
    if (scissorRearGroupRef.current) {
      scissorRearGroupRef.current.position.y = scissorMidY;
    }
    if (scissorFrontPosRef.current) scissorFrontPosRef.current.rotation.z = scissorAngle;
    if (scissorFrontNegRef.current) scissorFrontNegRef.current.rotation.z = -scissorAngle;
    if (scissorRearPosRef.current) scissorRearPosRef.current.rotation.z = scissorAngle;
    if (scissorRearNegRef.current) scissorRearNegRef.current.rotation.z = -scissorAngle;
    if (pistonRef.current) {
      pistonRef.current.position.y = scissorMidY;
      pistonRef.current.rotation.z = -(scissorAngle * 0.72 + 0.08);
      pistonRef.current.scale.y = THREE.MathUtils.clamp(deckY / LIFT_DECK_UP, 0.32, 1.05);
    }
    if (rampHingeRef.current) {
      rampHingeRef.current.rotation.z = rampAngle;
    }
    if (chockRef.current) {
      chockRef.current.rotation.z = chockTilt;
    }
    if (tireShadowsRef.current) {
      tireShadowsRef.current.visible = showTireShadows;
    }

    if (bikeDriveGroupRef.current) {
      bikeDriveGroupRef.current.position.set(bikeX, bikeY, bikeZ);
      bikeDriveGroupRef.current.rotation.order = 'YZX';
      bikeDriveGroupRef.current.rotation.set(0, bikeYaw, bikePitchZ);
    }

    if (riderMountRef.current) {
      riderMountRef.current.visible = showSeatedRider;
    }

    if (bikeBounceRef.current) {
      if (bounceTime.current > 0) {
        bounceTime.current = Math.max(0, bounceTime.current - delta);
        const progress = 1 - bounceTime.current / 0.25;
        const jiggle = Math.sin(progress * Math.PI * 2) * (1 - progress) * 0.05;
        bikeBounceRef.current.scale.set(1 + jiggle * 0.5, 1 - jiggle, 1 + jiggle * 0.5);
      } else {
        bikeBounceRef.current.scale.set(1, 1, 1);
      }
    }

    if (hazardRingRef.current) {
      const pulse = 0.92 + Math.sin(state.clock.elapsedTime * 11) * 0.14;
      hazardRingRef.current.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group position={[0, 0, 0]}>
      <group position={[0.28, 0, 0]}>
        {/* Ground contact shadow under hydraulic lift */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.015, 0]}
          scale={[1.88, 0.72, 1]}
          raycast={() => null}
        >
          <circleGeometry args={[1, 24]} />
          <meshBasicMaterial color="#09090b" transparent opacity={0.38} depthWrite={false} />
        </mesh>

        {/* Pure-3D Animated Cel-Shaded Hydraulic Motorcycle Lift */}
        <HydraulicLift3D
          deckGroupRef={deckGroupRef}
          scissorRearGroupRef={scissorRearGroupRef}
          scissorRearPosRef={scissorRearPosRef}
          scissorRearNegRef={scissorRearNegRef}
          scissorFrontGroupRef={scissorFrontGroupRef}
          scissorFrontPosRef={scissorFrontPosRef}
          scissorFrontNegRef={scissorFrontNegRef}
          pistonRef={pistonRef}
          rampHingeRef={rampHingeRef}
          chockRef={chockRef}
          tireShadowsRef={tireShadowsRef}
        />

        {/* Shared 3D Motorcycle Model driven across ramp / deck / exit path */}
        <group ref={bikeDriveGroupRef} position={[0, LIFT_DECK_UP, 0]}>
          <group ref={bikeBounceRef}>
            <MotorcycleModel3D
              bikeId={job.bikeModelId ?? job.bikeSprite}
              rotation={[0, Math.PI / 2, 0]}
              scale={1.15}
              wheelSpinRef={wheelSpinRef}
              steerAngleRef={steerAngleRef}
              addEdgeOutlines
              castShadow
              riderNode={
                bayAnimKind === 'ride_out' ? (
                  <group ref={riderMountRef} visible={false}>
                    <CharacterModel3D
                      characterId={playerCharacterId}
                      pose="ride_wheelie"
                      showGroundShadow={false}
                      scale={1}
                      fallbackHeight={1.21}
                    />
                  </group>
                ) : undefined
              }
            />
          </group>
        </group>

        {/* Hazard warning ring pulse when bolt is stripped or harness shorts */}
        {!isAnimatingBay && hasBoltOrWiringHazard && activeHotspot ? (
          <mesh
            ref={hazardRingRef}
            position={[
              HOTSPOT_POSITIONS[activeHotspot][0] - 0.28,
              HOTSPOT_POSITIONS[activeHotspot][1],
              HOTSPOT_POSITIONS[activeHotspot][2] + 0.25,
            ]}
            raycast={() => null}
          >
            <ringGeometry args={[0.28, 0.36, 20]} />
            <meshBasicMaterial
              color={activeHazard === 'WIRING_SHORT' ? '#38bdf8' : '#ef4444'}
              transparent
              opacity={0.75}
              side={THREE.DoubleSide}
            />
          </mesh>
        ) : null}
      </group>

      {/* Interactive Hotspot Volumes */}
      <HotspotBeacon
        hotspot="engine"
        active={activeHotspot === 'engine'}
        showCallout={showCallout}
        requiredTool={requiredTool}
        hasRightTool={hasRightTool}
        size={[0.92, 0.78, 0.72]}
      />
      <HotspotBeacon
        hotspot="handlebars"
        active={activeHotspot === 'handlebars'}
        showCallout={showCallout}
        requiredTool={requiredTool}
        hasRightTool={hasRightTool}
        size={[0.76, 0.72, 1.05]}
      />
      <HotspotBeacon
        hotspot="exhaust"
        active={activeHotspot === 'exhaust'}
        showCallout={showCallout}
        requiredTool={requiredTool}
        hasRightTool={hasRightTool}
        size={[1.3, 0.48, 0.45]}
      />
      <HotspotBeacon
        hotspot="oil_pan"
        active={activeHotspot === 'oil_pan'}
        showCallout={showCallout}
        requiredTool={requiredTool}
        hasRightTool={hasRightTool}
        size={[0.82, 0.42, 0.82]}
      />
      <HotspotBeacon
        hotspot="rear_wheel"
        active={activeHotspot === 'rear_wheel'}
        showCallout={showCallout}
        requiredTool={requiredTool}
        hasRightTool={hasRightTool}
        size={[0.92, 0.88, 0.48]}
      />
    </group>
  );
}
