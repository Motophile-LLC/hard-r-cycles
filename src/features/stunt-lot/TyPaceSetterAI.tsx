'use client';

import { Billboard } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CharacterModel3D, type RiderDynamics } from '@/components/canvas/CharacterModel3D';
import { MotorcycleModel3D } from '@/components/canvas/MotorcycleModel3D';
import {
  BIKE_MODELS,
  type BikeModelId,
  type CharacterPoseState,
} from '@/data/modelRegistry';
import { CartoonTireSmoke } from './CartoonTireSmoke';
import {
  sampleQuarterPipePose,
  sampleStuntKickerContact,
} from './stuntLotRamps';
import { remoteRidersMap, type LocalRiderBroadcastPose } from './stuntMultiplayer';
import { useStuntStore } from './useStuntStore';

export const TY_DIRECTOR_PEER_ID = 'ty_pacesetter';
const LOOP_DURATION_SEC = 44.0;

export const tyPaceSetterPose: LocalRiderBroadcastPose & { active: boolean } = {
  x: 0,
  y: 0,
  z: 8,
  yaw: Math.PI,
  pitch: 0,
  roll: 0,
  steer: 0,
  speed: 0,
  smoke: false,
  bailed: false,
  airborne: false,
  active: false,
};

export function resolveDirectorTarget(peerId: string | null): {
  pose: LocalRiderBroadcastPose;
  handle: string;
  bikeId: BikeModelId;
} | null {
  if (!peerId) return null;
  if (peerId === TY_DIRECTOR_PEER_ID) {
    if (!tyPaceSetterPose.active) return null;
    return {
      pose: tyPaceSetterPose,
      handle: 'TY • SENDER261',
      bikeId: 'bike-blue-261',
    };
  }
  const peer = remoteRidersMap.get(peerId);
  if (!peer) return null;
  return {
    pose: peer.current,
    handle: peer.handle,
    bikeId: peer.bikeId,
  };
}

interface TySample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
  speed: number;
  smoke: boolean;
  airborne: boolean;
  onRamp: boolean;
  standingWheelie: boolean;
  isDrifting: boolean;
  driftSlip: number;
  wheelSpinExtra: number;
  pose: CharacterPoseState;
}

function cubicBezier(
  u: number,
  p0x: number,
  p0z: number,
  p1x: number,
  p1z: number,
  p2x: number,
  p2z: number,
  p3x: number,
  p3z: number,
): { x: number; z: number; dx: number; dz: number } {
  const m = 1 - u;
  const x =
    m * m * m * p0x +
    3 * m * m * u * p1x +
    3 * m * u * u * p2x +
    u * u * u * p3x;
  const z =
    m * m * m * p0z +
    3 * m * m * u * p1z +
    3 * m * u * u * p2z +
    u * u * u * p3z;
  const dx =
    3 * m * m * (p1x - p0x) +
    6 * m * u * (p2x - p1x) +
    3 * u * u * (p3x - p2x);
  const dz =
    3 * m * m * (p1z - p0z) +
    6 * m * u * (p2z - p1z) +
    3 * u * u * (p3z - p2z);
  return { x, z, dx, dz };
}

function smoothstep(x: number, edge0: number, edge1: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sampleTyStuntLoop(rawT: number, out: TySample): TySample {
  const t = ((rawT % LOOP_DURATION_SEC) + LOOP_DURATION_SEC) % LOOP_DURATION_SEC;

  // Defaults
  out.x = 0;
  out.y = 0;
  out.z = 8;
  out.yaw = Math.PI;
  out.pitch = 0;
  out.roll = 0;
  out.steer = 0;
  out.speed = 10;
  out.smoke = false;
  out.airborne = false;
  out.onRamp = false;
  out.standingWheelie = false;
  out.isDrifting = false;
  out.driftSlip = 0;
  out.wheelSpinExtra = 0;
  out.pose = 'ride_idle';

  // 1. 0.0–8.0s: Wheelie Strip (seated -> 12-o'clock Stand-Up Wheelie)
  if (t < 8.0) {
    const u = t / 8.0;
    out.x = 0;
    out.z = THREE.MathUtils.lerp(8, -44, u);
    out.yaw = Math.PI;
    out.speed = 6.5;

    if (u >= 0.05 && u < 0.35) {
      const wu = smoothstep(u, 0.05, 0.2);
      out.pitch = THREE.MathUtils.lerp(0, 0.56, wu);
      out.pose = 'ride_wheelie';
    } else if (u >= 0.35 && u < 0.88) {
      out.standingWheelie = true;
      out.pitch = 0.78 + Math.sin(t * 5) * 0.03;
      out.pose = 'ride_wheelie_stand';
    } else if (u >= 0.88) {
      const down = smoothstep(u, 0.88, 1.0);
      out.pitch = THREE.MathUtils.lerp(0.78, 0, down);
      out.pose = out.pitch > 0.2 ? 'ride_wheelie' : 'ride_idle';
    }
    return out;
  }

  // 2. 8.0–15.5s: Quarter-Pipe #261 Big-Air Launch
  if (t < 15.5) {
    if (t < 10.6) {
      const u = (t - 8.0) / 2.6;
      out.x = 0;
      out.z = THREE.MathUtils.lerp(-44, -72.4, u);
      out.y = 0;
      out.yaw = Math.PI;
      out.speed = 10.9;
      return out;
    }
    if (t < 11.15) {
      const cu = (t - 10.6) / 0.55;
      const qp = sampleQuarterPipePose(cu * Math.PI * 0.5, 'climb');
      out.x = 0;
      out.z = qp.z;
      out.y = qp.y;
      out.pitch = qp.pitch;
      out.yaw = Math.PI;
      out.onRamp = true;
      out.speed = 9.0;
      out.pose = 'ride_idle';
      return out;
    }
    if (t < 13.05) {
      const au = (t - 11.15) / 1.9;
      const arc = 4 * au * (1 - au);
      out.x = 0;
      out.z = -74.75 + 0.35 * arc;
      out.y = 2.7 + 3.4 * arc;
      out.yaw = Math.PI + smoothstep(au, 0.12, 0.88) * Math.PI;
      out.pitch = THREE.MathUtils.lerp(Math.PI * 0.48, -Math.PI * 0.48, au);
      out.airborne = true;
      out.speed = 8.5;
      out.pose = 'ride_air_trick';
      return out;
    }
    if (t < 13.6) {
      const du = (t - 13.05) / 0.55;
      const qp = sampleQuarterPipePose((1 - du) * Math.PI * 0.5, 'descend');
      out.x = 0;
      out.z = qp.z;
      out.y = qp.y;
      out.pitch = qp.pitch;
      out.yaw = 0;
      out.onRamp = true;
      out.speed = 9.5;
      out.pose = 'ride_idle';
      return out;
    }
    const u = (t - 13.6) / 1.9;
    out.x = 0;
    out.z = THREE.MathUtils.lerp(-72.4, -55.0, u);
    out.y = 0;
    out.yaw = 0;
    out.speed = 9.2;
    return out;
  }

  // 3. 15.5–24.5s: Ranger Tremor 360° Smoky Drift Orbit
  if (t < 24.5) {
    if (t < 18.5) {
      const dur = 3.0;
      const u = (t - 15.5) / dur;
      const b = cubicBezier(u, 0, -55, 0, -45, 19.8, -48, 19.8, -38);
      out.x = b.x;
      out.z = b.z;
      out.yaw = Math.atan2(b.dx, b.dz);
      out.speed = Math.hypot(b.dx, b.dz) / dur;
      const leanWave = Math.sin(u * Math.PI * 2);
      out.roll = -leanWave * 0.16;
      out.pose = leanWave > 0.25 ? 'ride_lean_left' : leanWave < -0.25 ? 'ride_lean_right' : 'ride_idle';
      return out;
    }
    const u = (t - 18.5) / 6.0;
    const R = 6.2;
    const theta = Math.PI - 2 * Math.PI * u;
    out.x = 26 + R * Math.cos(theta);
    out.z = -38 + R * Math.sin(theta);
    const travelYaw = Math.atan2(R * Math.sin(theta), -R * Math.cos(theta));
    const env =
      Math.sin(Math.min(1, u * 5) * (Math.PI * 0.5)) *
      Math.sin(Math.min(1, (1 - u) * 5) * (Math.PI * 0.5));
    const slip = 0.52 * env;
    out.yaw = travelYaw + slip;
    out.roll = -0.36 * env;
    out.steer = -slip * 0.65;
    out.speed = (2 * Math.PI * R) / 6.0;
    out.smoke = true;
    out.isDrifting = true;
    out.driftSlip = slip;
    out.wheelSpinExtra = 14;
    out.pose = env > 0.15 ? 'ride_lean_left' : 'ride_idle';
    return out;
  }

  // 4. 24.5–31.5s: Burnout Pit Smoky Donut
  if (t < 31.5) {
    if (t < 27.5) {
      const dur = 3.0;
      const u = (t - 24.5) / dur;
      const b = cubicBezier(u, 19.8, -38, 19.8, -22, 22.2, -10, 22.2, 2);
      out.x = b.x;
      out.z = b.z;
      out.yaw = Math.atan2(b.dx, b.dz);
      out.speed = Math.hypot(b.dx, b.dz) / dur;
      return out;
    }
    const u = (t - 27.5) / 4.0;
    const R = 1.8;
    const theta = Math.PI - 3.5 * Math.PI * u;
    out.x = 24 + R * Math.cos(theta);
    out.z = 2 + R * Math.sin(theta);
    const travelYaw = Math.atan2(R * Math.sin(theta), -R * Math.cos(theta));
    const env =
      Math.sin(Math.min(1, u * 6) * (Math.PI * 0.5)) *
      Math.sin(Math.min(1, (1 - u) * 6) * (Math.PI * 0.5));
    const slip = 0.42 * env;
    out.yaw = travelYaw + slip;
    out.pitch = 0.14 * env;
    out.roll = -0.26 * env;
    out.steer = -0.35 * env;
    out.speed = 4.95;
    out.smoke = true;
    out.isDrifting = true;
    out.driftSlip = slip;
    out.wheelSpinExtra = 24;
    out.pose = env > 0.15 ? 'ride_lean_left' : 'ride_idle';
    return out;
  }

  // 5. 31.5–40.0s: Shipping Container Gap Big-Air Jump
  if (t < 40.0) {
    if (t < 35.2) {
      const dur = 3.7;
      const u = (t - 31.5) / dur;
      const b = cubicBezier(u, 24, 0.2, 6, 2.0, -20, 16.0, -20, 1.5);
      out.x = b.x;
      out.z = b.z;
      out.yaw = Math.atan2(b.dx, b.dz);
      out.speed = Math.hypot(b.dx, b.dz) / dur;
      return out;
    }
    if (t < 36.2) {
      const u = (t - 35.2) / 1.0;
      const z = THREE.MathUtils.lerp(1.5, -6.2, u);
      const k = sampleStuntKickerContact(-20, z, Math.PI, 1.58);
      out.x = -20;
      out.z = z;
      if (k) {
        out.y = k.centerY;
        out.pitch = k.pitch;
        out.onRamp = true;
      } else {
        out.y = 0;
        out.pitch = 0;
      }
      out.yaw = Math.PI;
      out.speed = 7.7;
      out.pose = 'ride_idle';
      return out;
    }
    if (t < 37.8) {
      const au = (t - 36.2) / 1.6;
      const arc = 4 * au * (1 - au);
      out.x = -20;
      out.z = THREE.MathUtils.lerp(-6.2, -15.1, au);
      out.y = 1.55 + 2.15 * arc;
      out.pitch = THREE.MathUtils.lerp(0.49, -0.49, au);
      out.yaw = Math.PI + 0.45 * Math.sin(au * Math.PI);
      out.speed = 7.5;
      out.airborne = true;
      out.pose = 'ride_air_trick';
      return out;
    }
    if (t < 39.0) {
      const u = (t - 37.8) / 1.2;
      const z = THREE.MathUtils.lerp(-15.1, -21.5, u);
      const k = sampleStuntKickerContact(-20, z, Math.PI, 1.58);
      out.x = -20;
      out.z = z;
      if (k) {
        out.y = k.centerY;
        out.pitch = k.pitch;
        out.onRamp = true;
      } else {
        out.y = 0;
        out.pitch = 0;
      }
      out.yaw = Math.PI;
      out.speed = 6.5;
      out.pose = 'ride_idle';
      return out;
    }
    const u = (t - 39.0) / 1.0;
    out.x = -20;
    out.z = THREE.MathUtils.lerp(-21.5, -26.0, u);
    out.y = 0;
    out.yaw = Math.PI;
    out.speed = 5.5;
    return out;
  }

  // 6. 40.0–44.0s: C1 Return Sweep to Wheelie Strip
  if (t < 42.0) {
    const dur = 2.0;
    const u = (t - 40.0) / dur;
    const b = cubicBezier(u, -20, -26, -20, -36, -6, -34, -6, -12);
    out.x = b.x;
    out.z = b.z;
    out.yaw = Math.atan2(b.dx, b.dz);
    out.speed = Math.hypot(b.dx, b.dz) / dur;
    return out;
  }
  const dur = 2.0;
  const u = (t - 42.0) / dur;
  const b = cubicBezier(u, -6, -12, -6, 18, 0, 22, 0, 8);
  out.x = b.x;
  out.z = b.z;
  out.yaw = Math.atan2(b.dx, b.dz);
  out.speed = Math.hypot(b.dx, b.dz) / dur;
  return out;
}

function TyTributeNameTag() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const rx = 6;
      const ry = 10;
      const rw = 308;
      const rh = 44;
      const rad = 14;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, rad);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.92)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#14b8a6';
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.font = '900 22px Impact, "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★ TY • #261 SENDER261', canvas.width * 0.5, canvas.height * 0.53);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <Billboard position={[0, 2.38, 0]}>
      <mesh raycast={() => null}>
        <planeGeometry args={[2.15, 0.44]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </Billboard>
  );
}

export function TyPaceSetterAI() {
  const characterId = useStuntStore((s) => s.characterId);
  const bikeId = useStuntStore((s) => s.bikeId);
  const hidden = characterId === 'ty' && bikeId === 'bike-blue-261';

  const [riderPose, setRiderPose] = useState<CharacterPoseState>('ride_idle');
  const lastPoseRef = useRef<CharacterPoseState>('ride_idle');

  const rootRef = useRef<THREE.Group>(null);
  const yawGroupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const riderGroupRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);

  const loopTimeRef = useRef(0);
  const wheelSpinRef = useRef(0);
  const steerAngleRef = useRef(0);
  const rearTirePosRef = useRef(new THREE.Vector3(0, -30, 0));
  const smokeExitDirRef = useRef(new THREE.Vector3(0, 0.2, 1));
  const smokeActiveRef = useRef(false);
  const sampleRef = useRef<TySample>({
    x: 0,
    y: 0,
    z: 8,
    yaw: Math.PI,
    pitch: 0,
    roll: 0,
    steer: 0,
    speed: 0,
    smoke: false,
    airborne: false,
    onRamp: false,
    standingWheelie: false,
    isDrifting: false,
    driftSlip: 0,
    wheelSpinExtra: 0,
    pose: 'ride_idle',
  });
  const riderDynamicsRef = useRef<RiderDynamics>({
    lean: 0,
    driftSlip: 0,
    isDrifting: false,
    wheeliePitch: 0,
    standingWheelie: false,
    steerAngle: 0,
    speedMps: 0,
  });

  useEffect(() => {
    if (hidden) {
      tyPaceSetterPose.active = false;
      smokeActiveRef.current = false;
    }
    return () => {
      tyPaceSetterPose.active = false;
    };
  }, [hidden]);

  useFrame((_, rawDelta) => {
    if (hidden || !rootRef.current) return;
    const dt = Math.min(0.05, rawDelta);
    loopTimeRef.current = (loopTimeRef.current + dt) % LOOP_DURATION_SEC;

    const s = sampleTyStuntLoop(loopTimeRef.current, sampleRef.current);
    const bikeStats = BIKE_MODELS['bike-blue-261'];

    rootRef.current.position.set(s.x, s.y, s.z);
    if (yawGroupRef.current) {
      yawGroupRef.current.rotation.y = s.yaw;
    }
    if (tiltGroupRef.current) {
      const wheelieLift =
        s.airborne || s.onRamp
          ? 0
          : s.pitch >= 0
            ? Math.sin(Math.min(s.pitch, 0.85)) * (bikeStats.wheelbase * 0.52)
            : Math.sin(Math.min(-s.pitch, 0.6)) * (bikeStats.wheelbase * 0.48);
      tiltGroupRef.current.rotation.set(-s.pitch, 0, s.roll);
      tiltGroupRef.current.position.y = wheelieLift;
    }
    if (shadowRef.current) {
      if (s.onRamp && Math.abs(s.pitch) > 0.65) {
        shadowRef.current.visible = false;
      } else {
        shadowRef.current.visible = true;
        if (s.onRamp) {
          shadowRef.current.position.y = 0.03;
          shadowRef.current.rotation.set(-Math.PI / 2 - s.pitch, 0, 0);
          shadowRef.current.scale.set(1, 1, 1);
        } else {
          shadowRef.current.position.y = 0.03 - s.y;
          shadowRef.current.rotation.set(-Math.PI / 2, 0, 0);
          const shrink = THREE.MathUtils.clamp(1 - s.y * 0.08, 0.42, 1);
          shadowRef.current.scale.set(shrink, shrink, 1);
        }
      }
    }

    wheelSpinRef.current +=
      (s.speed / Math.max(0.2, bikeStats.wheelRadiusRear)) * dt + s.wheelSpinExtra * dt;
    steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, s.steer, Math.min(1, dt * 10));

    rearTirePosRef.current.set(
      s.x - Math.sin(s.yaw) * 0.9,
      s.y + 0.14,
      s.z - Math.cos(s.yaw) * 0.9,
    );
    smokeExitDirRef.current.set(-Math.sin(s.yaw), 0.22, -Math.cos(s.yaw)).normalize();
    smokeActiveRef.current = s.smoke;

    const rd = riderDynamicsRef.current;
    rd.lean = THREE.MathUtils.clamp(-s.roll * 2.2, -1, 1);
    rd.driftSlip = s.driftSlip;
    rd.isDrifting = s.isDrifting;
    rd.wheeliePitch = s.pitch;
    rd.standingWheelie = s.standingWheelie;
    rd.steerAngle = steerAngleRef.current;
    rd.speedMps = s.speed;

    tyPaceSetterPose.x = s.x;
    tyPaceSetterPose.y = s.y;
    tyPaceSetterPose.z = s.z;
    tyPaceSetterPose.yaw = s.yaw;
    tyPaceSetterPose.pitch = s.pitch;
    tyPaceSetterPose.roll = s.roll;
    tyPaceSetterPose.steer = steerAngleRef.current;
    tyPaceSetterPose.speed = s.speed;
    tyPaceSetterPose.smoke = s.smoke;
    tyPaceSetterPose.bailed = false;
    tyPaceSetterPose.airborne = s.airborne;
    tyPaceSetterPose.active = true;

    if (s.pose !== lastPoseRef.current) {
      lastPoseRef.current = s.pose;
      setRiderPose(s.pose);
    }
  });

  if (hidden) return null;

  return (
    <group name="ty_pacesetter_ai">
      <group ref={rootRef} position={[0, 0, 8]}>
        <group ref={yawGroupRef} rotation={[0, Math.PI, 0]}>
          <mesh
            ref={shadowRef}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.03, 0]}
            raycast={() => null}
          >
            <circleGeometry args={[0.95, 16]} />
            <meshBasicMaterial color="#09090b" transparent opacity={0.38} depthWrite={false} />
          </mesh>

          <group ref={tiltGroupRef}>
            <MotorcycleModel3D
              bikeId="bike-blue-261"
              wheelSpinRef={wheelSpinRef}
              steerAngleRef={steerAngleRef}
              addEdgeOutlines
              castShadow={false}
              riderNode={
                <group ref={riderGroupRef}>
                  <CharacterModel3D
                    characterId="ty"
                    pose={riderPose}
                    showGroundShadow={false}
                    scale={1}
                    fallbackHeight={1.21}
                    riderDynamicsRef={riderDynamicsRef}
                  />
                </group>
              }
            />
          </group>
        </group>
        <TyTributeNameTag />
      </group>

      <CartoonTireSmoke
        emitterPosRef={rearTirePosRef}
        exitDirRef={smokeExitDirRef}
        activeRef={smokeActiveRef}
        clearKey="ty-pacesetter"
        surfaceKind="asphalt"
        count={36}
        spawnInterval={0.032}
      />
    </group>
  );
}
