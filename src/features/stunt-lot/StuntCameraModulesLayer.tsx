'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { BIKE_MODELS } from '@/data/modelRegistry';
import {
  computeRiderSeatFocus,
  computeWheelieDollyZ,
  STUNT_CAMERA_MODULES,
  type StuntCameraModuleId,
} from './stuntCameraModules';
import { localRiderPose } from './stuntMultiplayer';
import { registerTripodMesh } from './stuntVirtualCamera';
import { resolveDirectorTarget } from './TyPaceSetterAI';
import { useStuntStore } from './useStuntStore';

function CartoonTripodRig({
  id,
  position,
  camHeight,
  dollyZRange,
  accentColor,
}: {
  id: StuntCameraModuleId;
  position: [number, number, number];
  camHeight: number;
  dollyZRange?: [number, number];
  accentColor: string;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const ledMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const focusRef = useRef(new THREE.Vector3());

  useEffect(() => {
    registerTripodMesh(id, rootRef.current);
    return () => registerTripodMesh(id, null);
  }, [id]);

  useFrame((state) => {
    const store = useStuntStore.getState();
    const isActive = store.cameraMode === 'module' && store.activeCamModuleId === id;
    const isRecordingThis = store.isRecordingClip && store.recordingCamModuleId === id;
    const isNearby = store.nearbyCamModuleId === id;
    const directorTarget = resolveDirectorTarget(store.directorTargetPeerId);
    const targetPose = directorTarget ? directorTarget.pose : localRiderPose;
    const targetBikeId = directorTarget ? directorTarget.bikeId : store.bikeId;
    const focus = computeRiderSeatFocus(
      targetPose.x,
      targetPose.y,
      targetPose.z,
      targetPose.yaw,
      targetPose.pitch,
      targetPose.airborne,
      targetPose.bailed,
      BIKE_MODELS[targetBikeId].wheelbase,
      focusRef.current,
    );

    if (rootRef.current) {
      // Hide tripod mesh while viewing through its own lens so body never blocks frame
      // (stays visible in player's Chase view during background recording!)
      rootRef.current.visible = !isActive;

      if (dollyZRange) {
        const targetZ = computeWheelieDollyZ(focus.z, targetPose.yaw, dollyZRange);
        rootRef.current.position.z = THREE.MathUtils.lerp(
          rootRef.current.position.z,
          targetZ,
          isRecordingThis || isActive || isNearby ? 0.16 : 0.12,
        );
      }
    }

    if (headRef.current && rootRef.current) {
      const dx = focus.x - rootRef.current.position.x;
      const dy = focus.y - (rootRef.current.position.y + camHeight);
      const dz = focus.z - rootRef.current.position.z;
      const horizDist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      headRef.current.rotation.order = 'YXZ';
      headRef.current.rotation.y = targetYaw;
      headRef.current.rotation.x = THREE.MathUtils.clamp(
        -Math.atan2(dy, Math.max(0.001, horizDist)),
        -0.65,
        0.45,
      );
    }

    if (ledMatRef.current) {
      const t = state.clock.elapsedTime;
      if (isRecordingThis || (isActive && store.isRecordingClip)) {
        ledMatRef.current.color.set(Math.sin(t * 14) > 0 ? '#ef4444' : '#7f1d1d');
      } else if (isActive) {
        ledMatRef.current.color.set('#ef4444');
      } else if (isNearby) {
        ledMatRef.current.color.set(Math.sin(t * 5) > 0 ? '#4ade80' : '#22c55e');
      } else {
        ledMatRef.current.color.set('#facc15');
      }
    }

    if (ringMatRef.current) {
      ringMatRef.current.color.set(
        isRecordingThis || isActive ? '#ef4444' : isNearby ? '#4ade80' : accentColor,
      );
      ringMatRef.current.opacity = isRecordingThis || isNearby || isActive ? 0.92 : 0.45;
    }
  });

  return (
    <group ref={rootRef} position={position} raycast={() => null}>
      {/* Subtle ground ring marker */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.42, 0.54, 24]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={accentColor}
          transparent
          opacity={0.45}
          depthWrite={false}
        />
      </mesh>

      {/* Three splayed tripod legs */}
      {[0, 1, 2].map((idx) => {
        const ang = (idx / 3) * Math.PI * 2;
        const footX = Math.sin(ang) * 0.36;
        const footZ = Math.cos(ang) * 0.36;
        const legLen = Math.hypot(0.36, camHeight * 0.72);
        return (
          <mesh
            key={`leg-${idx}`}
            position={[footX * 0.5, camHeight * 0.36, footZ * 0.5]}
            rotation={[Math.cos(ang) * 0.42, 0, -Math.sin(ang) * 0.42]}
          >
            <cylinderGeometry args={[0.022, 0.018, legLen, 6]} />
            <meshBasicMaterial color="#18181b" />
          </mesh>
        );
      })}

      {/* Center telescoping column */}
      <mesh position={[0, camHeight * 0.62, 0]}>
        <cylinderGeometry args={[0.032, 0.038, camHeight * 0.74, 8]} />
        <meshBasicMaterial color="#52525b" />
      </mesh>

      {/* Dolly rail base bar when mobile */}
      {dollyZRange ? (
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.44, 0.08, 0.92]} />
          <meshBasicMaterial color="#27272a" />
        </mesh>
      ) : null}

      {/* Panning Cinema Camera Head */}
      <group ref={headRef} position={[0, camHeight, 0]}>
        {/* Camera body */}
        <mesh>
          <boxGeometry args={[0.24, 0.19, 0.34]} />
          <meshBasicMaterial color="#27272a" />
        </mesh>
        {/* Accent stripe band */}
        <mesh position={[0, 0.02, -0.02]}>
          <boxGeometry args={[0.255, 0.055, 0.22]} />
          <meshBasicMaterial color={accentColor} />
        </mesh>
        {/* Top handle */}
        <mesh position={[0, 0.145, 0]}>
          <boxGeometry args={[0.06, 0.05, 0.22]} />
          <meshBasicMaterial color="#18181b" />
        </mesh>
        {/* Lens barrel + matte hood facing +Z */}
        <mesh position={[0, 0, 0.21]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.075, 0.062, 0.14, 10]} />
          <meshBasicMaterial color="#09090b" />
        </mesh>
        <mesh position={[0, 0, 0.275]}>
          <boxGeometry args={[0.22, 0.16, 0.05]} />
          <meshBasicMaterial color="#111827" />
        </mesh>
        {/* Live Tally LED beacon */}
        <mesh position={[0, 0.195, 0.08]}>
          <sphereGeometry args={[0.048, 8, 8]} />
          <meshBasicMaterial ref={ledMatRef} color="#facc15" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export function StuntCameraModulesLayer() {
  const arenaId = useStuntStore((s) => s.arenaId);
  const customTripodPos = useStuntStore((s) => s.customTripodPos);

  return (
    <group name="stunt_camera_modules_layer" raycast={() => null}>
      {arenaId === 'stunt_lot'
        ? STUNT_CAMERA_MODULES.map((mod) => (
            <CartoonTripodRig
              key={mod.id}
              id={mod.id}
              position={mod.tripodPos}
              camHeight={mod.camHeight}
              dollyZRange={mod.dollyZRange}
              accentColor="#ea580c"
            />
          ))
        : null}

      {customTripodPos ? (
        <CartoonTripodRig
          id="custom_tripod"
          position={customTripodPos}
          camHeight={1.25}
          accentColor="#38bdf8"
        />
      ) : null}
    </group>
  );
}
