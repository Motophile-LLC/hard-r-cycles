'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export type SmokeSurfaceKind = 'asphalt' | 'dirt' | 'gp_tarmac';

interface SmokePalette {
  litColor: string;
  shadowColor: string;
  freshLitColor: string;
  freshShadowColor: string;
  outlineColor: string;
  speckColor: string;
}

const SMOKE_PALETTES: Record<SmokeSurfaceKind, SmokePalette> = {
  asphalt: {
    litColor: '#d6cfc2',
    shadowColor: '#4c5057',
    freshLitColor: '#a89886',
    freshShadowColor: '#302d2b',
    outlineColor: '#141416',
    speckColor: '#171619',
  },
  gp_tarmac: {
    litColor: '#d6cfc2',
    shadowColor: '#4c5057',
    freshLitColor: '#a89886',
    freshShadowColor: '#302d2b',
    outlineColor: '#141416',
    speckColor: '#171619',
  },
  dirt: {
    litColor: '#cfb28b',
    shadowColor: '#675240',
    freshLitColor: '#a6825c',
    freshShadowColor: '#473628',
    outlineColor: '#231a13',
    speckColor: '#3a2a1d',
  },
};

const VARIANT_COUNT = 4;
const TARGET_RADIUS = 0.48;
const OUTLINE_WIDTH = 0.038;
const STEP_THRESHOLD = 0.14;
const SUN_DIR = new THREE.Vector3(36, 54, 30).normalize();
const FORWARD_Z = new THREE.Vector3(0, 0, 1);

interface PuffLobe {
  dx: number;
  dy: number;
  dz: number;
  amp: number;
  sharpness: number;
}

interface VariantRecipe {
  seed: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  freqA: number;
  freqB: number;
  noiseAmp: number;
  lobes: PuffLobe[];
}

const VARIANT_RECIPES: VariantRecipe[] = [
  // 0: Broad chunky cloud
  {
    seed: 1.7,
    scaleX: 1.12,
    scaleY: 0.92,
    scaleZ: 1.06,
    freqA: 2.1,
    freqB: 2.7,
    noiseAmp: 0.068,
    lobes: [
      { dx: 0.9, dy: 0.35, dz: 0.25, amp: 0.28, sharpness: 2.4 },
      { dx: -0.85, dy: 0.2, dz: -0.35, amp: 0.26, sharpness: 2.6 },
      { dx: 0.15, dy: 0.95, dz: -0.25, amp: 0.22, sharpness: 3.1 },
      { dx: 0.2, dy: -0.3, dz: 0.92, amp: 0.24, sharpness: 2.5 },
      { dx: -0.35, dy: -0.2, dz: -0.9, amp: 0.21, sharpness: 2.8 },
      { dx: 0.45, dy: -0.78, dz: -0.3, amp: 0.17, sharpness: 3.2 },
    ],
  },
  // 1: Tall billowing tuft
  {
    seed: 4.3,
    scaleX: 0.94,
    scaleY: 1.16,
    scaleZ: 0.96,
    freqA: 2.35,
    freqB: 2.5,
    noiseAmp: 0.072,
    lobes: [
      { dx: 0.15, dy: 0.96, dz: 0.22, amp: 0.3, sharpness: 2.2 },
      { dx: -0.78, dy: 0.42, dz: 0.46, amp: 0.23, sharpness: 2.7 },
      { dx: 0.72, dy: -0.15, dz: 0.65, amp: 0.22, sharpness: 2.8 },
      { dx: -0.3, dy: -0.82, dz: -0.45, amp: 0.24, sharpness: 2.6 },
      { dx: 0.45, dy: 0.35, dz: -0.82, amp: 0.2, sharpness: 3.0 },
      { dx: -0.68, dy: -0.35, dz: 0.58, amp: 0.18, sharpness: 3.3 },
    ],
  },
  // 2: Tri-lobe cluster
  {
    seed: 7.9,
    scaleX: 1.06,
    scaleY: 0.98,
    scaleZ: 1.08,
    freqA: 2.0,
    freqB: 2.8,
    noiseAmp: 0.064,
    lobes: [
      { dx: 0.92, dy: 0.28, dz: -0.25, amp: 0.29, sharpness: 2.3 },
      { dx: -0.45, dy: 0.85, dz: 0.26, amp: 0.29, sharpness: 2.4 },
      { dx: -0.42, dy: -0.45, dz: 0.78, amp: 0.27, sharpness: 2.4 },
      { dx: -0.65, dy: -0.12, dz: -0.74, amp: 0.19, sharpness: 3.2 },
      { dx: 0.25, dy: -0.88, dz: -0.35, amp: 0.18, sharpness: 3.4 },
      { dx: 0.35, dy: 0.18, dz: 0.92, amp: 0.17, sharpness: 3.5 },
    ],
  },
  // 3: Compact knobby puff
  {
    seed: 11.4,
    scaleX: 1.02,
    scaleY: 1.02,
    scaleZ: 1.02,
    freqA: 2.55,
    freqB: 2.2,
    noiseAmp: 0.078,
    lobes: [
      { dx: 0.7, dy: 0.55, dz: 0.44, amp: 0.24, sharpness: 2.9 },
      { dx: -0.72, dy: 0.48, dz: -0.5, amp: 0.25, sharpness: 2.8 },
      { dx: 0.58, dy: -0.62, dz: -0.52, amp: 0.23, sharpness: 3.0 },
      { dx: -0.55, dy: -0.6, dz: 0.58, amp: 0.24, sharpness: 2.9 },
      { dx: 0.05, dy: 0.22, dz: -0.97, amp: 0.2, sharpness: 3.3 },
      { dx: -0.08, dy: -0.18, dz: 0.98, amp: 0.19, sharpness: 3.4 },
      { dx: 0.95, dy: -0.25, dz: 0.18, amp: 0.16, sharpness: 3.6 },
    ],
  },
];

let cachedPuffGeometries: THREE.BufferGeometry[] | null = null;
let cachedGritSpeckGeometry: THREE.BufferGeometry | null = null;

function buildLumpyPuffGeometry(recipe: VariantRecipe): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(0.46, 2);
  const srcPos = base.attributes.position;

  // Weld duplicate vertices from non-indexed IcosahedronGeometry for smooth lobe normals
  const vertexMap = new Map<string, number>();
  const weldedPositions: number[] = [];
  const indices: number[] = [];
  const qScale = 10000;

  for (let i = 0; i < srcPos.count; i++) {
    const x = srcPos.getX(i);
    const y = srcPos.getY(i);
    const z = srcPos.getZ(i);
    const key = `${Math.round(x * qScale)},${Math.round(y * qScale)},${Math.round(z * qScale)}`;
    let idx = vertexMap.get(key);
    if (idx === undefined) {
      idx = weldedPositions.length / 3;
      vertexMap.set(key, idx);
      weldedPositions.push(x, y, z);
    }
    indices.push(idx);
  }
  base.dispose();

  const normalizedLobes = recipe.lobes.map((l) => {
    const len = Math.hypot(l.dx, l.dy, l.dz) || 1;
    return {
      nx: l.dx / len,
      ny: l.dy / len,
      nz: l.dz / len,
      amp: l.amp,
      sharpness: l.sharpness,
    };
  });

  const vCount = weldedPositions.length / 3;
  const outPositions = new Float32Array(vCount * 3);
  const radii = new Float32Array(vCount);
  let radiusSum = 0;

  for (let i = 0; i < vCount; i++) {
    const x = weldedPositions[i * 3];
    const y = weldedPositions[i * 3 + 1];
    const z = weldedPositions[i * 3 + 2];
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len;
    const uy = y / len;
    const uz = z / len;

    // Chunky rounded spherical lobes
    let lobeDisp = 0;
    for (let j = 0; j < normalizedLobes.length; j++) {
      const lobe = normalizedLobes[j];
      const d = ux * lobe.nx + uy * lobe.ny + uz * lobe.nz;
      if (d > 0) {
        lobeDisp += lobe.amp * Math.pow(d, lobe.sharpness);
      }
    }

    // Large-scale smooth 3D trig noise for organic grit
    const s = recipe.seed;
    const n1 = Math.sin(ux * recipe.freqA + s) * Math.cos(uy * recipe.freqB - s * 0.6);
    const n2 = Math.sin(uz * recipe.freqB + s * 1.3) * Math.cos(ux * recipe.freqA * 0.9 + uy * 1.7);
    const noiseDisp = (n1 * 0.6 + n2 * 0.4) * recipe.noiseAmp;

    const r = 0.42 + lobeDisp * 0.45 + noiseDisp;
    const dx = ux * r * recipe.scaleX;
    const dy = uy * r * recipe.scaleY;
    const dz = uz * r * recipe.scaleZ;

    outPositions[i * 3] = dx;
    outPositions[i * 3 + 1] = dy;
    outPositions[i * 3 + 2] = dz;
    const finalR = Math.hypot(dx, dy, dz);
    radii[i] = finalR;
    radiusSum += finalR;
  }

  // Normalize average radius so all 4 variants share a consistent baseline size
  const avgR = radiusSum / Math.max(1, vCount);
  const normScale = TARGET_RADIUS / Math.max(0.01, avgR);
  for (let i = 0; i < outPositions.length; i++) {
    outPositions[i] *= normScale;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(outPositions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function getPuffVariantGeometries(): THREE.BufferGeometry[] {
  if (!cachedPuffGeometries) {
    cachedPuffGeometries = VARIANT_RECIPES.map((recipe) => buildLumpyPuffGeometry(recipe));
  }
  return cachedPuffGeometries;
}

function getGritSpeckGeometry(): THREE.BufferGeometry {
  if (!cachedGritSpeckGeometry) {
    const geo = new THREE.IcosahedronGeometry(0.055, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const hash = Math.sin(x * 73.1 + y * 131.7 + z * 97.3) * 0.5 + 0.5;
      const s = 0.72 + hash * 0.56;
      pos.setXYZ(i, x * s, y * s * 0.82, z * s);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    cachedGritSpeckGeometry = geo;
  }
  return cachedGritSpeckGeometry;
}

const NOISE_GLSL = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3D(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);

    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);

    return mix(nxy0, nxy1, f.z);
  }
`;

const SMOKE_FILL_VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>

  attribute vec2 aPuffMeta;

  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec2 vPuffMeta;

  void main() {
    vLocalPos = position;
    vPuffMeta = aPuffMeta;

    vec3 n = normal;
    #ifdef USE_INSTANCING
      mat3 im = mat3(instanceMatrix);
      mat3 cof = mat3(
        cross(im[1], im[2]),
        cross(im[2], im[0]),
        cross(im[0], im[1])
      );
      n = cof * n;
    #endif
    n = mat3(modelMatrix) * n;
    float nLen = length(n);
    vWorldNormal = nLen > 1e-6 ? (n / nLen) : vec3(0.0, 1.0, 0.0);

    #include <begin_vertex>
    #include <project_vertex>
    #include <fog_vertex>
  }
`;

const SMOKE_FILL_FRAGMENT_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>

  uniform vec3 uLightDir;
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;
  uniform vec3 uFreshLitColor;
  uniform vec3 uFreshShadowColor;
  uniform vec3 uOutlineColor;
  uniform float uStepThreshold;

  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec2 vPuffMeta;

  ${NOISE_GLSL}

  void main() {
    float age = vPuffMeta.x;
    float seed = vPuffMeta.y;
    vec3 seedVec = vec3(seed * 1.37, seed * 2.13, seed * 0.89);

    // Crisp end-of-life noisy dissolve / erode (no blurry alpha fade)
    float dissolveProg = smoothstep(0.62, 0.98, age);
    float erodeNoise = 1.0;
    if (dissolveProg > 0.001) {
      erodeNoise = noise3D(vLocalPos * 4.2 + seedVec) * 0.72
                 + noise3D(vLocalPos * 9.8 - seedVec) * 0.28;
      if (erodeNoise < dissolveProg * 0.88) {
        discard;
      }
    }

    // Gritty procedural noise for inked toon terminator & surface tooth
    float coarseNoise = noise3D(vLocalPos * 5.2 + seedVec);
    float fineGrit = noise3D(vLocalPos * 16.5 - seedVec * 1.7);
    float grunge = coarseNoise * 0.65 + fineGrit * 0.35;

    vec3 N = normalize(vWorldNormal);
    float ndotl = dot(N, normalize(uLightDir));
    float perturbedNdotL = ndotl + (grunge - 0.5) * 0.34;
    float fw = max(fwidth(perturbedNdotL) * 1.1, 0.014);
    float litMask = smoothstep(uStepThreshold - fw, uStepThreshold + fw, perturbedNdotL);

    // Rough stipple breakup right along the shadow terminator band
    if (abs(ndotl - uStepThreshold) < 0.15 && fineGrit < 0.34) {
      litMask = 0.0;
    }

    // Burnt-rubber heat gradient: darker/warmer near the tire, lighter ash as it expands
    float coolFactor = smoothstep(0.03, 0.42, age);
    vec3 activeLit = mix(uFreshLitColor, uLitColor, coolFactor);
    vec3 activeShadow = mix(uFreshShadowColor, uShadowColor, coolFactor);

    // Subtle stepped ink-tooth grain on both lit & shadow regions
    activeLit *= mix(0.93, 1.03, step(0.42, fineGrit));
    activeShadow *= mix(0.88, 1.04, step(0.48, fineGrit));

    vec3 col = mix(activeShadow, activeLit, litMask);

    // Sparse gritty soot flecks
    float sootMask = step(0.86, coarseNoise * fineGrit * 1.35);
    col = mix(col, uOutlineColor, sootMask * 0.35);

    // Crisp inked cutout rim around dissolved holes near end of life
    if (dissolveProg > 0.001 && erodeNoise < dissolveProg * 0.88 + 0.065) {
      col = mix(col, uOutlineColor, 0.82);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const SMOKE_OUTLINE_VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>

  attribute vec2 aPuffMeta;

  uniform float uOutlineWidth;

  varying vec3 vLocalPos;
  varying vec2 vPuffMeta;

  void main() {
    vLocalPos = position;
    vPuffMeta = aPuffMeta;

    vec3 transformed = position + normal * uOutlineWidth;
    #include <project_vertex>
    #include <fog_vertex>
  }
`;

const SMOKE_OUTLINE_FRAGMENT_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>

  uniform vec3 uOutlineColor;

  varying vec3 vLocalPos;
  varying vec2 vPuffMeta;

  ${NOISE_GLSL}

  void main() {
    float age = vPuffMeta.x;
    float seed = vPuffMeta.y;
    vec3 seedVec = vec3(seed * 1.37, seed * 2.13, seed * 0.89);

    float dissolveProg = smoothstep(0.62, 0.98, age);
    if (dissolveProg > 0.001) {
      float erodeNoise = noise3D(vLocalPos * 4.2 + seedVec) * 0.72
                       + noise3D(vLocalPos * 9.8 - seedVec) * 0.28;
      if (erodeNoise < dissolveProg * 0.88) {
        discard;
      }
    }

    gl_FragColor = vec4(uOutlineColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

interface PuffSlot {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  exitDir: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  baseScale: number;
  noiseSeed: number;
  shrinkStartX: number;
  shrinkStartY: number;
  shrinkStartZ: number;
  shrinkPowX: number;
  shrinkPowY: number;
  shrinkPowZ: number;
}

interface SpeckSlot {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

function createSlot(): PuffSlot {
  return {
    pos: new THREE.Vector3(0, -40, 0),
    vel: new THREE.Vector3(),
    exitDir: new THREE.Vector3(0, 0.25, 1),
    rot: new THREE.Euler(),
    angVel: new THREE.Vector3(),
    age: 99,
    life: 1.0,
    baseScale: 1.0,
    noiseSeed: 0,
    shrinkStartX: 0.56,
    shrinkStartY: 0.56,
    shrinkStartZ: 0.56,
    shrinkPowX: 1.8,
    shrinkPowY: 1.8,
    shrinkPowZ: 1.8,
  };
}

function createSpeckSlot(): SpeckSlot {
  return {
    pos: new THREE.Vector3(0, -40, 0),
    vel: new THREE.Vector3(),
    rot: new THREE.Euler(),
    angVel: new THREE.Vector3(),
    age: 99,
    life: 0.4,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  };
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = x - 1;
  return 1 + c3 * t * t * t + c1 * t * t;
}

function axisShrink(t: number, start: number, power: number): number {
  if (t <= start) return 1;
  if (t >= 1) return 0;
  const u = (t - start) / (1 - start);
  return Math.pow(1 - u, power);
}

function randomSignedRange(min: number, max: number): number {
  const mag = min + Math.random() * (max - min);
  return Math.random() < 0.5 ? -mag : mag;
}

export function CartoonTireSmoke({
  emitterPosRef,
  exitDirRef,
  activeRef,
  clearKey,
  surfaceKind = 'asphalt',
  count = 72,
  spawnInterval = 0.022,
}: {
  emitterPosRef: React.MutableRefObject<THREE.Vector3>;
  exitDirRef: React.MutableRefObject<THREE.Vector3>;
  activeRef: React.MutableRefObject<boolean>;
  clearKey: string;
  surfaceKind?: SmokeSurfaceKind;
  count?: number;
  spawnInterval?: number;
}) {
  const perVariant = Math.max(1, Math.ceil(count / VARIANT_COUNT));
  const speckCount = Math.max(12, Math.round(count * 0.45));
  const speckSpawnInterval = spawnInterval * 1.55;

  // Clone cached puff geometries per component so aPuffMeta never collides across riders
  const geometries = useMemo(() => {
    const baseGeos = getPuffVariantGeometries();
    const clonedGeos: THREE.BufferGeometry[] = [];
    for (let v = 0; v < baseGeos.length; v++) {
      const clone = baseGeos[v].clone();
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(perVariant * 2), 2);
      attr.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < perVariant; i++) {
        attr.setXY(i, 1.0, 0.0);
      }
      clone.setAttribute('aPuffMeta', attr);
      clonedGeos.push(clone);
    }
    return clonedGeos;
  }, [perVariant]);

  useEffect(() => {
    return () => {
      for (let v = 0; v < geometries.length; v++) {
        geometries[v].dispose();
      }
    };
  }, [geometries]);

  const speckGeometry = useMemo(() => getGritSpeckGeometry(), []);

  const fillMeshesRef = useRef<Array<THREE.InstancedMesh | null>>([null, null, null, null]);
  const outlineMeshesRef = useRef<Array<THREE.InstancedMesh | null>>([null, null, null, null]);
  const speckMeshRef = useRef<THREE.InstancedMesh | null>(null);

  const poolsRef = useRef<PuffSlot[][]>(
    Array.from({ length: VARIANT_COUNT }, () =>
      Array.from({ length: perVariant }, () => createSlot()),
    ),
  );
  const speckPoolRef = useRef<SpeckSlot[]>(
    Array.from({ length: speckCount }, () => createSpeckSlot()),
  );
  const cursorsRef = useRef<number[]>([0, 0, 0, 0]);
  const speckCursorRef = useRef(0);
  const variantCursorRef = useRef(0);
  const spawnAccumRef = useRef(0);
  const speckSpawnAccumRef = useRef(0);

  // Pre-allocated scratch objects (zero allocations per frame)
  const hiddenMat = useMemo(() => {
    const m = new THREE.Matrix4();
    m.compose(
      new THREE.Vector3(0, -40, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(0, 0, 0),
    );
    return m;
  }, []);
  const sQuatAlign = useMemo(() => new THREE.Quaternion(), []);
  const sQuatSpin = useMemo(() => new THREE.Quaternion(), []);
  const sMatPos = useMemo(() => new THREE.Matrix4(), []);
  const sMatStretch = useMemo(() => new THREE.Matrix4(), []);
  const sMatSpin = useMemo(() => new THREE.Matrix4(), []);
  const sVecScale = useMemo(() => new THREE.Vector3(), []);
  const sVecLat = useMemo(() => new THREE.Vector3(), []);
  const sVecDir = useMemo(() => new THREE.Vector3(), []);

  const materials = useMemo(() => {
    const palette = SMOKE_PALETTES[surfaceKind] ?? SMOKE_PALETTES.asphalt;
    const fill = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uLightDir: { value: SUN_DIR.clone() },
          uLitColor: { value: new THREE.Color(palette.litColor) },
          uShadowColor: { value: new THREE.Color(palette.shadowColor) },
          uFreshLitColor: { value: new THREE.Color(palette.freshLitColor) },
          uFreshShadowColor: { value: new THREE.Color(palette.freshShadowColor) },
          uOutlineColor: { value: new THREE.Color(palette.outlineColor) },
          uStepThreshold: { value: STEP_THRESHOLD },
        },
      ]),
      vertexShader: SMOKE_FILL_VERTEX_SHADER,
      fragmentShader: SMOKE_FILL_FRAGMENT_SHADER,
      transparent: false,
      depthWrite: true,
      side: THREE.FrontSide,
      fog: true,
    });

    const outline = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uOutlineWidth: { value: OUTLINE_WIDTH },
          uOutlineColor: { value: new THREE.Color(palette.outlineColor) },
        },
      ]),
      vertexShader: SMOKE_OUTLINE_VERTEX_SHADER,
      fragmentShader: SMOKE_OUTLINE_FRAGMENT_SHADER,
      transparent: false,
      depthWrite: true,
      side: THREE.BackSide,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    const speck = new THREE.MeshBasicMaterial({
      color: palette.speckColor,
      fog: true,
    });

    return { fill, outline, speck };
  }, [surfaceKind]);

  useEffect(() => {
    return () => {
      materials.fill.dispose();
      materials.outline.dispose();
      materials.speck.dispose();
    };
  }, [materials]);

  // Reset all pooled puff & speck slots cleanly on mount and arena/reset transitions
  useEffect(() => {
    for (let v = 0; v < VARIANT_COUNT; v++) {
      const pool = poolsRef.current[v];
      const fillInst = fillMeshesRef.current[v];
      const outInst = outlineMeshesRef.current[v];
      const metaAttr = fillInst?.geometry.getAttribute('aPuffMeta') as
        | THREE.InstancedBufferAttribute
        | undefined;
      for (let i = 0; i < pool.length; i++) {
        const slot = pool[i];
        slot.age = slot.life + 1;
        slot.pos.set(0, -40, 0);
        if (fillInst) fillInst.setMatrixAt(i, hiddenMat);
        if (outInst) outInst.setMatrixAt(i, hiddenMat);
        if (metaAttr) metaAttr.setXY(i, 1.0, 0.0);
      }
      if (fillInst) fillInst.instanceMatrix.needsUpdate = true;
      if (outInst) outInst.instanceMatrix.needsUpdate = true;
      if (metaAttr) metaAttr.needsUpdate = true;
      cursorsRef.current[v] = 0;
    }

    const speckInst = speckMeshRef.current;
    const speckPool = speckPoolRef.current;
    for (let i = 0; i < speckPool.length; i++) {
      const sp = speckPool[i];
      sp.age = sp.life + 1;
      sp.pos.set(0, -40, 0);
      if (speckInst) speckInst.setMatrixAt(i, hiddenMat);
    }
    if (speckInst) speckInst.instanceMatrix.needsUpdate = true;
    speckCursorRef.current = 0;

    spawnAccumRef.current = 0;
    speckSpawnAccumRef.current = 0;
  }, [clearKey, hiddenMat, geometries, perVariant, speckCount]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);

    if (activeRef.current) {
      // Normalized exit direction shared by puffs & debris specks
      sVecDir.copy(exitDirRef.current);
      if (sVecDir.lengthSq() < 1e-4) {
        sVecDir.set(0, 0.25, 1);
      } else {
        sVecDir.normalize();
      }

      // Lateral axis perpendicular to exit direction for outward fan spread
      sVecLat.set(-sVecDir.z, 0, sVecDir.x);
      if (sVecLat.lengthSq() < 1e-4) {
        sVecLat.set(1, 0, 0);
      } else {
        sVecLat.normalize();
      }

      // Spawn smoke puffs
      spawnAccumRef.current += dt;
      while (spawnAccumRef.current >= spawnInterval) {
        spawnAccumRef.current -= spawnInterval;

        const vIdx =
          (variantCursorRef.current + (Math.random() < 0.35 ? 1 : 0)) % VARIANT_COUNT;
        variantCursorRef.current = (variantCursorRef.current + 1) % VARIANT_COUNT;

        const pool = poolsRef.current[vIdx];
        const slotIdx = cursorsRef.current[vIdx] % pool.length;
        cursorsRef.current[vIdx] = slotIdx + 1;
        const p = pool[slotIdx];

        p.pos.set(
          emitterPosRef.current.x + (Math.random() - 0.5) * 0.2,
          emitterPosRef.current.y + (Math.random() - 0.5) * 0.06,
          emitterPosRef.current.z + (Math.random() - 0.5) * 0.2,
        );
        p.exitDir.copy(sVecDir);

        const ejectSpeed = 2.2 + Math.random() * 1.3;
        const lateralSpread = (Math.random() - 0.5) * 2.2;
        const upwardLift = 0.7 + Math.random() * 0.65;

        p.vel.set(
          sVecDir.x * ejectSpeed + sVecLat.x * lateralSpread,
          sVecDir.y * ejectSpeed + upwardLift,
          sVecDir.z * ejectSpeed + sVecLat.z * lateralSpread,
        );

        p.rot.set(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        );
        p.angVel.set(
          randomSignedRange(0.45, 1.15),
          randomSignedRange(0.45, 1.15),
          randomSignedRange(0.45, 1.15),
        );

        p.age = 0;
        p.life = 0.75 + Math.random() * 0.47;
        p.baseScale = 0.68 + Math.random() * 0.5;
        p.noiseSeed = Math.random() * 100;

        p.shrinkStartX = 0.5 + Math.random() * 0.14;
        p.shrinkStartY = 0.5 + Math.random() * 0.14;
        p.shrinkStartZ = 0.5 + Math.random() * 0.14;
        p.shrinkPowX = 1.4 + Math.random() * 1.1;
        p.shrinkPowY = 1.4 + Math.random() * 1.1;
        p.shrinkPowZ = 1.4 + Math.random() * 1.1;
      }

      // Spawn small dark rubber / asphalt grit specks kicking back from the contact patch
      speckSpawnAccumRef.current += dt;
      while (speckSpawnAccumRef.current >= speckSpawnInterval) {
        speckSpawnAccumRef.current -= speckSpawnInterval;
        const spPool = speckPoolRef.current;
        const spIdx = speckCursorRef.current % spPool.length;
        speckCursorRef.current = spIdx + 1;
        const sp = spPool[spIdx];

        sp.pos.set(
          emitterPosRef.current.x + (Math.random() - 0.5) * 0.24,
          emitterPosRef.current.y + 0.02 + Math.random() * 0.05,
          emitterPosRef.current.z + (Math.random() - 0.5) * 0.24,
        );

        const kickSpeed = 4.2 + Math.random() * 3.6;
        const lateralKick = (Math.random() - 0.5) * 3.2;
        const popUp = 1.6 + Math.random() * 1.8;

        sp.vel.set(
          sVecDir.x * kickSpeed + sVecLat.x * lateralKick,
          popUp,
          sVecDir.z * kickSpeed + sVecLat.z * lateralKick,
        );
        sp.rot.set(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        );
        sp.angVel.set(
          randomSignedRange(6, 14),
          randomSignedRange(6, 14),
          randomSignedRange(6, 14),
        );
        sp.age = 0;
        sp.life = 0.32 + Math.random() * 0.26;
        sp.scaleX = 0.7 + Math.random() * 0.9;
        sp.scaleY = 0.55 + Math.random() * 0.7;
        sp.scaleZ = 0.7 + Math.random() * 1.0;
      }
    }

    const drag = Math.exp(-2.1 * dt);

    for (let v = 0; v < VARIANT_COUNT; v++) {
      const fillInst = fillMeshesRef.current[v];
      const outInst = outlineMeshesRef.current[v];
      const metaAttr = fillInst?.geometry.getAttribute('aPuffMeta') as
        | THREE.InstancedBufferAttribute
        | undefined;
      if (!fillInst || !outInst) continue;

      const pool = poolsRef.current[v];
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (p.age >= p.life) {
          fillInst.setMatrixAt(i, hiddenMat);
          outInst.setMatrixAt(i, hiddenMat);
          if (metaAttr) metaAttr.setXY(i, 1.0, 0.0);
          continue;
        }

        p.age += dt;
        if (p.age >= p.life) {
          fillInst.setMatrixAt(i, hiddenMat);
          outInst.setMatrixAt(i, hiddenMat);
          if (metaAttr) metaAttr.setXY(i, 1.0, 0.0);
          continue;
        }

        const t = p.age / p.life;
        if (metaAttr) metaAttr.setXY(i, t, p.noiseSeed);

        // Drift outward & upward with horizontal drag and gentle buoyancy
        p.vel.x *= drag;
        p.vel.z *= drag;
        p.vel.y = Math.min(2.3, p.vel.y + 0.95 * dt);
        p.pos.addScaledVector(p.vel, dt);

        // Slow tumble spin
        const spinDamp = 1 - 0.35 * t;
        p.rot.x += p.angVel.x * dt * spinDamp;
        p.rot.y += p.angVel.y * dt * spinDamp;
        p.rot.z += p.angVel.z * dt * spinDamp;

        // Quick pop-in with slight overshoot -> mid-life billow
        let lifeEnvelope: number;
        if (t < 0.14) {
          lifeEnvelope = 0.18 + 0.82 * easeOutBack(t / 0.14);
        } else if (t < 0.56) {
          const midT = (t - 0.14) / 0.42;
          lifeEnvelope = 1.0 + 0.32 * Math.sin(midT * Math.PI * 0.5);
        } else {
          lifeEnvelope = 1.32;
        }

        // Uneven per-axis shrink down to exact zero at end of life
        const sx = p.baseScale * lifeEnvelope * axisShrink(t, p.shrinkStartX, p.shrinkPowX);
        const sy = p.baseScale * lifeEnvelope * axisShrink(t, p.shrinkStartY, p.shrinkPowY);
        const sz = p.baseScale * lifeEnvelope * axisShrink(t, p.shrinkStartZ, p.shrinkPowZ);

        // Slight stretch along exit direction right after spawning
        const stretch = 1.0 + 0.52 * Math.exp(-t * 6.5);
        const invSqrtStretch = 1.0 / Math.sqrt(stretch);

        // Compose: T(pos) * R(alignZToExitDir) * S(invSqrtStretch, invSqrtStretch, stretch) * R(spinEuler) * S(sx, sy, sz)
        sQuatAlign.setFromUnitVectors(FORWARD_Z, p.exitDir);
        sVecScale.set(invSqrtStretch, invSqrtStretch, stretch);
        sMatPos.compose(p.pos, sQuatAlign, sVecScale);

        sQuatSpin.setFromEuler(p.rot);
        sVecScale.set(sx, sy, sz);
        sMatSpin.compose(sVecDir.set(0, 0, 0), sQuatSpin, sVecScale);

        sMatStretch.multiplyMatrices(sMatPos, sMatSpin);

        fillInst.setMatrixAt(i, sMatStretch);
        outInst.setMatrixAt(i, sMatStretch);
      }

      fillInst.instanceMatrix.needsUpdate = true;
      outInst.instanceMatrix.needsUpdate = true;
      if (metaAttr) metaAttr.needsUpdate = true;
    }

    // Update dark rubber / asphalt grit specks
    const speckInst = speckMeshRef.current;
    if (speckInst) {
      const spPool = speckPoolRef.current;
      for (let i = 0; i < spPool.length; i++) {
        const sp = spPool[i];
        if (sp.age >= sp.life) {
          speckInst.setMatrixAt(i, hiddenMat);
          continue;
        }
        sp.age += dt;
        if (sp.age >= sp.life) {
          speckInst.setMatrixAt(i, hiddenMat);
          continue;
        }

        sp.vel.y -= 14.5 * dt;
        sp.pos.addScaledVector(sp.vel, dt);

        sp.rot.x += sp.angVel.x * dt;
        sp.rot.y += sp.angVel.y * dt;
        sp.rot.z += sp.angVel.z * dt;

        const t = sp.age / sp.life;
        const shrink = t <= 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);

        sQuatSpin.setFromEuler(sp.rot);
        sVecScale.set(sp.scaleX * shrink, sp.scaleY * shrink, sp.scaleZ * shrink);
        sMatSpin.compose(sp.pos, sQuatSpin, sVecScale);
        speckInst.setMatrixAt(i, sMatSpin);
      }
      speckInst.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="cartoon_tire_smoke">
      {geometries.map((geo, idx) => (
        <group key={`puff-variant-${idx}`}>
          <instancedMesh
            ref={(el) => {
              fillMeshesRef.current[idx] = el;
            }}
            args={[geo, materials.fill, perVariant]}
            raycast={() => null}
            frustumCulled={false}
          />
          <instancedMesh
            ref={(el) => {
              outlineMeshesRef.current[idx] = el;
            }}
            args={[geo, materials.outline, perVariant]}
            raycast={() => null}
            frustumCulled={false}
          />
        </group>
      ))}
      <instancedMesh
        ref={speckMeshRef}
        args={[speckGeometry, materials.speck, speckCount]}
        raycast={() => null}
        frustumCulled={false}
      />
    </group>
  );
}
