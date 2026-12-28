'use client';

import { useGLTF } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { StuntArenaId } from '@/data/modelRegistry';
import { applyHardRCelMaterial } from '@/utils/celShader';
import {
  ARENA_FORESTS,
  type TreeInstanceTuple,
  type TreeSpeciesId,
} from './trackForestData';

export const TREE_PROP_GLBS: Record<TreeSpeciesId, string> = {
  oak: '/models/props/tree_tennessee_oak.glb',
  pine: '/models/props/tree_southern_pine.glb',
  maple: '/models/props/tree_autumn_maple.glb',
  bush: '/models/props/tree_understory_bush.glb',
};

const SPECIES_ORDER: ReadonlyArray<TreeSpeciesId> = ['oak', 'pine', 'maple', 'bush'];

export function preloadTrackForestModels(): void {
  for (const species of SPECIES_ORDER) {
    useGLTF.preload(TREE_PROP_GLBS[species]);
  }
}

function SpeciesInstancedLayer({
  glbPath,
  instances,
}: {
  glbPath: string;
  instances: ReadonlyArray<TreeInstanceTuple>;
}) {
  const gltf = useGLTF(glbPath);
  const instRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  const instParts = useMemo(() => {
    const copy = gltf.scene.clone(true);
    const cleanupCel = applyHardRCelMaterial(copy, {
      addEdgeOutlines: false,
      castShadow: false,
      receiveShadow: true,
    });
    const parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
    copy.updateMatrixWorld(true);
    copy.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
        parts.push({
          geometry: obj.geometry,
          material: obj.material as THREE.Material,
        });
      }
    });
    return {
      parts,
      dispose: cleanupCel,
    };
  }, [gltf.scene]);

  useEffect(() => {
    return () => instParts.dispose();
  }, [instParts]);

  useEffect(() => {
    if (instParts.parts.length === 0 || instances.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let p = 0; p < instParts.parts.length; p++) {
      const inst = instRefs.current[p];
      if (!inst) continue;
      for (let i = 0; i < instances.length; i++) {
        const [x, y, z, sXZ, sY, rotY] = instances[i];
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(sXZ, sY, sXZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    }
  }, [instParts, instances]);

  if (instParts.parts.length === 0 || instances.length === 0) return null;

  return (
    <>
      {instParts.parts.map((part, idx) => (
        <instancedMesh
          key={`${glbPath}-${idx}`}
          ref={(el) => {
            instRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, instances.length]}
          castShadow={false}
          receiveShadow
          raycast={() => null}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

export function TrackForestLayer({ arenaId }: { arenaId: StuntArenaId }) {
  const forest = ARENA_FORESTS[arenaId];
  return (
    <group name={`track_forest_${arenaId}`}>
      {SPECIES_ORDER.map((species) => {
        const instances = forest[species];
        if (instances.length === 0) return null;
        return (
          <SpeciesInstancedLayer
            key={`${arenaId}-${species}`}
            glbPath={TREE_PROP_GLBS[species]}
            instances={instances}
          />
        );
      })}
    </group>
  );
}
