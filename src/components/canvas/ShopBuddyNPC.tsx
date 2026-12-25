'use client';

import { Billboard } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import {
  getShopBuddyMeta,
  type CharacterPoseState,
} from '@/data/modelRegistry';
import { getJobPacing } from '@/data/shiftJobs';
import { useGameStore } from '@/store/useGameStore';
import type { BuddyPose } from '@/types/game';
import { CharacterModel3D } from './CharacterModel3D';
import { SafeHtml as Html } from './SafeHtml';
import { useCharacterSpriteTexture } from './ToonMaterial';

const BUDDY_POSE_MAP: Record<BuddyPose, CharacterPoseState> = {
  idle: 'idle',
  talking: 'celebrate',
  borrowing: 'wrenching',
  dismissed: 'panicked',
};

function DynaBroSpriteBuddy({ pose }: { pose: BuddyPose }) {
  const { texture, aspect } = useCharacterSpriteTexture('shop-buddy', pose);
  const height = 1.88;
  const width = height * aspect;

  return (
    <Billboard lockX lockZ>
      <mesh position={[0, height / 2, 0]} raycast={() => null}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial
          map={texture}
          color="#ffffff"
          alphaTest={0.5}
          depthWrite={true}
          side={THREE.DoubleSide}
        />
      </mesh>
    </Billboard>
  );
}

export function ShopBuddyNPC() {
  const active = useGameStore((s) => s.buddy.active);
  const buddyCharacterId = useGameStore((s) => s.buddy.characterId);
  const pose = useGameStore((s) => s.buddy.pose);
  const line = useGameStore((s) => s.buddy.line);
  const patience = useGameStore((s) => Math.ceil(s.buddy.patience * 2) / 2);
  const currentJobIndex = useGameStore((s) => s.currentJobIndex);

  const buddyMeta = getShopBuddyMeta(buddyCharacterId);
  const mappedPose = BUDDY_POSE_MAP[pose] ?? 'idle';

  const groupRef = useRef<THREE.Group>(null);
  const posX = useRef(2.55);
  const posZ = useRef(4.6);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const isBuddyActive = useGameStore.getState().buddy.active;
    const isPortrait = state.size.width / Math.max(1, state.size.height) < 0.9;
    const targetX = isBuddyActive ? (isPortrait ? 1.45 : 2.45) : 2.55;
    const targetZ = isBuddyActive ? (isPortrait ? 1.18 : 1.08) : 4.6;
    posX.current = THREE.MathUtils.lerp(posX.current, targetX, Math.min(1, delta * 3.8));
    posZ.current = THREE.MathUtils.lerp(posZ.current, targetZ, Math.min(1, delta * 3.8));

    const walkHop = isBuddyActive ? Math.abs(Math.sin(state.clock.elapsedTime * 8)) * 0.08 : 0;
    groupRef.current.position.set(posX.current, walkHop, posZ.current);
    groupRef.current.visible = isBuddyActive || posZ.current < 4.2;
  });

  const maxPatience = getJobPacing(currentJobIndex).buddyPatience;
  const patiencePct = Math.max(0, Math.min(100, (patience / maxPatience) * 100));

  return (
    <group ref={groupRef} position={[2.55, 0, 4.6]} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} raycast={() => null}>
        <circleGeometry args={[0.52, 18]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.32} depthWrite={false} />
      </mesh>

      {/* Shared Shop Buddy Character (Dyna Bro sprite or 3D crew model) */}
      {buddyCharacterId === 'dynabro' ? (
        <DynaBroSpriteBuddy pose={pose} />
      ) : (
        <CharacterModel3D
          characterId={buddyCharacterId}
          pose={mappedPose}
          rotation={[0, -0.55, 0]}
          showGroundShadow={false}
          fallbackHeight={1.88}
        />
      )}

      {/* Unified clickable hit volume for click-to-shoo */}
      <mesh
        position={[0, 0.96, 0]}
        onClick={(e) => {
          e.stopPropagation();
          useGameStore.getState().dismissBuddy();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[1.05, 1.95, 0.85]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {active ? (
        <Html center position={[0, 2.22, 0]}>
          <button
            type="button"
            onClick={() => useGameStore.getState().dismissBuddy()}
            className="group hidden w-56 cursor-pointer rounded-xl border-3 border-black bg-amber-50 p-2.5 text-left text-black shadow-[4px_4px_0px_#111] transition-transform hover:-translate-y-0.5 active:translate-y-0 md:block [@media(orientation:portrait)]:hidden"
          >
            <div className="mb-1 flex items-center justify-between text-[11px] font-black uppercase tracking-wide text-orange-700">
              <span>{buddyMeta.displayName.toUpperCase()} • BUDDY</span>
              <span className="rounded bg-black px-1.5 py-0.5 text-[10px] text-amber-300">
                CLICK / [E] SHOO
              </span>
            </div>
            <p className="text-xs font-bold leading-snug text-zinc-900">
              &ldquo;{line}&rdquo;
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full border border-black bg-zinc-200">
              <div
                className="h-full bg-red-500 transition-all"
                style={{ width: `${patiencePct}%` }}
              />
            </div>
          </button>
        </Html>
      ) : null}
    </group>
  );
}
