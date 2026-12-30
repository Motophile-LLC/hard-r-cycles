import { create } from 'zustand';
import {
  type BikeModelId,
  type CharacterModelId,
  type StuntArenaId,
  resolveBikeModelId,
  resolveCharacterModelId,
} from '@/data/modelRegistry';

import {
  type FixedStuntCameraModuleId,
  STUNT_CAMERA_MODULE_MAP,
  type StuntCameraModuleId,
  type StuntClipAspect,
  type StuntRecordingCamStyle,
  type StuntRecordingSourceId,
} from './stuntCameraModules';
import type { StuntTimeOfDayMode } from './nashvilleSky';

export type StuntMode = 'free_ride' | 'jam_2m';

export type StuntCameraMode = 'chase' | 'close' | 'cinema' | 'module';

export type StuntMultiplayerStatus = 'offline' | 'connecting' | 'live';

export type RacePhase = 'idle' | 'lobby' | 'countdown' | 'racing' | 'finished';

export interface RaceEntrant {
  id: string;
  handle: string;
  bikeId: BikeModelId;
  gridSlot: number;
  lap: number;
  finished: boolean;
  finishTimeSec: number | null;
}

export interface ActiveRaceState {
  raceId: string;
  hostId: string;
  arenaId: StuntArenaId;
  totalLaps: number;
  timeOfDay: StuntTimeOfDayMode;
  phase: RacePhase;
  countdownEndsAtMs: number;
  startedAtMs: number;
  joined: boolean;
  localGridSlot: number;
  entrants: Record<string, RaceEntrant>;
}

export interface RemotePeerMeta {
  id: string;
  handle: string;
  bikeId: BikeModelId;
  characterId: CharacterModelId;
}

export function sanitizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export type StuntTrickKind = 'whip' | 'superman' | 'flip';

export type StuntTuningBuff = null | 'tuned_engine' | 'fresh_tires';

export interface StuntControlsState {
  throttle: number;
  brake: number;
  steer: number;
  pitch: number; // +1 = wheelie lean back, -1 = stoppie forward
  burnout: boolean;
  trickQueue: StuntTrickKind | null;
}

/**
 * Shared mutable input state read inside R3F useFrame at 60 FPS with zero React re-renders.
 */
export const stuntControls: StuntControlsState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  pitch: 0,
  burnout: false,
  trickQueue: null,
};

export function setStuntControlPatch(
  patch: Partial<StuntControlsState>,
): void {
  Object.assign(stuntControls, patch);
}

export function clearStuntControlIf(
  key: 'pitch' | 'steer',
  sign: 'pos' | 'neg',
): void {
  if (sign === 'pos' && stuntControls[key] > 0) stuntControls[key] = 0;
  if (sign === 'neg' && stuntControls[key] < 0) stuntControls[key] = 0;
}

export function queueStuntTrick(trick: StuntTrickKind): void {
  stuntControls.trickQueue = trick;
}

export function resetStuntControls(): void {
  stuntControls.throttle = 0;
  stuntControls.brake = 0;
  stuntControls.steer = 0;
  stuntControls.pitch = 0;
  stuntControls.burnout = false;
  stuntControls.trickQueue = null;
}

export interface StuntState {
  arenaId: StuntArenaId;
  characterId: CharacterModelId;
  bikeId: BikeModelId;
  mode: StuntMode;
  cameraMode: StuntCameraMode;
  activeCamModuleId: StuntCameraModuleId | null;
  nearbyCamModuleId: FixedStuntCameraModuleId | null;
  customTripodPos: [number, number, number] | null;
  clipAspect: StuntClipAspect;
  isRecordingClip: boolean;
  recordingCamModuleId: StuntRecordingSourceId | null;
  recordingCamStyle: StuntRecordingCamStyle;
  clipReviewOpen: boolean;
  audioEnabled: boolean;
  directorTargetPeerId: string | null;
  moduleTeleportTarget: { pos: [number, number, number]; yaw: number; nonce: number } | null;
  autoGas: boolean;
  trackAssist: boolean;
  wheelieActive: boolean;
  garageOpen: boolean;
  touchControlsOverride: boolean | null;
  tuningBuff: StuntTuningBuff;

  multiplayerEnabled: boolean;
  roomCode: string;
  roomTimeOfDay: StuntTimeOfDayMode;
  riderHandle: string;
  mpStatus: StuntMultiplayerStatus;
  onlineCount: number;
  remotePeers: RemotePeerMeta[];
  race: ActiveRaceState | null;
  raceGridNonce: number;

  lapCount: number;
  currentLapSeconds: number;
  bestLapSeconds: number | null;

  runActive: boolean;
  runFinished: boolean;
  timeLeftSeconds: number;
  totalScore: number;
  activeComboPoints: number;
  comboMultiplier: number;
  activeTrickLabel: string;
  bestCombo: number;
  longestWheelieFt: number;
  bailCount: number;
  isBailed: boolean;
  isAirborne: boolean;
  speedMph: number;
  wheelieAngleDeg: number;
  inBurnoutPit: boolean;
  isDrifting: boolean;
  nearDriftCar: boolean;
  lastBailLine: string | null;
  lastBailSpeaker: 'dick' | 'v' | null;
  resetNonce: number;

  setArenaId: (arenaId: StuntArenaId) => void;
  setCharacterId: (id: CharacterModelId) => void;
  setBikeId: (id: BikeModelId) => void;
  setSelectionFromQuery: (rider?: string | null, bike?: string | null) => void;
  setMode: (mode: StuntMode) => void;
  setCameraMode: (mode: StuntCameraMode) => void;
  cycleCameraMode: () => void;
  selectCamModule: (id: StuntCameraModuleId) => void;
  exitCamModule: () => void;
  dropCustomTripod: (pos: [number, number, number]) => void;
  clearCustomTripod: () => void;
  teleportToCamModule: (id: FixedStuntCameraModuleId) => void;
  setClipAspect: (aspect: StuntClipAspect) => void;
  setIsRecordingClip: (recording: boolean) => void;
  setRecordingClipState: (recording: boolean, camId?: StuntRecordingSourceId | null) => void;
  setRecordingCamStyle: (style: StuntRecordingCamStyle) => void;
  setClipReviewOpen: (open: boolean) => void;
  toggleAudioEnabled: () => void;
  setDirectorTargetPeer: (peerId: string | null) => void;
  toggleAutoGas: () => void;
  toggleTrackAssist: () => void;
  toggleWheelie: () => void;
  setWheelieActive: (active: boolean) => void;
  setGarageOpen: (open: boolean) => void;
  toggleTouchControlsOverride: (currentCoarse: boolean) => void;
  setTuningBuff: (buff: StuntTuningBuff) => void;
  setMultiplayerEnabled: (enabled: boolean) => void;
  setRoomCode: (code: string) => void;
  setRoomTimeOfDay: (mode: StuntTimeOfDayMode) => void;
  setRiderHandle: (handle: string) => void;
  setMultiplayerSnapshot: (partial: {
    mpStatus?: StuntMultiplayerStatus;
    onlineCount?: number;
    remotePeers?: RemotePeerMeta[];
  }) => void;
  setRaceState: (race: ActiveRaceState | null) => void;
  patchRaceState: (
    updater: (prev: ActiveRaceState | null) => ActiveRaceState | null,
  ) => void;
  triggerRaceGridSnap: () => void;
  recordLap: () => void;
  tickLapTimer: (delta: number) => void;
  startJamRun: () => void;
  resetRun: () => void;
  triggerBikeReset: () => void;
  addComboPoints: (points: number, label: string, bumpMultiplier?: boolean) => void;
  bankCombo: () => void;
  registerBail: (line?: string, speaker?: 'dick' | 'v') => void;
  clearBailFlag: () => void;
  updateTelemetry: (partial: {
    isAirborne?: boolean;
    speedMph?: number;
    wheelieAngleDeg?: number;
    inBurnoutPit?: boolean;
    isDrifting?: boolean;
    nearDriftCar?: boolean;
    longestWheelieFt?: number;
    nearbyCamModuleId?: FixedStuntCameraModuleId | null;
  }) => void;
  tickTimer: (delta: number) => void;
}

export const STUNT_JAM_DURATION_SECONDS = 120;

export const useStuntStore = create<StuntState>()((set, get) => ({
  arenaId: 'stunt_lot',
  characterId: 'scooter',
  bikeId: 'bike-red-261',
  mode: 'free_ride',
  cameraMode: 'chase',
  activeCamModuleId: null,
  nearbyCamModuleId: null,
  customTripodPos: null,
  clipAspect: 'auto',
  isRecordingClip: false,
  recordingCamModuleId: null,
  recordingCamStyle: 'dynamic',
  clipReviewOpen: false,
  audioEnabled: true,
  directorTargetPeerId: null,
  moduleTeleportTarget: null,
  autoGas: false,
  trackAssist: true,
  wheelieActive: false,
  garageOpen: false,
  touchControlsOverride: null,
  tuningBuff: null,

  multiplayerEnabled: true,
  roomCode: '',
  roomTimeOfDay: 'live',
  riderHandle: '',
  mpStatus: 'offline',
  onlineCount: 1,
  remotePeers: [],
  race: null,
  raceGridNonce: 0,

  lapCount: 0,
  currentLapSeconds: 0,
  bestLapSeconds: null,

  runActive: true,
  runFinished: false,
  timeLeftSeconds: STUNT_JAM_DURATION_SECONDS,
  totalScore: 0,
  activeComboPoints: 0,
  comboMultiplier: 1,
  activeTrickLabel: '',
  bestCombo: 0,
  longestWheelieFt: 0,
  bailCount: 0,
  isBailed: false,
  isAirborne: false,
  speedMph: 0,
  wheelieAngleDeg: 0,
  inBurnoutPit: false,
  isDrifting: false,
  nearDriftCar: false,
  lastBailLine: null,
  lastBailSpeaker: null,
  resetNonce: 0,

  setArenaId: (arenaId) =>
    set((state) => ({
      arenaId,
      lapCount: 0,
      currentLapSeconds: 0,
      bestLapSeconds: null,
      activeComboPoints: 0,
      comboMultiplier: 1,
      activeTrickLabel: '',
      isBailed: false,
      isDrifting: false,
      nearDriftCar: false,
      wheelieActive: false,
      cameraMode: 'chase',
      activeCamModuleId: null,
      nearbyCamModuleId: null,
      customTripodPos: null,
      directorTargetPeerId: null,
      clipReviewOpen: false,
      lastBailLine: null,
      lastBailSpeaker: null,
      race: null,
      resetNonce: state.resetNonce + 1,
    })),

  setCharacterId: (characterId) => set({ characterId }),

  recordLap: () =>
    set((state) => {
      const lapTime = state.currentLapSeconds;
      const nextBest =
        state.bestLapSeconds === null ? lapTime : Math.min(state.bestLapSeconds, lapTime);
      return {
        lapCount: state.lapCount + 1,
        currentLapSeconds: 0,
        bestLapSeconds: nextBest,
        activeTrickLabel: `LAP ${state.lapCount + 1}! ${lapTime.toFixed(1)}S`,
      };
    }),

  tickLapTimer: (delta) =>
    set((state) => {
      if (state.arenaId === 'stunt_lot' || state.isBailed) return state;
      return { currentLapSeconds: state.currentLapSeconds + delta };
    }),

  setBikeId: (bikeId) =>
    set((state) => ({
      bikeId,
      resetNonce: state.resetNonce + 1,
      activeComboPoints: 0,
      comboMultiplier: 1,
      activeTrickLabel: '',
      isBailed: false,
      isDrifting: false,
      nearDriftCar: false,
      wheelieActive: false,
      lastBailSpeaker: null,
    })),

  setSelectionFromQuery: (rider, bike) =>
    set((state) => ({
      characterId: rider ? resolveCharacterModelId(rider) : state.characterId,
      bikeId: bike ? resolveBikeModelId(bike) : state.bikeId,
    })),

  setMode: (mode) => {
    if (mode === 'jam_2m') {
      get().startJamRun();
    } else {
      set((state) => ({
        mode: 'free_ride',
        runActive: true,
        runFinished: false,
        timeLeftSeconds: STUNT_JAM_DURATION_SECONDS,
        activeComboPoints: 0,
        comboMultiplier: 1,
        activeTrickLabel: '',
        isBailed: false,
        isDrifting: false,
        nearDriftCar: false,
        wheelieActive: false,
        lastBailLine: null,
        lastBailSpeaker: null,
        resetNonce: state.resetNonce + 1,
      }));
    }
  },

  setCameraMode: (cameraMode) =>
    set((state) => ({
      cameraMode,
      activeCamModuleId: cameraMode === 'module' ? state.activeCamModuleId : null,
    })),

  cycleCameraMode: () =>
    set((state) => {
      if (state.cameraMode === 'module') {
        return { cameraMode: 'chase', activeCamModuleId: null };
      }
      return {
        cameraMode:
          state.cameraMode === 'chase'
            ? 'close'
            : state.cameraMode === 'close'
              ? 'cinema'
              : 'chase',
        activeCamModuleId: null,
      };
    }),

  selectCamModule: (id) =>
    set({
      cameraMode: 'module',
      activeCamModuleId: id,
    }),

  exitCamModule: () =>
    set({
      cameraMode: 'chase',
      activeCamModuleId: null,
    }),

  dropCustomTripod: (pos) =>
    set({
      customTripodPos: pos,
    }),

  clearCustomTripod: () =>
    set((state) => ({
      customTripodPos: null,
      cameraMode: state.activeCamModuleId === 'custom_tripod' ? 'chase' : state.cameraMode,
      activeCamModuleId:
        state.activeCamModuleId === 'custom_tripod' ? null : state.activeCamModuleId,
    })),

  teleportToCamModule: (id) => {
    const cfg = STUNT_CAMERA_MODULE_MAP[id];
    set((state) => ({
      arenaId: 'stunt_lot',
      cameraMode: 'chase',
      activeCamModuleId: null,
      wheelieActive: false,
      isBailed: false,
      lastBailLine: null,
      lastBailSpeaker: null,
      race: null,
      moduleTeleportTarget: {
        pos: cfg.spawnPos,
        yaw: cfg.spawnYaw,
        nonce: (state.moduleTeleportTarget?.nonce ?? 0) + 1,
      },
    }));
  },

  setClipAspect: (clipAspect) => set({ clipAspect }),

  setIsRecordingClip: (isRecordingClip) =>
    set((state) => ({
      isRecordingClip,
      recordingCamModuleId: isRecordingClip ? state.recordingCamModuleId : null,
    })),

  setRecordingClipState: (recording, camId = null) =>
    set({
      isRecordingClip: recording,
      recordingCamModuleId: recording ? camId : null,
    }),

  setRecordingCamStyle: (recordingCamStyle) => set({ recordingCamStyle }),

  setClipReviewOpen: (clipReviewOpen) => set({ clipReviewOpen }),

  toggleAudioEnabled: () => set((state) => ({ audioEnabled: !state.audioEnabled })),

  setDirectorTargetPeer: (directorTargetPeerId) => set({ directorTargetPeerId }),

  toggleAutoGas: () => set((state) => ({ autoGas: !state.autoGas })),

  toggleTrackAssist: () => set((state) => ({ trackAssist: !state.trackAssist })),

  toggleWheelie: () => set((state) => ({ wheelieActive: !state.wheelieActive })),

  setWheelieActive: (wheelieActive) => set({ wheelieActive }),

  setGarageOpen: (garageOpen) => set({ garageOpen }),

  toggleTouchControlsOverride: (currentCoarse) =>
    set((state) => {
      const effective = state.touchControlsOverride ?? currentCoarse;
      return { touchControlsOverride: !effective };
    }),

  setTuningBuff: (tuningBuff) => set({ tuningBuff }),

  setMultiplayerEnabled: (multiplayerEnabled) =>
    set(
      multiplayerEnabled
        ? { multiplayerEnabled }
        : { multiplayerEnabled: false, mpStatus: 'offline', onlineCount: 1, remotePeers: [] },
    ),

  setRoomCode: (code) =>
    set((state) => {
      const clean = sanitizeRoomCode(code);
      return {
        roomCode: clean,
        roomTimeOfDay: clean ? state.roomTimeOfDay : 'live',
        race: null,
      };
    }),

  setRoomTimeOfDay: (roomTimeOfDay) => set({ roomTimeOfDay }),

  setRiderHandle: (riderHandle) => set({ riderHandle: riderHandle.slice(0, 18) }),

  setMultiplayerSnapshot: (partial) =>
    set((state) => {
      const nextPeers = partial.remotePeers ?? state.remotePeers;
      const stillPresent =
        state.directorTargetPeerId === 'ty_pacesetter' ||
        Boolean(
          state.directorTargetPeerId &&
            nextPeers.some((p) => p.id === state.directorTargetPeerId),
        );
      return {
        mpStatus: partial.mpStatus ?? state.mpStatus,
        onlineCount: partial.onlineCount ?? state.onlineCount,
        remotePeers: nextPeers,
        directorTargetPeerId: stillPresent ? state.directorTargetPeerId : null,
      };
    }),

  setRaceState: (race) => set({ race }),

  patchRaceState: (updater) =>
    set((state) => ({ race: updater(state.race) })),

  triggerRaceGridSnap: () =>
    set((state) => ({
      raceGridNonce: state.raceGridNonce + 1,
      isBailed: false,
      wheelieActive: false,
      lapCount: 0,
      currentLapSeconds: 0,
      lastBailLine: null,
      lastBailSpeaker: null,
    })),

  startJamRun: () =>
    set((state) => ({
      mode: 'jam_2m',
      runActive: true,
      runFinished: false,
      timeLeftSeconds: STUNT_JAM_DURATION_SECONDS,
      totalScore: 0,
      activeComboPoints: 0,
      comboMultiplier: 1,
      activeTrickLabel: '',
      bestCombo: 0,
      longestWheelieFt: 0,
      bailCount: 0,
      isBailed: false,
      isDrifting: false,
      nearDriftCar: false,
      wheelieActive: false,
      cameraMode: 'chase',
      activeCamModuleId: null,
      nearbyCamModuleId: null,
      customTripodPos: null,
      directorTargetPeerId: null,
      clipReviewOpen: false,
      lastBailLine: null,
      lastBailSpeaker: null,
      race: null,
      resetNonce: state.resetNonce + 1,
    })),

  resetRun: () => {
    const mode = get().mode;
    if (mode === 'jam_2m') {
      get().startJamRun();
    } else {
      set((state) => ({
        totalScore: 0,
        activeComboPoints: 0,
        comboMultiplier: 1,
        activeTrickLabel: '',
        bestCombo: 0,
        longestWheelieFt: 0,
        bailCount: 0,
        isBailed: false,
        isDrifting: false,
        nearDriftCar: false,
        wheelieActive: false,
        lastBailLine: null,
        lastBailSpeaker: null,
        resetNonce: state.resetNonce + 1,
      }));
    }
  },

  triggerBikeReset: () =>
    set((state) => ({
      isBailed: false,
      wheelieActive: false,
      cameraMode: 'chase',
      activeCamModuleId: null,
      nearbyCamModuleId: null,
      customTripodPos: null,
      directorTargetPeerId: null,
      clipReviewOpen: false,
      lastBailLine: null,
      lastBailSpeaker: null,
      race: null,
      resetNonce: state.resetNonce + 1,
    })),

  addComboPoints: (points, label, bumpMultiplier = false) =>
    set((state) => {
      if (!state.runActive || state.runFinished || state.isBailed) return state;
      const nextMult = bumpMultiplier
        ? Math.min(5, state.comboMultiplier + 1)
        : state.comboMultiplier;
      return {
        activeComboPoints: state.activeComboPoints + Math.max(0, Math.round(points)),
        comboMultiplier: nextMult,
        activeTrickLabel: label,
      };
    }),

  bankCombo: () =>
    set((state) => {
      if (state.activeComboPoints <= 0) {
        return { activeTrickLabel: '', comboMultiplier: 1 };
      }
      const gained = state.activeComboPoints * state.comboMultiplier;
      return {
        totalScore: Math.min(500000, state.totalScore + gained),
        bestCombo: Math.max(state.bestCombo, gained),
        activeComboPoints: 0,
        comboMultiplier: 1,
        activeTrickLabel: `+${gained} BANKED!`,
      };
    }),

  registerBail: (line, speaker) =>
    set((state) => ({
      isBailed: true,
      wheelieActive: false,
      bailCount: state.bailCount + 1,
      activeComboPoints: 0,
      comboMultiplier: 1,
      activeTrickLabel: 'WIPEOUT!',
      lastBailLine: line ?? 'Yard-sale on the asphalt!',
      lastBailSpeaker: speaker ?? 'dick',
    })),

  clearBailFlag: () => set({ isBailed: false }),

  updateTelemetry: (partial) =>
    set((state) => ({
      isAirborne: partial.isAirborne ?? state.isAirborne,
      speedMph: partial.speedMph ?? state.speedMph,
      wheelieAngleDeg: partial.wheelieAngleDeg ?? state.wheelieAngleDeg,
      inBurnoutPit: partial.inBurnoutPit ?? state.inBurnoutPit,
      isDrifting: partial.isDrifting ?? state.isDrifting,
      nearDriftCar: partial.nearDriftCar ?? state.nearDriftCar,
      nearbyCamModuleId:
        partial.nearbyCamModuleId !== undefined
          ? partial.nearbyCamModuleId
          : state.nearbyCamModuleId,
      longestWheelieFt:
        partial.longestWheelieFt !== undefined
          ? Math.max(state.longestWheelieFt, partial.longestWheelieFt)
          : state.longestWheelieFt,
    })),

  tickTimer: (delta) =>
    set((state) => {
      if (state.mode !== 'jam_2m' || !state.runActive || state.runFinished) {
        return state;
      }
      const nextTime = Math.max(0, state.timeLeftSeconds - delta);
      if (nextTime <= 0) {
        const gained = state.activeComboPoints * state.comboMultiplier;
        return {
          timeLeftSeconds: 0,
          runActive: false,
          runFinished: true,
          totalScore: Math.min(500000, state.totalScore + gained),
          bestCombo: Math.max(state.bestCombo, gained),
          activeComboPoints: 0,
          comboMultiplier: 1,
          activeTrickLabel: 'TIME UP!',
        };
      }
      return { timeLeftSeconds: nextTime };
    }),
}));
