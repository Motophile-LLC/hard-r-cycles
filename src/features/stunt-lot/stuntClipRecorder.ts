import { BIKE_MODELS, STUNT_ARENAS } from '@/data/modelRegistry';
import { stuntAudio } from './stuntAudioEngine';
import {
  getCamModuleBadgeText,
  type StuntClipAspect,
  type StuntRecordingCamStyle,
  type StuntRecordingSourceId,
} from './stuntCameraModules';
import { registerClipFrameCapture } from './stuntVirtualCamera';
import { resolveDirectorTarget } from './TyPaceSetterAI';
import { useStuntStore } from './useStuntStore';

export interface RecordedStuntClip {
  blob: Blob;
  url: string;
  mimeType: string;
  durationSec: number;
  cameraLabel: string;
  aspect: StuntClipAspect;
}

export interface StuntClipResult {
  ok: boolean;
  blob: Blob | null;
  objectUrl: string | null;
  mimeType: string;
  durationSec: number;
  cameraLabel: string;
  aspect: StuntClipAspect;
}

export interface StuntClipSession {
  stop: () => Promise<StuntClipResult>;
  abort: () => void;
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/webm;codecs=vp9',
];

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore probe error and keep checking fallbacks
    }
  }
  return '';
}

function extensionForMime(mime: string): string {
  return mime.includes('mp4') ? 'mp4' : 'webm';
}

function drawCoverFrame(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  dstW: number,
  dstH: number,
  srcW?: number,
  srcH?: number,
): void {
  const sw = srcW || src.width || dstW;
  const sh = srcH || src.height || dstH;
  const srcRatio = sw / sh;
  const dstRatio = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;

  if (srcRatio > dstRatio) {
    cropW = sh * dstRatio;
    sx = (sw - cropW) * 0.5;
  } else {
    cropH = sw / dstRatio;
    sy = (sh - cropH) * 0.5;
  }
  ctx.drawImage(src, sx, sy, cropW, cropH, 0, 0, dstW, dstH);
}

function drawComicOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  elapsedSec: number,
  camBadge: string | null,
): void {
  const state = useStuntStore.getState();
  const arena = STUNT_ARENAS[state.arenaId];
  const bike = BIKE_MODELS[state.bikeId];
  const pad = Math.round(w * 0.032);
  const topH = Math.round(h * 0.075);
  const botH = Math.round(h * 0.088);

  // Subtle bold border frame
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = Math.max(6, Math.round(w * 0.01));
  ctx.strokeRect(0, 0, w, h);

  // Top banner
  ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
  ctx.fillRect(0, 0, w, topH);
  ctx.fillStyle = '#facc15';
  ctx.font = `900 ${Math.round(topH * 0.42)}px Impact, "Arial Black", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('HARD R CYCLES', pad, topH * 0.52);

  ctx.fillStyle = '#38bdf8';
  ctx.font = `800 ${Math.round(topH * 0.26)}px system-ui, sans-serif`;
  ctx.textAlign = 'right';
  const topRightLabel = camBadge
    ? `${arena.shortLabel.toUpperCase()} • ${camBadge}`
    : arena.shortLabel.toUpperCase();
  ctx.fillText(topRightLabel, w - pad, topH * 0.52);

  // Live trick callout badge
  if (state.activeTrickLabel) {
    const badgeY = topH + Math.round(h * 0.055);
    ctx.font = `900 ${Math.round(w * 0.038)}px Impact, "Arial Black", sans-serif`;
    const labelText = state.activeTrickLabel.toUpperCase();
    const tw = ctx.measureText(labelText).width;
    const bw = Math.min(w - pad * 2, tw + 36);
    const bh = Math.round(w * 0.072);
    ctx.fillStyle = state.isBailed ? '#ef4444' : '#facc15';
    ctx.fillRect((w - bw) * 0.5, badgeY - bh * 0.5, bw, bh);
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 4;
    ctx.strokeRect((w - bw) * 0.5, badgeY - bh * 0.5, bw, bh);
    ctx.fillStyle = state.isBailed ? '#ffffff' : '#09090b';
    ctx.textAlign = 'center';
    ctx.fillText(labelText, w * 0.5, badgeY + 1);
  }

  // Bottom telemetry bar
  ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
  ctx.fillRect(0, h - botH, w, botH);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, h - botH, w, 4);

  const rowY = h - botH * 0.48;
  const directorTarget = resolveDirectorTarget(state.directorTargetPeerId);
  const subjectBike = directorTarget ? BIKE_MODELS[directorTarget.bikeId] : bike;
  const subjectSpeed = directorTarget
    ? Math.round(Math.abs(directorTarget.pose.speed) * 2.237)
    : state.speedMph;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(botH * 0.34)}px system-ui, sans-serif`;
  ctx.fillText(
    directorTarget
      ? `FILMING: ${directorTarget.handle.toUpperCase()} • ${subjectBike.displayName.toUpperCase()}`
      : `${subjectBike.displayName.toUpperCase()}`,
    pad,
    rowY - botH * 0.16,
  );
  ctx.fillStyle = '#a1a1aa';
  ctx.font = `700 ${Math.round(botH * 0.24)}px system-ui, sans-serif`;
  ctx.fillText(`REC ${elapsedSec.toFixed(1)}S • HARDRCYCLES.COM`, pad, rowY + botH * 0.22);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4ade80';
  ctx.font = `900 ${Math.round(botH * 0.4)}px monospace`;
  ctx.fillText(`${subjectSpeed} MPH`, w - pad, rowY - botH * 0.12);
  ctx.fillStyle = '#facc15';
  ctx.font = `800 ${Math.round(botH * 0.26)}px monospace`;
  ctx.fillText(`${state.totalScore.toLocaleString()} PTS`, w - pad, rowY + botH * 0.24);
}

export function canShareClipFile(mimeType: string): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const ext = extensionForMime(mimeType);
    const probe = new File([new Uint8Array([0])], `probe.${ext}`, {
      type: mimeType || `video/${ext}`,
    });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareClipBlob(blob: Blob, mimeType: string): Promise<boolean> {
  const ext = extensionForMime(mimeType);
  const fileName = `hard-r-clip-${Date.now()}.${ext}`;
  const file = new File([blob], fileName, { type: mimeType || `video/${ext}` });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: 'Hard R Cycles Stunt Clip',
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function downloadClipBlob(blob: Blob, mimeType: string): void {
  const ext = extensionForMime(mimeType);
  const fileName = `hard-r-clip-${Date.now()}.${ext}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function startStuntClipRecording(options: {
  maxSeconds?: number;
  aspect?: StuntClipAspect;
  sourceCamId?: StuntRecordingSourceId | null;
  camStyle?: StuntRecordingCamStyle;
  onTick?: (elapsedSec: number) => void;
  onAutoStop?: (result: StuntClipResult) => void;
} = {}): StuntClipSession | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }

  const aspect = options.aspect ?? 'auto';
  const sourceCamId = options.sourceCamId ?? null;
  const camStyle = options.camStyle ?? 'dynamic';
  const camBadge = getCamModuleBadgeText(sourceCamId, camStyle);
  const cameraLabel = camBadge ?? 'DIRECTOR CAM';

  const isPortrait =
    aspect === '9:16'
      ? true
      : aspect === '16:9'
        ? false
        : window.innerHeight > window.innerWidth;
  const outW = isPortrait ? 720 : 1280;
  const outH = isPortrait ? 1280 : 720;

  const offscreen = document.createElement('canvas');
  offscreen.width = outW;
  offscreen.height = outH;
  if (typeof offscreen.captureStream !== 'function') {
    return null;
  }
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  const mimeType = pickSupportedMimeType();
  let videoStream = offscreen.captureStream(0);
  let manualTrack = videoStream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;
  const useManualFrame = typeof manualTrack?.requestFrame === 'function';
  if (!useManualFrame) {
    videoStream.getTracks().forEach((t) => t.stop());
    videoStream = offscreen.captureStream(30);
    manualTrack = undefined;
  }

  const clipAudioStream = useStuntStore.getState().audioEnabled
    ? stuntAudio.getClipAudioStream()
    : null;
  const tracks = [
    ...videoStream.getVideoTracks(),
    ...(clipAudioStream ? clipAudioStream.getAudioTracks() : []),
  ];
  const stream = tracks.length > 1 ? new MediaStream(tracks) : videoStream;
  let recorder: MediaRecorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 })
      : new MediaRecorder(stream);
  } catch {
    try {
      recorder = mimeType
        ? new MediaRecorder(videoStream, { mimeType, videoBitsPerSecond: 2_500_000 })
        : new MediaRecorder(videoStream);
    } catch {
      return null;
    }
  }

  const maxSeconds = options.maxSeconds ?? 10;
  const chunks: BlobPart[] = [];
  const startedAtMs = performance.now();
  let stopped = false;
  let aborted = false;
  let autoStopTriggered = false;
  let lastReportedSec = -1;

  recorder.ondataavailable = (ev) => {
    if (!aborted && ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  let resolveStop: ((res: StuntClipResult) => void) | null = null;
  const stopPromise = new Promise<StuntClipResult>((resolve) => {
    resolveStop = resolve;
  });

  const finalize = (elapsedSec: number): StuntClipResult => {
    const finalMime = recorder.mimeType || mimeType || 'video/webm';
    registerClipFrameCapture(null);
    // Only stop the canvas video tracks; never kill the shared singleton audio destination track!
    videoStream.getTracks().forEach((t) => t.stop());

    if (aborted || chunks.length === 0) {
      const empty: StuntClipResult = {
        ok: false,
        blob: null,
        objectUrl: null,
        mimeType: finalMime,
        durationSec: elapsedSec,
        cameraLabel,
        aspect,
      };
      resolveStop?.(empty);
      return empty;
    }

    const blob = new Blob(chunks, { type: finalMime });
    const objectUrl = URL.createObjectURL(blob);
    const result: StuntClipResult = {
      ok: true,
      blob,
      objectUrl,
      mimeType: finalMime,
      durationSec: elapsedSec,
      cameraLabel,
      aspect,
    };
    resolveStop?.(result);
    return result;
  };

  recorder.onstop = () => {
    const elapsedSec = (performance.now() - startedAtMs) / 1000;
    const res = finalize(elapsedSec);
    if (autoStopTriggered && !aborted) {
      options.onAutoStop?.(res);
    }
  };

  const stopInternal = (isAuto: boolean): Promise<StuntClipResult> => {
    if (!stopped) {
      stopped = true;
      autoStopTriggered = isAuto;
      registerClipFrameCapture(null);
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          finalize((performance.now() - startedAtMs) / 1000);
        }
      } catch {
        finalize((performance.now() - startedAtMs) / 1000);
      }
    }
    return stopPromise;
  };

  recorder.start(250);

  registerClipFrameCapture({
    sourceCamId,
    camStyle,
    outW,
    outH,
    startedAtMs,
    onFrame: (sourceCanvas, elapsedSec, srcW, srcH) => {
      if (stopped) return;
      try {
        drawCoverFrame(ctx, sourceCanvas, outW, outH, srcW, srcH);
        drawComicOverlay(ctx, outW, outH, elapsedSec, camBadge);
        manualTrack?.requestFrame?.();
      } catch {
        // Ignore transient WebGL context glitches during frame draw
      }

      const wholeSec = Math.floor(elapsedSec);
      if (wholeSec !== lastReportedSec) {
        lastReportedSec = wholeSec;
        options.onTick?.(Math.min(maxSeconds, elapsedSec));
      }

      if (elapsedSec >= maxSeconds) {
        void stopInternal(true);
      }
    },
  });

  return {
    stop: () => stopInternal(false),
    abort: () => {
      aborted = true;
      chunks.length = 0;
      void stopInternal(false);
    },
  };
}
