'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { activeSkyRuntime } from './nashvilleSky';
import { localRiderPose } from './stuntMultiplayer';
import { getLagunaLightTowerPlacements } from './trackCenterlines';

function createRadialGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.42)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.1)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const FLOOD_HAZE_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = vec4(position, 1.0);
  vec3 transformedNormal = normal;
  #ifdef USE_INSTANCING
    mvPos = instanceMatrix * mvPos;
    transformedNormal = mat3(instanceMatrix) * transformedNormal;
  #endif
  mvPos = modelViewMatrix * mvPos;
  vNormalView = normalize(normalMatrix * transformedNormal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const FLOOD_HAZE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;

varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  // Smooth silhouette fade so cylinder edges never appear hard
  float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.4);
  // Smooth vertical falloff (bright near bulb at vUv.y=1, fading to 0 at ground vUv.y=0)
  float topFade = smoothstep(1.0, 0.86, vUv.y);
  float bottomFade = smoothstep(0.0, 0.55, vUv.y);
  float vertical = mix(0.15, 1.0, vUv.y) * topFade * bottomFade;
  float alpha = edge * vertical * uOpacity;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(uColor, alpha);
}
`;

interface TowerConeSpec {
  origin: [number, number, number];
  target: [number, number, number];
}

function FloodlightBeamCones({
  specs,
  nightFactor,
  coneRadius,
  coneLength,
  color = '#fff4da',
  maxOpacity = 0.09,
}: {
  specs: readonly TowerConeSpec[];
  nightFactor: number;
  coneRadius: number;
  coneLength: number;
  color?: string;
  maxOpacity?: number;
}) {
  const instRef = useRef<THREE.InstancedMesh>(null);
  const { geometry, material } = useMemo(() => {
    // Smooth 24-segment tapered cylinder translated so apex sits at origin along -Y
    const geo = new THREE.CylinderGeometry(0.45, coneRadius, coneLength, 24, 1, true);
    geo.translate(0, -coneLength * 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: FLOOD_HAZE_VERT,
      fragmentShader: FLOOD_HAZE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: 0 },
      },
    });
    return { geometry: geo, material: mat };
  }, [coneRadius, coneLength, color]);

  useEffect(() => {
    const mat = instRef.current?.material;
    if (mat instanceof THREE.ShaderMaterial) {
      mat.uniforms.uOpacity.value = maxOpacity * nightFactor;
    }
  }, [maxOpacity, nightFactor]);

  useEffect(() => {
    const inst = instRef.current;
    if (!inst) return;
    const dummy = new THREE.Object3D();
    const downVec = new THREE.Vector3(0, -1, 0);
    const dir = new THREE.Vector3();
    const q = new THREE.Quaternion();

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      dir.set(
        s.target[0] - s.origin[0],
        s.target[1] - s.origin[1],
        s.target[2] - s.origin[2],
      ).normalize();
      q.setFromUnitVectors(downVec, dir);
      dummy.position.set(s.origin[0], s.origin[1], s.origin[2]);
      dummy.quaternion.copy(q);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }, [specs]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return (
    <instancedMesh
      ref={instRef}
      args={[geometry, material, specs.length]}
      raycast={() => null}
      frustumCulled={false}
    />
  );
}

const STUNT_LOT_FLOOD_CONES: readonly TowerConeSpec[] = [
  { origin: [57, 11, -22], target: [34, 0, -22] },
  { origin: [57, 11, -56], target: [34, 0, -56] },
  { origin: [20, 11, -83], target: [16, 0, -58] },
  { origin: [-20, 11, -83], target: [-16, 0, -58] },
  { origin: [57, 11, -83], target: [36, 0, -60] },
  { origin: [-57, 11, -83], target: [-36, 0, -60] },
  { origin: [57, 11, 16], target: [34, 0, 8] },
  { origin: [-57, 11, 16], target: [-34, 0, 8] },
  { origin: [-57, 11, -22], target: [-34, 0, -22] },
  { origin: [-57, 11, -56], target: [-34, 0, -56] },
];

export function StuntLotNightLights({ nightFactor }: { nightFactor: number }) {
  if (nightFactor <= 0.03) return null;

  return (
    <group>
      <pointLight
        position={[0, 15, -18]}
        intensity={44 * nightFactor}
        distance={95}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[-28, 15, -14]}
        intensity={44 * nightFactor}
        distance={95}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[28, 15, -36]}
        intensity={44 * nightFactor}
        distance={95}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[-30, 15, -54]}
        intensity={44 * nightFactor}
        distance={95}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[0, 15, -72]}
        intensity={44 * nightFactor}
        distance={95}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[18, 14, 12]}
        intensity={44 * nightFactor}
        distance={95}
        decay={1.0}
        color="#fff7e8"
      />
      <FloodlightBeamCones
        specs={STUNT_LOT_FLOOD_CONES}
        nightFactor={nightFactor}
        coneRadius={5.5}
        coneLength={14}
        maxOpacity={0.09}
      />
    </group>
  );
}

const FLAT_TRACK_FLOOD_CONES: readonly TowerConeSpec[] = [
  { origin: [66, 15, 34], target: [44, 0, 22] },
  { origin: [66, 15, -34], target: [44, 0, -22] },
  { origin: [30, 15, -92], target: [22, 0, -68] },
  { origin: [-30, 15, -92], target: [-22, 0, -68] },
  { origin: [-68, 15, -34], target: [-44, 0, -22] },
  { origin: [-68, 15, 34], target: [-44, 0, 22] },
  { origin: [-30, 15, 92], target: [-22, 0, 68] },
  { origin: [30, 15, 92], target: [22, 0, 68] },
];

export function FlatTrackNightLights({ nightFactor }: { nightFactor: number }) {
  if (nightFactor <= 0.03) return null;

  return (
    <group>
      <pointLight
        position={[52, 17, 0]}
        intensity={52 * nightFactor}
        distance={110}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[-52, 17, 0]}
        intensity={52 * nightFactor}
        distance={110}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[26, 17, -70]}
        intensity={52 * nightFactor}
        distance={110}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[-26, 17, -70]}
        intensity={52 * nightFactor}
        distance={110}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[-26, 17, 70]}
        intensity={52 * nightFactor}
        distance={110}
        decay={1.0}
        color="#fff7e8"
      />
      <pointLight
        position={[26, 17, 70]}
        intensity={52 * nightFactor}
        distance={110}
        decay={1.0}
        color="#fff7e8"
      />
      <FloodlightBeamCones
        specs={FLAT_TRACK_FLOOD_CONES}
        nightFactor={nightFactor}
        coneRadius={6.8}
        coneLength={17}
        maxOpacity={0.09}
      />
    </group>
  );
}

const DOWNTOWN_POOL_POINTS: ReadonlyArray<[number, number, number]> = [
  [0, 29, 0],
  [-15, 29, 65],
  [35, 20, -68],
];

export function NashvilleGpNightLights({ nightFactor }: { nightFactor: number }) {
  const towers = useMemo(() => getLagunaLightTowerPlacements(), []);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const haloMatRef = useRef<THREE.SpriteMaterial | null>(null);

  const followLight0 = useRef<THREE.PointLight>(null);
  const followLight1 = useRef<THREE.PointLight>(null);
  const followLight2 = useRef<THREE.PointLight>(null);

  const allPoolPoints = useMemo(() => {
    const pts: Array<[number, number, number]> = [...DOWNTOWN_POOL_POINTS];
    for (let i = 0; i < towers.length; i++) {
      pts.push(towers[i].trackPoolPos);
    }
    return pts;
  }, [towers]);

  const {
    poleGeo,
    armGeo,
    headGeo,
    poleMat,
    armMat,
    headMat,
    haloTex,
    haloMat,
  } = useMemo(() => {
    const pGeo = new THREE.CylinderGeometry(0.14, 0.22, 11.4, 8);
    pGeo.translate(0, 5.7, 0);
    const aGeo = new THREE.BoxGeometry(0.28, 0.24, 1.55);
    const hGeo = new THREE.BoxGeometry(1.75, 0.42, 0.65);

    const pMat = new THREE.MeshStandardMaterial({
      color: '#27272a',
      roughness: 0.72,
      metalness: 0.45,
    });
    const aMat = new THREE.MeshStandardMaterial({
      color: '#3f3f46',
      roughness: 0.65,
      metalness: 0.55,
    });
    const hMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.3,
      metalness: 0.2,
      emissive: new THREE.Color('#fff7e2'),
      emissiveIntensity: 0,
    });
    const hTex = createRadialGlowTexture();
    const hSpriteMat = new THREE.SpriteMaterial({
      map: hTex,
      color: '#fff4d6',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {
      poleGeo: pGeo,
      armGeo: aGeo,
      headGeo: hGeo,
      poleMat: pMat,
      armMat: aMat,
      headMat: hMat,
      haloTex: hTex,
      haloMat: hSpriteMat,
    };
  }, []);

  useEffect(() => {
    haloMatRef.current = haloMat;
    return () => {
      haloMatRef.current = null;
    };
  }, [haloMat]);

  useEffect(() => {
    const hm = headRef.current?.material;
    if (hm instanceof THREE.MeshStandardMaterial) {
      hm.emissiveIntensity = 2.4 * nightFactor;
      hm.toneMapped = nightFactor < 0.25;
      hm.needsUpdate = true;
    }
    const sm = haloMatRef.current;
    if (sm) {
      sm.opacity = 0.34 * nightFactor;
    }
  }, [nightFactor]);

  useEffect(() => {
    const pInst = poleRef.current;
    const aInst = armRef.current;
    const hInst = headRef.current;
    if (!pInst || !aInst || !hInst) return;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      dummy.position.set(t.pos[0], t.pos[1], t.pos[2]);
      dummy.rotation.set(0, t.aimYaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(
        (t.pos[0] + t.headPos[0]) * 0.5,
        t.headPos[1],
        (t.pos[2] + t.headPos[2]) * 0.5,
      );
      dummy.rotation.set(0, t.aimYaw, 0);
      dummy.updateMatrix();
      aInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.headPos[0], t.headPos[1] - 0.12, t.headPos[2]);
      dummy.rotation.set(0.28, t.aimYaw, 0);
      dummy.updateMatrix();
      hInst.setMatrixAt(i, dummy.matrix);
    }
    pInst.instanceMatrix.needsUpdate = true;
    aInst.instanceMatrix.needsUpdate = true;
    hInst.instanceMatrix.needsUpdate = true;
  }, [towers]);

  useEffect(() => {
    return () => {
      poleGeo.dispose();
      armGeo.dispose();
      headGeo.dispose();
      poleMat.dispose();
      armMat.dispose();
      headMat.dispose();
      haloTex.dispose();
      haloMat.dispose();
    };
  }, [poleGeo, armGeo, headGeo, poleMat, armMat, headMat, haloTex, haloMat]);

  useFrame(() => {
    if (nightFactor <= 0.03) return;
    const rx = localRiderPose.x;
    const rz = localRiderPose.z;

    let i0 = 0;
    let i1 = 1;
    let i2 = 2;
    let d0 = Infinity;
    let d1 = Infinity;
    let d2 = Infinity;

    for (let i = 0; i < allPoolPoints.length; i++) {
      const p = allPoolPoints[i];
      const dx = p[0] - rx;
      const dz = p[2] - rz;
      const d = dx * dx + dz * dz;
      if (d < d0) {
        d2 = d1;
        i2 = i1;
        d1 = d0;
        i1 = i0;
        d0 = d;
        i0 = i;
      } else if (d < d1) {
        d2 = d1;
        i2 = i1;
        d1 = d;
        i1 = i;
      } else if (d < d2) {
        d2 = d;
        i2 = i;
      }
    }

    const p0 = allPoolPoints[i0];
    const p1 = allPoolPoints[i1];
    const p2 = allPoolPoints[i2];
    if (followLight0.current && p0) {
      followLight0.current.position.set(p0[0], p0[1], p0[2]);
    }
    if (followLight1.current && p1) {
      followLight1.current.position.set(p1[0], p1[1], p1[2]);
    }
    if (followLight2.current && p2) {
      followLight2.current.position.set(p2[0], p2[1], p2[2]);
    }
  });

  return (
    <group>
      {/* Physical trackside light towers visible both day and night */}
      <instancedMesh
        ref={poleRef}
        args={[poleGeo, poleMat, towers.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={() => null}
        frustumCulled={false}
      />
      <instancedMesh
        ref={armRef}
        args={[armGeo, armMat, towers.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={() => null}
        frustumCulled={false}
      />
      <instancedMesh
        ref={headRef}
        args={[headGeo, headMat, towers.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={() => null}
        frustumCulled={false}
      />

      {nightFactor > 0.03 ? (
        <>
          <group>
            {towers.map((t, idx) => (
              <sprite
                key={`gp-tower-halo-${idx}`}
                position={[t.headPos[0], t.headPos[1], t.headPos[2]]}
                scale={[5.5, 5.5, 1]}
                material={haloMat}
                raycast={() => null}
              />
            ))}
          </group>
          <pointLight
            ref={followLight0}
            position={[0, 29, 0]}
            intensity={54 * nightFactor}
            distance={105}
            decay={1.0}
            color="#fff7e8"
          />
          <pointLight
            ref={followLight1}
            position={[-15, 29, 65]}
            intensity={50 * nightFactor}
            distance={105}
            decay={1.0}
            color="#fff7e8"
          />
          <pointLight
            ref={followLight2}
            position={[35, 20, -68]}
            intensity={46 * nightFactor}
            distance={105}
            decay={1.0}
            color="#fff7e8"
          />
          {/* Downtown Broadway neon accent */}
          <pointLight
            position={[42, 26, -24]}
            intensity={32 * nightFactor}
            distance={110}
            decay={1.0}
            color="#ff78c8"
          />
        </>
      ) : null}
    </group>
  );
}

export function BikeNightLights({
  wheelbase,
  hasLightPool,
}: {
  wheelbase: number;
  hasLightPool: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const spotRef = useRef<THREE.SpotLight>(null);
  const fillLightRef = useRef<THREE.PointLight>(null);
  const headSpriteRef = useRef<THREE.Sprite>(null);
  const tailSpriteRef = useRef<THREE.Sprite>(null);

  const frontZ = wheelbase * 0.5;

  const { glowTex, headMat, tailMat, targetObj } = useMemo(() => {
    const gTex = createRadialGlowTexture();
    const hMat = new THREE.SpriteMaterial({
      map: gTex,
      color: '#fff8e0',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const tMat = new THREE.SpriteMaterial({
      map: gTex,
      color: '#ff2a3c',
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const target = new THREE.Object3D();
    target.position.set(0, -0.2, frontZ + 18);
    return {
      glowTex: gTex,
      headMat: hMat,
      tailMat: tMat,
      targetObj: target,
    };
  }, [frontZ]);

  useEffect(() => {
    return () => {
      glowTex.dispose();
      headMat.dispose();
      tailMat.dispose();
    };
  }, [glowTex, headMat, tailMat]);

  useFrame(() => {
    const grp = groupRef.current;
    if (!grp) return;
    const nf = activeSkyRuntime.nightFactor;
    const visible = nf > 0.05;
    if (grp.visible !== visible) {
      grp.visible = visible;
    }
    if (!visible) return;
    const hs = headSpriteRef.current?.material;
    if (hs instanceof THREE.SpriteMaterial) hs.opacity = 0.85 * nf;
    const ts = tailSpriteRef.current?.material;
    if (ts instanceof THREE.SpriteMaterial) ts.opacity = 0.8 * nf;
    if (spotRef.current) {
      spotRef.current.intensity = 45 * nf;
    }
    if (fillLightRef.current) {
      fillLightRef.current.intensity = 8 * nf;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* Headlight lens flare */}
      <sprite
        ref={headSpriteRef}
        position={[0, 0.96, frontZ + 0.14]}
        scale={[0.65, 0.65, 1]}
        material={headMat}
        raycast={() => null}
      />
      {/* Ruby-red taillight glow */}
      <sprite
        ref={tailSpriteRef}
        position={[0, 0.72, -(frontZ + 0.12)]}
        scale={[0.55, 0.55, 1]}
        material={tailMat}
        raycast={() => null}
      />
      {hasLightPool ? (
        <>
          <primitive object={targetObj} />
          <spotLight
            ref={spotRef}
            position={[0, 1.05, frontZ + 0.15]}
            target={targetObj}
            color="#fff8e6"
            intensity={45}
            distance={44}
            angle={0.58}
            penumbra={0.72}
            decay={1.0}
          />
          <pointLight
            ref={fillLightRef}
            position={[0, 1.1, frontZ + 2.4]}
            color="#fff6de"
            intensity={8}
            distance={16}
            decay={1.0}
          />
        </>
      ) : null}
    </group>
  );
}
