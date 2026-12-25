'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '@/store/useGameStore';
import type { BikeHotspot } from '@/types/game';

const HOTSPOT_CLOSEUP_PRESETS: Record<
  BikeHotspot,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  engine: { pos: [0.88, 1.98, 3.25], look: [0.38, 1.54, 0.14] },
  handlebars: { pos: [1.35, 2.62, 3.15], look: [0.88, 2.15, 0.14] },
  exhaust: { pos: [-0.82, 1.85, 3.3], look: [-0.22, 1.24, 0.18] },
  oil_pan: { pos: [0.78, 1.5, 3.1], look: [0.38, 0.98, 0.18] },
  rear_wheel: { pos: [-1.38, 1.88, 3.2], look: [-0.66, 1.3, 0.14] },
};

export function CameraRig() {
  // Start slightly pulled back & elevated so entering GAME_BAY swoops into the 3D bay
  const currentPos = useRef(new THREE.Vector3(-1.5, 3.4, 9.8));
  const currentLook = useRef(new THREE.Vector3(0.1, 1.35, -0.2));
  const targetPosVec = useRef(new THREE.Vector3());
  const targetLookVec = useRef(new THREE.Vector3());

  useFrame((state, delta) => {
    const store = useGameStore.getState();
    const aspect = state.size.width / Math.max(1, state.size.height);
    const persp = state.camera as THREE.PerspectiveCamera;
    const isPortrait = aspect < 0.9;

    let tx = 0.35;
    let ty = 2.32;
    let tz = 7.65;
    let lx = 0.05;
    let ly = 1.38;
    let lz = -0.2;
    let targetFov = 38;

    const job = store.shiftJobs[store.currentJobIndex] ?? store.shiftJobs[0];
    const step = job?.steps[store.currentStepIndex];

    if (store.bayAnim.kind === 'roll_on') {
      // Wide establishing shot framing the rear ramp & bike rolling onto the lift
      tx = isPortrait ? -0.15 : -0.35;
      ty = isPortrait ? 2.35 : 2.05;
      tz = isPortrait ? 9.4 : 7.4;
      lx = 0.1;
      ly = 1.15;
      lz = 0;
      targetFov = isPortrait ? 48 : 40;
    } else if (store.bayAnim.kind === 'roll_off_next') {
      tx = isPortrait ? 0.2 : 0.45;
      ty = isPortrait ? 2.35 : 2.05;
      tz = isPortrait ? 9.4 : 8.2;
      lx = 1.2;
      ly = 1.1;
      lz = 1.4;
      targetFov = isPortrait ? 48 : 40;
    } else if (store.bayAnim.kind === 'ride_out') {
      if (store.bayAnim.elapsed < 0.65) {
        tx = isPortrait ? 0.25 : 0.4;
        ty = isPortrait ? 2.25 : 1.9;
        tz = isPortrait ? 8.6 : 6.6;
        lx = 0.3;
        ly = 1.1;
        lz = 0;
        targetFov = isPortrait ? 47 : 40;
      } else {
        const pan = THREE.MathUtils.clamp((store.bayAnim.elapsed - 0.65) / 1.5, 0, 1);
        const eased = 1 - (1 - pan) ** 2;
        tx = THREE.MathUtils.lerp(0.4, -0.55, eased);
        ty = isPortrait ? 2.1 : 1.78;
        tz = THREE.MathUtils.lerp(isPortrait ? 8.6 : 7.0, isPortrait ? 9.8 : 8.6, eased);
        lx = THREE.MathUtils.lerp(0.6, 1.75, eased);
        ly = 1.15;
        lz = THREE.MathUtils.lerp(0.1, 4.2, eased);
        targetFov = isPortrait ? 48 : 42;
      }
    } else if (store.breakerBlown || store.activeHazard === 'BREAKER_BLOWN') {
      // Pan toward the 3D breaker panel on the back wall
      tx = isPortrait ? 1.65 : 1.75;
      ty = isPortrait ? 2.4 : 2.35;
      tz = isPortrait ? 6.8 : 5.6;
      lx = 2.0;
      ly = 1.85;
      lz = -1.6;
      targetFov = isPortrait ? 48 : 40;
    } else if (store.activeHazard === 'MISSING_SOCKET') {
      // Elevate & tilt down for rolling 10mm socket & oil slick visibility
      tx = 0.1;
      ty = isPortrait ? 3.8 : 3.45;
      tz = isPortrait ? 8.8 : 7.2;
      lx = 0.0;
      ly = 0.55;
      lz = 0.55;
      targetFov = isPortrait ? 50 : 42;
    } else if (store.torqueActive && step) {
      // Dynamic 3/4 hero close-up framing the active 3D tool in the upper viewport
      const preset = HOTSPOT_CLOSEUP_PRESETS[step.hotspot] ?? HOTSPOT_CLOSEUP_PRESETS.engine;
      const pullZ = isPortrait ? 1.32 : 1.0;
      lx = preset.look[0];
      ly = preset.look[1] - (isPortrait ? 0.16 : 0);
      lz = preset.look[2];
      tx = lx + (preset.pos[0] - lx) * (isPortrait ? 1.12 : 1.0);
      ty = ly + (preset.pos[1] - ly) * (isPortrait ? 1.1 : 1.0);
      tz = lz + (preset.pos[2] - lz) * pullZ;
      targetFov = isPortrait ? 46 : 38;
    } else if (store.buddy.active && !isPortrait) {
      // Favor the right bay when the chatty shop buddy walks in
      tx = 1.05;
      ty = 2.2;
      tz = 7.1;
      lx = 1.15;
      ly = 1.38;
      lz = 0.25;
      targetFov = 39;
    } else if (isPortrait) {
      const portraitPull = THREE.MathUtils.clamp((0.9 - aspect) / 0.48, 0, 1);
      tx = 0.15;
      ty = 2.45;
      tz = THREE.MathUtils.lerp(9.8, 10.6, portraitPull);
      lx = 0.12;
      ly = 1.3;
      lz = -0.15;
      targetFov = THREE.MathUtils.lerp(46, 54, portraitPull);
    } else {
      const clampedAspect = THREE.MathUtils.clamp(aspect, 0.9, 1.85);
      const pullFactor = THREE.MathUtils.clamp((1.65 - clampedAspect) / 0.65, 0, 1);
      tx = 0.35;
      ty = THREE.MathUtils.lerp(2.32, 2.48, pullFactor);
      tz = THREE.MathUtils.clamp(7.65 + pullFactor * 2.1, 7.65, 9.75);
      lx = 0.05;
      ly = 1.38;
      lz = -0.2;
      targetFov = THREE.MathUtils.clamp(38 + pullFactor * 4, 38, 42);
    }

    const lerpStep = Math.min(1, delta * 5.2);
    currentPos.current.lerp(targetPosVec.current.set(tx, ty, tz), lerpStep);
    currentLook.current.lerp(targetLookVec.current.set(lx, ly, lz), lerpStep);

    if (Math.abs(persp.fov - targetFov) > 0.1) {
      persp.fov = THREE.MathUtils.lerp(persp.fov, targetFov, Math.min(1, delta * 6));
      persp.updateProjectionMatrix();
    }

    const shake = store.cameraShake;
    let offsetX = 0;
    let offsetY = 0;
    if (shake.timeLeft > 0 && shake.intensity !== 'none') {
      const ratio = shake.timeLeft / Math.max(0.01, shake.maxTime);
      const amp = (shake.intensity === 'explosion-shake' ? 0.28 : 0.1) * ratio;
      const t = state.clock.elapsedTime * 58;
      offsetX = Math.sin(t * 1.7) * amp;
      offsetY = Math.cos(t * 2.3) * amp;
    }

    persp.position.set(
      currentPos.current.x + offsetX,
      currentPos.current.y + offsetY,
      currentPos.current.z,
    );
    persp.lookAt(currentLook.current);
  });

  return null;
}
