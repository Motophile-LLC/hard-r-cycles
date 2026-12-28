'use client';

import {
  ArrowLeft,
  Camera,
  Check,
  Clapperboard,
  Flag,
  Flame,
  MapPin,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RotateCcw,
  Square,
  Timer,
  Trash2,
  Trophy,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StuntRunRecord } from '@/app/api/stunt-runs/route';
import {
  BIKE_MODELS,
  CHARACTER_MODELS,
  STUNT_ARENAS,
} from '@/data/modelRegistry';
import { trackShopEvent } from '@/lib/analytics';
import { useGameStore } from '@/store/useGameStore';
import { useShopStore } from '@/store/useShopStore';
import { useCoarsePointer } from '@/utils/useCoarsePointer';
import { stuntAudio } from './stuntAudioEngine';
import {
  getCamModuleBadgeText,
  STUNT_CAMERA_MODULE_MAP,
  STUNT_CAMERA_MODULES,
  type StuntClipAspect,
  type StuntRecordingSourceId,
} from './stuntCameraModules';
import {
  startStuntClipRecording,
  type RecordedStuntClip,
  type StuntClipResult,
  type StuntClipSession,
} from './stuntClipRecorder';
import { StuntClipReviewModal } from './StuntClipReviewModal';
import { StuntGarageDrawer } from './StuntGarageDrawer';
import { localRiderPose } from './stuntMultiplayer';
import { RaceSetupModal, StuntRaceOverlay } from './StuntRaceOverlay';
import { downloadStuntActionSnapshot } from './stuntSnapshot';
import { resolvePortableTripodPos } from './trackCameraSafety';
import { TY_DIRECTOR_PEER_ID } from './TyPaceSetterAI';
import {
  queueStuntTrick,
  resetStuntControls,
  setStuntControlPatch,
  useStuntStore,
} from './useStuntStore';

function formatLapClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s * 10) % 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function AnalogSteerPad({ compact = false }: { compact?: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [visualX, setVisualX] = useState(0); // -1 (left) .. +1 (right)

  const updateSteerFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const half = Math.max(1, rect.width * 0.5 - (compact ? 20 : 24));
      const dx = clientX - (rect.left + rect.width * 0.5);
      const raw = Math.max(-1, Math.min(1, dx / half));
      const deadzoned = Math.abs(raw) < 0.08 ? 0 : raw;
      setVisualX(deadzoned);
      // Convention in StuntBikeController: steer +1 turns LEFT, steer -1 turns RIGHT
      setStuntControlPatch({ steer: -deadzoned });
    },
    [compact],
  );

  const releasePointer = useCallback((pointerId: number) => {
    if (activePointerIdRef.current !== pointerId) return;
    activePointerIdRef.current = null;
    setVisualX(0);
    setStuntControlPatch({ steer: 0 });
  }, []);

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Analog steering"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(visualX * 100)}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        if (activePointerIdRef.current !== null) return;
        activePointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer capture error
        }
        updateSteerFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        updateSteerFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        releasePointer(e.pointerId);
      }}
      onPointerCancel={(e) => releasePointer(e.pointerId)}
      className={`relative flex items-center justify-between rounded-2xl border-black px-3 shadow-[3px_3px_0px_#000] select-none touch-none ${
        compact
          ? 'h-12 w-40 border-2 bg-zinc-900/80'
          : 'h-16 w-44 border-3 bg-zinc-900/90 px-3.5 shadow-[4px_4px_0px_#000] sm:h-18 sm:w-52'
      }`}
    >
      <span className={compact ? 'text-xs font-black text-zinc-400' : 'text-sm font-black text-zinc-400'}>◀</span>
      <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
        Steer
      </span>
      <span className={compact ? 'text-xs font-black text-zinc-400' : 'text-sm font-black text-zinc-400'}>▶</span>

      <div
        className={`pointer-events-none absolute top-1/2 left-1/2 flex items-center justify-center rounded-xl border-2 border-black bg-amber-300 text-xs font-black text-black shadow-[2px_2px_0px_#000] ${
          compact ? 'h-9 w-9' : 'h-12 w-12 sm:h-13 sm:w-13'
        }`}
        style={{
          transform: `translate(calc(-50% + ${visualX * (compact ? 48 : 56)}px), -50%)`,
        }}
      >
        <span className={compact ? 'h-4 w-1 rounded-full bg-black/70' : 'h-5 w-1 rounded-full bg-black/70'} />
      </div>
    </div>
  );
}

const CAMERA_LABELS = {
  chase: 'Chase',
  close: 'Close',
  cinema: 'Clip',
  module: 'Spot',
} as const;

const ASPECT_OPTIONS: Array<{ id: StuntClipAspect; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: '9:16', label: '9:16 Reels' },
  { id: '16:9', label: '16:9 Wide' },
];

function computePortableTripodDropPos(): [number, number, number] {
  return resolvePortableTripodPos(
    useStuntStore.getState().arenaId,
    localRiderPose.x,
    localRiderPose.y,
    localRiderPose.z,
    localRiderPose.yaw,
  );
}

export function StuntLotHUD() {
  const isCoarsePointer = useCoarsePointer();
  const viewMode = useShopStore((s) => s.viewMode);
  const activeTestRide = useGameStore((s) => s.activeTestRide);
  const userProfile = useShopStore((s) => s.userProfile);
  const authAccessToken = useShopStore((s) => s.authAccessToken);

  const arenaId = useStuntStore((s) => s.arenaId);
  const lapCount = useStuntStore((s) => s.lapCount);
  const currentLapSeconds = useStuntStore((s) => s.currentLapSeconds);
  const bestLapSeconds = useStuntStore((s) => s.bestLapSeconds);
  const characterId = useStuntStore((s) => s.characterId);
  const bikeId = useStuntStore((s) => s.bikeId);
  const mode = useStuntStore((s) => s.mode);
  const cameraMode = useStuntStore((s) => s.cameraMode);
  const activeCamModuleId = useStuntStore((s) => s.activeCamModuleId);
  const nearbyCamModuleId = useStuntStore((s) => s.nearbyCamModuleId);
  const customTripodPos = useStuntStore((s) => s.customTripodPos);
  const clipAspect = useStuntStore((s) => s.clipAspect);
  const recordingCamModuleId = useStuntStore((s) => s.recordingCamModuleId);
  const recordingCamStyle = useStuntStore((s) => s.recordingCamStyle);
  const clipReviewOpen = useStuntStore((s) => s.clipReviewOpen);
  const audioEnabled = useStuntStore((s) => s.audioEnabled);
  const directorTargetPeerId = useStuntStore((s) => s.directorTargetPeerId);
  const remotePeers = useStuntStore((s) => s.remotePeers);
  const autoGas = useStuntStore((s) => s.autoGas);
  const wheelieActive = useStuntStore((s) => s.wheelieActive);
  const mpStatus = useStuntStore((s) => s.mpStatus);
  const onlineCount = useStuntStore((s) => s.onlineCount);
  const roomCode = useStuntStore((s) => s.roomCode);
  const touchControlsOverride = useStuntStore((s) => s.touchControlsOverride);
  const tuningBuff = useStuntStore((s) => s.tuningBuff);
  const runFinished = useStuntStore((s) => s.runFinished);
  const timeLeftSeconds = useStuntStore((s) => s.timeLeftSeconds);
  const totalScore = useStuntStore((s) => s.totalScore);
  const activeComboPoints = useStuntStore((s) => s.activeComboPoints);
  const comboMultiplier = useStuntStore((s) => s.comboMultiplier);
  const activeTrickLabel = useStuntStore((s) => s.activeTrickLabel);
  const bestCombo = useStuntStore((s) => s.bestCombo);
  const longestWheelieFt = useStuntStore((s) => s.longestWheelieFt);
  const bailCount = useStuntStore((s) => s.bailCount);
  const isBailed = useStuntStore((s) => s.isBailed);
  const isAirborne = useStuntStore((s) => s.isAirborne);
  const speedMph = useStuntStore((s) => s.speedMph);
  const wheelieAngleDeg = useStuntStore((s) => s.wheelieAngleDeg);
  const isDrifting = useStuntStore((s) => s.isDrifting);
  const nearDriftCar = useStuntStore((s) => s.nearDriftCar);
  const lastBailLine = useStuntStore((s) => s.lastBailLine);
  const lastBailSpeaker = useStuntStore((s) => s.lastBailSpeaker);

  const [snapshotSaved, setSnapshotSaved] = useState(false);
  const [raceSetupOpen, setRaceSetupOpen] = useState(false);
  const [camSpotsOpen, setCamSpotsOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [isCompactLandscape, setIsCompactLandscape] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [clipElapsedSec, setClipElapsedSec] = useState(0);
  const [clipNotice, setClipNotice] = useState<string | null>(null);
  const [lastClip, setLastClip] = useState<RecordedStuntClip | null>(null);
  const lastClipUrlRef = useRef<string | null>(null);
  const clipSessionRef = useRef<StuntClipSession | null>(null);
  const toggleClipRecordRef = useRef<
    (overrideSourceId?: StuntRecordingSourceId | null) => Promise<void>
  >(async () => {});

  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardRows, setLeaderboardRows] = useState<StuntRunRecord[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [handleDraft, setHandleDraft] = useState<string | null>(null);
  const [postingScore, setPostingScore] = useState(false);
  const [postedSource, setPostedSource] = useState<'supabase' | 'local' | null>(null);

  const showTouchControls = touchControlsOverride ?? isCoarsePointer;
  const riderHandle = handleDraft ?? (userProfile?.mechanic_handle || 'Wrencher');

  const flashClipNotice = useCallback((msg: string) => {
    setClipNotice(msg);
    window.setTimeout(() => setClipNotice(null), 2600);
  }, []);

  const openClipReview = useCallback((clip: RecordedStuntClip) => {
    resetStuntControls();
    stuntAudio.setMuted(true);
    if (lastClipUrlRef.current && lastClipUrlRef.current !== clip.url) {
      URL.revokeObjectURL(lastClipUrlRef.current);
    }
    lastClipUrlRef.current = clip.url;
    setLastClip(clip);
    useStuntStore.getState().setClipReviewOpen(true);
  }, []);

  const closeClipReview = useCallback(() => {
    useStuntStore.getState().setClipReviewOpen(false);
    stuntAudio.setMuted(!useStuntStore.getState().audioEnabled);
  }, []);

  const fetchLeaderboard = useCallback(async () => {
    setLoadingBoard(true);
    try {
      const res = await fetch('/api/stunt-runs?mode=jam_2m&limit=15');
      if (res.ok) {
        const json = (await res.json()) as { records?: StuntRunRecord[] };
        if (Array.isArray(json.records)) {
          setLeaderboardRows(json.records);
        }
      }
    } catch {
      // Tolerate offline leaderboard read
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  const toggleLeaderboard = () => {
    const next = !leaderboardOpen;
    setLeaderboardOpen(next);
    if (next) {
      void fetchLeaderboard();
    }
  };

  // Cleanup any running recording and object URL on unmount or exit
  useEffect(() => {
    return () => {
      if (clipSessionRef.current) {
        clipSessionRef.current.abort();
        clipSessionRef.current = null;
      }
      useStuntStore.getState().setRecordingClipState(false, null);
      useStuntStore.getState().setClipReviewOpen(false);
      if (lastClipUrlRef.current) {
        URL.revokeObjectURL(lastClipUrlRef.current);
        lastClipUrlRef.current = null;
      }
    };
  }, []);

  // Track short landscape phone viewports & native fullscreen state
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-height: 520px)');
    const syncCompact = () => setIsCompactLandscape(mq.matches);
    syncCompact();
    mq.addEventListener('change', syncCompact);

    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const syncFs = () => {
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);

    return () => {
      mq.removeEventListener('change', syncCompact);
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  // Unlock Web Audio on first user gesture while inside riding arenas
  useEffect(() => {
    if (viewMode !== 'STUNT_LOT') return undefined;
    const unlockOnce = () => {
      stuntAudio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, [viewMode]);

  // Unified Desktop Keyboard Input -> stuntControls ref
  useEffect(() => {
    if (viewMode !== 'STUNT_LOT') return undefined;

    const pressed = new Set<string>();

    const syncControlsFromKeys = () => {
      const up = pressed.has('KeyW') || pressed.has('ArrowUp');
      const down = pressed.has('KeyS') || pressed.has('ArrowDown');
      const left = pressed.has('KeyA') || pressed.has('ArrowLeft');
      const right = pressed.has('KeyD') || pressed.has('ArrowRight');
      const stoppie =
        pressed.has('ControlLeft') || pressed.has('ControlRight') || pressed.has('KeyE');
      const burnout = pressed.has('Space');

      setStuntControlPatch({
        throttle: up ? 1 : 0,
        brake: down ? 1 : 0,
        steer: (left ? 1 : 0) - (right ? 1 : 0),
        pitch: stoppie ? -1 : 0,
        burnout,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (useShopStore.getState().viewMode !== 'STUNT_LOT') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (useStuntStore.getState().clipReviewOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          closeClipReview();
        }
        return;
      }

      if (e.code === 'KeyR') {
        e.preventDefault();
        useStuntStore.getState().triggerBikeReset();
        return;
      }

      if (!e.repeat) {
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyQ') {
          e.preventDefault();
          useStuntStore.getState().toggleWheelie();
          return;
        }
        if (e.code === 'KeyC') {
          e.preventDefault();
          useStuntStore.getState().cycleCameraMode();
          return;
        }
        if (e.code === 'KeyV') {
          e.preventDefault();
          void toggleClipRecordRef.current();
          return;
        }
        if (e.code === 'Escape' && useStuntStore.getState().directorTargetPeerId) {
          useStuntStore.getState().setDirectorTargetPeer(null);
          return;
        }
        if (e.code === 'KeyP') {
          e.preventDefault();
          useStuntStore.getState().dropCustomTripod(computePortableTripodDropPos());
          flashClipNotice('Tripod Set! Press [V] or Rec to film 10s');
          return;
        }
        if (e.code === 'KeyG') {
          e.preventDefault();
          const st = useStuntStore.getState();
          st.setGarageOpen(!st.garageOpen);
          return;
        }
        if (e.code === 'KeyJ' || e.key === '1') {
          queueStuntTrick('whip');
          return;
        }
        if (e.code === 'KeyK' || e.key === '2') {
          queueStuntTrick('superman');
          return;
        }
        if (e.code === 'KeyL' || e.key === '3') {
          queueStuntTrick('flip');
          return;
        }
      }

      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      pressed.add(e.code);
      syncControlsFromKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressed.delete(e.code);
      syncControlsFromKeys();
    };

    const onBlur = () => {
      pressed.clear();
      resetStuntControls();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      resetStuntControls();
    };
  }, [viewMode, flashClipNotice, closeClipReview]);

  const handleToggleClipRecord = useCallback(
    async (overrideSourceId?: StuntRecordingSourceId | null) => {
      const finalizeResult = (res: StuntClipResult) => {
        if (res.ok && res.objectUrl && res.blob) {
          openClipReview({
            blob: res.blob,
            url: res.objectUrl,
            mimeType: res.mimeType,
            durationSec: res.durationSec,
            cameraLabel: res.cameraLabel,
            aspect: res.aspect,
          });
        } else {
          flashClipNotice('No Clip');
        }
      };

      if (clipSessionRef.current) {
        const session = clipSessionRef.current;
        clipSessionRef.current = null;
        setIsRecordingClip(false);
        useStuntStore.getState().setRecordingClipState(false, null);
        setClipElapsedSec(0);
        const res = await session.stop();
        finalizeResult(res);
        return;
      }

      stuntAudio.unlock();
      const st = useStuntStore.getState();
      let sourceCamId: StuntRecordingSourceId | null;
      if (overrideSourceId !== undefined) {
        sourceCamId = overrideSourceId;
      } else if (st.directorTargetPeerId) {
        sourceCamId = null;
      } else if (st.nearbyCamModuleId) {
        sourceCamId = st.nearbyCamModuleId;
      } else if (st.customTripodPos) {
        sourceCamId = 'custom_tripod';
      } else if (st.cameraMode === 'module' && st.activeCamModuleId) {
        sourceCamId = st.activeCamModuleId;
      } else {
        sourceCamId = 'dynamic_follow';
      }

      const session = startStuntClipRecording({
        maxSeconds: 10,
        aspect: st.clipAspect,
        sourceCamId,
        camStyle: st.recordingCamStyle,
        onTick: (sec) => setClipElapsedSec(Math.floor(sec)),
        onAutoStop: (res) => {
          clipSessionRef.current = null;
          setIsRecordingClip(false);
          useStuntStore.getState().setRecordingClipState(false, null);
          setClipElapsedSec(0);
          finalizeResult(res);
        },
      });
      if (!session) {
        flashClipNotice('Clip Unsupported');
        return;
      }
      clipSessionRef.current = session;
      setClipElapsedSec(0);
      setIsRecordingClip(true);
      useStuntStore.getState().setRecordingClipState(true, sourceCamId);
    },
    [flashClipNotice, openClipReview],
  );

  useEffect(() => {
    toggleClipRecordRef.current = handleToggleClipRecord;
  }, [handleToggleClipRecord]);

  if (viewMode !== 'STUNT_LOT') return null;

  const activeBike = BIKE_MODELS[bikeId];
  const activeRider = CHARACTER_MODELS[characterId];
  const activeArena = STUNT_ARENAS[arenaId];

  const handleToggleFullscreen = async () => {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
        return;
      }
      if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen();
        return;
      }
      if (typeof root.webkitRequestFullscreen === 'function') {
        await root.webkitRequestFullscreen();
        return;
      }
      flashClipNotice('iPhone: Share → Add to Home Screen for Fullscreen!');
    } catch {
      flashClipNotice('iPhone: Share → Add to Home Screen for Fullscreen!');
    }
  };

  const handleDropPortableCam = () => {
    useStuntStore.getState().dropCustomTripod(computePortableTripodDropPos());
    setCamSpotsOpen(false);
    flashClipNotice('Tripod Set! Press [V] or Rec to film 10s');
  };

  const nearbyCamCfg =
    arenaId === 'stunt_lot' && nearbyCamModuleId
      ? STUNT_CAMERA_MODULE_MAP[nearbyCamModuleId]
      : null;
  const directorTargetLabel =
    directorTargetPeerId === TY_DIRECTOR_PEER_ID
      ? 'TY • #261'
      : directorTargetPeerId
        ? remotePeers.find((p) => p.id === directorTargetPeerId)?.handle ?? null
        : null;

  const handleActionSnapshot = async () => {
    const ok = await downloadStuntActionSnapshot({
      riderName: activeRider.displayName,
      bikeName: activeBike.displayName,
      score: totalScore,
      wheelieFt: longestWheelieFt,
      bestCombo,
    });
    if (ok) {
      setSnapshotSaved(true);
      window.setTimeout(() => setSnapshotSaved(false), 2200);
    }
  };

  const handlePostRunScore = async () => {
    if (postingScore || postedSource) return;
    setPostingScore(true);
    try {
      const res = await fetch('/api/stunt-runs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authAccessToken ? { Authorization: `Bearer ${authAccessToken}` } : {}),
        },
        body: JSON.stringify({
          rider_handle: riderHandle.trim() || 'Wrencher',
          character_id: characterId,
          bike_id: bikeId,
          mode,
          total_score: totalScore,
          best_combo: bestCombo,
          longest_wheelie_ft: longestWheelieFt,
          bail_count: bailCount,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { source?: 'supabase' | 'local' };
        setPostedSource(json.source ?? 'local');
        trackShopEvent(
          'stunt_run_complete',
          {
            characterId,
            bikeId,
            mode,
            totalScore,
            bestCombo,
            longestWheelieFt,
            bailCount,
          },
          authAccessToken,
        );
        void fetchLeaderboard();
      }
    } finally {
      setPostingScore(false);
    }
  };

  // Multi-touch-safe pointer capture hold handler (works cleanly alongside analog steer slider!)
  const holdButton = (onPress: () => void, onRelease: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture error
      }
      onPress();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onRelease();
    },
    onPointerCancel: () => onRelease(),
  });

  const activeSpotLabel =
    activeCamModuleId === 'custom_tripod'
      ? 'Portable Tripod'
      : activeCamModuleId
        ? STUNT_CAMERA_MODULE_MAP[activeCamModuleId].shortLabel
        : 'Spot Cam';
  const recordingBadgeLabel =
    getCamModuleBadgeText(recordingCamModuleId, recordingCamStyle) ?? 'DIRECTOR CAM';

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-20 flex flex-col justify-between ${
        isCompactLandscape
          ? 'pt-[max(0.25rem,env(safe-area-inset-top))] pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[max(0.35rem,env(safe-area-inset-left))] pr-[max(0.35rem,env(safe-area-inset-right))]'
          : 'pt-[max(0.45rem,env(safe-area-inset-top))] pb-[max(0.45rem,env(safe-area-inset-bottom))] pl-[max(0.45rem,env(safe-area-inset-left))] pr-[max(0.45rem,env(safe-area-inset-right))] sm:p-3.5'
      }`}
    >
      {/* Top Bar + Top-Aligned Status/Camera Pills (keeps center viewport unobstructed) */}
      <div className="flex w-full flex-col gap-1.5">
      {/* Top Bar: Ultra-Slim Single Strip in Short Landscape, Full Bar Otherwise */}
      {isCompactLandscape ? (
        <div className="relative flex items-center justify-between gap-1.5">
          {/* Left: Shop | Garage | Tiny LIVE Dot */}
          <div className="pointer-events-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                useGameStore.getState().clearActiveTestRide();
                useShopStore.getState().exitStuntLotToFloor();
              }}
              aria-label="Back to Shop"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-2 border-black bg-white/95 text-black shadow-[2px_2px_0px_#000]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen(false);
                useStuntStore.getState().setGarageOpen(true);
              }}
              className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-amber-300/95 px-2 text-[10px] font-black uppercase text-black shadow-[2px_2px_0px_#000]"
            >
              <Wrench className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="max-w-[76px] truncate">{activeArena.shortLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen(false);
                useStuntStore.getState().setGarageOpen(true);
              }}
              title={roomCode ? `Crew Room: ${roomCode}` : 'Online riders'}
              className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-950/80 px-2 text-[10px] font-black text-white shadow-[2px_2px_0px_#000] backdrop-blur-sm"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  mpStatus === 'live'
                    ? 'bg-emerald-400 animate-pulse'
                    : mpStatus === 'connecting'
                      ? 'bg-amber-300'
                      : 'bg-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span className="font-mono text-emerald-300">{onlineCount}</span>
            </button>
          </div>

          {/* Center: Slim Translucent Telemetry Capsule */}
          <div className="pointer-events-auto flex h-8 min-w-0 items-center gap-2 rounded-lg border-2 border-black bg-zinc-950/80 px-2.5 text-white shadow-[2px_2px_0px_#000] backdrop-blur-sm">
            {arenaId !== 'stunt_lot' ? (
              <div className="flex items-center gap-1 border-r border-zinc-700 pr-2 text-sky-300">
                <span className="font-mono text-[10px] font-black">L{lapCount + 1}</span>
                <span className="font-mono text-[10px] font-black text-white">
                  {formatLapClock(currentLapSeconds)}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1 border-r border-zinc-700 pr-2">
                <Trophy className="h-3 w-3 text-amber-400" aria-hidden="true" />
                <span className="font-mono text-[11px] font-black text-amber-300">
                  {totalScore.toLocaleString()}
                </span>
              </div>
            )}
            <div className="font-mono text-[11px] font-black text-emerald-300">
              {speedMph} <span className="text-[8px] text-zinc-400">MPH</span>
            </div>
          </div>

          {/* Right: Rec | Fullscreen | ••• Tools Menu */}
          <div className="pointer-events-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen(false);
                void handleToggleClipRecord();
              }}
              aria-label={isRecordingClip ? 'Stop recording clip' : 'Record 10 second clip'}
              className={`flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black px-2 text-[10px] font-black uppercase shadow-[2px_2px_0px_#000] ${
                isRecordingClip ? 'bg-red-500 text-white animate-pulse' : 'bg-rose-400/95 text-black'
              }`}
            >
              {isRecordingClip ? (
                <>
                  <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                  <span className="font-mono">0:{clipElapsedSec.toString().padStart(2, '0')}</span>
                </>
              ) : (
                <>
                  <Video className="h-3 w-3" aria-hidden="true" />
                  <span>Rec</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen(false);
                void handleToggleFullscreen();
              }}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-2 border-black bg-zinc-950/80 text-white shadow-[2px_2px_0px_#000] backdrop-blur-sm"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setToolsMenuOpen((v) => !v)}
              aria-label="More Controls"
              aria-expanded={toolsMenuOpen}
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] ${
                toolsMenuOpen ? 'bg-amber-300 text-black' : 'bg-zinc-950/80 text-white backdrop-blur-sm'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Expandable Compact Tools Drawer */}
          {toolsMenuOpen ? (
            <div className="pointer-events-auto absolute top-9 right-0 z-30 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-black bg-amber-50/95 p-2 text-black shadow-[4px_4px_0px_#000] backdrop-blur-sm">
              <button
                type="button"
                onClick={() => {
                  useStuntStore.getState().cycleCameraMode();
                  setToolsMenuOpen(false);
                }}
                className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2 text-[10px] font-black uppercase text-sky-300"
              >
                <span>Cam: {CAMERA_LABELS[cameraMode]}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsMenuOpen(false);
                  setCamSpotsOpen((v) => !v);
                }}
                className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-amber-300 px-2 text-[10px] font-black uppercase text-black"
              >
                <Clapperboard className="h-3 w-3" aria-hidden="true" />
                <span>Spots</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsMenuOpen(false);
                  setRaceSetupOpen(true);
                }}
                className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-emerald-400 px-2 text-[10px] font-black uppercase text-black"
              >
                <Flag className="h-3 w-3" aria-hidden="true" />
                <span>Race</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsMenuOpen(false);
                  void handleActionSnapshot();
                }}
                className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-sky-400 px-2 text-[10px] font-black uppercase text-black"
              >
                <Camera className="h-3 w-3" aria-hidden="true" />
                <span>{snapshotSaved ? 'Saved!' : 'Photo'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsMenuOpen(false);
                  toggleLeaderboard();
                }}
                className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-amber-200 px-2 text-[10px] font-black uppercase text-black"
              >
                <Trophy className="h-3 w-3" aria-hidden="true" />
                <span>Ranks</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !useStuntStore.getState().audioEnabled;
                  useStuntStore.getState().toggleAudioEnabled();
                  stuntAudio.unlock();
                  stuntAudio.setMuted(!next);
                  setToolsMenuOpen(false);
                }}
                className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2 text-[10px] font-black uppercase text-emerald-300"
              >
                {audioEnabled ? (
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                )}
                <span>{audioEnabled ? 'Audio' : 'Muted'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  useStuntStore.getState().triggerBikeReset();
                  setToolsMenuOpen(false);
                }}
                className="col-span-2 flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border-2 border-black bg-white px-2 text-[10px] font-black uppercase text-black"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset Bike</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {/* A. Portrait Phone & Tablet Top Bar (< 1024px): Action Row + Separate Telemetry Strip */}
          <div className="flex w-full flex-col gap-1.5 lg:hidden [--target-size:40px]">
            {/* Row 1: Action Bar */}
            <div className="relative flex w-full items-center justify-between gap-1.5">
              {/* Left Group */}
              <div className="pointer-events-auto flex min-w-0 items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    useGameStore.getState().clearActiveTestRide();
                    useShopStore.getState().exitStuntLotToFloor();
                  }}
                  aria-label="Back to Shop"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border-2 border-black bg-white text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200 sm:w-auto sm:px-2.5"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Shop</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    useStuntStore.getState().setGarageOpen(true);
                  }}
                  className="flex h-10 min-w-0 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-2 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200 sm:px-2.5"
                >
                  <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{activeArena.shortLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    useStuntStore.getState().setGarageOpen(true);
                  }}
                  title={roomCode ? `Crew Room: ${roomCode}` : 'Public Lobby — tap to switch'}
                  className="hidden h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-white shadow-[3px_3px_0px_#000] hover:bg-zinc-800 sm:flex"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      mpStatus === 'live'
                        ? 'bg-emerald-400 animate-pulse'
                        : mpStatus === 'connecting'
                          ? 'bg-amber-300'
                          : 'bg-zinc-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{roomCode ? `CREW ${roomCode}` : 'LIVE'}</span>
                  <span className="font-mono text-emerald-300">{onlineCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setRaceSetupOpen(true);
                  }}
                  title="Start a joinable race"
                  className="hidden h-10 shrink-0 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-emerald-400 px-2.5 text-[10px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300 sm:flex"
                >
                  <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Race</span>
                </button>
              </div>

              {/* Right Group */}
              <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    useStuntStore.getState().cycleCameraMode();
                  }}
                  title="Cycle Camera [C]"
                  className="hidden h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-sky-300 shadow-[3px_3px_0px_#000] hover:bg-zinc-800 md:flex"
                >
                  <span>{CAMERA_LABELS[cameraMode]}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setCamSpotsOpen((v) => !v);
                  }}
                  title="Camera Spots & Portable Tripod [P]"
                  aria-label="Open Camera Modules"
                  className={`flex h-10 w-10 cursor-pointer items-center justify-center gap-1 rounded-xl border-2 border-black text-[10px] font-black uppercase shadow-[3px_3px_0px_#000] sm:w-auto sm:px-2 ${
                    camSpotsOpen || cameraMode === 'module'
                      ? 'bg-orange-400 text-black'
                      : 'bg-zinc-900 text-amber-300 hover:bg-zinc-800'
                  }`}
                >
                  <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Spots</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    void handleToggleClipRecord();
                  }}
                  title="Record 10s Social Clip [V]"
                  aria-label={isRecordingClip ? 'Stop recording clip' : 'Record 10 second clip'}
                  className={`flex h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black px-2.5 text-[10px] font-black uppercase shadow-[3px_3px_0px_#000] ${
                    isRecordingClip
                      ? 'bg-red-500 text-white animate-pulse'
                      : 'bg-rose-400 text-black hover:bg-rose-300'
                  }`}
                >
                  {isRecordingClip ? (
                    <>
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                      <span className="font-mono">0:{clipElapsedSec.toString().padStart(2, '0')}</span>
                    </>
                  ) : (
                    <>
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Rec</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setToolsMenuOpen((v) => !v)}
                  aria-label="More Controls"
                  aria-expanded={toolsMenuOpen}
                  className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border-2 border-black shadow-[3px_3px_0px_#000] ${
                    toolsMenuOpen ? 'bg-amber-300 text-black' : 'bg-zinc-900 text-white hover:bg-zinc-800'
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Expandable Tools Drawer */}
              {toolsMenuOpen ? (
                <div className="pointer-events-auto absolute top-full right-0 z-30 mt-1.5 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-black bg-amber-50/95 p-2 text-black shadow-[4px_4px_0px_#000] backdrop-blur-sm [--target-size:36px]">
                  <button
                    type="button"
                    onClick={() => {
                      useStuntStore.getState().cycleCameraMode();
                      setToolsMenuOpen(false);
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-sky-300"
                  >
                    <span>Cam: {CAMERA_LABELS[cameraMode]}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleDropPortableCam();
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-sky-300 px-2.5 text-[10px] font-black uppercase text-black"
                  >
                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Tripod</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setRaceSetupOpen(true);
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-emerald-400 px-2.5 text-[10px] font-black uppercase text-black"
                  >
                    <Flag className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Race</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      void handleActionSnapshot();
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-sky-400 px-2.5 text-[10px] font-black uppercase text-black"
                  >
                    <Camera className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{snapshotSaved ? 'Saved!' : 'Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      toggleLeaderboard();
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-amber-200 px-2.5 text-[10px] font-black uppercase text-black"
                  >
                    <Trophy className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Ranks</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !useStuntStore.getState().audioEnabled;
                      useStuntStore.getState().toggleAudioEnabled();
                      stuntAudio.unlock();
                      stuntAudio.setMuted(!next);
                      setToolsMenuOpen(false);
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-emerald-300"
                  >
                    {audioEnabled ? (
                      <Volume2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <VolumeX className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
                    )}
                    <span>{audioEnabled ? 'Audio' : 'Muted'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      useStuntStore.getState().setGarageOpen(true);
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-white"
                  >
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        mpStatus === 'live'
                          ? 'bg-emerald-400 animate-pulse'
                          : mpStatus === 'connecting'
                            ? 'bg-amber-300'
                            : 'bg-zinc-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {roomCode ? `CREW ${roomCode}` : `LIVE ${onlineCount}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      void handleToggleFullscreen();
                    }}
                    className="flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-white"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>{isFullscreen ? 'Exit FS' : 'Fullscreen'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      useStuntStore.getState().triggerBikeReset();
                      setToolsMenuOpen(false);
                    }}
                    className="col-span-2 flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg border-2 border-black bg-white px-2.5 text-[10px] font-black uppercase text-black"
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Reset Bike</span>
                  </button>
                </div>
              ) : null}
            </div>

            {/* Row 2: Slim Centered Telemetry Strip */}
            <div className="flex w-full justify-center">
              <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-xl border-2 border-black bg-zinc-900/92 px-2.5 py-1 text-white shadow-[3px_3px_0px_#000] backdrop-blur-sm">
                {arenaId !== 'stunt_lot' ? (
                  <div className="flex items-center gap-1.5 border-r border-zinc-700 pr-2 text-sky-300">
                    <span className="font-mono text-xs font-black">L{lapCount + 1}</span>
                    <span className="font-mono text-xs font-black text-white">
                      {formatLapClock(currentLapSeconds)}
                    </span>
                    {bestLapSeconds !== null ? (
                      <span className="text-[10px] font-black text-emerald-400">
                        BEST {formatLapClock(bestLapSeconds)}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {mode === 'jam_2m' ? (
                  <div className="flex items-center gap-1 border-r border-zinc-700 pr-2 text-amber-300">
                    <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono text-xs font-black">
                      {formatClock(timeLeftSeconds)}
                    </span>
                  </div>
                ) : null}

                <div className="flex items-center gap-1">
                  <Trophy className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span className="font-mono text-xs font-black text-amber-300">
                    {totalScore.toLocaleString()}
                  </span>
                </div>

                <div className="border-l border-zinc-700 pl-2 font-mono text-xs font-black text-emerald-300">
                  {speedMph} <span className="text-[9px] text-zinc-400">MPH</span>
                </div>

                {isDrifting ? (
                  <span
                    className={`rounded-md border border-black px-1.5 py-0.5 text-[9px] font-black uppercase text-black ${
                      nearDriftCar ? 'bg-emerald-400' : 'bg-orange-400'
                    }`}
                  >
                    {nearDriftCar ? 'Car 2X' : 'Drift'}
                  </span>
                ) : null}

                {tuningBuff ? (
                  <span className="inline-flex items-center gap-0.5 rounded-md border border-black bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-black">
                    <Zap className="h-2.5 w-2.5" aria-hidden="true" />
                    {tuningBuff === 'tuned_engine' ? 'Tuned +15%' : 'Tires +20%'}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* B. Desktop / Wide Landscape Top Bar (>= 1024px) */}
          <div className="hidden items-center justify-between gap-2 lg:flex [--target-size:36px]">
            {/* Left: Shop + Garage Trigger */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  useGameStore.getState().clearActiveTestRide();
                  useShopStore.getState().exitStuntLotToFloor();
                }}
                aria-label="Back to Shop"
                className="flex h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black bg-white px-2 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200 xl:px-2.5"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span className="hidden xl:inline">Shop</span>
              </button>

              <button
                type="button"
                onClick={() => useStuntStore.getState().setGarageOpen(true)}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border-3 border-black bg-amber-300 px-2.5 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
              >
                <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{activeArena.shortLabel}</span>
                <span className="hidden rounded bg-black/85 px-1.5 py-0.5 text-[9px] text-amber-300 2xl:inline">
                  {activeBike.displayName.replace('T-Bar ', '')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => useStuntStore.getState().setGarageOpen(true)}
                title={roomCode ? `Crew Room: ${roomCode}` : 'Public Lobby — tap to switch'}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border-3 border-black bg-zinc-900 px-2.5 text-[10px] font-black uppercase text-white shadow-[3px_3px_0px_#000] hover:bg-zinc-800"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    mpStatus === 'live'
                      ? 'bg-emerald-400 animate-pulse'
                      : mpStatus === 'connecting'
                        ? 'bg-amber-300'
                        : 'bg-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span>{roomCode ? `CREW ${roomCode}` : 'LIVE'}</span>
                <span className="font-mono text-emerald-300">{onlineCount}</span>
              </button>

              <button
                type="button"
                onClick={() => setRaceSetupOpen(true)}
                title="Start a joinable race"
                className="flex h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black bg-emerald-400 px-2 text-[10px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300 xl:px-2.5"
              >
                <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">Race</span>
              </button>

              {tuningBuff ? (
                <span className="hidden items-center gap-1 rounded-xl border-2 border-black bg-emerald-400 px-2 py-1 text-[10px] font-black uppercase text-black shadow-[2px_2px_0px_#000] 2xl:inline-flex">
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  {tuningBuff === 'tuned_engine' ? 'Tuned +15%' : 'Tires +20%'}
                </span>
              ) : null}
            </div>

            {/* Center Compact Telemetry Capsule */}
            <div className="pointer-events-auto flex min-w-0 items-center gap-2.5 rounded-2xl border-3 border-black bg-zinc-900/95 px-3 py-1.5 text-white shadow-[3px_3px_0px_#000] xl:gap-3 xl:px-3.5">
              {arenaId !== 'stunt_lot' ? (
                <div className="flex items-center gap-1.5 border-r border-zinc-700 pr-2.5 text-sky-300 xl:pr-3">
                  <span className="font-mono text-sm font-black">L{lapCount + 1}</span>
                  <span className="font-mono text-sm font-black text-white">
                    {formatLapClock(currentLapSeconds)}
                  </span>
                  {bestLapSeconds !== null ? (
                    <span className="hidden text-[10px] font-black text-emerald-400 xl:inline">
                      BEST {formatLapClock(bestLapSeconds)}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {mode === 'jam_2m' ? (
                <div className="flex items-center gap-1 border-r border-zinc-700 pr-2.5 text-amber-300 xl:pr-3">
                  <Timer className="h-4 w-4" aria-hidden="true" />
                  <span className="font-mono text-sm font-black">
                    {formatClock(timeLeftSeconds)}
                  </span>
                </div>
              ) : null}

              <div className="flex items-center gap-1">
                <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span className="font-mono text-base font-black text-amber-300">
                  {totalScore.toLocaleString()}
                </span>
              </div>

              <div className="border-l border-zinc-700 pl-2.5 font-mono text-sm font-black text-emerald-300 xl:pl-3">
                {speedMph} <span className="text-[9px] text-zinc-400">MPH</span>
              </div>

              {isDrifting ? (
                <span
                  className={`rounded-md border border-black px-1.5 py-0.5 text-[9px] font-black uppercase text-black ${
                    nearDriftCar ? 'bg-emerald-400' : 'bg-orange-400'
                  }`}
                >
                  {nearDriftCar ? 'Car 2X' : 'Drift'}
                </span>
              ) : null}
            </div>

            {/* Right: Cam | Spots | Rec | Photo | Ranks | Audio | FS | Reset */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => useStuntStore.getState().cycleCameraMode()}
                title="Cycle Camera [C]"
                className="flex h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black bg-zinc-900 px-2 text-[10px] font-black uppercase text-sky-300 shadow-[3px_3px_0px_#000] hover:bg-zinc-800"
              >
                <span className="hidden xl:inline">Cam:</span>
                <span>{CAMERA_LABELS[cameraMode]}</span>
              </button>

              <button
                type="button"
                onClick={() => setCamSpotsOpen((v) => !v)}
                title="Camera Spots & Portable Tripod [P]"
                aria-label="Open Camera Modules"
                className={`flex h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black px-2 text-[10px] font-black uppercase shadow-[3px_3px_0px_#000] ${
                  camSpotsOpen || cameraMode === 'module'
                    ? 'bg-orange-400 text-black'
                    : 'bg-zinc-900 text-amber-300 hover:bg-zinc-800'
                }`}
              >
                <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Spots</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleClipRecord()}
                title="Record 10s Social Clip [V]"
                aria-label={isRecordingClip ? 'Stop recording clip' : 'Record 10 second clip'}
                className={`flex h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black px-2 text-[10px] font-black uppercase shadow-[3px_3px_0px_#000] ${
                  isRecordingClip
                    ? 'bg-red-500 text-white animate-pulse'
                    : 'bg-rose-400 text-black hover:bg-rose-300'
                }`}
              >
                {isRecordingClip ? (
                  <>
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span className="font-mono">0:{clipElapsedSec.toString().padStart(2, '0')}</span>
                  </>
                ) : (
                  <>
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Rec</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleActionSnapshot}
                title="Snap Action Photo PNG"
                aria-label="Snap Action Photo"
                className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border-3 border-black bg-sky-400 px-2 text-[10px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-sky-300"
              >
                {snapshotSaved ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden xl:inline">{snapshotSaved ? 'Saved!' : 'Photo'}</span>
              </button>

              <button
                type="button"
                onClick={toggleLeaderboard}
                aria-label="Top Runs Leaderboard"
                className="flex h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black bg-amber-300 px-2 text-[10px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
              >
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Ranks</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !useStuntStore.getState().audioEnabled;
                  useStuntStore.getState().toggleAudioEnabled();
                  stuntAudio.unlock();
                  stuntAudio.setMuted(!next);
                }}
                title={audioEnabled ? 'Mute Engine & SFX' : 'Unmute Engine & SFX'}
                aria-label={audioEnabled ? 'Mute audio' : 'Unmute audio'}
                className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-3 border-black shadow-[3px_3px_0px_#000] ${
                  audioEnabled
                    ? 'bg-zinc-900 text-emerald-300 hover:bg-zinc-800'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                }`}
              >
                {audioEnabled ? (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-3 border-black bg-zinc-900 text-white shadow-[3px_3px_0px_#000] hover:bg-zinc-800"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => useStuntStore.getState().triggerBikeReset()}
                title="Reset Bike [R]"
                aria-label="Reset Bike"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-3 border-black bg-white text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}

        {/* Top-Aligned Status & Camera Exit Pills (never block the center of the screen) */}
        <div className="flex flex-col items-center gap-1.5">
          {clipNotice ? (
            <div className="rounded-xl border-3 border-black bg-emerald-400 px-3 py-1 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000]">
              {clipNotice}
            </div>
          ) : null}

          {/* Mid-Shift Test Ride Return Banner */}
          {activeTestRide && !camSpotsOpen ? (
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border-2 border-black bg-zinc-950/92 px-3 py-1 text-white shadow-[3px_3px_0px_#000] backdrop-blur-sm">
              <Wrench className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-[10px] font-black uppercase text-amber-300">
                Test Ride: {activeTestRide.bikeName}
              </span>
              <button
                type="button"
                onClick={() => {
                  useGameStore.getState().returnFromJobTestRide();
                  useShopStore.getState().enterGameBay(useShopStore.getState().activeBayIndex);
                }}
                className="cursor-pointer rounded-lg border-2 border-black bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-emerald-300"
              >
                {activeTestRide.isLastStandardJob ? 'Back to Bay • Finish Shift' : 'Back to Bay • Next Bike'}
              </button>
            </div>
          ) : null}

          {/* Active Director Mode Banner (Friend or Ty #261) */}
          {directorTargetLabel && !camSpotsOpen ? (
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border-3 border-black bg-purple-600 px-3 py-1.5 text-white shadow-[4px_4px_0px_#000]">
              <Users className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span className="text-[11px] font-black uppercase">
                Director: Filming {directorTargetLabel}
              </span>
              <button
                type="button"
                onClick={() => useStuntStore.getState().setDirectorTargetPeer(null)}
                className="cursor-pointer rounded-lg border-2 border-black bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-amber-200"
              >
                My Bike [Esc]
              </button>
            </div>
          ) : null}

          {/* Always-Visible Exit Pill when Locked onto a Stunt Spot Camera */}
          {cameraMode === 'module' && !directorTargetLabel && !camSpotsOpen ? (
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border-2 border-black bg-zinc-950/90 px-3 py-1 text-white shadow-[3px_3px_0px_#000] backdrop-blur-sm">
              <Clapperboard className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span className="text-[10px] font-black uppercase text-amber-300">
                {activeSpotLabel}
              </span>
              <button
                type="button"
                onClick={() => useStuntStore.getState().exitCamModule()}
                className="cursor-pointer rounded-lg border-2 border-black bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-amber-200"
              >
                Back to Bike
              </button>
            </div>
          ) : null}

          {/* Active Background Recording Banner */}
          {isRecordingClip ? (
            <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-1 rounded-2xl border-3 border-black bg-zinc-950/92 px-3 py-1.5 text-white shadow-[4px_4px_0px_#000] backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] font-black text-red-400">
                    REC 0:{clipElapsedSec.toString().padStart(2, '0')} / 0:10
                  </span>
                  <span className="truncate text-[10px] font-black uppercase text-amber-300">
                    {recordingBadgeLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleClipRecord()}
                  className="shrink-0 cursor-pointer rounded-lg border-2 border-black bg-red-500 px-2 py-0.5 text-[10px] font-black uppercase text-white hover:bg-red-400"
                >
                  Stop
                </button>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-red-500 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, (clipElapsedSec / 10) * 100)}%` }}
                />
              </div>
            </div>
          ) : null}

          {/* Contextual One-Tap Record Pill when riding inside a Stunt Module zone */}
          {nearbyCamCfg && !isRecordingClip && !camSpotsOpen ? (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border-3 border-black bg-zinc-900/95 px-2.5 py-1.5 text-white shadow-[4px_4px_0px_#000]">
              <Clapperboard className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span className="text-[11px] font-black uppercase text-amber-300">
                {nearbyCamCfg.shortLabel}
              </span>
              <button
                type="button"
                onClick={() => void handleToggleClipRecord(nearbyCamCfg.id)}
                className="cursor-pointer rounded-lg border-2 border-black bg-rose-400 px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-rose-300"
              >
                Rec 10s
              </button>
              <button
                type="button"
                onClick={() =>
                  useStuntStore
                    .getState()
                    .setRecordingCamStyle(
                      recordingCamStyle === 'dynamic' ? 'tripod' : 'dynamic',
                    )
                }
                title="Toggle camera motion style"
                className={`cursor-pointer rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                  recordingCamStyle === 'dynamic'
                    ? 'bg-sky-400 text-black hover:bg-sky-300'
                    : 'bg-zinc-200 text-black hover:bg-white'
                }`}
              >
                {recordingCamStyle === 'dynamic' ? 'Dynamic' : 'Tripod'}
              </button>
            </div>
          ) : null}

          {/* Portable Tripod Ready Pill when placed away from curated zones */}
          {customTripodPos && !nearbyCamCfg && !isRecordingClip && !camSpotsOpen ? (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border-3 border-black bg-zinc-900/95 px-2.5 py-1.5 text-white shadow-[4px_4px_0px_#000]">
              <MapPin className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span className="text-[11px] font-black uppercase text-sky-300">
                Portable Tripod
              </span>
              <button
                type="button"
                onClick={() => void handleToggleClipRecord('custom_tripod')}
                className="cursor-pointer rounded-lg border-2 border-black bg-rose-400 px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-rose-300"
              >
                Rec 10s
              </button>
              <button
                type="button"
                onClick={() => useStuntStore.getState().clearCustomTripod()}
                className="cursor-pointer rounded-lg border-2 border-black bg-white px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-red-200"
              >
                Clear
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Center Live Race Overlay / Combo Banner / Leaderboard / Jam Complete */}
      <div className="flex flex-col items-center justify-center gap-2">
        <StuntRaceOverlay />

        {/* Camera Modules & Portable Tripod Popover */}
        {camSpotsOpen ? (
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border-4 border-black bg-amber-50 p-3.5 text-black shadow-[6px_6px_0px_#000]">
            <div className="flex items-center justify-between border-b-2 border-black pb-2">
              <div className="flex items-center gap-1.5">
                <Clapperboard className="h-4 w-4 text-orange-600" aria-hidden="true" />
                <h2 className="text-xs font-black uppercase">Social Camera Modules</h2>
              </div>
              <button
                type="button"
                aria-label="Close Camera Modules"
                onClick={() => setCamSpotsOpen(false)}
                className="cursor-pointer rounded-lg border-2 border-black bg-white p-1 hover:bg-zinc-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Aspect ratio selector for social clips */}
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase text-zinc-600">Clip Frame</span>
              <div className="flex gap-1">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => useStuntStore.getState().setClipAspect(opt.id)}
                    className={`cursor-pointer rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                      clipAspect === opt.id
                        ? 'bg-zinc-900 text-amber-300'
                        : 'bg-white text-black hover:bg-amber-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera motion style toggle */}
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase text-zinc-600">Cam Style</span>
              <div className="flex gap-1">
                {(
                  [
                    { id: 'dynamic', label: 'Dynamic Follow' },
                    { id: 'tripod', label: 'Tripod Zoom' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => useStuntStore.getState().setRecordingCamStyle(opt.id)}
                    className={`cursor-pointer rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                      recordingCamStyle === opt.id
                        ? 'bg-sky-400 text-black'
                        : 'bg-white text-black hover:bg-sky-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Portable Custom Tripod drop/rec/clear */}
            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={handleDropPortableCam}
                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-black bg-sky-400 px-3 py-1.5 text-[11px] font-black uppercase text-black hover:bg-sky-300"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Drop Tripod Here [P]
              </button>
              {customTripodPos ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCamSpotsOpen(false);
                      void handleToggleClipRecord('custom_tripod');
                    }}
                    className="cursor-pointer rounded-xl border-2 border-black bg-rose-400 px-2.5 py-1.5 text-[10px] font-black uppercase text-black hover:bg-rose-300"
                  >
                    Rec 10s
                  </button>
                  <button
                    type="button"
                    onClick={() => useStuntStore.getState().clearCustomTripod()}
                    title="Remove portable tripod"
                    aria-label="Clear custom tripod"
                    className="cursor-pointer rounded-xl border-2 border-black bg-white px-2.5 py-1.5 text-black hover:bg-red-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>

            {/* Curated Stunt Lot camera modules */}
            {arenaId === 'stunt_lot' ? (
              <div className="mt-2.5 flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-0.5">
                {STUNT_CAMERA_MODULES.map((mod) => {
                  const isActive =
                    (isRecordingClip && recordingCamModuleId === mod.id) ||
                    (cameraMode === 'module' && activeCamModuleId === mod.id);
                  return (
                    <div
                      key={mod.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border-2 border-black px-2.5 py-1.5 ${
                        isActive ? 'bg-amber-300' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-black uppercase">
                          {mod.label}
                          {mod.mode === 'dolly_z' ? (
                            <span className="ml-1 rounded bg-black px-1 py-0.5 text-[8px] text-sky-300">
                              DOLLY
                            </span>
                          ) : null}
                        </div>
                        <div className="truncate text-[10px] font-semibold text-zinc-600">
                          {mod.description}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            useStuntStore.getState().teleportToCamModule(mod.id);
                            setCamSpotsOpen(false);
                            void handleToggleClipRecord(mod.id);
                          }}
                          className="cursor-pointer rounded-lg border-2 border-black bg-emerald-400 px-2 py-1 text-[10px] font-black uppercase text-black hover:bg-emerald-300"
                        >
                          Go &amp; Rec
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            useStuntStore.getState().selectCamModule(mod.id);
                            setCamSpotsOpen(false);
                          }}
                          className="cursor-pointer rounded-lg border-2 border-black bg-zinc-900 px-2 py-1 text-[10px] font-black uppercase text-white hover:bg-zinc-700"
                        >
                          Preview
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 rounded-xl border-2 border-black bg-white px-2.5 py-1.5 text-[10px] font-bold text-zinc-700">
                Drop a portable tripod anywhere on this track, or open a Stunt Lot spot from the Garage for fixed pans &amp; the wheelie dolly rail.
              </p>
            )}

            {/* Multiplayer Director Mode: Lock camera onto live friends! */}
            <div className="mt-2.5 rounded-xl border-2 border-black bg-purple-100 p-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-purple-700" aria-hidden="true" />
                  <span className="text-[10px] font-black uppercase text-purple-900">
                    Director Mode (Film Friends)
                  </span>
                </div>
                {directorTargetPeerId ? (
                  <button
                    type="button"
                    onClick={() => useStuntStore.getState().setDirectorTargetPeer(null)}
                    className="cursor-pointer rounded border border-black bg-white px-1.5 py-0.5 text-[9px] font-black uppercase text-black hover:bg-amber-200"
                  >
                    My Bike
                  </button>
                ) : null}
              </div>
              {arenaId === 'stunt_lot' || remotePeers.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {arenaId === 'stunt_lot' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const filmingTy = directorTargetPeerId === TY_DIRECTOR_PEER_ID;
                        useStuntStore
                          .getState()
                          .setDirectorTargetPeer(filmingTy ? null : TY_DIRECTOR_PEER_ID);
                        setCamSpotsOpen(false);
                      }}
                      className={`cursor-pointer rounded-lg border-2 border-black px-2 py-1 text-[10px] font-black uppercase ${
                        directorTargetPeerId === TY_DIRECTOR_PEER_ID
                          ? 'bg-emerald-400 text-black'
                          : 'bg-teal-500 text-black hover:bg-teal-400'
                      }`}
                    >
                      {directorTargetPeerId === TY_DIRECTOR_PEER_ID
                        ? 'Filming Ty (#261)'
                        : '★ Film Ty (#261)'}
                    </button>
                  ) : null}
                  {remotePeers.map((peer) => {
                    const filming = directorTargetPeerId === peer.id;
                    return (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => {
                          useStuntStore
                            .getState()
                            .setDirectorTargetPeer(filming ? null : peer.id);
                          setCamSpotsOpen(false);
                        }}
                        className={`cursor-pointer rounded-lg border-2 border-black px-2 py-1 text-[10px] font-black uppercase ${
                          filming
                            ? 'bg-emerald-400 text-black'
                            : 'bg-white text-black hover:bg-purple-200'
                        }`}
                      >
                        {filming ? `Filming ${peer.handle}` : `Film ${peer.handle}`}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-1 text-[10px] font-semibold text-purple-900/80">
                  Join a Crew Room with friends to lock your camera onto their bike &amp; film their stunts.
                </p>
              )}
            </div>

            {lastClip ? (
              <button
                type="button"
                onClick={() => {
                  setCamSpotsOpen(false);
                  openClipReview(lastClip);
                }}
                className="mt-2.5 w-full cursor-pointer rounded-xl border-2 border-black bg-amber-300 py-1.5 text-[11px] font-black uppercase text-black hover:bg-amber-200"
              >
                Watch Last Clip ({lastClip.durationSec.toFixed(1)}S)
              </button>
            ) : null}

            {cameraMode === 'module' ? (
              <button
                type="button"
                onClick={() => {
                  useStuntStore.getState().exitCamModule();
                  setCamSpotsOpen(false);
                }}
                className="mt-2 w-full cursor-pointer rounded-xl border-2 border-black bg-zinc-900 py-1.5 text-[11px] font-black uppercase text-amber-300 hover:bg-zinc-800"
              >
                Back to Chase Cam [C]
              </button>
            ) : null}
          </div>
        ) : null}

        {activeComboPoints > 0 || activeTrickLabel ? (
          <div
            className={`max-w-md rounded-2xl border-3 border-black px-4 py-1.5 text-center shadow-[4px_4px_0px_#000] ${
              isBailed
                ? 'bg-red-500 text-white'
                : activeComboPoints > 0
                  ? 'bg-amber-300 text-black'
                  : 'bg-emerald-400 text-black'
            }`}
          >
            <div className="flex items-center justify-center gap-2 text-xs font-black uppercase">
              <Flame className="h-4 w-4" aria-hidden="true" />
              <span>{activeTrickLabel}</span>
              {activeComboPoints > 0 ? (
                <span className="rounded bg-black px-1.5 py-0.5 text-[11px] text-amber-300">
                  {activeComboPoints} × {comboMultiplier}
                </span>
              ) : null}
            </div>
            {isBailed && lastBailLine ? (
              <p className="mt-0.5 text-[11px] font-bold">
                <span className="mr-1 rounded bg-black/80 px-1 py-0.5 text-[10px] uppercase text-amber-300">
                  {(lastBailSpeaker ?? 'dick').toUpperCase()}:
                </span>
                &ldquo;{lastBailLine}&rdquo;
              </p>
            ) : null}
          </div>
        ) : null}

        {leaderboardOpen ? (
          <div className="pointer-events-auto w-full max-w-lg rounded-2xl border-4 border-black bg-amber-50 p-4 text-black shadow-[6px_6px_0px_#000]">
            <div className="flex items-center justify-between border-b-2 border-black pb-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-orange-600" aria-hidden="true" />
                <h2 className="text-sm font-black uppercase">Back Stunt Lot • Top 2-Min Jam Runs</h2>
              </div>
              <button
                type="button"
                aria-label="Close Stunt Leaderboard"
                onClick={() => setLeaderboardOpen(false)}
                className="cursor-pointer rounded-lg border-2 border-black bg-white p-1 hover:bg-zinc-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {loadingBoard ? (
              <p className="py-4 text-center text-xs font-bold text-zinc-600">Loading stunt scores...</p>
            ) : (
              <div className="mt-2 max-h-60 overflow-y-auto rounded-xl border-2 border-black bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b-2 border-black bg-zinc-900 text-amber-300">
                    <tr>
                      <th className="px-2.5 py-1.5 font-black">#</th>
                      <th className="px-2.5 py-1.5 font-black">Rider</th>
                      <th className="px-2.5 py-1.5 font-black">Bike</th>
                      <th className="px-2.5 py-1.5 text-right font-black">Wheelie</th>
                      <th className="px-2.5 py-1.5 text-right font-black">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboardRows.map((row, idx) => {
                      const isTyPaceSetter =
                        Boolean(row.is_permanent_pacesetter) ||
                        row.id === 'permanent-ty-sender261';
                      return (
                        <tr
                          key={row.id ?? `${row.rider_handle}-${idx}`}
                          className={`border-b border-zinc-200 font-bold last:border-b-0 ${
                            isTyPaceSetter ? 'bg-teal-50' : ''
                          }`}
                        >
                          <td className="px-2.5 py-1.5 font-black">
                            {isTyPaceSetter ? '#1 ★' : idx + 1}
                          </td>
                          <td className="px-2.5 py-1.5 font-black">
                            <span>{row.rider_handle}</span>{' '}
                            {isTyPaceSetter ? (
                              <span className="ml-1 rounded border border-teal-700 bg-amber-300 px-1 py-0.5 text-[9px] font-black uppercase text-black">
                                PACE SETTER #261
                              </span>
                            ) : (
                              <span className="text-[10px] uppercase text-zinc-500">
                                ({row.character_id})
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-zinc-700">{row.bike_id}</td>
                          <td className="px-2.5 py-1.5 text-right">
                            {Number(row.longest_wheelie_ft).toFixed(0)} ft
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-black ${
                              isTyPaceSetter ? 'text-teal-700' : 'text-orange-700'
                            }`}
                          >
                            {Number(row.total_score).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {runFinished ? (
          <div className="pointer-events-auto w-full max-w-sm rounded-2xl border-4 border-black bg-amber-50 p-4 text-center text-black shadow-[6px_6px_0px_#000]">
            <h2 className="text-lg font-black uppercase">2-Minute Stunt Jam Complete!</h2>
            <p className="mt-1 font-mono text-3xl font-black text-orange-600">
              {totalScore.toLocaleString()} PTS
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border-2 border-black bg-white p-2 text-[11px] font-bold">
              <div>
                <div className="text-zinc-500">BEST COMBO</div>
                <div>{bestCombo.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-zinc-500">WHEELIE</div>
                <div>{longestWheelieFt.toFixed(1)} ft</div>
              </div>
              <div>
                <div className="text-zinc-500">BAILS</div>
                <div>{bailCount}</div>
              </div>
            </div>

            {!postedSource ? (
              <div className="mt-3 flex gap-1.5">
                <input
                  type="text"
                  maxLength={24}
                  value={riderHandle}
                  onChange={(e) => setHandleDraft(e.target.value)}
                  placeholder="Rider handle"
                  aria-label="Rider handle"
                  className="w-36 rounded-xl border-2 border-black bg-white px-2.5 py-1.5 text-xs font-bold text-black"
                />
                <button
                  type="button"
                  disabled={postingScore}
                  onClick={handlePostRunScore}
                  className="flex-1 cursor-pointer rounded-xl border-2 border-black bg-emerald-400 px-3 py-1.5 text-xs font-black uppercase text-black hover:bg-emerald-300 disabled:opacity-50"
                >
                  {postingScore ? 'Saving...' : 'Post Score'}
                </button>
              </div>
            ) : (
              <p className="mt-2 rounded-lg border-2 border-black bg-emerald-300 py-1 text-[11px] font-black uppercase">
                Score Posted ({postedSource})!
              </p>
            )}

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPostedSource(null);
                  useStuntStore.getState().startJamRun();
                }}
                className="flex-1 cursor-pointer rounded-xl border-3 border-black bg-orange-400 px-3 py-2 text-xs font-black uppercase hover:bg-orange-300"
              >
                Run Again
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaderboardOpen(true);
                  void fetchLeaderboard();
                }}
                className="cursor-pointer rounded-xl border-3 border-black bg-amber-300 px-3 py-2 text-xs font-black uppercase hover:bg-amber-200"
              >
                Ranks
              </button>
              <button
                type="button"
                onClick={() => {
                  useGameStore.getState().clearActiveTestRide();
                  useShopStore.getState().exitStuntLotToFloor();
                }}
                className="cursor-pointer rounded-xl border-3 border-black bg-white px-3 py-2 text-xs font-black uppercase hover:bg-zinc-200"
              >
                Shop
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Controls: Always-On Touch Controls (Coarse Pointer / Toggle) OR Desktop Legend */}
      <div className={isCompactLandscape ? 'flex flex-col gap-1' : 'flex flex-col gap-2'}>
        {showTouchControls ? (
          <div className="flex items-end justify-between gap-2">
            {/* Left Thumb: Dedicated Left / Right Analog Steering Slider */}
            <div className="pointer-events-auto flex items-end select-none touch-none">
              <AnalogSteerPad compact={isCompactLandscape} />
            </div>

            {/* Center-Bottom: Airborne Trick Fan */}
            {isAirborne ? (
              <div className="pointer-events-auto flex gap-1.5 select-none touch-none">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    queueStuntTrick('whip');
                  }}
                  className={`rounded-xl border-black font-black uppercase text-black shadow-[3px_3px_0px_#000] active:translate-y-0.5 bg-sky-400/90 ${
                    isCompactLandscape ? 'border-2 px-2.5 py-1.5 text-[10px]' : 'border-3 px-3 py-2.5 text-[11px]'
                  }`}
                >
                  Whip
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    queueStuntTrick('superman');
                  }}
                  className={`rounded-xl border-black font-black uppercase text-black shadow-[3px_3px_0px_#000] active:translate-y-0.5 bg-purple-400/90 ${
                    isCompactLandscape ? 'border-2 px-2.5 py-1.5 text-[10px]' : 'border-3 px-3 py-2.5 text-[11px]'
                  }`}
                >
                  Super
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    queueStuntTrick('flip');
                  }}
                  className={`rounded-xl border-black font-black uppercase text-black shadow-[3px_3px_0px_#000] active:translate-y-0.5 bg-orange-400/90 ${
                    isCompactLandscape ? 'border-2 px-2.5 py-1.5 text-[10px]' : 'border-3 px-3 py-2.5 text-[11px]'
                  }`}
                >
                  Flip
                </button>
              </div>
            ) : null}

            {/* Right Thumb: Wheelie (Tap Toggle) + Drift (All-in-One) over Brake + Gas */}
            <div className={`pointer-events-auto flex flex-col items-end select-none touch-none ${isCompactLandscape ? 'gap-1' : 'gap-1.5'}`}>
              <div className={isCompactLandscape ? 'flex gap-1' : 'flex gap-1.5'}>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    useStuntStore.getState().toggleWheelie();
                  }}
                  aria-pressed={wheelieActive}
                  className={`rounded-2xl border-black font-black uppercase text-black shadow-[3px_3px_0px_#000] active:translate-y-0.5 ${
                    isCompactLandscape ? 'h-9 border-2 px-2.5 text-[10px]' : 'h-11 border-3 px-3 text-[11px]'
                  } ${
                    wheelieActive
                      ? 'bg-amber-300 ring-2 ring-white'
                      : 'bg-amber-200/90'
                  }`}
                >
                  {wheelieActive ? 'Wheelie ON' : 'Wheelie'}
                </button>
                <button
                  type="button"
                  {...holdButton(
                    () => setStuntControlPatch({ burnout: true }),
                    () => setStuntControlPatch({ burnout: false }),
                  )}
                  className={`rounded-2xl border-black bg-orange-400/90 font-black uppercase text-black shadow-[3px_3px_0px_#000] active:translate-y-0.5 active:bg-orange-300 ${
                    isCompactLandscape ? 'h-9 border-2 px-3 text-[10px]' : 'h-11 border-3 px-4 text-[11px]'
                  }`}
                >
                  Drift
                </button>
              </div>
              <div className={isCompactLandscape ? 'flex gap-1' : 'flex gap-1.5'}>
                <button
                  type="button"
                  {...holdButton(
                    () => setStuntControlPatch({ brake: 1 }),
                    () => setStuntControlPatch({ brake: 0 }),
                  )}
                  className={`rounded-2xl border-black bg-red-500/90 font-black uppercase text-white shadow-[3px_3px_0px_#000] active:bg-red-400 ${
                    isCompactLandscape
                      ? 'h-11 w-12 border-2 text-[10px]'
                      : 'h-14 w-14 border-3 text-[11px] shadow-[4px_4px_0px_#000] sm:h-16 sm:w-16'
                  }`}
                >
                  Brake
                </button>
                <button
                  type="button"
                  {...holdButton(
                    () => setStuntControlPatch({ throttle: 1 }),
                    () => setStuntControlPatch({ throttle: 0 }),
                  )}
                  className={`relative flex flex-col items-center justify-center rounded-2xl border-black bg-emerald-400/90 font-black uppercase text-black shadow-[3px_3px_0px_#000] active:bg-emerald-300 ${
                    isCompactLandscape
                      ? 'h-11 w-20 border-2 text-xs'
                      : 'h-14 w-24 border-3 text-sm shadow-[4px_4px_0px_#000] sm:h-16 sm:w-28'
                  }`}
                >
                  <span>Gas</span>
                  {autoGas ? (
                    <span className="text-[9px] font-black leading-none text-zinc-900">AUTO ON</span>
                  ) : null}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-2xl border-3 border-black bg-zinc-900/90 px-4 py-2 text-[11px] font-bold text-zinc-200 shadow-[4px_4px_0px_#000]">
            <div className="flex items-center gap-2">
              <span className="rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-black uppercase text-black">
                {activeBike.displayName}
              </span>
              <span className="text-zinc-400">
                TQ {activeBike.torqueStat} • WHL {activeBike.wheelieStat} • DRFT {activeBike.driftStat} • SPD {activeBike.topSpeedStat}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[10px] uppercase">
              <span>[W/S] Gas/Brake</span>
              <span>[A/D] Steer</span>
              <span className={wheelieActive ? 'font-black text-amber-300' : ''}>
                [Shift/Q] Wheelie Toggle ({wheelieAngleDeg}°)
              </span>
              <span>[Space] Drift</span>
              <span>[J/K/L] Tricks</span>
              <span>[C] Cam</span>
              <span>[V] Rec</span>
              <span>[P] Tripod</span>
              <span>[G] Garage</span>
              <span>[R] Reset</span>
            </div>
          </div>
        )}
      </div>

      {/* Roll-Out Garage Drawer, Race Setup Modal & Post-Recording Clip Review */}
      <StuntGarageDrawer />
      <RaceSetupModal open={raceSetupOpen} onClose={() => setRaceSetupOpen(false)} />
      <StuntClipReviewModal
        clip={lastClip}
        open={clipReviewOpen}
        onClose={closeClipReview}
      />
    </div>
  );
}
