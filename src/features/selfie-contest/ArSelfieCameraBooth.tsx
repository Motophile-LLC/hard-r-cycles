'use client';

import {
  Camera,
  FlipHorizontal2,
  RefreshCw,
  Scissors,
  Sparkles,
  SwitchCamera,
  Timer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArPersonSegmenter, type PersonMaskFrame } from './arSegmenter';
import { ArToonWebGLEngine } from './arToonEngine';
import { AR_BIKE_PROPS, SELFIE_BACKDROPS, SELFIE_CHARACTER_META } from './gates';
import {
  drawArSelfieStage,
  exportCanvasToSelfieAsset,
  loadCanvasImage,
  preloadArAssets,
  type RenderedSelfieAsset,
} from './selfieCanvasRenderer';
import type {
  ArInkStyle,
  ArSceneConfig,
  SelfieAspect,
  SelfieBackdropId,
  SelfieCharacterId,
} from './types';

export interface ArSelfieCameraBoothProps {
  isActive: boolean;
  character: SelfieCharacterId;
  poseId: string;
  aspect: SelfieAspect;
  backdrop: SelfieBackdropId;
  liveSnapshotDataUrl: string | null;
  arConfig: ArSceneConfig;
  riderDisplayName: string;
  riderBikeLabel: string;
  socialHandle: string;
  caption: string;
  isVip: boolean;
  onUpdateArConfig: (patch: Partial<ArSceneConfig>) => void;
  onAssetReady: (asset: RenderedSelfieAsset | null) => void;
  onCameraError?: (msg: string | null) => void;
}

type BoothMode = 'idle' | 'starting' | 'live' | 'snapped';

interface CapturedSubjectState {
  sourceCanvas: HTMLCanvasElement;
  mask: PersonMaskFrame | null;
  kind: 'camera' | 'upload';
}

function cloneMaskFrame(mask: PersonMaskFrame | null): PersonMaskFrame | null {
  if (!mask) return null;
  return {
    width: mask.width,
    height: mask.height,
    data: new Uint8Array(mask.data),
  };
}

export function ArSelfieCameraBooth({
  isActive,
  character,
  poseId,
  aspect,
  backdrop,
  liveSnapshotDataUrl,
  arConfig,
  riderDisplayName,
  riderBikeLabel,
  socialHandle,
  caption,
  isVip,
  onUpdateArConfig,
  onAssetReady,
  onCameraError,
}: ArSelfieCameraBoothProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const segmenterRef = useRef<ArPersonSegmenter | null>(null);
  const toonEngineRef = useRef<ArToonWebGLEngine | null>(null);
  const liveSnapshotImgRef = useRef<HTMLImageElement | null>(null);
  const latestMaskRef = useRef<PersonMaskFrame | null>(null);
  const capturedRef = useRef<CapturedSubjectState | null>(null);
  const timerIdRef = useRef<number | null>(null);
  const startAttemptRef = useRef(0);

  const [boothMode, setBoothMode] = useState<BoothMode>('idle');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [segmenterStatus, setSegmenterStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error'
  >('idle');
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashActive, setFlashActive] = useState(false);
  const [assetsLoadedTick, setAssetsLoadedTick] = useState(0);
  const [camError, setCamError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const stagePropsRef = useRef({
    character,
    poseId,
    aspect,
    backdrop,
    arConfig,
    riderDisplayName,
    riderBikeLabel,
    socialHandle,
    caption,
    isVip,
  });

  useEffect(() => {
    stagePropsRef.current = {
      character,
      poseId,
      aspect,
      backdrop,
      arConfig,
      riderDisplayName,
      riderBikeLabel,
      socialHandle,
      caption,
      isVip,
    };
  }, [
    character,
    poseId,
    aspect,
    backdrop,
    arConfig,
    riderDisplayName,
    riderBikeLabel,
    socialHandle,
    caption,
    isVip,
  ]);

  const stopCameraStream = useCallback(() => {
    startAttemptRef.current += 1;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const ensureToonEngine = useCallback(() => {
    if (!toonEngineRef.current) {
      toonEngineRef.current = new ArToonWebGLEngine();
    }
    return toonEngineRef.current;
  }, []);

  const ensureSegmenter = useCallback(
    async (mode: 'VIDEO' | 'IMAGE'): Promise<ArPersonSegmenter | null> => {
      try {
        if (!segmenterRef.current) {
          segmenterRef.current = new ArPersonSegmenter();
        }
        setSegmenterStatus('loading');
        await segmenterRef.current.init(mode);
        setSegmenterStatus('ready');
        return segmenterRef.current;
      } catch {
        setSegmenterStatus('error');
        return null;
      }
    },
    [],
  );

  // Preload active sprites, backgrounds, logo & optional bike prop
  useEffect(() => {
    let cancelled = false;
    const charMeta = SELFIE_CHARACTER_META[character];
    const poseObj = charMeta.poses.find((p) => p.id === poseId) ?? charMeta.poses[0];
    const backdropMeta = SELFIE_BACKDROPS.find((b) => b.id === backdrop);
    const bikeMeta = AR_BIKE_PROPS.find((b) => b.id === arConfig.bikeProp);

    void preloadArAssets([
      '/brand/hard-r-cycles-logo.png',
      poseObj.spriteUrl,
      backdropMeta?.imageUrl,
      bikeMeta?.spriteUrl,
    ]).then(() => {
      if (!cancelled) {
        setAssetsLoadedTick((t) => t + 1);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [character, poseId, backdrop, arConfig.bikeProp]);

  // Decode live 3D canvas snapshot when selected
  useEffect(() => {
    let cancelled = false;
    if (backdrop !== 'live_3d' || !liveSnapshotDataUrl) {
      liveSnapshotImgRef.current = null;
      return;
    }
    void loadCanvasImage(liveSnapshotDataUrl).then((img) => {
      if (!cancelled) {
        liveSnapshotImgRef.current = img;
        setAssetsLoadedTick((t) => t + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [backdrop, liveSnapshotDataUrl]);

  // Render composed stage & emit high-res RenderedSelfieAsset when idle or snapped
  const renderStaticOrSnappedAsset = useCallback(async () => {
    const previewCanvas = previewCanvasRef.current;
    if (!previewCanvas) return;

    const p = stagePropsRef.current;
    const isStory = p.aspect === 'story';
    const previewW = isStory ? 540 : 720;
    const previewH = isStory ? 960 : 720;

    if (previewCanvas.width !== previewW || previewCanvas.height !== previewH) {
      previewCanvas.width = previewW;
      previewCanvas.height = previewH;
    }

    const captured = capturedRef.current;
    let subjectCanvas: HTMLCanvasElement | null = null;
    if (captured) {
      const engine = ensureToonEngine();
      subjectCanvas = engine.render(captured.sourceCanvas, captured.mask, {
        width: captured.sourceCanvas.width,
        height: captured.sourceCanvas.height,
        mirror: captured.kind === 'camera' ? p.arConfig.mirrorCamera : false,
        useMask: p.arConfig.cutoutEnabled && Boolean(captured.mask),
        inkStyle: p.arConfig.inkStyle,
      });
    }

    const previewCtx = previewCanvas.getContext('2d');
    if (previewCtx) {
      drawArSelfieStage(previewCtx, previewW, previewH, {
        character: p.character,
        poseId: p.poseId,
        aspect: p.aspect,
        backdrop: p.backdrop,
        arConfig: p.arConfig,
        arSubjectCanvas: subjectCanvas,
        liveSnapshotImg: liveSnapshotImgRef.current,
        riderDisplayName: p.riderDisplayName,
        riderBikeLabel: p.riderBikeLabel,
        socialHandle: p.socialHandle,
        caption: p.caption,
        isVip: p.isVip,
        showRiderPassBadge: !subjectCanvas,
      });
    }

    // Also render full 1080p export asset for Download / Share / Submit
    const exportCanvas = document.createElement('canvas');
    const expW = 1080;
    const expH = isStory ? 1920 : 1080;
    exportCanvas.width = expW;
    exportCanvas.height = expH;
    const expCtx = exportCanvas.getContext('2d');
    if (!expCtx) return;

    drawArSelfieStage(expCtx, expW, expH, {
      character: p.character,
      poseId: p.poseId,
      aspect: p.aspect,
      backdrop: p.backdrop,
      arConfig: p.arConfig,
      arSubjectCanvas: subjectCanvas,
      liveSnapshotImg: liveSnapshotImgRef.current,
      riderDisplayName: p.riderDisplayName,
      riderBikeLabel: p.riderBikeLabel,
      socialHandle: p.socialHandle,
      caption: p.caption,
      isVip: p.isVip,
      showRiderPassBadge: !subjectCanvas,
    });

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) setIsExporting(true);
    });
    try {
      const asset = await exportCanvasToSelfieAsset(
        exportCanvas,
        p.character,
        p.aspect,
      );
      onAssetReady(asset);
    } finally {
      cancelled = true;
      setIsExporting(false);
    }
  }, [ensureToonEngine, onAssetReady]);

  // Re-render whenever controls change while in idle or snapped mode
  useEffect(() => {
    if (!isActive || boothMode === 'live' || boothMode === 'starting') return;
    void renderStaticOrSnappedAsset();
  }, [
    isActive,
    boothMode,
    assetsLoadedTick,
    character,
    poseId,
    aspect,
    backdrop,
    arConfig,
    riderDisplayName,
    riderBikeLabel,
    socialHandle,
    caption,
    isVip,
    renderStaticOrSnappedAsset,
  ]);

  // Stop camera automatically if modal closes, switches tab, or unmounts
  useEffect(() => {
    if (isActive) return;
    stopCameraStream();
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setCountdown(null);
      setBoothMode((prev) =>
        prev === 'live' || prev === 'starting' ? 'idle' : prev,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [isActive, stopCameraStream]);

  useEffect(() => {
    return () => {
      stopCameraStream();
      segmenterRef.current?.dispose();
      segmenterRef.current = null;
      toonEngineRef.current?.dispose();
      toonEngineRef.current = null;
    };
  }, [stopCameraStream]);

  // Live 30fps AR loop
  useEffect(() => {
    if (!isActive || boothMode !== 'live') return;

    let cancelled = false;
    const engine = ensureToonEngine();

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const previewCanvas = previewCanvasRef.current;

      if (
        video &&
        previewCanvas &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        const p = stagePropsRef.current;
        const isStory = p.aspect === 'story';
        const previewW = isStory ? 540 : 720;
        const previewH = isStory ? 960 : 720;

        if (
          previewCanvas.width !== previewW ||
          previewCanvas.height !== previewH
        ) {
          previewCanvas.width = previewW;
          previewCanvas.height = previewH;
        }

        let mask: PersonMaskFrame | null = null;
        if (p.arConfig.cutoutEnabled && segmenterRef.current) {
          mask = segmenterRef.current.segmentVideoFrame(
            video,
            performance.now(),
          );
          if (mask) {
            latestMaskRef.current = mask;
          }
        }

        const toonCanvas = engine.render(video, mask, {
          width: video.videoWidth,
          height: video.videoHeight,
          mirror: p.arConfig.mirrorCamera,
          useMask: p.arConfig.cutoutEnabled && Boolean(mask),
          inkStyle: p.arConfig.inkStyle,
        });

        const ctx = previewCanvas.getContext('2d');
        if (ctx) {
          drawArSelfieStage(ctx, previewW, previewH, {
            character: p.character,
            poseId: p.poseId,
            aspect: p.aspect,
            backdrop: p.backdrop,
            arConfig: p.arConfig,
            arSubjectCanvas: toonCanvas,
            liveSnapshotImg: liveSnapshotImgRef.current,
            riderDisplayName: p.riderDisplayName,
            riderBikeLabel: p.riderBikeLabel,
            socialHandle: p.socialHandle,
            caption: p.caption,
            isVip: p.isVip,
            showRiderPassBadge: false,
          });
        }
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isActive, boothMode, ensureToonEngine]);

  const startLiveCamera = useCallback(
    async (requestedFacing: 'user' | 'environment' = facingMode) => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        const msg =
          'Live camera is not supported in this browser — upload a photo below to apply the Hard R cartoon cutout!';
        setCamError(msg);
        onCameraError?.(msg);
        return;
      }

      stopCameraStream();
      const attemptId = ++startAttemptRef.current;
      capturedRef.current = null;
      latestMaskRef.current = null;
      setCamError(null);
      onCameraError?.(null);
      setBoothMode('starting');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 960 },
            height: { ideal: 960 },
          },
        });

        if (attemptId !== startAttemptRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        // Load MediaPipe segmenter in parallel/before entering live loop
        await ensureSegmenter('VIDEO');

        if (attemptId !== startAttemptRef.current) {
          return;
        }

        setBoothMode('live');
      } catch (err) {
        stopCameraStream();
        setBoothMode('idle');
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission blocked. Allow camera access or upload a photo below to cartoonize it!'
            : 'Could not start camera. Check camera permissions or upload a photo below.';
        setCamError(msg);
        onCameraError?.(msg);
      }
    },
    [ensureSegmenter, facingMode, onCameraError, stopCameraStream],
  );

  const performSnap = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth <= 0) return;

    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = video.videoWidth;
    snapCanvas.height = video.videoHeight;
    const sCtx = snapCanvas.getContext('2d');
    if (!sCtx) return;
    sCtx.drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height);

    // Get freshest mask on the exact snapped frame
    let snappedMask = cloneMaskFrame(latestMaskRef.current);
    if (segmenterRef.current && stagePropsRef.current.arConfig.cutoutEnabled) {
      const fresh = await segmenterRef.current.segmentImage(snapCanvas);
      if (fresh) {
        snappedMask = cloneMaskFrame(fresh);
      }
    }

    capturedRef.current = {
      sourceCanvas: snapCanvas,
      mask: snappedMask,
      kind: 'camera',
    };

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 180);

    stopCameraStream();
    setBoothMode('snapped');
    await renderStaticOrSnappedAsset();
  }, [renderStaticOrSnappedAsset, stopCameraStream]);

  const handleSnapButtonClick = () => {
    if (boothMode !== 'live') return;
    if (!timerEnabled) {
      void performSnap();
      return;
    }

    if (countdown !== null) return;
    let remaining = 3;
    setCountdown(remaining);
    timerIdRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (timerIdRef.current !== null) {
          window.clearInterval(timerIdRef.current);
          timerIdRef.current = null;
        }
        setCountdown(null);
        void performSnap();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    onUpdateArConfig({ mirrorCamera: nextFacing === 'user' });
    if (boothMode === 'live' || boothMode === 'starting') {
      void startLiveCamera(nextFacing);
    }
  };

  const handleUploadPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      const msg = 'Please upload a PNG, JPEG, or WebP photo.';
      setCamError(msg);
      onCameraError?.(msg);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      const msg = 'Source photo must be under 10 MB.';
      setCamError(msg);
      onCameraError?.(msg);
      return;
    }

    setCamError(null);
    onCameraError?.(null);
    stopCameraStream();

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadCanvasImage(objectUrl);
      if (!img) {
        setCamError('Unable to decode uploaded photo.');
        return;
      }

      const maxDim = 1080;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const uploadCanvas = document.createElement('canvas');
      uploadCanvas.width = w;
      uploadCanvas.height = h;
      const uCtx = uploadCanvas.getContext('2d');
      if (!uCtx) return;
      uCtx.drawImage(img, 0, 0, w, h);

      let mask: PersonMaskFrame | null = null;
      const seg = await ensureSegmenter('IMAGE');
      if (seg) {
        const res = await seg.segmentImage(uploadCanvas);
        mask = cloneMaskFrame(res);
      }

      capturedRef.current = {
        sourceCanvas: uploadCanvas,
        mask,
        kind: 'upload',
      };
      setBoothMode('snapped');
      await renderStaticOrSnappedAsset();
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleClearSnap = () => {
    capturedRef.current = null;
    latestMaskRef.current = null;
    setBoothMode('idle');
  };

  const hasCapturedSubject = boothMode === 'snapped';

  return (
    <div className="space-y-2.5">
      {/* Hidden live camera element feeding WebGL2 + MediaPipe */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="pointer-events-none fixed -left-[9999px] h-px w-px opacity-0"
      />

      {/* Top AR Shader & Camera Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-black bg-white px-2.5 py-2 shadow-[2px_2px_0px_#000]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-black uppercase text-zinc-600">
            Ink:
          </span>
          {(['classic', 'bold', 'heavy'] as ArInkStyle[]).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => onUpdateArConfig({ inkStyle: style })}
              aria-pressed={arConfig.inkStyle === style}
              className={`cursor-pointer rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                arConfig.inkStyle === style
                  ? 'bg-zinc-900 text-amber-300'
                  : 'bg-zinc-100 text-zinc-800 hover:bg-amber-100'
              }`}
            >
              {style}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdateArConfig({ cutoutEnabled: !arConfig.cutoutEnabled })
            }
            aria-pressed={arConfig.cutoutEnabled}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
              arConfig.cutoutEnabled
                ? 'bg-emerald-300 text-black'
                : 'bg-zinc-100 text-zinc-700'
            }`}
          >
            <Scissors className="h-3 w-3" aria-hidden="true" />
            {arConfig.cutoutEnabled ? 'AR Cutout' : 'Full Frame'}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateArConfig({ mirrorCamera: !arConfig.mirrorCamera })
            }
            aria-pressed={arConfig.mirrorCamera}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
              arConfig.mirrorCamera
                ? 'bg-amber-200 text-black'
                : 'bg-zinc-100 text-zinc-700'
            }`}
          >
            <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
            Mirror
          </button>
        </div>
      </div>

      {/* Live AR Viewfinder / Snapped Preview Stage */}
      <div className="relative flex min-h-[280px] items-center justify-center overflow-hidden rounded-2xl border-3 border-black bg-zinc-900 p-2.5 shadow-[4px_4px_0px_#000]">
        <canvas
          ref={previewCanvasRef}
          aria-label={`AR Cartoon Selfie stage with ${SELFIE_CHARACTER_META[character].displayName}`}
          className={`rounded-xl border-2 border-black object-contain ${
            aspect === 'story' ? 'max-h-[46dvh] w-auto' : 'max-h-[42dvh] w-auto'
          }`}
        />

        {/* Camera Flash Overlay */}
        {flashActive ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-white/90 transition-opacity"
          />
        ) : null}

        {/* Countdown Overlay */}
        {countdown !== null ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <span className="rounded-3xl border-4 border-black bg-amber-300 px-8 py-4 text-6xl font-black text-black shadow-[6px_6px_0px_#000]">
              {countdown}
            </span>
          </div>
        ) : null}

        {/* Loading Overlay while camera / MediaPipe initializes */}
        {boothMode === 'starting' || segmenterStatus === 'loading' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-amber-300">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-amber-300 border-t-transparent" />
            <p className="text-xs font-black uppercase">
              {boothMode === 'starting'
                ? 'Starting AR Cartoon Cam...'
                : 'Loading On-Device Person Cutout...'}
            </p>
          </div>
        ) : null}

        {/* Idle Start Overlay */}
        {boothMode === 'idle' ? (
          <div className="absolute inset-x-4 bottom-4 flex flex-col items-center gap-2 rounded-2xl border-3 border-black bg-zinc-950/88 p-3 text-center backdrop-blur-xs">
            <p className="text-[11px] font-black uppercase text-amber-300">
              Jump Into the Shop Next to {SELFIE_CHARACTER_META[character].displayName}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void startLiveCamera()}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-emerald-400 px-4 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                Start AR Cartoon Cam
              </button>
              <label
                htmlFor="ar-selfie-photo-upload"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-amber-300 px-3.5 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload &amp; Toonize
              </label>
            </div>
          </div>
        ) : null}

        {/* Status badge when exporting or segmenter fallback */}
        {isExporting ? (
          <span className="absolute top-4 left-4 rounded-lg border-2 border-black bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase text-black">
            Inking PNG...
          </span>
        ) : boothMode === 'live' ? (
          <span className="absolute top-4 left-4 inline-flex items-center gap-1 rounded-lg border-2 border-black bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase text-black">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
            LIVE AR TOON
          </span>
        ) : null}
      </div>

      {camError ? (
        <p className="rounded-xl border-2 border-red-700 bg-red-100 px-3 py-2 text-xs font-bold text-red-900">
          {camError}
        </p>
      ) : null}

      {segmenterStatus === 'error' && arConfig.cutoutEnabled ? (
        <p className="rounded-xl border-2 border-black bg-amber-100 px-3 py-1.5 text-[11px] font-bold text-zinc-800">
          Person cutout model could not load on this network — running Full-Frame Cartoon mode.
        </p>
      ) : null}

      {/* Hidden File Input shared by Idle overlay & Action strip */}
      <input
        id="ar-selfie-photo-upload"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void handleUploadPhoto(file);
        }}
      />

      {/* Shutter & Camera Controls Row */}
      <div className="flex flex-wrap items-center gap-2">
        {boothMode === 'live' ? (
          <>
            <button
              type="button"
              disabled={countdown !== null}
              onClick={handleSnapButtonClick}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border-3 border-black bg-red-600 px-4 text-xs font-black uppercase text-white shadow-[4px_4px_0px_#000] hover:bg-red-500 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {countdown !== null
                ? `Snapping in ${countdown}...`
                : 'Snap Cartoon Photo!'}
            </button>
            <button
              type="button"
              onClick={() => setTimerEnabled((v) => !v)}
              aria-pressed={timerEnabled}
              title="3-second self-timer"
              className={`inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-2xl border-3 border-black px-3 text-xs font-black uppercase shadow-[3px_3px_0px_#000] ${
                timerEnabled
                  ? 'bg-amber-300 text-black'
                  : 'bg-white text-zinc-800 hover:bg-zinc-100'
              }`}
            >
              <Timer className="h-4 w-4" aria-hidden="true" />
              3s
            </button>
            <button
              type="button"
              onClick={handleFlipCamera}
              title="Switch front/back camera"
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-2xl border-3 border-black bg-white px-3 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-zinc-100"
            >
              <SwitchCamera className="h-4 w-4" aria-hidden="true" />
              Flip
            </button>
          </>
        ) : hasCapturedSubject ? (
          <>
            <button
              type="button"
              onClick={() => void startLiveCamera()}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-3 border-black bg-emerald-400 px-4 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-300"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retake Live
            </button>
            <label
              htmlFor="ar-selfie-photo-upload"
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-2xl border-3 border-black bg-amber-200 px-3.5 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-300"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Swap Photo
            </label>
            <button
              type="button"
              onClick={handleClearSnap}
              aria-label="Clear captured selfie"
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-2xl border-3 border-black bg-red-100 px-3 text-xs font-black uppercase text-red-900 shadow-[3px_3px_0px_#000] hover:bg-red-200"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear
            </button>
          </>
        ) : (
          <p className="text-[11px] font-bold text-zinc-600">
            Hit <strong>Start AR Cartoon Cam</strong> above to pose live inside the shop, or upload any photo to apply the Hard R ink shader.
          </p>
        )}
      </div>
    </div>
  );
}
