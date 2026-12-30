'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { NashvilleSkyState } from './nashvilleSky';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunGlowColor;
uniform float uSunsetWarmth;
uniform float uSunDiscOpacity;
uniform float uStarOpacity;
uniform float uMoonOpacity;
uniform float uNightFactor;
uniform float uTime;

varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float valueNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec3 dir = normalize(vDir);
  float y = clamp(dir.y, -1.0, 1.0);

  // Smooth vertical gradient (horizon -> mid -> zenith)
  float upY = max(y, 0.0);
  vec3 skyCol = upY < 0.28
    ? mix(uHorizon, uMid, smoothstep(0.0, 0.28, upY))
    : mix(uMid, uZenith, smoothstep(0.28, 0.92, upY));

  // Subtle darkened lower hemisphere beneath horizon
  if (y < 0.0) {
    skyCol = mix(uHorizon, uHorizon * 0.35, smoothstep(0.0, -0.35, y));
  }

  // Directional Mie scattering near sun azimuth at sunrise/sunset
  float sunCos = dot(dir, normalize(uSunDir));
  float sunAzMask = pow(max(sunCos, 0.0), 3.0);
  float horizonBand = exp(-abs(upY) * 6.5);
  float mieGlow = uSunsetWarmth * horizonBand * (0.28 + 0.72 * sunAzMask);
  skyCol += uSunGlowColor * mieGlow * 0.62;

  // Lightweight 2-octave procedural cloud wisps on upper dome
  if (y > 0.04) {
    vec2 cloudUv = dir.xz / (y + 0.24) * 1.45 + vec2(uTime * 0.004, uTime * 0.0018);
    float c1 = valueNoise2(cloudUv);
    float c2 = valueNoise2(cloudUv * 2.3 + vec2(4.7, -2.1));
    float cloud = smoothstep(0.56, 0.84, c1 * 0.68 + c2 * 0.32);
    float cloudFade = smoothstep(0.04, 0.22, y) * (1.0 - smoothstep(0.75, 1.0, y) * 0.3);
    vec3 cloudDay = mix(vec3(0.96, 0.98, 1.0), uSunGlowColor, uSunsetWarmth * 0.65);
    vec3 cloudCol = mix(cloudDay, vec3(0.11, 0.16, 0.28), uNightFactor);
    skyCol = mix(skyCol, cloudCol, cloud * cloudFade * mix(0.36, 0.22, uNightFactor));
  }

  // Procedural crisp pinpoint starfield at night
  if (uStarOpacity > 0.01 && y > 0.03) {
    vec3 starGrid = dir * 240.0;
    vec3 cell = floor(starGrid);
    vec3 f = fract(starGrid) - 0.5;
    float r = hash31(cell);
    if (r > 0.978) {
      vec3 jitter = vec3(
        hash31(cell + vec3(1.7, 3.1, 5.3)),
        hash31(cell + vec3(2.9, 7.3, 1.1)),
        hash31(cell + vec3(6.1, 1.9, 4.7))
      ) * 0.52 - 0.26;
      float d = length(f - jitter);
      float size = mix(0.06, 0.14, fract(r * 73.0));
      float dotMask = smoothstep(size, size * 0.18, d);
      float twinkle = 0.72 + 0.28 * sin(uTime * 2.1 + r * 417.0);
      float starFade = smoothstep(0.03, 0.22, y);
      vec3 starTint = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.94, 0.82), fract(r * 37.0));
      skyCol += starTint * dotMask * twinkle * starFade * uStarOpacity * 1.15;
    }
  }

  // Sun disc + soft atmospheric halo
  if (uSunDiscOpacity > 0.01) {
    float halo = pow(max(sunCos, 0.0), 48.0) * 0.55;
    float disc = smoothstep(0.9992, 0.99975, sunCos);
    skyCol += uSunGlowColor * halo * uSunDiscOpacity;
    skyCol = mix(skyCol, vec3(1.0, 0.99, 0.95), disc * uSunDiscOpacity);
  }

  // Moon disc + soft lunar glow
  if (uMoonOpacity > 0.01) {
    float moonCos = dot(dir, normalize(uMoonDir));
    float mHalo = pow(max(moonCos, 0.0), 64.0) * 0.35;
    float mDisc = smoothstep(0.9991, 0.9996, moonCos);
    skyCol += vec3(0.76, 0.85, 1.0) * mHalo * uMoonOpacity;
    skyCol = mix(skyCol, vec3(0.93, 0.96, 1.0), mDisc * uMoonOpacity * 0.92);
  }

  gl_FragColor = vec4(skyCol, 1.0);
}
`;

export function RealisticSkyDome({
  radius,
  sky,
}: {
  radius: number;
  sky: NashvilleSkyState;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const { geometry, material } = useMemo(() => {
    const geo = new THREE.SphereGeometry(radius, 32, 20);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        uZenith: { value: new THREE.Color(sky.zenith) },
        uMid: { value: new THREE.Color(sky.mid) },
        uHorizon: { value: new THREE.Color(sky.horizon) },
        uSunDir: { value: new THREE.Vector3(...sky.sunDir).normalize() },
        uMoonDir: { value: new THREE.Vector3(...sky.moonDir).normalize() },
        uSunGlowColor: { value: new THREE.Color(sky.sunGlowColor) },
        uSunsetWarmth: { value: sky.sunsetWarmth },
        uSunDiscOpacity: { value: sky.sunDiscOpacity },
        uStarOpacity: { value: sky.starOpacity },
        uMoonOpacity: { value: sky.moonOpacity },
        uNightFactor: { value: sky.nightFactor },
        uTime: { value: 0 },
      },
    });
    return { geometry: geo, material: mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radius]);

  useFrame((_state, delta) => {
    const mat = meshRef.current?.material;
    if (!(mat instanceof THREE.ShaderMaterial)) return;
    const u = mat.uniforms;
    u.uZenith.value.set(sky.zenith);
    u.uMid.value.set(sky.mid);
    u.uHorizon.value.set(sky.horizon);
    u.uSunDir.value.set(sky.sunDir[0], sky.sunDir[1], sky.sunDir[2]).normalize();
    u.uMoonDir.value.set(sky.moonDir[0], sky.moonDir[1], sky.moonDir[2]).normalize();
    u.uSunGlowColor.value.set(sky.sunGlowColor);
    u.uSunsetWarmth.value = sky.sunsetWarmth;
    u.uSunDiscOpacity.value = sky.sunDiscOpacity;
    u.uStarOpacity.value = sky.starOpacity;
    u.uMoonOpacity.value = sky.moonOpacity;
    u.uNightFactor.value = sky.nightFactor;

    const step = Math.min(0.1, delta);
    if (sky.starOpacity > 0.01) {
      u.uTime.value += step;
    } else {
      u.uTime.value += step * 0.35;
    }
  });

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return <mesh ref={meshRef} geometry={geometry} material={material} raycast={() => null} />;
}

export function DynamicTrackEnv({ sky }: { sky: NashvilleSkyState }) {
  const get = useThree((s) => s.get);
  const { envBucketKey, exposure, zenith, horizon, keyColor, nightFactor } = sky;

  useEffect(() => {
    const { gl, scene } = get();
    const prevEnv = scene.environment;
    const prevExposure = gl.toneMappingExposure;

    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const disposables: Array<{ dispose: () => void }> = [];

    const skyGeo = new THREE.SphereGeometry(20, 16, 12);
    const skyMat = new THREE.MeshBasicMaterial({
      color: zenith,
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));
    disposables.push(skyGeo, skyMat);

    const isNight = nightFactor > 0.55;
    const cards: Array<{
      size: [number, number];
      pos: [number, number, number];
      rot: [number, number, number];
      color: string;
    }> = isNight
      ? [
          // Stadium floodlight strips reflecting off chrome & tanks at night
          { size: [22, 4], pos: [12, 6, 0], rot: [0, -Math.PI / 2, 0], color: '#fff3d6' },
          { size: [22, 4], pos: [-12, 6, 0], rot: [0, Math.PI / 2, 0], color: '#dbeafe' },
          { size: [20, 6], pos: [0, 11, 0], rot: [Math.PI / 2, 0, 0], color: '#334e80' },
          { size: [28, 5], pos: [0, 1.5, -14], rot: [0, 0, 0], color: horizon },
        ]
      : [
          // Neutral-sky horizon & bright sky bounce
          { size: [28, 6], pos: [12, 2.2, 0], rot: [0, -Math.PI / 2, 0], color: horizon },
          { size: [24, 8], pos: [-10, 7.5, 4], rot: [Math.PI / 6, Math.PI / 2, 0], color: '#9cc4f2' },
          { size: [18, 5], pos: [0, 11, -1], rot: [Math.PI / 2, 0, 0], color: keyColor },
        ];

    for (const c of cards) {
      const geo = new THREE.PlaneGeometry(c.size[0], c.size[1]);
      const mat = new THREE.MeshBasicMaterial({ color: c.color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
      mesh.rotation.set(c.rot[0], c.rot[1], c.rot[2]);
      envScene.add(mesh);
      disposables.push(geo, mat);
    }

    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    gl.toneMappingExposure = exposure;

    return () => {
      scene.environment = prevEnv;
      gl.toneMappingExposure = prevExposure;
      envRT.dispose();
      pmrem.dispose();
      for (const d of disposables) d.dispose();
    };
  }, [get, envBucketKey, exposure, zenith, horizon, keyColor, nightFactor]);

  return null;
}
