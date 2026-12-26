'use client';

import { useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ModelErrorBoundary } from '@/components/canvas/ModelErrorBoundary';
import { SafeHtml as Html } from '@/components/canvas/SafeHtml';
import { trackShopEvent } from '@/lib/analytics';
import { ENABLE_SKIT_MODULE } from '@/lib/featureFlags';
import { useShopStore } from '@/store/useShopStore';
import { applyHardRCelMaterial } from '@/utils/celShader';

const SHOP_TV_GLB = '/models/props/shop_tv_stand.glb';

function ShopTvModelMesh() {
  const gltf = useGLTF(SHOP_TV_GLB);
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

export function ShopTvProp3D({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  const [hovered, setHovered] = useState(false);
  const summary = useShopStore((s) => s.shopTvSummary);

  const badgeText =
    summary?.activeSkitStatus === 'voting'
      ? 'VOTE SKIT'
      : summary?.activeSkitStatus === 'submitting'
        ? 'WRITE SKIT'
        : 'ON AIR';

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
      {/* Ground contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} raycast={() => null}>
        <circleGeometry args={[0.8, 20]} />
        <meshBasicMaterial color="#09090b" transparent opacity={0.32} depthWrite={false} />
      </mesh>

      <ModelErrorBoundary modelId="shop_tv_stand" modelKind="prop" fallback={null}>
        <Suspense fallback={null}>
          <ShopTvModelMesh />
        </Suspense>
      </ModelErrorBoundary>

      {hovered ? (
        <Html center position={[0, 2.15, 0]} distanceFactor={12}>
          <span className="pointer-events-none whitespace-nowrap rounded-lg border-2 border-black bg-red-600 px-2.5 py-0.5 text-[11px] font-black uppercase text-white shadow-[2px_2px_0px_#000]">
            SHOP TV • CH 69 ({badgeText})
            {summary?.activeSkitTitle ? ` — ${summary.activeSkitTitle}` : ''}
          </span>
        </Html>
      ) : null}
    </group>
  );
}

if (ENABLE_SKIT_MODULE) {
  useGLTF.preload(SHOP_TV_GLB);
}
