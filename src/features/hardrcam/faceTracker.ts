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
  // Responsive blink curve: 0.14 starts eyelid drop, 0.52 = fully closed
  const blinkL = clamp01((rawBlinkL - 0.14) / 0.38);
  const blinkR = clamp01((rawBlinkR - 0.14) / 0.38);

  const browUp = readBlendshapeScore(categories, 'browInnerUp');
  const browDown =
    (readBlendshapeScore(categories, 'browDownLeft') +
      readBlendshapeScore(categories, 'browDownRight')) *
    0.5;

  const effectiveOpen = Math.max(0, jawOpen - mouthClose * 0.42);

  let viseme: VisemeCode = 'X';
  if (pucker > 0.45 && effectiveOpen < 0.32) {
    viseme = 'E';
  } else if (funnel > 0.34 && effectiveOpen >= 0.14) {
    viseme = 'E';
  } else if (rollLower > 0.3 && upperUp > 0.14 && effectiveOpen < 0.24) {
    viseme = 'F';
  } else if (effectiveOpen >= 0.42) {
    viseme = 'D';
  } else if (effectiveOpen >= 0.22) {
    viseme = 'C';
  } else if (effectiveOpen >= 0.08 || smile > 0.45 || stretch > 0.38) {
    viseme = 'B';
  } else if (mouthClose > 0.45 || jawOpen < 0.05) {
    viseme = 'X';
  } else {
    viseme = 'A';
  }

  return { viseme, jawOpen: effectiveOpen, blinkL, blinkR, browUp, browDown };
}

export function audioLevelToViseme(rms: number): {
  viseme: VisemeCode;
  jawOpen: number;
} {
  if (rms < 0.025) return { viseme: 'X', jawOpen: 0 };
  if (rms < 0.06) return { viseme: 'B', jawOpen: 0.18 };
  if (rms < 0.13) return { viseme: 'C', jawOpen: 0.36 };
  return { viseme: 'D', jawOpen: 0.62 };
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
        headRoll: 0,
        headYaw: 0,
        headPitch: 0,
      };
      return this.cachedSample;
    }

    const { viseme, jawOpen, blinkL, blinkR, browUp, browDown } =
      blendshapesToViseme(blendshapes);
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
