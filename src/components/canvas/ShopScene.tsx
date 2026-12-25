'use client';

import { useFrame } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { useEffect } from 'react';
import {
  preloadAllToolModels,
  preloadBikeModel,
  preloadCharacterModel,
} from '@/data/modelRegistry';
import { useGameStore } from '@/store/useGameStore';
import { useCoarsePointer } from '@/utils/useCoarsePointer';
import { ActiveToolRig3D } from './ActiveToolRig3D';
import { CameraRig } from './CameraRig';
import { MechanicBillboard } from './MechanicBillboard';
import { MotorcycleMesh } from './MotorcycleMesh';
import { ServiceWriterNPC } from './ServiceWriterNPC';
import { ShopBayEnvironment } from './ShopBayEnvironment';
import { ShopBuddyNPC } from './ShopBuddyNPC';
import { ShopParticles } from './ShopParticles';
import { SocketHunt3D } from './SocketHunt3D';
import { ToolChest } from './ToolChest';

function GameLoopTicker() {
  useFrame((_, delta) => {
    useGameStore.getState().tick(delta);
  });
  return null;
}

export function ShopScene() {
  const breakerBlown = useGameStore((s) => s.breakerBlown);
  const shiftJobs = useGameStore((s) => s.shiftJobs);
  const playerCharacterId = useGameStore((s) => s.playerCharacterId);
  const isTouch = useCoarsePointer();

  useEffect(() => {
    preloadCharacterModel(playerCharacterId);
    preloadCharacterModel('dick');
    preloadCharacterModel('scooter');
    preloadCharacterModel('v');
    preloadAllToolModels();
    for (const job of shiftJobs) {
      preloadBikeModel((job.bikeModelId ?? job.bikeSprite) as Parameters<typeof preloadBikeModel>[0]);
    }
  }, [playerCharacterId, shiftJobs]);

  return (
    <>
      <color attach="background" args={[breakerBlown ? '#0b1120' : '#1e242b']} />

      <GameLoopTicker />
      <CameraRig />

      {/* 3D Workshop Tungsten Lighting aligned to hardr_shop.glb service bays */}
      <ambientLight
        intensity={breakerBlown ? 0.24 : 0.72}
        color={breakerBlown ? '#93c5fd' : '#fff7ed'}
      />
      <directionalLight
        position={[4.5, 10.5, 7.2]}
        intensity={breakerBlown ? 0.36 : 2.15}
        color={breakerBlown ? '#fca5a5' : '#fff5e4'}
        castShadow
        shadow-mapSize={isTouch ? [1024, 1024] : [2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0005}
      />

      {/* Overhead bay pendant, tool chest task light & showroom background glow */}
      <pointLight
        position={[0.3, 3.6, 0.2]}
        intensity={breakerBlown ? 0.25 : 2.1}
        distance={11}
        color={breakerBlown ? '#93c5fd' : '#ffe4b5'}
      />
      <pointLight
        position={[-2.2, 3.4, -0.4]}
        intensity={breakerBlown ? 0.12 : 1.35}
        distance={8.5}
        color={breakerBlown ? '#93c5fd' : '#fff1d6'}
      />
      <pointLight
        position={[-4.8, 3.5, 0.4]}
        intensity={breakerBlown ? 0.1 : 1.15}
        distance={11}
        color={breakerBlown ? '#60a5fa' : '#ffe4b5'}
      />

      <ShopBayEnvironment />
      <MotorcycleMesh />
      <ToolChest />
      <ActiveToolRig3D />
      <MechanicBillboard />
      <ShopBuddyNPC />
      <ServiceWriterNPC />
      <ShopParticles />

      <Physics gravity={[0, -14, 0]}>
        <SocketHunt3D />
      </Physics>
    </>
  );
}
