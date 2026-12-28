'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const CLOD_PALETTE = [
  '#3a2113',
  '#4d2d18',
  '#653a1e',
  '#7c4927',
  '#945c34',
  '#50301a',
] as const;

const GRIT_PALETTE = [
  '#341d10',
  '#523019',
  '#6f4223',
  '#8c5731',
  '#b38257',
  '#482916',
] as const;

interface ChunkSlot {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  groundY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  bounced: boolean;
}

interface SpraySlot {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotZ: number;
  angVelZ: number;
  age: number;
  life: number;
  groundY: number;
  baseScale: number;
  maxOpacity: number;
}

function createChunkSlot(): ChunkSlot {
  return {
    pos: new THREE.Vector3(0, -40, 0),
    vel: new THREE.Vector3(),
    rot: new THREE.Euler(),
    angVel: new THREE.Vector3(),
    age: 99,
    life: 0.6,
    groundY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    bounced: false,
  };
}

function createSpraySlot(): SpraySlot {
  return {
    pos: new THREE.Vector3(0, -40, 0),
    vel: new THREE.Vector3(),
    rotZ: 0,
    angVelZ: 0,
    age: 99,
    life: 0.4,
    groundY: 0,
    baseScale: 0.7,
    maxOpacity: 0.16,
  };
}

function randomSignedRange(min: number, max: number): number {
  const mag = min + Math.random() * (max - min);
  return Math.random() < 0.5 ? -mag : mag;
}

function buildClodGeometry(radius: number, seedOffset: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h = Math.sin(x * 89.3 + y * 137.1 + z * 113.7 + seedOffset) * 0.5 + 0.5;
    const s = 0.68 + h * 0.64;
    pos.setXYZ(i, x * s, y * s * 0.76, z * s * 1.12);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildSpeckledDirtSprayTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Dense irregular fine dirt speckles & soil scatter — zero soft round smoke cloud look
    let seed = 261077;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let i = 0; i < 420; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.72) * (size * 0.44);
      const px = cx + Math.cos(ang) * dist;
      const py = cy + Math.sin(ang) * dist * 0.85;
      const r = 1.0 + rand() * 3.4;
      const falloff = Math.max(0, 1 - dist / (size * 0.46));
      const alpha = (0.18 + rand() * 0.46) * falloff;
      const tone = rand();
      ctx.fillStyle =
        tone < 0.35
          ? `rgba(72, 41, 22, ${alpha.toFixed(3)})`
          : tone < 0.72
            ? `rgba(122, 74, 42, ${alpha.toFixed(3)})`
            : `rgba(166, 108, 66, ${(alpha * 0.82).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, r * (0.8 + rand() * 0.6), r * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SPRAY_VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>

  attribute float aSprayAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    vAlpha = aSprayAlpha;
    #include <begin_vertex>
    #include <project_vertex>
    #include <fog_vertex>
  }
`;

const SPRAY_FRAGMENT_SHADER = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>

  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float alpha = tex.a * vAlpha;
    if (alpha < 0.01) discard;
    vec3 col = tex.rgb * uColor;
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function DirtTrackRoost({
  emitterPosRef,
  exitDirRef,
  activeRef,
  intensityRef,
  clearKey,
  tier = 'player',
}: {
  emitterPosRef: React.MutableRefObject<THREE.Vector3>;
  exitDirRef: React.MutableRefObject<THREE.Vector3>;
  activeRef: React.MutableRefObject<boolean>;
  intensityRef?: React.MutableRefObject<number>;
  clearKey: string;
  tier?: 'player' | 'remote';
}) {
  const isPlayer = tier === 'player';
  const clodCount = isPlayer ? 96 : 32;
  const gritCount = isPlayer ? 160 : 48;
  const sprayCount = isPlayer ? 44 : 14;

  const clodGeo = useMemo(() => buildClodGeometry(0.068, 1.3), []);
  const gritGeo = useMemo(() => buildClodGeometry(0.026, 7.9), []);
  const sprayGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const alphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(sprayCount), 1);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSprayAlpha', alphaAttr);
    return geo;
  }, [sprayCount]);

  const sprayTex = useMemo(() => buildSpeckledDirtSprayTexture(), []);

  const materials = useMemo(() => {
    const clod = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
      fog: true,
    });
    const grit = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
      fog: true,
    });
    const spray = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uMap: { value: sprayTex },
          uColor: { value: new THREE.Color('#c89c78') },
        },
      ]),
      vertexShader: SPRAY_VERTEX_SHADER,
      fragmentShader: SPRAY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    return { clod, grit, spray };
  }, [sprayTex]);

  useEffect(() => {
    return () => {
      clodGeo.dispose();
      gritGeo.dispose();
      sprayGeo.dispose();
      sprayTex.dispose();
      materials.clod.dispose();
      materials.grit.dispose();
      materials.spray.dispose();
    };
  }, [clodGeo, gritGeo, sprayGeo, sprayTex, materials]);

  const clodMeshRef = useRef<THREE.InstancedMesh>(null);
  const gritMeshRef = useRef<THREE.InstancedMesh>(null);
  const sprayMeshRef = useRef<THREE.InstancedMesh>(null);

  const clodPoolRef = useRef<ChunkSlot[]>(Array.from({ length: clodCount }, () => createChunkSlot()));
  const gritPoolRef = useRef<ChunkSlot[]>(Array.from({ length: gritCount }, () => createChunkSlot()));
  const sprayPoolRef = useRef<SpraySlot[]>(Array.from({ length: sprayCount }, () => createSpraySlot()));

  const clodCursorRef = useRef(0);
  const gritCursorRef = useRef(0);
  const sprayCursorRef = useRef(0);

  const clodAccumRef = useRef(0);
  const gritAccumRef = useRef(0);
  const sprayAccumRef = useRef(0);

  const hiddenMat = useMemo(() => {
    const m = new THREE.Matrix4();
    m.compose(
      new THREE.Vector3(0, -40, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(0, 0, 0),
    );
    return m;
  }, []);
  const sQuat = useMemo(() => new THREE.Quaternion(), []);
  const sQuatRoll = useMemo(() => new THREE.Quaternion(), []);
  const sMat = useMemo(() => new THREE.Matrix4(), []);
  const sScale = useMemo(() => new THREE.Vector3(), []);
  const sDir = useMemo(() => new THREE.Vector3(), []);
  const sLat = useMemo(() => new THREE.Vector3(), []);
  const sZAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const sColor = useMemo(() => new THREE.Color(), []);

  // Initialize per-instance earthy clay color variation
  useEffect(() => {
    const clodInst = clodMeshRef.current;
    if (clodInst) {
      for (let i = 0; i < clodCount; i++) {
        sColor.set(CLOD_PALETTE[i % CLOD_PALETTE.length]);
        clodInst.setColorAt(i, sColor);
      }
      if (clodInst.instanceColor) clodInst.instanceColor.needsUpdate = true;
    }
    const gritInst = gritMeshRef.current;
    if (gritInst) {
      for (let i = 0; i < gritCount; i++) {
        sColor.set(GRIT_PALETTE[i % GRIT_PALETTE.length]);
        gritInst.setColorAt(i, sColor);
      }
      if (gritInst.instanceColor) gritInst.instanceColor.needsUpdate = true;
    }
  }, [clodCount, gritCount, sColor]);

  // Reset pools cleanly on arena reset
  useEffect(() => {
    const clodInst = clodMeshRef.current;
    for (let i = 0; i < clodPoolRef.current.length; i++) {
      const c = clodPoolRef.current[i];
      c.age = c.life + 1;
      c.pos.set(0, -40, 0);
      if (clodInst) clodInst.setMatrixAt(i, hiddenMat);
    }
    if (clodInst) clodInst.instanceMatrix.needsUpdate = true;

    const gritInst = gritMeshRef.current;
    for (let i = 0; i < gritPoolRef.current.length; i++) {
      const g = gritPoolRef.current[i];
      g.age = g.life + 1;
      g.pos.set(0, -40, 0);
      if (gritInst) gritInst.setMatrixAt(i, hiddenMat);
    }
    if (gritInst) gritInst.instanceMatrix.needsUpdate = true;

    const sprayInst = sprayMeshRef.current;
    const alphaAttr = sprayInst?.geometry.getAttribute('aSprayAlpha') as
      | THREE.InstancedBufferAttribute
      | undefined;
    for (let i = 0; i < sprayPoolRef.current.length; i++) {
      const s = sprayPoolRef.current[i];
      s.age = s.life + 1;
      s.pos.set(0, -40, 0);
      if (sprayInst) sprayInst.setMatrixAt(i, hiddenMat);
      if (alphaAttr) alphaAttr.setX(i, 0);
    }
    if (sprayInst) sprayInst.instanceMatrix.needsUpdate = true;
    if (alphaAttr) alphaAttr.needsUpdate = true;

    clodCursorRef.current = 0;
    gritCursorRef.current = 0;
    sprayCursorRef.current = 0;
    clodAccumRef.current = 0;
    gritAccumRef.current = 0;
    sprayAccumRef.current = 0;
  }, [clearKey, hiddenMat]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    const rawIntensity = intensityRef
      ? intensityRef.current
      : activeRef.current
        ? 1
        : 0;
    const intensity = Math.max(0, Math.min(1, rawIntensity));

    if (intensity > 0.05) {
      sDir.copy(exitDirRef.current);
      if (sDir.lengthSq() < 1e-4) {
        sDir.set(0, 0.25, 1);
      } else {
        sDir.normalize();
      }
      sLat.set(-sDir.z, 0, sDir.x);
      if (sLat.lengthSq() < 1e-4) {
        sLat.set(1, 0, 0);
      } else {
        sLat.normalize();
      }

      const rateScale = 0.45 + 0.85 * intensity;
      const speedScale = 0.65 + 0.45 * intensity;
      const baseGroundY = emitterPosRef.current.y - 0.14;

      // Spawn Layer 1: Ballistic Dirt Clods & Clay Chunks
      const clodInterval = (isPlayer ? 0.015 : 0.036) / rateScale;
      clodAccumRef.current += dt;
      while (clodAccumRef.current >= clodInterval) {
        clodAccumRef.current -= clodInterval;
        const pool = clodPoolRef.current;
        const c = pool[clodCursorRef.current % pool.length];
        clodCursorRef.current += 1;

        c.pos.set(
          emitterPosRef.current.x + (Math.random() - 0.5) * 0.26,
          emitterPosRef.current.y + Math.random() * 0.08,
          emitterPosRef.current.z + (Math.random() - 0.5) * 0.26,
        );
        const eject = (4.2 + Math.random() * 5.8) * speedScale;
        const lateral = (Math.random() - 0.5) * 3.6;
        const vy = (2.1 + Math.random() * 3.1) * speedScale;
        c.vel.set(
          sDir.x * eject + sLat.x * lateral,
          vy,
          sDir.z * eject + sLat.z * lateral,
        );
        c.rot.set(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        );
        c.angVel.set(
          randomSignedRange(8, 18),
          randomSignedRange(8, 18),
          randomSignedRange(8, 18),
        );
        c.age = 0;
        c.life = 0.45 + Math.random() * 0.43;
        c.groundY = baseGroundY;
        c.scaleX = 0.72 + Math.random() * 0.88;
        c.scaleY = 0.55 + Math.random() * 0.75;
        c.scaleZ = 0.75 + Math.random() * 0.95;
        c.bounced = false;
      }

      // Spawn Layer 2: High-Velocity Gravel & Soil Crumb Spray
      const gritInterval = (isPlayer ? 0.0085 : 0.022) / rateScale;
      gritAccumRef.current += dt;
      while (gritAccumRef.current >= gritInterval) {
        gritAccumRef.current -= gritInterval;
        const pool = gritPoolRef.current;
        const g = pool[gritCursorRef.current % pool.length];
        gritCursorRef.current += 1;

        g.pos.set(
          emitterPosRef.current.x + (Math.random() - 0.5) * 0.30,
          emitterPosRef.current.y + Math.random() * 0.06,
          emitterPosRef.current.z + (Math.random() - 0.5) * 0.30,
        );
        const eject = (6.0 + Math.random() * 8.0) * speedScale;
        const lateral = (Math.random() - 0.5) * 5.2;
        const vy = (1.8 + Math.random() * 4.2) * speedScale;
        g.vel.set(
          sDir.x * eject + sLat.x * lateral,
          vy,
          sDir.z * eject + sLat.z * lateral,
        );
        g.rot.set(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        );
        g.angVel.set(
          randomSignedRange(10, 22),
          randomSignedRange(10, 22),
          randomSignedRange(10, 22),
        );
        g.age = 0;
        g.life = 0.30 + Math.random() * 0.35;
        g.groundY = baseGroundY;
        g.scaleX = 0.7 + Math.random() * 1.1;
        g.scaleY = 0.6 + Math.random() * 0.85;
        g.scaleZ = 0.7 + Math.random() * 1.15;
        g.bounced = false;
      }

      // Spawn Layer 3: Subtle Low-Lying Speckled Dirt Spray Mist (stays low, never rises like smoke)
      const sprayInterval = (isPlayer ? 0.032 : 0.075) / rateScale;
      sprayAccumRef.current += dt;
      while (sprayAccumRef.current >= sprayInterval) {
        sprayAccumRef.current -= sprayInterval;
        const pool = sprayPoolRef.current;
        const sp = pool[sprayCursorRef.current % pool.length];
        sprayCursorRef.current += 1;

        sp.pos.set(
          emitterPosRef.current.x + (Math.random() - 0.5) * 0.28,
          emitterPosRef.current.y + 0.06 + Math.random() * 0.14,
          emitterPosRef.current.z + (Math.random() - 0.5) * 0.28,
        );
        const eject = (3.0 + Math.random() * 3.4) * speedScale;
        const lateral = (Math.random() - 0.5) * 2.4;
        sp.vel.set(
          sDir.x * eject + sLat.x * lateral,
          0.35 + Math.random() * 0.72,
          sDir.z * eject + sLat.z * lateral,
        );
        sp.rotZ = Math.random() * Math.PI * 2;
        sp.angVelZ = randomSignedRange(0.9, 2.2);
        sp.age = 0;
        sp.life = 0.28 + Math.random() * 0.26;
        sp.groundY = baseGroundY;
        sp.baseScale = 0.42 + Math.random() * 0.46;
        sp.maxOpacity = (0.12 + Math.random() * 0.10) * (0.65 + 0.35 * intensity);
      }
    }

    // Step Layer 1: Clods
    const clodInst = clodMeshRef.current;
    if (clodInst) {
      const pool = clodPoolRef.current;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i];
        if (c.age >= c.life) {
          clodInst.setMatrixAt(i, hiddenMat);
          continue;
        }
        c.age += dt;
        if (c.age >= c.life) {
          clodInst.setMatrixAt(i, hiddenMat);
          continue;
        }

        c.vel.y -= 16.8 * dt;
        c.pos.addScaledVector(c.vel, dt);

        if (c.pos.y <= c.groundY + 0.03 && c.vel.y < 0) {
          c.pos.y = c.groundY + 0.03;
          c.vel.y = c.bounced ? 0 : -c.vel.y * 0.24;
          c.vel.x *= 0.42;
          c.vel.z *= 0.42;
          c.bounced = true;
        }

        c.rot.x += c.angVel.x * dt;
        c.rot.y += c.angVel.y * dt;
        c.rot.z += c.angVel.z * dt;

        const t = c.age / c.life;
        const shrink = t <= 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
        sQuat.setFromEuler(c.rot);
        sScale.set(c.scaleX * shrink, c.scaleY * shrink, c.scaleZ * shrink);
        sMat.compose(c.pos, sQuat, sScale);
        clodInst.setMatrixAt(i, sMat);
      }
      clodInst.instanceMatrix.needsUpdate = true;
    }

    // Step Layer 2: Gravel & Crumb Spray
    const gritInst = gritMeshRef.current;
    if (gritInst) {
      const pool = gritPoolRef.current;
      for (let i = 0; i < pool.length; i++) {
        const g = pool[i];
        if (g.age >= g.life) {
          gritInst.setMatrixAt(i, hiddenMat);
          continue;
        }
        g.age += dt;
        if (g.age >= g.life) {
          gritInst.setMatrixAt(i, hiddenMat);
          continue;
        }

        g.vel.y -= 17.8 * dt;
        g.pos.addScaledVector(g.vel, dt);

        if (g.pos.y <= g.groundY + 0.015 && g.vel.y < 0) {
          g.pos.y = g.groundY + 0.015;
          g.vel.y = g.bounced ? 0 : -g.vel.y * 0.18;
          g.vel.x *= 0.36;
          g.vel.z *= 0.36;
          g.bounced = true;
        }

        g.rot.x += g.angVel.x * dt;
        g.rot.y += g.angVel.y * dt;
        g.rot.z += g.angVel.z * dt;

        const t = g.age / g.life;
        const shrink = t <= 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
        sQuat.setFromEuler(g.rot);
        sScale.set(g.scaleX * shrink, g.scaleY * shrink, g.scaleZ * shrink);
        sMat.compose(g.pos, sQuat, sScale);
        gritInst.setMatrixAt(i, sMat);
      }
      gritInst.instanceMatrix.needsUpdate = true;
    }

    // Step Layer 3: Low-Lying Speckled Dirt Spray Mist
    const sprayInst = sprayMeshRef.current;
    if (sprayInst) {
      const alphaAttr = sprayInst.geometry.getAttribute('aSprayAlpha') as
        | THREE.InstancedBufferAttribute
        | undefined;
      const pool = sprayPoolRef.current;
      const camQuat = state.camera.quaternion;
      const drag = Math.exp(-3.2 * dt);

      for (let i = 0; i < pool.length; i++) {
        const sp = pool[i];
        if (sp.age >= sp.life) {
          sprayInst.setMatrixAt(i, hiddenMat);
          if (alphaAttr) alphaAttr.setX(i, 0);
          continue;
        }
        sp.age += dt;
        if (sp.age >= sp.life) {
          sprayInst.setMatrixAt(i, hiddenMat);
          if (alphaAttr) alphaAttr.setX(i, 0);
          continue;
        }

        sp.vel.x *= drag;
        sp.vel.z *= drag;
        sp.vel.y -= 2.4 * dt;
        sp.pos.addScaledVector(sp.vel, dt);
        // Clamp low to track surface so mist never rises into smoke clouds
        const minY = sp.groundY + 0.14;
        const maxY = sp.groundY + 0.88;
        if (sp.pos.y < minY) {
          sp.pos.y = minY;
          if (sp.vel.y < 0) sp.vel.y = 0;
        } else if (sp.pos.y > maxY) {
          sp.pos.y = maxY;
          if (sp.vel.y > 0) sp.vel.y *= 0.2;
        }

        sp.rotZ += sp.angVelZ * dt;
        const t = sp.age / sp.life;
        const grow = 0.65 + 0.85 * t;
        const fade = t < 0.18 ? t / 0.18 : Math.max(0, 1 - (t - 0.18) / 0.82);
        const alpha = Math.min(0.22, sp.maxOpacity * fade);

        sQuatRoll.setFromAxisAngle(sZAxis, sp.rotZ);
        sQuat.copy(camQuat).multiply(sQuatRoll);
        const sc = sp.baseScale * grow;
        sScale.set(sc * 1.15, sc * 0.82, 1);
        sMat.compose(sp.pos, sQuat, sScale);
        sprayInst.setMatrixAt(i, sMat);
        if (alphaAttr) alphaAttr.setX(i, alpha);
      }
      sprayInst.instanceMatrix.needsUpdate = true;
      if (alphaAttr) alphaAttr.needsUpdate = true;
    }
  });

  return (
    <group name="dirt_track_roost">
      <instancedMesh
        ref={clodMeshRef}
        args={[clodGeo, materials.clod, clodCount]}
        raycast={() => null}
        frustumCulled={false}
      />
      <instancedMesh
        ref={gritMeshRef}
        args={[gritGeo, materials.grit, gritCount]}
        raycast={() => null}
        frustumCulled={false}
      />
      <instancedMesh
        ref={sprayMeshRef}
        args={[sprayGeo, materials.spray, sprayCount]}
        raycast={() => null}
        frustumCulled={false}
      />
    </group>
  );
}
