'use client';

import { useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ModelErrorBoundary } from '@/components/canvas/ModelErrorBoundary';
import { SafeHtml as Html } from '@/components/canvas/SafeHtml';
import { trackShopEvent } from '@/lib/analytics';
import { useShopStore } from '@/store/useShopStore';
import { applyHardRCelMaterial, TOON_GRADIENT_MAP } from '@/utils/celShader';
import { projectLatLngToMapXY } from './geo';
import type { AtlasPinDot } from './types';

const WALL_ATLAS_GLB = '/models/props/wall_atlas.glb';

const FALLBACK_IDLE_DOTS: AtlasPinDot[] = [
  { lat: 36.16, lng: -86.78, city: 'Nashville' },
  { lat: 30.3, lng: -97.7, city: 'Austin' },
  { lat: 41.9, lng: -87.6, city: 'Chicago' },
  { lat: 34.1, lng: -118.2, city: 'Los Angeles' },
  { lat: 51.5, lng: -0.1, city: 'London' },
  { lat: 35.7, lng: 139.7, city: 'Tokyo' },
];

function WallAtlasModelMesh() {
  const gltf = useGLTF(WALL_ATLAS_GLB);
  const cloned = useMemo(() => {
    const copy = gltf.scene.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.scale.set(1, 1, 1);
    return copy;
  }, [gltf.scene]);

  useEffect(() => {
    return applyHardRCelMaterial(cloned, {
      addEdgeOutlines: false,
      castShadow: true,
      receiveShadow: true,
    });
  }, [cloned]);

  return <primitive object={cloned} />;
}

export function ShopWallAtlas3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  const [hovered, setHovered] = useState(false);
  const atlasDots = useShopStore((s) => s.atlasDots);
  const atlasTotalPins = useShopStore((s) => s.atlasTotalPins);

  const dotsToRender = useMemo(() => {
    const src = atlasDots.length > 0 ? atlasDots : FALLBACK_IDLE_DOTS;
    // Aligned to the normalized Tripo wall_atlas.glb map surface (Z = 0.27)
    const mapLeft = -1.04;
    const mapRight = 1.04;
    const mapTop = 0.34;
    const mapBottom = -0.68;
    const localW = mapRight - mapLeft;
    const localH = mapTop - mapBottom;

    return src.slice(0, 32).map((dot, idx) => {
      const pt = projectLatLngToMapXY(dot.lat, dot.lng, localW, localH);
      return {
        key: `atlas-pin-${idx}-${dot.city}`,
        x: mapLeft + pt.x,
        y: mapTop - pt.y,
        isLive: atlasDots.length > 0,
      };
    });
  }, [atlasDots]);

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        const store = useShopStore.getState();
        trackShopEvent(
          'atlas_open',
          { source: '3d_wall_board' },
          store.authAccessToken,
        );
        store.setOpenDrawer('ATLAS');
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
      <ModelErrorBoundary modelId="wall_atlas" modelKind="prop" fallback={null}>
        <Suspense fallback={null}>
          <WallAtlasModelMesh />
        </Suspense>
      </ModelErrorBoundary>

      {/* Live 3D Push-Pins anchored just in front of the Tripo Atlas map face */}
      <group position={[0, 0, 0.27]} raycast={() => null}>
        {dotsToRender.map((dot) => (
          <group key={dot.key} position={[dot.x, dot.y, 0]}>
            <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.004, 0.004, 0.024, 6]} />
              <meshToonMaterial color="#cbd5e1" gradientMap={TOON_GRADIENT_MAP} />
            </mesh>
            <mesh position={[0, 0, 0.028]}>
              <sphereGeometry args={[dot.isLive ? 0.032 : 0.022, 10, 10]} />
              <meshBasicMaterial color={dot.isLive ? '#34d399' : '#fbbf24'} />
            </mesh>
          </group>
        ))}
      </group>

      {hovered ? (
        <Html center position={[0, 1.15, 0.2]} distanceFactor={12}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-emerald-300 px-2.5 py-0.5 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000]">
            Shop Wall Atlas • Sign Guest Book ({atlasTotalPins})
          </span>
        </Html>
      ) : null}
    </group>
  );
}

useGLTF.preload(WALL_ATLAS_GLB);
