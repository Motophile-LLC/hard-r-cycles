/**
 * Deterministic dense forest placement generator for all 3 arenas:
 * - Nashville GP (`laguna_seca`): dense oak/pine/maple groves + understory shrubs on hillsides
 * - 1/4-Mile Dirt Track (`flat_track`): dense perimeter forest belts around oval & foothills
 * - Back Stunt Lot (`stunt_lot`): distant outer treeline framing warehouses & horizon
 *
 * Outputs `src/features/stunt-lot/trackForestData.ts`.
 * Coordinate convention: Three.js Y-up (x = bx, y = bz, z = -by).
 */
import fs from 'node:fs';
import path from 'node:path';

const SITE_ROOT = 'D:\\HardRCyclessite';
const LAGUNA_DATA_PATH = path.join(SITE_ROOT, 'blender', 'data', 'laguna_seca_real.json');
const OUT_TS_PATH = path.join(SITE_ROOT, 'src', 'features', 'stunt-lot', 'trackForestData.ts');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function sampleGridBilinear(grid, n, tx, ty) {
  const fx = Math.max(0, Math.min(n - 1.0001, tx * (n - 1)));
  const fy = Math.max(0, Math.min(n - 1.0001, ty * (n - 1)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const dx = fx - x0;
  const dy = fy - y0;
  const z00 = grid[y0 * n + x0];
  const z10 = grid[y0 * n + x0 + 1];
  const z01 = grid[(y0 + 1) * n + x0];
  const z11 = grid[(y0 + 1) * n + x0 + 1];
  const za = z00 * (1 - dx) + z10 * dx;
  const zb = z01 * (1 - dx) + z11 * dx;
  return za * (1 - dy) + zb * dy;
}

function inBox(x, y, cx, cy, w, d, margin = 0) {
  return Math.abs(x - cx) <= w * 0.5 + margin && Math.abs(y - cy) <= d * 0.5 + margin;
}

function checkSpacing(list, x, y, minDist) {
  const d2 = minDist * minDist;
  for (let i = 0; i < list.length; i++) {
    const dx = x - list[i].bx;
    const dy = y - list[i].by;
    if (dx * dx + dy * dy < d2) return false;
  }
  return true;
}

function pickSpecies(rand) {
  const r = rand();
  if (r < 0.4) return 'oak';
  if (r < 0.75) return 'pine';
  return 'maple';
}

function buildNashvilleForest() {
  const data = JSON.parse(fs.readFileSync(LAGUNA_DATA_PATH, 'utf8'));
  const tgrid = data.terrainGrid;
  const track = data.track;
  const pit = data.pitLane || [];
  const rand = mulberry32(261084);

  function evalTerrainZ(x, y) {
    const tx = Math.max(0, Math.min(1, (x - tgrid.minX) / (tgrid.maxX - tgrid.minX)));
    const ty = Math.max(0, Math.min(1, (y - tgrid.minY) / (tgrid.maxY - tgrid.minY)));
    const zRaw = sampleGridBilinear(tgrid.z, tgrid.n, tx, ty);
    let bestD = 1e9;
    let bestTz = zRaw;
    for (let i = 0; i < track.length; i++) {
      const p = track[i];
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < bestD) {
        bestD = d;
        bestTz = p.z;
      }
    }
    if (bestD < 33) return { z: bestTz - 2.85, d: bestD };
    if (bestD < 79) {
      const tb = (bestD - 33) / 46;
      const sb = tb * tb * (3 - 2 * tb);
      return { z: (bestTz - 2.85) * (1 - sb) + zRaw * sb, d: bestD };
    }
    return { z: zRaw, d: bestD };
  }

  function minPitDist(x, y) {
    let best = 1e9;
    for (let i = 0; i < pit.length; i++) {
      const d = Math.hypot(x - pit[i].x, y - pit[i].y);
      if (d < best) best = d;
    }
    return best;
  }

  function isExcluded(x, y, isBush) {
    const trackClear = isBush ? 25 : 28;
    const { d } = evalTerrainZ(x, y);
    if (d < trackClear || d > 220) return true;
    if (minPitDist(x, y) < (isBush ? 20 : 23)) return true;
    // Downtown Nashville skyline core + midrise ring (bx=435, by=20)
    if (inBox(x, y, 435, 20, 310, 290, 15)) return true;
    // Grand Music City Rotunda Dome (545, -145)
    if (Math.hypot(x - 545, y + 145) < 55) return true;
    // Music Row studio clusters
    if (inBox(x, y, 210, -252, 140, 48, 16)) return true;
    if (inBox(x, y, -108, 16, 48, 155, 16)) return true;
    // Lower Broadway honky-tonk area (near pit midpoint)
    if (pit.length >= 24) {
      const pm = pit[Math.floor(pit.length / 2)];
      if (Math.hypot(x - pm.x, y - pm.y) < 88) return true;
    }
    // Cumberland River channel across North valley edge
    if (y > 430 && y < 615) return true;
    // Keep slightly inside terrain grid edge
    if (x < tgrid.minX + 22 || x > tgrid.maxX - 22 || y < tgrid.minY + 22 || y > tgrid.maxY - 22) {
      return true;
    }
    return false;
  }

  // Grove seeds around hillsides (Andretti, Turn 5, Rahal, Corkscrew, Rainey, Turn 11, park slopes)
  const trees = [];
  const bushes = [];
  const groveCenters = [
    [-125, -245, 75],
    [-40, -355, 75],
    [125, -365, 85],
    [290, -360, 80],
    [185, -110, 65],
    [190, 125, 65],
    [40, 110, 70],
    [-105, 195, 75],
    [95, 295, 80],
    [245, 360, 85],
    [435, 355, 90],
    [605, 315, 85],
    [790, 210, 80],
    [825, 25, 75],
    [835, -155, 80],
    [810, -335, 85],
    [695, -455, 85],
    [540, -495, 85],
    [355, -520, 85],
    [420, -645, 85],
    [220, -610, 80],
    [660, 95, 65],
    [640, -330, 70],
    [460, -295, 65],
  ];

  // Phase 1: dense clustered groves
  for (const [gx, gy, radius] of groveCenters) {
    let attempts = 0;
    let added = 0;
    const goal = 12;
    while (added < goal && attempts < 140) {
      attempts++;
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * radius;
      const x = gx + Math.cos(ang) * dist;
      const y = gy + Math.sin(ang) * dist;
      if (isExcluded(x, y, false)) continue;
      if (!checkSpacing(trees, x, y, 11.5)) continue;
      const { z } = evalTerrainZ(x, y);
      const species = pickSpecies(rand);
      const sXZ =
        species === 'pine' ? 0.85 + rand() * 0.55 : species === 'oak' ? 0.85 + rand() * 0.5 : 0.8 + rand() * 0.45;
      const sY = sXZ * (0.9 + rand() * 0.25);
      trees.push({ species, bx: x, by: y, bz: z - 0.55, sXZ, sY, rotY: rand() * Math.PI * 2 });
      added++;
    }
  }

  // Phase 2: fill additional hillside scatter to reach ~260 tall trees
  let fillAttempts = 0;
  while (trees.length < 260 && fillAttempts < 4000) {
    fillAttempts++;
    const x = tgrid.minX + 25 + rand() * (tgrid.maxX - tgrid.minX - 50);
    const y = tgrid.minY + 25 + rand() * (tgrid.maxY - tgrid.minY - 50);
    if (isExcluded(x, y, false)) continue;
    if (!checkSpacing(trees, x, y, 13.0)) continue;
    const { z } = evalTerrainZ(x, y);
    const species = pickSpecies(rand);
    const sXZ = 0.85 + rand() * 0.5;
    const sY = sXZ * (0.92 + rand() * 0.22);
    trees.push({ species, bx: x, by: y, bz: z - 0.55, sXZ, sY, rotY: rand() * Math.PI * 2 });
  }

  // Phase 3: tuck ~120 understory shrubs around tree bases & grove edges
  let bushAttempts = 0;
  while (bushes.length < 120 && bushAttempts < 2500) {
    bushAttempts++;
    const anchor = trees[Math.floor(rand() * trees.length)];
    const ang = rand() * Math.PI * 2;
    const dist = 4.5 + rand() * 9.5;
    const x = anchor.bx + Math.cos(ang) * dist;
    const y = anchor.by + Math.sin(ang) * dist;
    if (isExcluded(x, y, true)) continue;
    if (!checkSpacing(bushes, x, y, 7.5)) continue;
    const { z } = evalTerrainZ(x, y);
    const sXZ = 0.9 + rand() * 0.65;
    const sY = sXZ * (0.85 + rand() * 0.3);
    bushes.push({ species: 'bush', bx: x, by: y, bz: z - 0.35, sXZ, sY, rotY: rand() * Math.PI * 2 });
  }

  return packArena(trees, bushes);
}

function buildFlatTrackForest() {
  const rand = mulberry32(40214);
  const trees = [];
  const bushes = [];
  const halfS = 33.0;
  const rOuter = 61.0;

  // Stadium oval distance from inner spine segment (0, -33)..(0, +33)
  function stadiumDist(x, y) {
    const cy = Math.max(-halfS, Math.min(halfS, y));
    return Math.hypot(x, y - cy);
  }

  const floodlights = [
    [66, -34], [66, 34], [30, 92], [-30, 92],
    [-68, 34], [-68, -34], [-30, -92], [30, -92],
  ];

  function isExcluded(x, y, isBush) {
    const sd = stadiumDist(x, y);
    if (sd < rOuter + (isBush ? 15.0 : 18.0)) return true;
    const rCenter = Math.hypot(x, y);
    if (rCenter > 159.0) return true;
    // Grandstand + entry apron along east front straight
    if (x >= 55 && x <= 96 && Math.abs(y) <= 40) return true;
    // Clear around all 8 floodlight towers
    for (const [fx, fy] of floodlights) {
      if (Math.hypot(x - fx, y - fy) < 10.5) return true;
    }
    return false;
  }

  let attempts = 0;
  while (trees.length < 145 && attempts < 4500) {
    attempts++;
    const ang = rand() * Math.PI * 2;
    const r = 76 + rand() * 83;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (isExcluded(x, y, false)) continue;
    if (!checkSpacing(trees, x, y, 10.5)) continue;
    const species = pickSpecies(rand);
    const sXZ =
      species === 'pine' ? 0.85 + rand() * 0.5 : species === 'oak' ? 0.85 + rand() * 0.45 : 0.8 + rand() * 0.4;
    const sY = sXZ * (0.9 + rand() * 0.25);
    trees.push({ species, bx: x, by: y, bz: -0.22, sXZ, sY, rotY: rand() * Math.PI * 2 });
  }

  let bAttempts = 0;
  while (bushes.length < 75 && bAttempts < 2500) {
    bAttempts++;
    const anchor = trees[Math.floor(rand() * trees.length)];
    const ang = rand() * Math.PI * 2;
    const dist = 3.8 + rand() * 7.5;
    const x = anchor.bx + Math.cos(ang) * dist;
    const y = anchor.by + Math.sin(ang) * dist;
    if (isExcluded(x, y, true)) continue;
    if (!checkSpacing(bushes, x, y, 6.2)) continue;
    const sXZ = 0.9 + rand() * 0.6;
    const sY = sXZ * (0.85 + rand() * 0.3);
    bushes.push({ species: 'bush', bx: x, by: y, bz: -0.18, sXZ, sY, rotY: rand() * Math.PI * 2 });
  }

  return packArena(trees, bushes);
}

function buildStuntLotForest() {
  const rand = mulberry32(112112);
  const trees = [];
  const bushes = [];

  // Exact perimeter industrial warehouses + water tower from build_stunt_lot_master.py
  const obstacles = [
    [-78, 22, 20, 44],   // west_main
    [-76, -16, 18, 22],  // west_south
    [-34, 108, 36, 18],  // nw_depot
    [12, 112, 34, 20],   // n_factory
    [54, 108, 28, 18],   // ne_warehouse
    [78, 42, 20, 38],    // east_hangar
    [76, -14, 18, 24],   // east_south
    [38, 104, 12, 12],   // water tower footprint
  ];

  function isExcluded(x, y, isBush) {
    const pad = isBush ? 5.5 : 8.5;
    // Playable lot + Hard R shop building footprint (keep open south entrance clear)
    if (x > -64 && x < 64 && y > -46 && y < 90) return true;
    // South of shop frontage stays open for camera/skyline
    if (y < -40) return true;
    // Inside foothill ring centered at (0, 26), r_in = 132
    if (Math.hypot(x, y - 26) > 128) return true;
    for (const [cx, cy, w, d] of obstacles) {
      if (inBox(x, y, cx, cy, w, d, pad)) return true;
    }
    return false;
  }

  let attempts = 0;
  while (trees.length < 55 && attempts < 3000) {
    attempts++;
    const x = -126 + rand() * 252;
    const y = -38 + rand() * 188;
    if (isExcluded(x, y, false)) continue;
    if (!checkSpacing(trees, x, y, 10.0)) continue;
    const species = pickSpecies(rand);
    const sXZ = 0.8 + rand() * 0.45;
    const sY = sXZ * (0.92 + rand() * 0.25);
    trees.push({ species, bx: x, by: y, bz: -0.2, sXZ, sY, rotY: rand() * Math.PI * 2 });
  }

  let bAttempts = 0;
  while (bushes.length < 30 && bAttempts < 1800) {
    bAttempts++;
    const anchor = trees[Math.floor(rand() * trees.length)];
    const ang = rand() * Math.PI * 2;
    const dist = 3.5 + rand() * 7.0;
    const x = anchor.bx + Math.cos(ang) * dist;
    const y = anchor.by + Math.sin(ang) * dist;
    if (isExcluded(x, y, true)) continue;
    if (!checkSpacing(bushes, x, y, 5.5)) continue;
    const sXZ = 0.9 + rand() * 0.55;
    const sY = sXZ * (0.85 + rand() * 0.25);
    bushes.push({ species: 'bush', bx: x, by: y, bz: -0.16, sXZ, sY, rotY: rand() * Math.PI * 2 });
  }

  return packArena(trees, bushes);
}

function packArena(trees, bushes) {
  const out = { oak: [], pine: [], maple: [], bush: [] };
  for (const t of trees) {
    // Blender (bx, by, bz) -> Three.js (x = bx, y = bz, z = -by)
    out[t.species].push([
      round2(t.bx),
      round2(t.bz),
      round2(-t.by),
      round2(t.sXZ),
      round2(t.sY),
      round2(t.rotY),
    ]);
  }
  for (const b of bushes) {
    out.bush.push([
      round2(b.bx),
      round2(b.bz),
      round2(-b.by),
      round2(b.sXZ),
      round2(b.sY),
      round2(b.rotY),
    ]);
  }
  return out;
}

function formatArena(name, spec) {
  const lines = [`  ${name}: {`];
  for (const sp of ['oak', 'pine', 'maple', 'bush']) {
    const arr = spec[sp];
    lines.push(`    ${sp}: [`);
    for (let i = 0; i < arr.length; i += 4) {
      const chunk = arr
        .slice(i, i + 4)
        .map((t) => `[${t.join(',')}]`)
        .join(', ');
      lines.push(`      ${chunk},`);
    }
    lines.push(`    ],`);
  }
  lines.push(`  },`);
  return lines.join('\n');
}

const stunt = buildStuntLotForest();
const flat = buildFlatTrackForest();
const laguna = buildNashvilleForest();

const summary = (label, s) => {
  const total = s.oak.length + s.pine.length + s.maple.length + s.bush.length;
  console.log(
    `${label}: oak=${s.oak.length}, pine=${s.pine.length}, maple=${s.maple.length}, bush=${s.bush.length}, total=${total}`,
  );
};
summary('stunt_lot', stunt);
summary('flat_track', flat);
summary('laguna_seca', laguna);

const ts = `/**
 * Auto-generated by scripts/generate-track-forests.mjs — deterministic seeded forest layouts.
 * Tuple format: [threeX, threeY, threeZ, scaleXZ, scaleY, rotY] (Three.js Y-up).
 */
import type { StuntArenaId } from '@/data/modelRegistry';

export type TreeSpeciesId = 'oak' | 'pine' | 'maple' | 'bush';
export type TreeInstanceTuple = readonly [number, number, number, number, number, number];
export type ArenaForestSpec = Record<TreeSpeciesId, ReadonlyArray<TreeInstanceTuple>>;

export const ARENA_FORESTS: Record<StuntArenaId, ArenaForestSpec> = {
${formatArena('stunt_lot', stunt)}
${formatArena('flat_track', flat)}
${formatArena('laguna_seca', laguna)}
};
`;

fs.writeFileSync(OUT_TS_PATH, ts, 'utf8');
console.log(`WROTE ${OUT_TS_PATH} (${fs.statSync(OUT_TS_PATH).size} bytes)`);
