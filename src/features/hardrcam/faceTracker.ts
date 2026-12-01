'use client';

import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { VisemeCode } from './types';

export interface FaceTrackingSample {
  detected: boolean;
  viseme: VisemeCode;
  jawOpen: number;
  blinkL: number;
  blinkR: number;
  headRoll: number;
  headYaw: number;
  headPitch: number;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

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
): { viseme: VisemeCode; jawOpen: number; blinkL: number; blinkR: number } {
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

  const blinkL = readBlendshapeScore(categories, 'eyeBlinkLeft');
  const blinkR = readBlendshapeScore(categories, 'eyeBlinkRight');

  const effectiveOpen = Math.max(0, jawOpen - mouthClose * 0.45);

  let viseme: VisemeCode = 'X';
  if (pucker > 0.48 && effectiveOpen < 0.35) {
    viseme = 'E';
  } else if (funnel > 0.36 && effectiveOpen >= 0.15) {
    viseme = 'E';
  } else if (rollLower > 0.32 && upperUp > 0.16 && effectiveOpen < 0.25) {
    viseme = 'F';
  } else if (effectiveOpen >= 0.44) {
    viseme = 'D';
  } else if (effectiveOpen >= 0.24) {
    viseme = 'C';
  } else if (effectiveOpen >= 0.1 || smile > 0.42 || stretch > 0.36) {
    viseme = 'B';
  } else if (mouthClose > 0.45 || jawOpen < 0.06) {
    viseme = 'X';
  } else {
    viseme = 'A';
  }

  return { viseme, jawOpen: effectiveOpen, blinkL, blinkR };
}

export function audioLevelToViseme(rms: number): {
  viseme: VisemeCode;
  jawOpen: number;
} {
  if (rms < 0.025) return { viseme: 'X', jawOpen: 0 };
  if (rms < 0.06) return { viseme: 'B', jawOpen: 0.16 };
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
  // MediaPipe 4x4 transformation matrix is column-major
  const m00 = m[0];
  const m10 = m[1];
  const m20 = m[2];
  const m21 = m[6];
  const m22 = m[10];

  const pitch = Math.atan2(m21, m22);
  const yaw = Math.atan2(-m20, Math.sqrt(m21 * m21 + m22 * m22));
  const roll = Math.atan2(m10, m00);

  return {
    headRoll: Math.max(-0.45, Math.min(0.45, roll)),
    headYaw: Math.max(-0.5, Math.min(0.5, yaw)),
    headPitch: Math.max(-0.4, Math.min(0.4, pitch)),
  };
}

export class HardRCamFaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private lastTimestampMs = -1;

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

    const safeTs = Math.max(this.lastTimestampMs + 1, Math.round(timestampMs));
    this.lastTimestampMs = safeTs;

    const result: FaceLandmarkerResult = this.landmarker.detectForVideo(
      video,
      safeTs,
    );

    const blendshapes = result.faceBlendshapes?.[0]?.categories;
    if (!blendshapes || blendshapes.length === 0) {
      return {
        detected: false,
        viseme: 'X',
        jawOpen: 0,
        blinkL: 0,
        blinkR: 0,
        headRoll: 0,
        headYaw: 0,
        headPitch: 0,
      };
    }

    const { viseme, jawOpen, blinkL, blinkR } = blendshapesToViseme(blendshapes);
    const mat = result.facialTransformationMatrixes?.[0]?.data;
    const { headRoll, headYaw, headPitch } = mat
      ? matrixToEuler(mat)
      : { headRoll: 0, headYaw: 0, headPitch: 0 };

    return {
      detected: true,
      viseme,
      jawOpen,
      blinkL,
      blinkR,
      headRoll,
      headYaw,
      headPitch,
    };
  }

  dispose(): void {
    try {
      this.landmarker?.close();
    } catch {
      // Ignore close error
    }
    this.landmarker = null;
    this.initPromise = null;
  }
}
