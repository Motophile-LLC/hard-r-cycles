'use client';

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface MeshBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  geoms: THREE.BufferGeometry[];
}

/**
 * Merges static visible meshes and edge-outline LineSegments in an object tree
 * into a small set of batched draw calls without mutating source geometries.
 */
export function buildBatchedStaticScene(sourceRoot: THREE.Object3D): {
  group: THREE.Group;
  dispose: () => void;
} {
  sourceRoot.updateMatrixWorld(true);

  const group = new THREE.Group();
  group.name = `${sourceRoot.name || 'static'}_batched`;

  const buckets = new Map<string, MeshBucket>();
  const lineGeoms: THREE.BufferGeometry[] = [];
  let edgeMaterial: THREE.LineBasicMaterial | null = null;
  const allocatedGeoms: THREE.BufferGeometry[] = [];

  const noRaycast = () => null;

  const visit = (obj: THREE.Object3D): void => {
    if (!obj.visible) return;

    if (obj instanceof THREE.LineSegments && obj.userData.__hardrOutlineHelper) {
      const srcGeo = obj.geometry;
      if (srcGeo && srcGeo.attributes.position) {
        const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
        g.applyMatrix4(obj.matrixWorld);
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position') {
            g.deleteAttribute(attrName);
          }
        }
        lineGeoms.push(g);
        if (!edgeMaterial && obj.material instanceof THREE.LineBasicMaterial) {
          edgeMaterial = obj.material;
        }
      }
      return;
    }

    if (obj instanceof THREE.Mesh) {
      const isSkinned = obj instanceof THREE.SkinnedMesh;
      const isInstanced = obj instanceof THREE.InstancedMesh;
      const mat = obj.material;

      if (isSkinned || isInstanced || Array.isArray(mat) || !mat) {
        const clone = obj.clone(false);
        obj.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
        clone.raycast = noRaycast;
        group.add(clone);
      } else {
        const srcGeo = obj.geometry;
        if (srcGeo && srcGeo.attributes.position && srcGeo.attributes.position.count > 0) {
          const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
          g.applyMatrix4(obj.matrixWorld);
          if (!g.attributes.normal) {
            g.computeVertexNormals();
          }
          const hasUv = Boolean(g.attributes.uv);
          const hasColor = Boolean(
            (mat as THREE.Material & { vertexColors?: boolean }).vertexColors &&
              g.attributes.color,
          );
          for (const attrName of Object.keys(g.attributes)) {
            if (
              attrName !== 'position' &&
              attrName !== 'normal' &&
              !(attrName === 'uv' && hasUv) &&
              !(attrName === 'color' && hasColor)
            ) {
              g.deleteAttribute(attrName);
            }
          }

          const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${hasUv ? 1 : 0}|${hasColor ? 1 : 0}`;
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = {
              material: mat,
              castShadow: obj.castShadow,
              receiveShadow: obj.receiveShadow,
              geoms: [],
            };
            buckets.set(key, bucket);
          }
          bucket.geoms.push(g);
        }
      }
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]);
    }
  };

  visit(sourceRoot);

  for (const bucket of buckets.values()) {
    if (bucket.geoms.length === 1) {
      const geo = bucket.geoms[0];
      allocatedGeoms.push(geo);
      const mesh = new THREE.Mesh(geo, bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.raycast = noRaycast;
      group.add(mesh);
      continue;
    }

    const merged = mergeGeometries(bucket.geoms, false);
    if (merged) {
      for (let i = 0; i < bucket.geoms.length; i++) {
        bucket.geoms[i].dispose();
      }
      allocatedGeoms.push(merged);
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.raycast = noRaycast;
      group.add(mesh);
    } else {
      for (let i = 0; i < bucket.geoms.length; i++) {
        const geo = bucket.geoms[i];
        allocatedGeoms.push(geo);
        const mesh = new THREE.Mesh(geo, bucket.material);
        mesh.castShadow = bucket.castShadow;
        mesh.receiveShadow = bucket.receiveShadow;
        mesh.raycast = noRaycast;
        group.add(mesh);
      }
    }
  }

  if (lineGeoms.length > 0 && edgeMaterial) {
    if (lineGeoms.length === 1) {
      const geo = lineGeoms[0];
      allocatedGeoms.push(geo);
      const lines = new THREE.LineSegments(geo, edgeMaterial);
      lines.raycast = noRaycast;
      lines.userData.__hardrOutlineHelper = true;
      group.add(lines);
    } else {
      const mergedLines = mergeGeometries(lineGeoms, false);
      if (mergedLines) {
        for (let i = 0; i < lineGeoms.length; i++) {
          lineGeoms[i].dispose();
        }
        allocatedGeoms.push(mergedLines);
        const lines = new THREE.LineSegments(mergedLines, edgeMaterial);
        lines.raycast = noRaycast;
        lines.userData.__hardrOutlineHelper = true;
        group.add(lines);
      } else {
        for (let i = 0; i < lineGeoms.length; i++) {
          const geo = lineGeoms[i];
          allocatedGeoms.push(geo);
          const lines = new THREE.LineSegments(geo, edgeMaterial);
          lines.raycast = noRaycast;
          lines.userData.__hardrOutlineHelper = true;
          group.add(lines);
        }
      }
    }
  } else {
    for (let i = 0; i < lineGeoms.length; i++) {
      lineGeoms[i].dispose();
    }
  }

  return {
    group,
    dispose: () => {
      for (let i = 0; i < allocatedGeoms.length; i++) {
        allocatedGeoms[i].dispose();
      }
    },
  };
}
