'use client';

import type {
  ImageSegmenter,
  ImageSegmenterResult,
} from '@mediapipe/tasks-vision';

export interface PersonMaskFrame {
  width: number;
  height: number;
  data: Uint8Array;
}

// Pinned to installed @mediapipe/tasks-vision version in package.json
const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const SELFIE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export class ArPersonSegmenter {
  private segmenter: ImageSegmenter | null = null;
  private runningMode: 'VIDEO' | 'IMAGE' = 'VIDEO';
  private initPromise: Promise<void> | null = null;
  private personMaskIndex: number | null = null;
  private lastVideoTimestampMs = -1;
  private maskScratch: Uint8Array = new Uint8Array(0);

  async init(mode: 'VIDEO' | 'IMAGE' = 'VIDEO'): Promise<void> {
    if (this.segmenter) {
      if (this.runningMode !== mode) {
        await this.segmenter.setOptions({ runningMode: mode });
        this.runningMode = mode;
      }
      return;
    }

    if (this.initPromise) {
      await this.initPromise;
      const readySeg = this.segmenter as ImageSegmenter | null;
      if (readySeg && this.runningMode !== mode) {
        await readySeg.setOptions({ runningMode: mode });
        this.runningMode = mode;
      }
      return;
    }

    this.initPromise = (async () => {
      const visionPkg = await import('@mediapipe/tasks-vision');
      const { FilesetResolver, ImageSegmenter: MpImageSegmenter } = visionPkg;
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

      const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
        MpImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
            delegate,
          },
          runningMode: mode,
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });

      try {
        this.segmenter = await createWithDelegate('GPU');
      } catch {
        this.segmenter = await createWithDelegate('CPU');
      }

      this.runningMode = mode;
      this.resolvePersonLabelIndex();
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  private resolvePersonLabelIndex(): void {
    if (!this.segmenter) return;
    try {
      const labels = this.segmenter.getLabels?.() ?? [];
      if (labels.length >= 2) {
        const idx = labels.findIndex((label) =>
          /person|selfie|foreground/i.test(label),
        );
        this.personMaskIndex = idx >= 0 ? idx : 1;
      } else {
        this.personMaskIndex = 0;
      }
    } catch {
      this.personMaskIndex = null;
    }
  }

  private extractPersonMask(result: ImageSegmenterResult): PersonMaskFrame | null {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) return null;

    let targetIndex = 0;
    if (masks.length >= 2) {
      targetIndex =
        this.personMaskIndex !== null && this.personMaskIndex < masks.length
          ? this.personMaskIndex
          : 1;
    }

    const mask = masks[targetIndex] ?? masks[0];
    if (!mask) return null;

    const width = mask.width;
    const height = mask.height;
    const expectedLen = width * height;
    if (expectedLen <= 0) return null;

    const floatData = mask.getAsFloat32Array();
    if (this.maskScratch.length !== expectedLen) {
      this.maskScratch = new Uint8Array(expectedLen);
    }

    const len = Math.min(expectedLen, floatData.length);
    for (let i = 0; i < len; i++) {
      const val = floatData[i];
      const byteVal = val <= 0 ? 0 : val >= 1 ? 255 : Math.round(val * 255);
      this.maskScratch[i] = byteVal;
    }

    return {
      width,
      height,
      data: this.maskScratch,
    };
  }

  private closeResultMasks(result: ImageSegmenterResult): void {
    try {
      result.confidenceMasks?.forEach((m) => m.close?.());
      result.categoryMask?.close?.();
      result.close?.();
    } catch {
      // Ignore cleanup errors
    }
  }

  segmentVideoFrame(
    video: HTMLVideoElement,
    timestampMs: number,
  ): PersonMaskFrame | null {
    if (!this.segmenter || this.runningMode !== 'VIDEO') return null;
    if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    const safeTs = Math.max(
      this.lastVideoTimestampMs + 1,
      Math.round(timestampMs),
    );
    this.lastVideoTimestampMs = safeTs;

    let extracted: PersonMaskFrame | null = null;
    this.segmenter.segmentForVideo(video, safeTs, (result) => {
      extracted = this.extractPersonMask(result);
      this.closeResultMasks(result);
    });

    return extracted;
  }

  async segmentImage(
    source: HTMLImageElement | HTMLCanvasElement,
  ): Promise<PersonMaskFrame | null> {
    await this.init('IMAGE');
    if (!this.segmenter) return null;

    let extracted: PersonMaskFrame | null = null;
    this.segmenter.segment(source, (result) => {
      extracted = this.extractPersonMask(result);
      this.closeResultMasks(result);
    });

    return extracted;
  }

  dispose(): void {
    try {
      this.segmenter?.close();
    } catch {
      // Ignore close error
    }
    this.segmenter = null;
    this.initPromise = null;
    this.personMaskIndex = null;
  }
}
