'use client';

import * as THREE from 'three';

const FT_HALF_STRAIGHT = 33.0;
const FT_R_INNER = 43.0;
const FT_TRACK_WIDTH = 18.0;
const FT_STRAIGHT_LEN = 2.0 * FT_HALF_STRAIGHT;
const FT_TURN_LEN = Math.PI * FT_R_INNER;
const FT_TOTAL_LEN = 2.0 * FT_STRAIGHT_LEN + 2.0 * FT_TURN_LEN;
const FT_V_REPEATS = 18;

export const FT_REALISTIC_MATERIAL_NAMES = [
  'Mat_FT_Dirt_Realistic',
  'Mat_FT_Apron_Realistic',
  'Mat_FT_Infield_Realistic',
] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2Periodic(ix: number, iy: number, px: number, py: number, seed: number): number {
  const wx = ((ix % px) + px) % px;
  const wy = ((iy % py) + py) % py;
  let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function valueNoisePeriodic(
  u: number,
  v: number,
  freqX: number,
  freqY: number,
  periodicX: boolean,
  seed: number,
): number {
  const x = u * freqX;
  const y = v * freqY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const px = periodicX ? freqX : 1000003;
  const v00 = hash2Periodic(ix, iy, px, freqY, seed);
  const v10 = hash2Periodic(ix + 1, iy, px, freqY, seed);
  const v01 = hash2Periodic(ix, iy + 1, px, freqY, seed);
  const v11 = hash2Periodic(ix + 1, iy + 1, px, freqY, seed);
  return lerp(lerp(v00, v10, sx), lerp(v01, v11, sx), sy);
}

function fbmPeriodic(
  u: number,
  v: number,
  baseFreqX: number,
  baseFreqY: number,
  octaves: number,
  periodicX: boolean,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoisePeriodic(u, v, fx, fy, periodicX, seed + o * 131);
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function evalOvalSD(x: number, z: number): { s: number; dIn: number; by: number } {
  const bx = x;
  const by = -z;
  let s: number;
  let dIn: number;

  if (by > FT_HALF_STRAIGHT) {
    const dy = by - FT_HALF_STRAIGHT;
    const r = Math.hypot(bx, dy);
    let ang = Math.atan2(dy, bx);
    if (ang < 0) ang += Math.PI * 2;
    ang = Math.min(Math.PI, ang);
    s = FT_STRAIGHT_LEN + (ang / Math.PI) * FT_TURN_LEN;
    dIn = r - FT_R_INNER;
  } else if (by < -FT_HALF_STRAIGHT) {
    const dy = by + FT_HALF_STRAIGHT;
    const r = Math.hypot(bx, dy);
    let ang = Math.atan2(dy, bx);
    if (ang < 0) ang += Math.PI * 2;
    ang = Math.max(Math.PI, Math.min(Math.PI * 2, ang));
    s = FT_STRAIGHT_LEN + FT_TURN_LEN + FT_STRAIGHT_LEN + ((ang - Math.PI) / Math.PI) * FT_TURN_LEN;
    dIn = r - FT_R_INNER;
  } else if (bx >= 0) {
    s = by + FT_HALF_STRAIGHT;
    dIn = bx - FT_R_INNER;
  } else {
    s = FT_STRAIGHT_LEN + FT_TURN_LEN + (FT_HALF_STRAIGHT - by);
    dIn = -bx - FT_R_INNER;
  }

  return { s, dIn, by };
}

function cloneToNonIndexed(mesh: THREE.Mesh, disposables: Array<{ dispose: () => void }>): THREE.BufferGeometry {
  const src = mesh.geometry;
  const cloned = src.index ? src.toNonIndexed() : src.clone();
  mesh.geometry = cloned;
  disposables.push(cloned);
  return cloned;
}

function applyOvalUVsAndVertexColors(
  mesh: THREE.Mesh,
  disposables: Array<{ dispose: () => void }>,
): void {
  mesh.updateWorldMatrix(true, false);
  const geo = cloneToNonIndexed(mesh, disposables);
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const uvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);

  const tmp = new THREE.Vector3();
  const triS = [0, 0, 0];
  const triU = [0, 0, 0];
  const triX = [0, 0, 0];
  const triZ = [0, 0, 0];
  const triBy = [0, 0, 0];

  for (let i = 0; i < count; i += 3) {
    const triLen = Math.min(3, count - i);
    for (let k = 0; k < triLen; k++) {
      tmp.fromBufferAttribute(posAttr, i + k).applyMatrix4(mesh.matrixWorld);
      const { s, dIn, by } = evalOvalSD(tmp.x, tmp.z);
      triS[k] = s;
      triU[k] = clamp01(Math.hypot(Math.max(0, dIn), Math.max(0, tmp.y)) / FT_TRACK_WIDTH);
      triX[k] = tmp.x;
      triZ[k] = tmp.z;
      triBy[k] = by;
    }

    if (triLen === 3) {
      const minS = Math.min(triS[0], triS[1], triS[2]);
      const maxS = Math.max(triS[0], triS[1], triS[2]);
      if (maxS - minS > FT_TOTAL_LEN * 0.5) {
        for (let k = 0; k < 3; k++) {
          if (triS[k] < FT_TOTAL_LEN * 0.5) triS[k] += FT_TOTAL_LEN;
        }
      }
    }

    for (let k = 0; k < triLen; k++) {
      const idx = i + k;
      const u = triU[k];
      const v = (triS[k] / FT_TOTAL_LEN) * FT_V_REPEATS;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      // Subtle macro corner-wear & moisture variation so the 402m loop never feels repetitive
      const cornerFactor = smoothstep(20, 46, Math.abs(triBy[k])) * (1 - smoothstep(0.55, 0.85, u));
      const macroWave =
        Math.sin(triX[k] * 0.068 + triZ[k] * 0.041) * 0.5 +
        Math.cos(triZ[k] * 0.089 - triX[k] * 0.032) * 0.5;
      const shade = Math.max(0.84, Math.min(1.04, 0.97 + macroWave * 0.055 - cornerFactor * 0.075));
      // Warm dry patches slightly, cool damp corner blue-groove slightly
      colors[idx * 3] = Math.min(1.05, shade * (1.015 - cornerFactor * 0.015));
      colors[idx * 3 + 1] = shade;
      colors[idx * 3 + 2] = Math.min(1.05, shade * (0.985 + cornerFactor * 0.012));
    }
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function applyPlanarWorldUVs(
  mesh: THREE.Mesh,
  tileMeters: number,
  disposables: Array<{ dispose: () => void }>,
): void {
  mesh.updateWorldMatrix(true, false);
  const geo = cloneToNonIndexed(mesh, disposables);
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const uvs = new Float32Array(posAttr.count * 2);
  const tmp = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    tmp.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
    uvs[i * 2] = tmp.x / tileMeters;
    uvs[i * 2 + 1] = tmp.z / tileMeters;
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function buildNormalDataTextureFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = wrapS === THREE.RepeatWrapping ? (x - 1 + size) % size : Math.max(0, x - 1);
      const xp = wrapS === THREE.RepeatWrapping ? (x + 1) % size : Math.min(size - 1, x + 1);

      const tl = height[ym * size + xm];
      const tc = height[ym * size + x];
      const tr = height[ym * size + xp];
      const ml = height[y * size + xm];
      const mr = height[y * size + xp];
      const bl = height[yp * size + xm];
      const bc = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildDirtTrackMaterial(
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.MeshStandardMaterial {
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  const fieldSize = 512;
  const albedoSize = 1024;
  const height = new Float32Array(fieldSize * fieldSize);
  const roughData = new Uint8Array(fieldSize * fieldSize * 4);

  // Precompute sweeping periodic-in-V tire rut tracks across the groove & mid-track
  const rutSpecs = [
    { u: 0.13, w: 0.022, amp: 0.008, phase: 0.0, freq: 1, depth: 0.24 },
    { u: 0.19, w: 0.028, amp: 0.011, phase: 1.4, freq: 1, depth: 0.30 },
    { u: 0.26, w: 0.025, amp: 0.014, phase: 2.8, freq: 2, depth: 0.28 },
    { u: 0.33, w: 0.029, amp: 0.010, phase: 4.1, freq: 1, depth: 0.25 },
    { u: 0.41, w: 0.026, amp: 0.015, phase: 5.0, freq: 2, depth: 0.21 },
    { u: 0.50, w: 0.023, amp: 0.016, phase: 0.7, freq: 1, depth: 0.17 },
    { u: 0.60, w: 0.025, amp: 0.014, phase: 3.3, freq: 2, depth: 0.15 },
    { u: 0.69, w: 0.022, amp: 0.012, phase: 2.0, freq: 1, depth: 0.13 },
  ];

  // Shared clod/pebble field (seamless in V)
  const rand = mulberry32(261402);
  const clods: Array<{ u: number; v: number; r: number; h: number; dark: boolean }> = [];
  for (let i = 0; i < 620; i++) {
    // Concentrate loose dirt clods & pebbles in mid-track & outer cushion (u = 0.52..0.97)
    const p = rand();
    const u =
      p < 0.18
        ? 0.04 + rand() * 0.40
        : p < 0.48
          ? 0.44 + rand() * 0.32
          : 0.75 + rand() * 0.22;
    const v = rand();
    const isCushion = u > 0.75;
    const r = isCushion ? 0.0028 + rand() * 0.0068 : 0.0018 + rand() * 0.0042;
    const h = isCushion ? 0.24 + rand() * 0.34 : 0.12 + rand() * 0.2;
    clods.push({ u, v, r, h, dark: rand() < 0.38 });
  }

  for (let y = 0; y < fieldSize; y++) {
    const v = y / fieldSize;
    const vRad = v * Math.PI * 2;
    for (let x = 0; x < fieldSize; x++) {
      const u = x / fieldSize;

      const coarse = fbmPeriodic(u, v, 8, 6, 3, false, 101);
      const mid = fbmPeriodic(u, v, 24, 16, 2, false, 307);
      const fine = valueNoisePeriodic(u, v, 96, 64, false, 719);

      // Sweeping tire ruts in groove + mid
      let rut = 0;
      for (let r = 0; r < rutSpecs.length; r++) {
        const rs = rutSpecs[r];
        const center = rs.u + Math.sin(vRad * rs.freq + rs.phase) * rs.amp;
        const dist = (u - center) / rs.w;
        if (Math.abs(dist) < 2.2) {
          const trough = Math.exp(-dist * dist * 2.4);
          const ridge = Math.exp(-Math.pow(Math.abs(dist) - 1.15, 2) * 5.0) * 0.42;
          rut += (ridge - trough) * rs.depth;
        }
      }

      // Subtle tractor-harrow grooming lines in mid-track (u=0.40..0.78)
      const harrowMask = smoothstep(0.36, 0.46, u) * (1 - smoothstep(0.74, 0.85, u));
      const harrow = Math.sin((u * 92 + mid * 2.6) * Math.PI) * 0.055 * harrowMask;

      // Outer loose cushion berm buildup (u=0.76..0.99)
      const cushionMask = smoothstep(0.74, 0.86, u);
      const berm =
        cushionMask *
        (0.18 + coarse * 0.28 + mid * 0.18 + Math.sin(vRad * 2 + u * 26) * 0.045);

      const h =
        0.48 +
        (coarse - 0.5) * 0.16 +
        (mid - 0.5) * 0.12 +
        (fine - 0.5) * 0.08 +
        rut * 0.34 +
        harrow +
        berm;

      height[y * fieldSize + x] = clamp01(h);

      // Roughness profile: damp blue-groove sheen -> dry matte outer cushion
      let baseRough = 0.88;
      if (u < 0.05) {
        baseRough = 0.91;
      } else if (u < 0.44) {
        // Dark moist packed racing groove
        const grooveT = smoothstep(0.05, 0.16, u) * (1 - smoothstep(0.34, 0.46, u));
        baseRough = lerp(0.84, 0.62, grooveT);
      } else if (u < 0.76) {
        baseRough = lerp(0.82, 0.92, smoothstep(0.44, 0.76, u));
      } else {
        baseRough = lerp(0.93, 0.99, smoothstep(0.76, 0.96, u));
      }
      // Subtle extra sheen right inside compacted rut troughs
      if (rut < -0.05) baseRough -= 0.06;
      const rVal = clamp01(baseRough + (mid - 0.5) * 0.10 + (fine - 0.5) * 0.06);
      const rByte = Math.round(rVal * 255);
      const idx = (y * fieldSize + x) * 4;
      roughData[idx] = rByte;
      roughData[idx + 1] = rByte;
      roughData[idx + 2] = rByte;
      roughData[idx + 3] = 255;
    }
  }

  // Stamp dirt clod bumps into the heightfield (wrapping smoothly in V)
  for (let i = 0; i < clods.length; i++) {
    const c = clods[i];
    const cx = Math.floor(c.u * fieldSize);
    const cy = Math.floor(c.v * fieldSize);
    const rad = Math.max(1, Math.ceil(c.r * fieldSize));
    for (let dy = -rad; dy <= rad; dy++) {
      const py = (cy + dy + fieldSize) % fieldSize;
      for (let dx = -rad; dx <= rad; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= fieldSize) continue;
        const d2 = (dx * dx + dy * dy) / (rad * rad);
        if (d2 >= 1) continue;
        const bump = (1 - d2) * c.h;
        height[py * fieldSize + px] = clamp01(height[py * fieldSize + px] + bump);
      }
    }
  }

  // Build synchronized 1024x1024 Albedo CanvasTexture
  const canvas = document.createElement('canvas');
  canvas.width = albedoSize;
  canvas.height = albedoSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = ctx.createImageData(albedoSize, albedoSize);
    const px = imgData.data;

    for (let y = 0; y < albedoSize; y++) {
      const v = y / albedoSize;
      const vRad = v * Math.PI * 2;
      for (let x = 0; x < albedoSize; x++) {
        const u = x / albedoSize;

        const coarse = fbmPeriodic(u, v, 8, 6, 3, false, 101);
        const mid = fbmPeriodic(u, v, 24, 16, 2, false, 307);
        const fine = valueNoisePeriodic(u, v, 112, 80, false, 719);

        // Base rich terracotta-umber dirt oval cross-track gradient
        let r: number;
        let g: number;
        let b: number;

        if (u < 0.06) {
          // Inner dusty shoulder
          const t = smoothstep(0.0, 0.06, u);
          r = lerp(124, 72, t);
          g = lerp(84, 44, t);
          b = lerp(54, 27, t);
        } else if (u < 0.44) {
          // Dark moist packed "blue-groove" racing lane
          const t = smoothstep(0.06, 0.44, u);
          const centerDip = Math.sin(t * Math.PI);
          r = lerp(86, 62, centerDip);
          g = lerp(52, 36, centerDip);
          b = lerp(31, 22, centerDip);
        } else if (u < 0.76) {
          // Mid-track groomed reddish-ochre clay
          const t = smoothstep(0.44, 0.76, u);
          r = lerp(108, 146, t);
          g = lerp(66, 91, t);
          b = lerp(39, 55, t);
        } else if (u < 0.95) {
          // Loose fluffy outer cushion
          const t = smoothstep(0.76, 0.95, u);
          r = lerp(146, 178, t);
          g = lerp(91, 118, t);
          b = lerp(55, 74, t);
        } else {
          // Outer wall berm shadow
          const t = smoothstep(0.95, 1.0, u);
          r = lerp(170, 82, t);
          g = lerp(110, 48, t);
          b = lerp(68, 28, t);
        }

        // Sweeping dark rubbered & damp broadslide tire ruts
        let rutShade = 0;
        for (let k = 0; k < rutSpecs.length; k++) {
          const rs = rutSpecs[k];
          const center = rs.u + Math.sin(vRad * rs.freq + rs.phase) * rs.amp;
          const dist = (u - center) / rs.w;
          if (Math.abs(dist) < 2.1) {
            const trough = Math.exp(-dist * dist * 2.5);
            const lip = Math.exp(-Math.pow(Math.abs(dist) - 1.15, 2) * 5.0);
            rutShade += (-trough * 0.24 + lip * 0.10) * rs.depth * 2.4;
          }
        }

        // Tractor-harrow drag lines across mid track
        const harrowMask = smoothstep(0.36, 0.46, u) * (1 - smoothstep(0.74, 0.85, u));
        const harrowShade = Math.sin((u * 92 + mid * 2.6) * Math.PI) * 0.045 * harrowMask;

        // Soil grain & moisture patches
        const grain = (coarse - 0.5) * 0.22 + (mid - 0.5) * 0.16 + (fine - 0.5) * 0.14;
        const mul = Math.max(0.58, Math.min(1.32, 1.0 + grain + rutShade + harrowShade));
        r *= mul;
        g *= mul;
        b *= mul;

        // Weathered white chalk pole-line stripe (u = 0.020..0.036) with dirt scuffs
        if (u > 0.018 && u < 0.039) {
          const edge = smoothstep(0.018, 0.022, u) * (1 - smoothstep(0.034, 0.039, u));
          const scuff = smoothstep(0.28, 0.72, mid * 0.7 + fine * 0.3);
          const chalkAlpha = edge * (0.48 + 0.34 * scuff);
          r = lerp(r, 226, chalkAlpha);
          g = lerp(g, 220, chalkAlpha);
          b = lerp(b, 208, chalkAlpha);
        }

        const idx = (y * albedoSize + x) * 4;
        px[idx] = Math.max(0, Math.min(255, Math.round(r)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        px[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    // Paint loose clay clods & fine gravel specks seamlessly in V
    for (let i = 0; i < clods.length; i++) {
      const c = clods[i];
      const cx = c.u * albedoSize;
      const cy = c.v * albedoSize;
      const rx = c.r * albedoSize * (0.9 + (i % 3) * 0.25);
      const ry = c.r * albedoSize * (0.7 + ((i + 1) % 3) * 0.28);
      ctx.fillStyle = c.dark ? 'rgba(54, 30, 16, 0.58)' : 'rgba(196, 138, 88, 0.48)';
      for (const dy of [0, -albedoSize, albedoSize]) {
        const yy = cy + dy;
        if (yy < -20 || yy > albedoSize + 20) continue;
        ctx.beginPath();
        ctx.ellipse(cx, yy, rx, ry, (i * 1.13) % Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Extra fine soil grit scatter
    for (let i = 0; i < 2600; i++) {
      const gx = rand() * albedoSize;
      const gy = rand() * albedoSize;
      const gr = 0.7 + rand() * 1.9;
      ctx.fillStyle =
        rand() < 0.5 ? 'rgba(42, 23, 12, 0.32)' : 'rgba(202, 146, 98, 0.26)';
      ctx.fillRect(gx, gy, gr, gr);
    }
  }

  const albedoTex = new THREE.CanvasTexture(canvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.ClampToEdgeWrapping;
  albedoTex.wrapT = THREE.RepeatWrapping;
  albedoTex.anisotropy = anisotropy;
  albedoTex.needsUpdate = true;

  const normalTex = buildNormalDataTextureFromHeight(
    height,
    fieldSize,
    1.95,
    THREE.ClampToEdgeWrapping,
    THREE.RepeatWrapping,
    anisotropy,
  );

  const roughTex = new THREE.DataTexture(roughData, fieldSize, fieldSize, THREE.RGBAFormat);
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.wrapS = THREE.ClampToEdgeWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.anisotropy = anisotropy;
  roughTex.generateMipmaps = true;
  roughTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughTex.magFilter = THREE.LinearFilter;
  roughTex.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    name: 'Mat_FT_Dirt_Realistic',
    map: albedoTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: roughTex,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    side: THREE.DoubleSide,
  });

  disposables.push(albedoTex, normalTex, roughTex, mat);
  return mat;
}

function buildApronMaterial(
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.MeshStandardMaterial {
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  const size = 512;
  const height = new Float32Array(size * size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const coarse = fbmPeriodic(u, v, 6, 6, 3, true, 503);
      const mid = fbmPeriodic(u, v, 20, 20, 2, true, 617);
      const fine = valueNoisePeriodic(u, v, 80, 80, true, 829);
      height[y * size + x] = clamp01(0.5 + (coarse - 0.5) * 0.25 + (mid - 0.5) * 0.22 + (fine - 0.5) * 0.2);
    }
  }

  if (ctx) {
    const imgData = ctx.createImageData(size, size);
    const px = imgData.data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const coarse = fbmPeriodic(u, v, 6, 6, 3, true, 503);
        const mid = fbmPeriodic(u, v, 20, 20, 2, true, 617);
        const fine = valueNoisePeriodic(u, v, 80, 80, true, 829);
        const n = 0.86 + coarse * 0.18 + (mid - 0.5) * 0.14 + (fine - 0.5) * 0.12;
        const idx = (y * size + x) * 4;
        px[idx] = Math.min(255, Math.round(134 * n));
        px[idx + 1] = Math.min(255, Math.round(123 * n));
        px[idx + 2] = Math.min(255, Math.round(108 * n));
        px[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const rand = mulberry32(8191);
    for (let i = 0; i < 1400; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const gr = 0.8 + rand() * 2.2;
      ctx.fillStyle = rand() < 0.55 ? 'rgba(78, 70, 62, 0.35)' : 'rgba(176, 162, 142, 0.32)';
      ctx.fillRect(gx, gy, gr, gr);
    }
  }

  const albedoTex = new THREE.CanvasTexture(canvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.RepeatWrapping;
  albedoTex.wrapT = THREE.RepeatWrapping;
  albedoTex.anisotropy = anisotropy;
  albedoTex.needsUpdate = true;

  const normalTex = buildNormalDataTextureFromHeight(
    height,
    size,
    1.5,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    anisotropy,
  );

  const mat = new THREE.MeshStandardMaterial({
    name: 'Mat_FT_Apron_Realistic',
    map: albedoTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  disposables.push(albedoTex, normalTex, mat);
  return mat;
}

function buildInfieldGrassMaterial(
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.MeshStandardMaterial {
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  const size = 512;
  const height = new Float32Array(size * size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const coarse = fbmPeriodic(u, v, 5, 5, 3, true, 911);
      const mid = fbmPeriodic(u, v, 18, 18, 2, true, 977);
      const fine = valueNoisePeriodic(u, v, 84, 84, true, 1031);
      height[y * size + x] = clamp01(0.5 + (coarse - 0.5) * 0.18 + (mid - 0.5) * 0.22 + (fine - 0.5) * 0.28);
    }
  }

  if (ctx) {
    const imgData = ctx.createImageData(size, size);
    const px = imgData.data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const coarse = fbmPeriodic(u, v, 5, 5, 3, true, 911);
        const mid = fbmPeriodic(u, v, 18, 18, 2, true, 977);
        const fine = valueNoisePeriodic(u, v, 84, 84, true, 1031);
        const dryPatch = smoothstep(0.58, 0.85, coarse);
        const rBase = lerp(66, 114, dryPatch);
        const gBase = lerp(98, 112, dryPatch);
        const bBase = lerp(46, 62, dryPatch);
        const mod = 0.84 + mid * 0.22 + (fine - 0.5) * 0.18;
        const idx = (y * size + x) * 4;
        px[idx] = Math.min(255, Math.round(rBase * mod));
        px[idx + 1] = Math.min(255, Math.round(gBase * mod));
        px[idx + 2] = Math.min(255, Math.round(bBase * mod));
        px[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const rand = mulberry32(4321);
    for (let i = 0; i < 1800; i++) {
      const bx = rand() * size;
      const by = rand() * size;
      ctx.fillStyle =
        rand() < 0.5 ? 'rgba(48, 72, 30, 0.35)' : 'rgba(134, 146, 78, 0.28)';
      ctx.fillRect(bx, by, 1 + rand() * 1.4, 2 + rand() * 3.0);
    }
  }

  const albedoTex = new THREE.CanvasTexture(canvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.RepeatWrapping;
  albedoTex.wrapT = THREE.RepeatWrapping;
  albedoTex.anisotropy = anisotropy;
  albedoTex.needsUpdate = true;

  const normalTex = buildNormalDataTextureFromHeight(
    height,
    size,
    1.15,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    anisotropy,
  );

  const mat = new THREE.MeshStandardMaterial({
    name: 'Mat_FT_Infield_Realistic',
    map: albedoTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  disposables.push(albedoTex, normalTex, mat);
  return mat;
}

export function upgradeFlatTrackSurfaces(
  sceneRoot: THREE.Object3D,
  maxAnisotropy: number,
): {
  preserveMaterialNames: string[];
  dispose: () => void;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const dirtMat = buildDirtTrackMaterial(maxAnisotropy, disposables);
  const apronMat = buildApronMaterial(maxAnisotropy, disposables);
  const infieldMat = buildInfieldGrassMaterial(maxAnisotropy, disposables);

  sceneRoot.updateMatrixWorld(true);
  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const lower = (obj.name || '').toLowerCase();
    if (lower === 'ft_track_surface' || lower.includes('ft_track_surface')) {
      applyOvalUVsAndVertexColors(obj, disposables);
      obj.material = dirtMat;
      obj.castShadow = false;
      obj.receiveShadow = true;
    } else if (lower === 'ft_inner_apron' || lower.includes('ft_inner_apron')) {
      applyPlanarWorldUVs(obj, 6.0, disposables);
      obj.material = apronMat;
      obj.castShadow = false;
      obj.receiveShadow = true;
    } else if (lower === 'ft_infield_floor' || lower.includes('ft_infield_floor')) {
      applyPlanarWorldUVs(obj, 7.5, disposables);
      obj.material = infieldMat;
      obj.castShadow = false;
      obj.receiveShadow = true;
    }
  });

  return {
    preserveMaterialNames: [...FT_REALISTIC_MATERIAL_NAMES],
    dispose: () => {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i].dispose();
      }
    },
  };
}
