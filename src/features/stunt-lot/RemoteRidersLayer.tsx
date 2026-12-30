'use client';

import { Billboard } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CharacterModel3D, type RiderDynamics } from '@/components/canvas/CharacterModel3D';
import { MotorcycleModel3D } from '@/components/canvas/MotorcycleModel3D';
import {
  BIKE_MODELS,
  CHARACTER_MODELS,
  STUNT_ARENAS,
  type CharacterPoseState,
} from '@/data/modelRegistry';
import { CartoonTireSmoke, type SmokeSurfaceKind } from './CartoonTireSmoke';
import { DirtTrackRoost } from './DirtTrackRoost';
import { remoteRidersMap } from './stuntMultiplayer';
import { useStuntStore, type RemotePeerMeta } from './useStuntStore';
import { BikeNightLights } from './TrackNightLights';

function RemoteRiderNameTag({ handle }: { handle: string }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const label = handle.trim().toUpperCase().slice(0, 14) || 'RIDER';

      // Dark pill with bold comic yellow outline
      const rx = 8;
      const ry = 10;
      const rw = 240;
      const rh = 44;
      const rad = 14;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, rad);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.9)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#facc15';
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = '900 24px Impact, "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, canvas.width * 0.5, canvas.height * 0.53);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [handle]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <Billboard position={[0, 2.35, 0]}>
      <mesh raycast={() => null}>
        <planeGeometry args={[1.75, 0.44]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </Billboard>
  );
}

function shortestAngleDiff(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function RemoteRiderBike({
  peer,
  surfaceKind,
  clearKey,
}: {
  peer: RemotePeerMeta;
  surfaceKind: SmokeSurfaceKind;
  clearKey: string;
}) {
  const [riderPose, setRiderPose] = useState<CharacterPoseState>('ride_idle');
  const lastPoseRef = useRef<CharacterPoseState>('ride_idle');

  const rootRef = useRef<THREE.Group>(null);
  const yawGroupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const riderGroupRef = useRef<THREE.Group>(null);

  const wheelSpinRef = useRef(0);
  const steerAngleRef = useRef(0);
  const rearTirePosRef = useRef(new THREE.Vector3(0, -30, 0));
  const smokeExitDirRef = useRef(new THREE.Vector3(0, 0.2, 1));
  const smokeActiveRef = useRef(false);
  const riderDynamicsRef = useRef<RiderDynamics>({
    lean: 0,
    driftSlip: 0,
    isDrifting: false,
    wheeliePitch: 0,
    standingWheelie: false,
    steerAngle: 0,
    speedMps: 0,
  });

  useFrame((state, rawDelta) => {
    const remote = remoteRidersMap.get(peer.id);
    if (!remote || !rootRef.current) return;

    const dt = Math.min(0.05, rawDelta);
    const alpha = 1 - Math.exp(-12 * dt);
    const cur = remote.current;
    const tgt = remote.target;

    cur.x += (tgt.x - cur.x) * alpha;
    cur.y += (tgt.y - cur.y) * alpha;
    cur.z += (tgt.z - cur.z) * alpha;
    cur.yaw += shortestAngleDiff(cur.yaw, tgt.yaw) * alpha;
    cur.pitch += (tgt.pitch - cur.pitch) * alpha;
    cur.roll += (tgt.roll - cur.roll) * alpha;
    cur.steer += (tgt.steer - cur.steer) * alpha;
    cur.speed += (tgt.speed - cur.speed) * alpha;
    cur.smoke = tgt.smoke;
    cur.bailed = tgt.bailed;
    cur.airborne = tgt.airborne;

    rootRef.current.position.set(cur.x, cur.y, cur.z);

    if (yawGroupRef.current) {
      yawGroupRef.current.rotation.y = cur.yaw;
    }
    const bikeStats = BIKE_MODELS[peer.bikeId];
    if (tiltGroupRef.current) {
      if (cur.bailed) {
        tiltGroupRef.current.rotation.set(0.22, 0, Math.PI * 0.44);
        tiltGroupRef.current.position.y = 0.18;
      } else {
        const peerLift =
          cur.pitch >= 0
            ? Math.sin(Math.min(cur.pitch, 0.85)) * (bikeStats.wheelbase * 0.52)
            : Math.sin(Math.min(-cur.pitch, 0.6)) * (bikeStats.wheelbase * 0.48);
        tiltGroupRef.current.rotation.set(-cur.pitch, 0, cur.roll);
        tiltGroupRef.current.position.y = peerLift;
      }
    }
    if (riderGroupRef.current) {
      if (cur.bailed) {
        riderGroupRef.current.position.set(
          0.75,
          0.25 + Math.abs(Math.sin(state.clock.elapsedTime * 9)) * 0.25,
          -0.35,
        );
        riderGroupRef.current.rotation.set(1.25, 0.4, 0.8);
      } else {
        const seatOff = CHARACTER_MODELS[peer.characterId].seatOffset;
        riderGroupRef.current.position.set(seatOff[0], seatOff[1], seatOff[2]);
        riderGroupRef.current.rotation.set(0, 0, 0);
      }
    }

    wheelSpinRef.current += (cur.speed / Math.max(0.2, bikeStats.wheelRadiusRear)) * dt;
    if (cur.smoke) {
      wheelSpinRef.current += 16 * dt;
    }
    steerAngleRef.current = cur.steer;

    rearTirePosRef.current.set(
      cur.x - Math.sin(cur.yaw) * 0.9,
      cur.y + 0.14,
      cur.z - Math.cos(cur.yaw) * 0.9,
    );
    smokeExitDirRef.current.set(-Math.sin(cur.yaw), 0.22, -Math.cos(cur.yaw)).normalize();
    smokeActiveRef.current = cur.smoke && !cur.bailed;

    const rd = riderDynamicsRef.current;
    rd.lean = THREE.MathUtils.clamp(-cur.roll * 2.2, -1, 1);
    rd.driftSlip = cur.smoke && !cur.airborne ? -cur.steer * 0.9 : 0;
    rd.isDrifting = Boolean(cur.smoke && !cur.airborne && !cur.bailed && Math.abs(cur.speed) > 4);
    rd.wheeliePitch = cur.pitch;
    rd.standingWheelie = cur.pitch > 0.56 && !cur.airborne && !cur.bailed;
    rd.steerAngle = cur.steer;
    rd.speedMps = cur.speed;

    let nextPose: CharacterPoseState = 'ride_idle';
    if (cur.bailed) {
      nextPose = 'bail_ragdoll';
    } else if (cur.airborne) {
      nextPose = 'ride_air_trick';
    } else if (cur.pitch > 0.24) {
      nextPose = 'ride_wheelie';
    } else if (cur.steer > 0.12) {
      nextPose = 'ride_lean_left';
    } else if (cur.steer < -0.12) {
      nextPose = 'ride_lean_right';
    }
    if (nextPose !== lastPoseRef.current) {
      lastPoseRef.current = nextPose;
      setRiderPose(nextPose);
    }
  });

  return (
    <>
      <group ref={rootRef}>
        <group ref={yawGroupRef}>
          {/* Ground contact shadow disc under remote bike */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} raycast={() => null}>
            <circleGeometry args={[0.92, 16]} />
            <meshBasicMaterial color="#09090b" transparent opacity={0.35} depthWrite={false} />
          </mesh>

          <group ref={tiltGroupRef}>
            <BikeNightLights wheelbase={BIKE_MODELS[peer.bikeId].wheelbase} hasLightPool={false} />
            <MotorcycleModel3D
              bikeId={peer.bikeId}
              wheelSpinRef={wheelSpinRef}
              steerAngleRef={steerAngleRef}
              addEdgeOutlines
              castShadow={false}
              riderNode={
                <group ref={riderGroupRef}>
                  <CharacterModel3D
                    characterId={peer.characterId}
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
        <RemoteRiderNameTag handle={peer.handle} />
      </group>

      {surfaceKind === 'dirt' ? (
        <DirtTrackRoost
          emitterPosRef={rearTirePosRef}
          exitDirRef={smokeExitDirRef}
          activeRef={smokeActiveRef}
          clearKey={clearKey}
          tier="remote"
        />
      ) : (
        <CartoonTireSmoke
          emitterPosRef={rearTirePosRef}
          exitDirRef={smokeExitDirRef}
          activeRef={smokeActiveRef}
          clearKey={clearKey}
          surfaceKind={surfaceKind}
          count={28}
          spawnInterval={0.04}
        />
      )}
    </>
  );
}

export function RemoteRidersLayer() {
  const remotePeers = useStuntStore((s) => s.remotePeers);
  const arenaId = useStuntStore((s) => s.arenaId);
  const surfaceKind = STUNT_ARENAS[arenaId].surfaceKind;

  if (remotePeers.length === 0) return null;

  return (
    <group name="remote_riders_layer">
      {remotePeers.map((peer) => (
        <RemoteRiderBike
          key={peer.id}
          peer={peer}
          surfaceKind={surfaceKind}
          clearKey={arenaId}
        />
      ))}
    </group>
  );
}
