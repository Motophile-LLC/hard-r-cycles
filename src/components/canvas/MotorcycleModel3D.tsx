'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { createContext, Suspense, useContext, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  BIKE_MODELS,
  type BikeModelConfig,
  type BikeModelId,
} from '@/data/modelRegistry';
import { applyHardRCelMaterial, TOON_GRADIENT_MAP } from '@/utils/celShader';
import { ModelErrorBoundary } from './ModelErrorBoundary';

export interface BikeRiderAnchors {
  barL: THREE.Vector3;
  barR: THREE.Vector3;
  pegL: THREE.Vector3;
  pegR: THREE.Vector3;
  seatFront: THREE.Vector3;
  seatBack: THREE.Vector3;
  tank: THREE.Vector3;
}

export interface BikeAnchorsContextValue {
  anchors: BikeRiderAnchors;
  steerAngleRef?: MutableRefObject<number>;
  bikeScale: number;
  bikeRootRef: MutableRefObject<THREE.Group | null>;
}

const DEFAULT_BIKE_ANCHORS: BikeRiderAnchors = {
  barL: new THREE.Vector3(0.35, 1.08, 0.34),
  barR: new THREE.Vector3(-0.35, 1.08, 0.34),
  pegL: new THREE.Vector3(0.26, 0.30, 0.04),
  pegR: new THREE.Vector3(-0.26, 0.30, 0.04),
  seatFront: new THREE.Vector3(0, 0.74, -0.24),
  seatBack: new THREE.Vector3(0, 0.84, -0.58),
  tank: new THREE.Vector3(0, 0.98, 0.22),
};

export const BikeAnchorsContext = createContext<BikeAnchorsContextValue | null>(null);

export function useBikeAnchors(): BikeAnchorsContextValue | null {
  return useContext(BikeAnchorsContext);
}

export interface MotorcycleHardpoints {
  root: THREE.Group;
  wheelFront: THREE.Object3D | null;
  wheelRear: THREE.Object3D | null;
  forkSteer: THREE.Object3D | null;
  seatAnchor: THREE.Object3D | null;
  exhaustTip: THREE.Object3D | null;
}

export interface MotorcycleModel3DProps {
  bikeId: BikeModelId;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  wheelSpinRef?: MutableRefObject<number>;
  steerAngleRef?: MutableRefObject<number>;
  onHardpointsReady?: (hardpoints: MotorcycleHardpoints) => void;
  riderNode?: ReactNode;
  addEdgeOutlines?: boolean;
  castShadow?: boolean;
}

const SKIP_BIKE_EDGE_SUBSTRINGS = [
  'tire',
  'rim_lip',
  'tank',
  'fairing',
  'fender',
  'saddlebag',
  'windscreen',
  'exhaust',
  'seat',
  'chin_spoiler',
  'shock',
  'frame_cradle',
  'fork_',
  'swingarm',
  'bars',
  'tbar_',
];

function MotorcycleFallbackMesh({ config }: { config: BikeModelConfig }) {
  return (
    <group>
      <mesh position={[0, 0.56, 0]} castShadow>
        <boxGeometry args={[0.42, 0.44, 1.55]} />
        <meshToonMaterial color={config.accentColor} gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      <mesh
        position={[0, config.wheelRadiusFront, config.wheelbase * 0.5]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
      >
        <cylinderGeometry args={[config.wheelRadiusFront, config.wheelRadiusFront, 0.14, 14]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      <mesh
        position={[0, config.wheelRadiusRear, -config.wheelbase * 0.5]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
      >
        <cylinderGeometry args={[config.wheelRadiusRear, config.wheelRadiusRear, 0.18, 14]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
    </group>
  );
}

function MotorcycleGlbInner({
  config,
  wheelSpinRef,
  steerAngleRef,
  onHardpointsReady,
  riderNode,
  addEdgeOutlines = false,
  castShadow = true,
}: {
  config: BikeModelConfig;
  wheelSpinRef?: MutableRefObject<number>;
  steerAngleRef?: MutableRefObject<number>;
  onHardpointsReady?: (hardpoints: MotorcycleHardpoints) => void;
  riderNode?: ReactNode;
  addEdgeOutlines?: boolean;
  castShadow?: boolean;
}) {
  const gltf = useGLTF(config.glbPath);
  const rootRef = useRef<THREE.Group>(null);
  const hardpointsRef = useRef<MotorcycleHardpoints | null>(null);

  const { clonedScene, seatPosition, bikeAnchors } = useMemo(() => {
    const cloned = cloneSkinned(gltf.scene);
    cloned.updateMatrixWorld(true);

    const readAnchor = (name: string, fallback: THREE.Vector3): THREE.Vector3 => {
      const obj = cloned.getObjectByName(name);
      if (!obj) return fallback.clone();
      const v = new THREE.Vector3();
      obj.getWorldPosition(v);
      return v;
    };

    const seatFront = cloned.getObjectByName('ANCHOR_SEAT_FRONT')
      ? readAnchor('ANCHOR_SEAT_FRONT', DEFAULT_BIKE_ANCHORS.seatFront)
      : readAnchor('seat_anchor', DEFAULT_BIKE_ANCHORS.seatFront);

    const anchors: BikeRiderAnchors = {
      barL: readAnchor('ANCHOR_BAR_L', DEFAULT_BIKE_ANCHORS.barL),
      barR: readAnchor('ANCHOR_BAR_R', DEFAULT_BIKE_ANCHORS.barR),
      pegL: readAnchor('ANCHOR_PEG_L', DEFAULT_BIKE_ANCHORS.pegL),
      pegR: readAnchor('ANCHOR_PEG_R', DEFAULT_BIKE_ANCHORS.pegR),
      seatFront,
      seatBack: readAnchor('ANCHOR_SEAT_BACK', DEFAULT_BIKE_ANCHORS.seatBack),
      tank: readAnchor('ANCHOR_TANK', DEFAULT_BIKE_ANCHORS.tank),
    };

    const seatPos: [number, number, number] = [seatFront.x, seatFront.y, seatFront.z];

    return {
      clonedScene: cloned,
      seatPosition: seatPos,
      bikeAnchors: anchors,
    };
  }, [gltf.scene]);

  const contextValue = useMemo<BikeAnchorsContextValue>(
    () => ({ anchors: bikeAnchors, steerAngleRef, bikeScale: config.scale, bikeRootRef: rootRef }),
    [bikeAnchors, steerAngleRef, config.scale],
  );

  useEffect(() => {
    const dispose = applyHardRCelMaterial(clonedScene, {
      preserveTransparent: true,
      addEdgeOutlines,
      skipEdgeSubstrings: SKIP_BIKE_EDGE_SUBSTRINGS,
      castShadow,
      receiveShadow: true,
    });
    return dispose;
  }, [clonedScene, addEdgeOutlines, castShadow]);

  useEffect(() => {
    if (!rootRef.current) return;
    const hp: MotorcycleHardpoints = {
      root: rootRef.current,
      wheelFront: clonedScene.getObjectByName('wheel_front') ?? null,
      wheelRear: clonedScene.getObjectByName('wheel_rear') ?? null,
      forkSteer: clonedScene.getObjectByName('fork_steer') ?? null,
      seatAnchor: clonedScene.getObjectByName('seat_anchor') ?? null,
      exhaustTip: clonedScene.getObjectByName('exhaust_tip') ?? null,
    };
    hardpointsRef.current = hp;
    onHardpointsReady?.(hp);
    return () => {
      hardpointsRef.current = null;
    };
  }, [clonedScene, onHardpointsReady]);

  useFrame(() => {
    const hp = hardpointsRef.current;
    if (!hp) return;
    const spin = wheelSpinRef?.current;
    if (spin !== undefined) {
      if (hp.wheelFront) hp.wheelFront.rotation.x = spin;
      if (hp.wheelRear) hp.wheelRear.rotation.x = spin;
    }
    const steer = steerAngleRef?.current;
    if (steer !== undefined && hp.forkSteer) {
      hp.forkSteer.rotation.y = steer;
    }
  });

  return (
    <group ref={rootRef} scale={config.scale}>
      <primitive object={clonedScene} />
      {riderNode ? (
        <BikeAnchorsContext.Provider value={contextValue}>
          <group position={seatPosition}>{riderNode}</group>
        </BikeAnchorsContext.Provider>
      ) : null}
    </group>
  );
}

export function MotorcycleModel3D({
  bikeId,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  wheelSpinRef,
  steerAngleRef,
  onHardpointsReady,
  riderNode,
  addEdgeOutlines = false,
  castShadow = true,
}: MotorcycleModel3DProps) {
  const config = BIKE_MODELS[bikeId];
  const fallbackNode = <MotorcycleFallbackMesh config={config} />;

  return (
    <group position={position} rotation={rotation} scale={scale} name={`motorcycle_${bikeId}`}>
      {config.glbReady ? (
        <ModelErrorBoundary modelId={bikeId} modelKind="bike" fallback={fallbackNode}>
          <Suspense fallback={fallbackNode}>
            <MotorcycleGlbInner
              config={config}
              wheelSpinRef={wheelSpinRef}
              steerAngleRef={steerAngleRef}
              onHardpointsReady={onHardpointsReady}
              riderNode={riderNode}
              addEdgeOutlines={addEdgeOutlines}
              castShadow={castShadow}
            />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        fallbackNode
      )}
    </group>
  );
}
