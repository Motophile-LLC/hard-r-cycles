'use client';

import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { VisemeCode } from './types';

export interface FaceTrackingSample {
  detected: boolean;
  viseme: VisemeCode;
  jawOpen: number;
  blinkL: number;
  blinkR: number;
  browUp: number;
  browDown: number;
  eyeGazeX: number;
  eyeGazeY: number;
  browL: number;
  browR: number;
  headRoll: number;
  headYaw: number;
  headPitch: number;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function readBlendshapeScore(
  categories: Array<{ categoryName: string; score: number }>,
  name: string,
): number {
  for (let i = 0; i < categories.length; i++) {
    if (categories[i].categoryName === name) {
      return categories[i].score;
    }
  }
  return 0;
}

export function blendshapesToViseme(
  categories: Array<{ categoryName: string; score: number }>,
): {
  viseme: VisemeCode;
  jawOpen: number;
  blinkL: number;
  blinkR: number;
  browUp: number;
  browDown: number;
  eyeGazeX: number;
  eyeGazeY: number;
  browL: number;
  browR: number;
} {
  const jawOpen = readBlendshapeScore(categories, 'jawOpen');
  const mouthClose = readBlendshapeScore(categories, 'mouthClose');
  const pucker = readBlendshapeScore(categories, 'mouthPucker');
  const funnel = readBlendshapeScore(categories, 'mouthFunnel');
  const rollLower = readBlendshapeScore(categories, 'mouthRollLower');
  const upperUp =
    (readBlendshapeScore(categories, 'mouthUpperUpLeft') +
      readBlendshapeScore(categories, 'mouthUpperUpRight')) *
    0.5;
  const smile =
    (readBlendshapeScore(categories, 'mouthSmileLeft') +
      readBlendshapeScore(categories, 'mouthSmileRight')) *
    0.5;
  const stretch =
    (readBlendshapeScore(categories, 'mouthStretchLeft') +
      readBlendshapeScore(categories, 'mouthStretchRight')) *
    0.5;

  const rawBlinkL = readBlendshapeScore(categories, 'eyeBlinkLeft');
  const rawBlinkR = readBlendshapeScore(categories, 'eyeBlinkRight');
  // Pass unclipped raw blink scores so StudioClient adaptive baseline calibration works accurately
  const blinkL = clamp01(rawBlinkL);
  const blinkR = clamp01(rawBlinkR);

  // Eye gaze (mirror-aligned: looking right on selfie -> +X on canvas, looking up -> -Y)
  const lookInL = readBlendshapeScore(categories, 'eyeLookInLeft');
  const lookOutL = readBlendshapeScore(categories, 'eyeLookOutLeft');
  const lookUpL = readBlendshapeScore(categories, 'eyeLookUpLeft');
  const lookDownL = readBlendshapeScore(categories, 'eyeLookDownLeft');
  const lookInR = readBlendshapeScore(categories, 'eyeLookInRight');
  const lookOutR = readBlendshapeScore(categories, 'eyeLookOutRight');
  const lookUpR = readBlendshapeScore(categories, 'eyeLookUpRight');
  const lookDownR = readBlendshapeScore(categories, 'eyeLookDownRight');

  const rawGazeX = (lookInL + lookOutR - (lookOutL + lookInR)) * 0.5;
  const eyeGazeX = Math.max(-1, Math.min(1, rawGazeX * 1.9));
  const rawGazeY = (lookDownL + lookDownR - (lookUpL + lookUpR)) * 0.5;
  const eyeGazeY = Math.max(-1, Math.min(1, rawGazeY * 1.7));

  // Per-side eyebrow raise (+1) / furrow (-1)
  const browInnerUp = readBlendshapeScore(categories, 'browInnerUp');
  const browOuterUpL = readBlendshapeScore(categories, 'browOuterUpLeft');
  const browOuterUpR = readBlendshapeScore(categories, 'browOuterUpRight');
  const browDownL = readBlendshapeScore(categories, 'browDownLeft');
  const browDownR = readBlendshapeScore(categories, 'browDownRight');
  const browUp = browInnerUp;
  const browDown = (browDownL + browDownR) * 0.5;

  const browL = Math.max(
    -1,
    Math.min(1, (browInnerUp * 0.75 + browOuterUpL * 0.95) * 1.35 - browDownL * 1.25),
  );
  const browR = Math.max(
    -1,
    Math.min(1, (browInnerUp * 0.75 + browOuterUpR * 0.95) * 1.35 - browDownR * 1.25),
  );

  const effectiveOpen = Math.max(0, jawOpen - mouthClose * 0.28);

  let viseme: VisemeCode = 'X';
  if (pucker > 0.36 && effectiveOpen >= 0.06 && effectiveOpen < 0.3) {
    viseme = 'E';
  } else if (funnel > 0.26 && effectiveOpen >= 0.08) {
    viseme = 'E';
  } else if (rollLower > 0.28 && upperUp > 0.12 && effectiveOpen < 0.22) {
    viseme = 'F';
  } else if (effectiveOpen >= 0.26) {
    viseme = 'D';
  } else if (effectiveOpen >= 0.14) {
    viseme = 'C';
  } else if (
    effectiveOpen >= 0.055 ||
    (effectiveOpen >= 0.04 && (smile > 0.52 || stretch > 0.45))
  ) {
    viseme = 'B';
  } else {
    viseme = 'X';
  }

  return {
    viseme,
    jawOpen: effectiveOpen,
    blinkL,
    blinkR,
    browUp,
    browDown,
    eyeGazeX,
    eyeGazeY,
    browL,
    browR,
  };
}

export function audioLevelToViseme(rms: number): {
  viseme: VisemeCode;
  jawOpen: number;
} {
  if (rms < 0.028) return { viseme: 'X', jawOpen: 0 };
  if (rms < 0.065) return { viseme: 'B', jawOpen: 0.16 };
  if (rms < 0.13) return { viseme: 'C', jawOpen: 0.34 };
  return { viseme: 'D', jawOpen: 0.58 };
}

function matrixToEuler(m: number[] | Float32Array): {
  headRoll: number;
  headYaw: number;
  headPitch: number;
} {
  if (!m || m.length < 12) {
    return { headRoll: 0, headYaw: 0, headPitch: 0 };
  }
  const m00 = m[0];
  const m10 = m[1];
  const m20 = m[2];
  const m21 = m[6];
  const m22 = m[10];

  const pitch = Math.atan2(m21, m22);
  const yaw = Math.atan2(-m20, Math.sqrt(m21 * m21 + m22 * m22));
  const roll = Math.atan2(m10, m00);

  // Mirror-aligned for natural front selfie cam movement
  return {
    headRoll: Math.max(-0.42, Math.min(0.42, -roll)),
    headYaw: Math.max(-0.45, Math.min(0.45, -yaw)),
    headPitch: Math.max(-0.35, Math.min(0.35, pitch)),
  };
}

export class HardRCamFaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private lastTimestampMs = -1;
  private lastVideoTime = -1;
  private cachedSample: FaceTrackingSample | null = null;

  async init(): Promise<void> {
    if (this.landmarker) return;
    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    this.initPromise = (async () => {
      const visionPkg = await import('@mediapipe/tasks-vision');
      const { FilesetResolver, FaceLandmarker: MpFaceLandmarker } = visionPkg;
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

      const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
        MpFaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate,
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });

      try {
        this.landmarker = await createWithDelegate('GPU');
      } catch {
        this.landmarker = await createWithDelegate('CPU');
      }
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  detectFrame(
    video: HTMLVideoElement,
    timestampMs: number,
  ): FaceTrackingSample | null {
    if (!this.landmarker) return null;
    if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    // Avoid re-running MediaPipe on duplicate video frames
    if (video.currentTime === this.lastVideoTime && this.cachedSample) {
      return this.cachedSample;
    }
    this.lastVideoTime = video.currentTime;

    const safeTs = Math.max(this.lastTimestampMs + 1, Math.round(timestampMs));
    this.lastTimestampMs = safeTs;

    const result: FaceLandmarkerResult = this.landmarker.detectForVideo(
      video,
      safeTs,
    );

    const blendshapes = result.faceBlendshapes?.[0]?.categories;
    if (!blendshapes || blendshapes.length === 0) {
      this.cachedSample = {
        detected: false,
        viseme: 'X',
        jawOpen: 0,
        blinkL: 0,
        blinkR: 0,
        browUp: 0,
        browDown: 0,
        eyeGazeX: 0,
        eyeGazeY: 0,
        browL: 0,
        browR: 0,
        headRoll: 0,
        headYaw: 0,
        headPitch: 0,
      };
      return this.cachedSample;
    }

    const {
      viseme,
      jawOpen,
      blinkL,
      blinkR,
      browUp,
      browDown,
      eyeGazeX,
      eyeGazeY,
      browL,
      browR,
    } = blendshapesToViseme(blendshapes);
    const mat = result.facialTransformationMatrixes?.[0]?.data;
    const { headRoll, headYaw, headPitch } = mat
      ? matrixToEuler(mat)
      : { headRoll: 0, headYaw: 0, headPitch: 0 };

    this.cachedSample = {
      detected: true,
      viseme,
      jawOpen,
      blinkL,
      blinkR,
      browUp,
      browDown,
      eyeGazeX,
      eyeGazeY,
      browL,
      browR,
      headRoll,
      headYaw,
      headPitch,
    };
    return this.cachedSample;
  }

  dispose(): void {
    try {
      this.landmarker?.close();
    } catch {
      // Ignore close error
    }
    this.landmarker = null;
    this.initPromise = null;
    this.cachedSample = null;
  }
}
