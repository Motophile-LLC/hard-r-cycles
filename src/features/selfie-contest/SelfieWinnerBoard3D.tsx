'use client';

import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { SafeHtml as Html } from '@/components/canvas/SafeHtml';
import { TOON_GRADIENT_MAP } from '@/components/canvas/ToonMaterial';
import { trackShopEvent } from '@/lib/analytics';
import { useShopStore } from '@/store/useShopStore';
import { SELFIE_CHARACTER_META } from './gates';
import type { SelfieBoardSummary } from './types';

const TEX_W = 512;
const TEX_H = 384;
const BOARD_W = 2.16;
const BOARD_H = 1.62;

function paintBoardCanvas(
  ctx: CanvasRenderingContext2D,
  summary: SelfieBoardSummary | null,
  featuredImg: HTMLImageElement | null,
): void {
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, TEX_W - 10, TEX_H - 10);

  // Header strip
  ctx.fillStyle = '#09090b';
  ctx.fillRect(10, 10, TEX_W - 20, 62);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(10, 70, TEX_W - 20, 4);

  ctx.fillStyle = '#fde047';
  ctx.font = '900 22px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SELFIE WINNER BOARD', 22, 34);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '900 11px Bahnschrift, Arial Black, sans-serif';
  const subLabel = summary?.contestTitle
    ? summary.contestTitle.slice(0, 34).toUpperCase()
    : 'SCOOTER • V • DICK PHOTO BOOTH';
  ctx.fillText(subLabel, 22, 56);

  // Status badge on right of header
  const badgeText = summary?.featuredSelfie?.isCrownedWinner
    ? 'CROWNED #1'
    : summary?.contestStatus === 'voting'
      ? 'VOTE NOW'
      : 'OPEN CONTEST';
  ctx.fillStyle = summary?.featuredSelfie?.isCrownedWinner
    ? '#b45309'
    : '#065f46';
  ctx.beginPath();
  ctx.roundRect(TEX_W - 140, 20, 118, 34, 8);
  ctx.fill();
  ctx.strokeStyle = summary?.featuredSelfie?.isCrownedWinner
    ? '#fde047'
    : '#34d399';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 14px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, TEX_W - 81, 38);

  const featured = summary?.featuredSelfie ?? null;

  if (featured) {
    // Spotlight Photo Frame on Left
    const imgBoxX = 24;
    const imgBoxY = 92;
    const imgBoxW = 224;
    const imgBoxH = 224;

    ctx.fillStyle = '#27272a';
    ctx.beginPath();
    ctx.roundRect(imgBoxX, imgBoxY, imgBoxW, imgBoxH, 12);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.stroke();

    if (featuredImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(imgBoxX + 4, imgBoxY + 4, imgBoxW - 8, imgBoxH - 8, 10);
      ctx.clip();
      const scale = Math.max(
        (imgBoxW - 8) / featuredImg.width,
        (imgBoxH - 8) / featuredImg.height,
      );
      const dw = featuredImg.width * scale;
      const dh = featuredImg.height * scale;
      ctx.drawImage(
        featuredImg,
        imgBoxX + 4 + (imgBoxW - 8 - dw) / 2,
        imgBoxY + 4 + (imgBoxH - 8 - dh) / 2,
        dw,
        dh,
      );
      ctx.restore();
    } else {
      ctx.fillStyle = '#fbbf24';
      ctx.font = '900 18px Impact, Arial Black, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LOADING WINNER...', imgBoxX + imgBoxW / 2, imgBoxY + imgBoxH / 2);
    }

    // Winner Metadata Panel on Right
    const metaX = 268;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 15px Bahnschrift, Arial Black, sans-serif';
    ctx.fillText(
      featured.isCrownedWinner ? 'REIGNING CHAMPION' : 'CURRENT #1 LEADER',
      metaX,
      114,
    );

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 26px Impact, Arial Black, sans-serif';
    ctx.fillText(
      (featured.socialHandle || featured.riderDisplayName).slice(0, 18),
      metaX,
      152,
    );

    const charLabel = SELFIE_CHARACTER_META[featured.characterName].displayName;
    ctx.fillStyle = '#34d399';
    ctx.font = '900 16px Bahnschrift, Arial Black, sans-serif';
    ctx.fillText(`BOOTH: ${charLabel.toUpperCase()}`, metaX, 188);

    // Vote Pill
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.roundRect(metaX, 214, 196, 48, 10);
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '900 22px Impact, Arial Black, sans-serif';
    ctx.fillText(`▲ ${featured.voteCount} VOTES`, metaX + 18, 239);

    ctx.fillStyle = '#e4e4e7';
    ctx.font = '900 13px Bahnschrift, Arial Black, sans-serif';
    ctx.fillText(
      `${summary?.approvedCount ?? 1} APPROVED ENTRIES`,
      metaX,
      292,
    );
  } else {
    // Empty Contest Call-to-Action Poster
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(24, 92, TEX_W - 48, 224, 14);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.font = '900 28px Impact, Arial Black, sans-serif';
    ctx.fillText('CLAIM THE #1 WALL SPOT', TEX_W / 2, 144);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 16px Bahnschrift, Arial Black, sans-serif';
    ctx.fillText(
      'SNAP WITH SCOOTER, V OR DICK • SUBMIT TO GALLERY',
      TEX_W / 2,
      192,
    );

    ctx.fillStyle = '#34d399';
    ctx.font = '900 15px Bahnschrift, Arial Black, sans-serif';
    ctx.fillText(
      'TOP VOTED ENTRY WINS OFFICIAL CHANNEL SHOUTOUT',
      TEX_W / 2,
      232,
    );

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.roundRect(TEX_W / 2 - 115, 256, 230, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.font = '900 16px Impact, Arial Black, sans-serif';
    ctx.fillText('TAP TO ENTER BOOTH', TEX_W / 2, 277);
  }

  // Footer strip
  ctx.fillStyle = '#09090b';
  ctx.fillRect(10, TEX_H - 46, TEX_W - 20, 36);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '900 12px Bahnschrift, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'TAP BOARD TO OPEN PHOTO BOOTH & VOTE',
    TEX_W / 2,
    TEX_H - 27,
  );
}

const MARQUEE_BULB_COORDS: Array<[number, number]> = [
  [-0.86, 0.74],
  [0, 0.74],
  [0.86, 0.74],
  [-0.86, -0.74],
  [0, -0.74],
  [0.86, -0.74],
];

export function SelfieWinnerBoard3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  const [hovered, setHovered] = useState(false);
  const summary = useShopStore((s) => s.selfieWinnerSummary);
  const bulbsRef = useRef<THREE.Group>(null);

  const canvasResource = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    paintBoardCanvas(ctx, summary, null);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return { canvas, ctx, texture };
  }, [summary]);

  useEffect(() => {
    return () => {
      canvasResource?.texture.dispose();
    };
  }, [canvasResource]);

  // Async hydrate featured winner thumbnail into CanvasTexture when available
  const featuredImageUrl = summary?.featuredSelfie?.imageUrl ?? null;
  useEffect(() => {
    if (!canvasResource || !featuredImageUrl) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      paintBoardCanvas(canvasResource.ctx, summary, img);
      canvasResource.texture.needsUpdate = true;
    };
    img.src = featuredImageUrl;
    return () => {
      cancelled = true;
    };
  }, [canvasResource, featuredImageUrl, summary]);

  useFrame((state) => {
    if (!bulbsRef.current) return;
    const t = state.clock.elapsedTime;
    bulbsRef.current.children.forEach((child, idx) => {
      const pulse = 0.85 + Math.sin(t * 4.2 + idx * 1.1) * 0.25;
      child.scale.setScalar(pulse);
    });
  });

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        const store = useShopStore.getState();
        trackShopEvent(
          'selfie_station_open',
          { source: '3d_winner_board' },
          store.authAccessToken,
        );
        store.openSelfieStation();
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
      {/* Heavy industrial metal comic frame */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[BOARD_W, BOARD_H, 0.08]} />
        <meshToonMaterial
          color={hovered ? '#fbbf24' : '#27272a'}
          gradientMap={TOON_GRADIENT_MAP}
        />
        <Edges color="#111111" />
      </mesh>

      {/* Marquee LED bulbs */}
      <group ref={bulbsRef} position={[0, 0, 0.05]}>
        {MARQUEE_BULB_COORDS.map(([bx, by], idx) => (
          <mesh key={`selfie-led-${idx}`} position={[bx, by, 0]}>
            <sphereGeometry args={[0.032, 8, 8]} />
            <meshBasicMaterial color={idx % 2 === 0 ? '#fbbf24' : '#34d399'} />
          </mesh>
        ))}
      </group>

      {/* Dynamic Winner Spotlight Screen */}
      {canvasResource ? (
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[1.98, 1.48]} />
          <meshBasicMaterial
            key={canvasResource.texture.uuid}
            map={canvasResource.texture}
            color={hovered ? '#fef08a' : '#ffffff'}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      ) : null}

      {hovered ? (
        <Html center position={[0, 0.98, 0.08]} distanceFactor={12}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-amber-300 px-2.5 py-0.5 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000]">
            Selfie Winner Board • Tap to Enter
          </span>
        </Html>
      ) : null}
    </group>
  );
}
