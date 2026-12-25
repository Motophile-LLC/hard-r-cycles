import * as THREE from 'three';

// Shared 3-tone cel-shading gradient map (#ffffff, #989898, #282828)
const GRADIENT_DATA = new Uint8Array([
  40, 40, 40, 255,
  152, 152, 152, 255,
  255, 255, 255, 255,
]);

export const TOON_GRADIENT_MAP = (() => {
  const tex = new THREE.DataTexture(GRADIENT_DATA, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

export interface ApplyHardRCelMaterialOptions {
  /** Material names whose PBR shading (or glow/glass look) should be preserved as-is. */
  preserveMaterialNames?: ReadonlySet<string>;
  /** Preserve semi-transparent PBR materials (glass/visors) instead of converting to Toon. */
  preserveTransparent?: boolean;
  /** Apply crisp hard-edge line overlays to static rigid meshes (skipped automatically on SkinnedMesh). */
  addEdgeOutlines?: boolean;
  /** Threshold angle (degrees) for EdgesGeometry outlines. Default: 26. */
  edgeThresholdAngle?: number;
  /** Outline stroke color. Default: '#111111'. */
  outlineColor?: string;
  /** Cast shadows on opaque converted meshes. Default: true. */
  castShadow?: boolean;
  /** Receive shadows on converted meshes. Default: true. */
  receiveShadow?: boolean;
  /** Node name substrings to skip adding edge outlines to (e.g. tires, smooth fairings). */
  skipEdgeSubstrings?: readonly string[];
  /** Override base color hex for untextured materials (base name match without _Toon/.NNN). */
  materialColorOverrides?: Record<string, string>;
}

function resolveOverrideColor(
  matName: string,
  hasMap: boolean,
  overrides?: Record<string, string>,
): string | undefined {
  if (hasMap || !overrides) return undefined;
  const baseMatName = (matName || '').replace(/_Toon$/, '').replace(/\.\d+$/, '');
  return overrides[baseMatName];
}

function convertSingleMaterial(
  mat: THREE.Material,
  options: ApplyHardRCelMaterialOptions,
  allocatedMaterials: THREE.Material[],
): THREE.Material {
  if (mat instanceof THREE.MeshToonMaterial) {
    const overrideHex = resolveOverrideColor(mat.name, Boolean(mat.map), options.materialColorOverrides);
    if (overrideHex) {
      mat.color.set(overrideHex);
      mat.needsUpdate = true;
    }
    if (!mat.gradientMap) {
      mat.gradientMap = TOON_GRADIENT_MAP;
      mat.needsUpdate = true;
    }
    return mat;
  }

  if (options.preserveMaterialNames?.has(mat.name)) {
    return mat;
  }

  const stdLike = mat as THREE.MeshStandardMaterial & {
    color?: THREE.Color;
    map?: THREE.Texture | null;
    emissive?: THREE.Color;
    emissiveMap?: THREE.Texture | null;
    emissiveIntensity?: number;
  };

  if (options.preserveTransparent && stdLike.transparent && stdLike.opacity < 0.98) {
    return mat;
  }

  const isConvertible =
    mat instanceof THREE.MeshStandardMaterial ||
    mat instanceof THREE.MeshPhysicalMaterial ||
    mat instanceof THREE.MeshLambertMaterial ||
    mat instanceof THREE.MeshPhongMaterial ||
    mat instanceof THREE.MeshBasicMaterial;

  if (!isConvertible) {
    return mat;
  }

  if (stdLike.map && stdLike.map.colorSpace !== THREE.SRGBColorSpace) {
    stdLike.map.colorSpace = THREE.SRGBColorSpace;
    stdLike.map.needsUpdate = true;
  }

  const overrideHex = resolveOverrideColor(mat.name, Boolean(stdLike.map), options.materialColorOverrides);
  const resolvedColor = overrideHex
    ? new THREE.Color(overrideHex)
    : stdLike.color
      ? stdLike.color.clone()
      : new THREE.Color('#ffffff');

  const toon = new THREE.MeshToonMaterial({
    name: mat.name ? `${mat.name}_Toon` : 'HardR_Toon',
    color: resolvedColor,
    map: stdLike.map ?? null,
    gradientMap: TOON_GRADIENT_MAP,
    emissive: stdLike.emissive ? stdLike.emissive.clone() : new THREE.Color('#000000'),
    emissiveMap: stdLike.emissiveMap ?? null,
    emissiveIntensity: stdLike.emissiveIntensity ?? 1,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaTest: mat.alphaTest,
    side: mat.side,
    depthWrite: mat.depthWrite,
  });

  allocatedMaterials.push(toon);
  return toon;
}

/**
 * Normalizes any loaded GLTF/Three object tree into Hard R Cycles' unified
 * 3-tone comic cel-shaded look, returning a cleanup function to dispose any
 * newly created materials and edge geometries on unmount.
 */
export function applyHardRCelMaterial(
  root: THREE.Object3D,
  options: ApplyHardRCelMaterialOptions = {},
): () => void {
  const {
    addEdgeOutlines = false,
    edgeThresholdAngle = 26,
    outlineColor = '#111111',
    castShadow = true,
    receiveShadow = true,
    skipEdgeSubstrings = [],
  } = options;

  const allocatedMaterials: THREE.Material[] = [];
  const addedEdgeObjects: Array<{ parent: THREE.Object3D; line: THREE.LineSegments; geom: THREE.EdgesGeometry }> = [];
  let sharedEdgeMat: THREE.LineBasicMaterial | null = null;
  const materialCache = new Map<THREE.Material, THREE.Material>();

  const visit = (obj: THREE.Object3D): void => {
    if (!obj.visible) return;
    if (obj instanceof THREE.Mesh) {
      // Skip previously attached outline helper segments
      if (obj.userData.__hardrOutlineHelper) return;

      const mesh = obj as THREE.Mesh;
      const isSkinned = obj instanceof THREE.SkinnedMesh;

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          let converted = materialCache.get(m);
          if (!converted) {
            converted = convertSingleMaterial(m, options, allocatedMaterials);
            materialCache.set(m, converted);
          }
          return converted;
        });
      } else if (mesh.material) {
        let converted = materialCache.get(mesh.material);
        if (!converted) {
          converted = convertSingleMaterial(mesh.material, options, allocatedMaterials);
          materialCache.set(mesh.material, converted);
        }
        mesh.material = converted;
      }

      const firstMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const isTransparent = Boolean(firstMat?.transparent && (firstMat.opacity ?? 1) < 0.96);
      mesh.castShadow = castShadow && !isTransparent;
      mesh.receiveShadow = receiveShadow;

      if (addEdgeOutlines && !isSkinned && !isTransparent) {
        const lowerName = mesh.name.toLowerCase();
        const posAttr = mesh.geometry?.attributes?.position;
        const isHighPoly = Boolean(posAttr && posAttr.count > 12000);
        const shouldSkip =
          isHighPoly ||
          lowerName.includes('trellis_') ||
          mesh.children.some((c) => Boolean(c.userData.__hardrOutlineHelper)) ||
          skipEdgeSubstrings.some((sub) => lowerName.includes(sub));

        if (!shouldSkip && mesh.geometry) {
          if (!sharedEdgeMat) {
            sharedEdgeMat = new THREE.LineBasicMaterial({
              color: outlineColor,
              transparent: true,
              opacity: 0.78,
            });
          }
          const edgesGeom = new THREE.EdgesGeometry(mesh.geometry, edgeThresholdAngle);
          const line = new THREE.LineSegments(edgesGeom, sharedEdgeMat);
          line.raycast = () => null;
          line.userData.__hardrOutlineHelper = true;
          mesh.add(line);
          addedEdgeObjects.push({ parent: mesh, line, geom: edgesGeom });
        }
      }
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]);
    }
  };

  visit(root);

  return () => {
    for (const item of addedEdgeObjects) {
      item.parent.remove(item.line);
      item.geom.dispose();
    }
    if (sharedEdgeMat) {
      sharedEdgeMat.dispose();
    }
    for (const mat of allocatedMaterials) {
      mat.dispose();
    }
  };
}
