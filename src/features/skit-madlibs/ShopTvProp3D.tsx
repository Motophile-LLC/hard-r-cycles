'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { SafeHtml as Html } from '@/components/canvas/SafeHtml';
import { TOON_GRADIENT_MAP } from '@/components/canvas/ToonMaterial';
import { trackShopEvent } from '@/lib/analytics';
import { useShopStore } from '@/store/useShopStore';
import type { ShopTvBoardSummary } from './types';

const TEX_W = 512;
const TEX_H = 384;

function buildTvScreenTexture(
  summary: ShopTvBoardSummary | null,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // CRT dark phosphor backdrop
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let y = 0; y < TEX_H; y += 6) {
    ctx.fillRect(0, y, TEX_W, 2);
  }

  // Outer comic screen bezel border
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, TEX_W - 10, TEX_H - 10);

  // Top Header Strip
  ctx.fillStyle = '#18181b';
  ctx.fillRect(10, 10, TEX_W - 20, 62);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(10, 70, TEX_W - 20, 5);

  ctx.fillStyle = '#fde047';
  ctx.font = '900 26px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHOP TV • CH 69', 24, 38);

  const badgeText =
    summary?.activeSkitStatus === 'voting'
      ? 'VOTE SKIT'
      : summary?.activeSkitStatus === 'submitting'
        ? 'WRITE SKIT'
        : 'ON AIR';
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.roundRect(TEX_W - 144, 18, 122, 38, 8);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 15px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, TEX_W - 83, 38);

  // Center Panel: Active Community Mad-Libs Skit
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.roundRect(22, 92, TEX_W - 44, 160, 14);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 14px Bahnschrift, Arial Black, sans-serif';
  ctx.fillText(
    `WEEKLY MAD-LIBS • ${summary?.episodeCode?.toUpperCase() || 'EP_2026_004'}`,
    38,
    120,
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Impact, Arial Black, sans-serif';
  ctx.fillText(
    (summary?.activeSkitTitle || 'SCOOTER BUYS BLINKER FLUID')
      .toUpperCase()
      .slice(0, 32),
    38,
    162,
  );

  ctx.fillStyle = '#fde047';
  ctx.font = '900 15px Bahnschrift, Arial Black, sans-serif';
  ctx.fillText('WRITE THE NEXT CARTOON EPISODE →', 38, 214);

  // Bottom Archive Strip
  ctx.fillStyle = '#064e3b';
  ctx.beginPath();
  ctx.roundRect(22, 268, TEX_W - 44, 70, 12);
  ctx.fill();
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '900 12px Bahnschrift, Arial Black, sans-serif';
  ctx.fillText(
    `NOW STREAMING ARCHIVE (${summary?.episodeCount ?? 1} EP)`,
    38,
    290,
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 18px Impact, Arial Black, sans-serif';
  ctx.fillText(
    (summary?.latestEpisodeTitle || 'DYNA-BRO ROCKING CHAIR LEAN')
      .toUpperCase()
      .slice(0, 36),
    38,
    318,
  );

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '900 11px Bahnschrift, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TAP TV CART TO WATCH & WRITE', TEX_W / 2, TEX_H - 18);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function ShopTvProp3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  const [hovered, setHovered] = useState(false);
  const summary = useShopStore((s) => s.shopTvSummary);
  const onAirLedRef = useRef<THREE.Mesh>(null);

  const screenTexture = useMemo(() => buildTvScreenTexture(summary), [summary]);

  useEffect(() => {
    return () => {
      screenTexture?.dispose();
    };
  }, [screenTexture]);

  useFrame((state) => {
    if (!onAirLedRef.current) return;
    const pulse = 0.8 + Math.sin(state.clock.elapsedTime * 5) * 0.25;
    onAirLedRef.current.scale.setScalar(pulse);
  });

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        const store = useShopStore.getState();
        trackShopEvent(
          'skit_tv_open',
          { source: '3d_shop_tv' },
          store.authAccessToken,
        );
        store.openSkitTv('skit');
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
      {/* 4 Rolling AV Cart Legs & Caster Wheels */}
      {(
        [
          [-0.46, -0.28],
          [0.46, -0.28],
          [-0.46, 0.28],
          [0.46, 0.28],
        ] as [number, number][]
      ).map(([lx, lz], i) => (
        <group key={`tv-leg-${i}`} position={[lx, 0, lz]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.055, 0.06, 8]} />
            <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
            <Edges color="#09090b" />
          </mesh>
          <mesh position={[0, 0.48, 0]} castShadow>
            <boxGeometry args={[0.07, 0.82, 0.07]} />
            <meshToonMaterial color="#334155" gradientMap={TOON_GRADIENT_MAP} />
            <Edges color="#111111" />
          </mesh>
        </group>
      ))}

      {/* Lower VCR / Tool Shelf */}
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.04, 0.06, 0.66]} />
        <meshToonMaterial color="#475569" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#111111" />
      </mesh>
      <mesh position={[0, 0.43, 0.04]} castShadow>
        <boxGeometry args={[0.74, 0.12, 0.44]} />
        <meshToonMaterial color="#18181b" gradientMap={TOON_GRADIENT_MAP} />
        <Edges color="#09090b" />
      </mesh>

      {/* Top Cart Deck */}
      <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.1, 0.08, 0.72]} />
        <meshToonMaterial
          color={hovered ? '#f59e0b' : '#475569'}
          gradientMap={TOON_GRADIENT_MAP}
        />
        <Edges color="#111111" />
      </mesh>

      {/* Retro Chunky CRT Shop Television Cabinet */}
      <mesh position={[0, 1.38, -0.02]} castShadow receiveShadow>
        <boxGeometry args={[1.04, 0.88, 0.62]} />
        <meshToonMaterial
          color={hovered ? '#fbbf24' : '#27272a'}
          gradientMap={TOON_GRADIENT_MAP}
        />
        <Edges color="#111111" />
      </mesh>

      {/* Rabbit-Ear V-Antennas */}
      <mesh position={[-0.14, 1.98, -0.08]} rotation={[0, 0, 0.42]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.44, 6]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>
      <mesh position={[0.14, 1.98, -0.08]} rotation={[0, 0, -0.42]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.44, 6]} />
        <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
      </mesh>

      {/* Red ON AIR LED */}
      <mesh ref={onAirLedRef} position={[0.4, 1.72, 0.3]}>
        <sphereGeometry args={[0.036, 8, 8]} />
        <meshBasicMaterial color="#ef4444" />
      </mesh>

      {/* Dynamic Shop TV Screen */}
      {screenTexture ? (
        <mesh position={[0, 1.38, 0.296]}>
          <planeGeometry args={[0.9, 0.72]} />
          <meshBasicMaterial
            key={screenTexture.uuid}
            map={screenTexture}
            color={hovered ? '#fef08a' : '#ffffff'}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      ) : null}

      {hovered ? (
        <Html center position={[0, 2.25, 0]} distanceFactor={12}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-red-600 px-2.5 py-0.5 text-[11px] font-black uppercase text-white shadow-[2px_2px_0px_#000]">
            Shop TV &amp; Mad-Libs Skit Board • Tap
          </span>
        </Html>
      ) : null}
    </group>
  );
}
