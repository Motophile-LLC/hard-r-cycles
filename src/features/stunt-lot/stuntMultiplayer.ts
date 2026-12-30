'use client';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';
import {
  resolveBikeModelId,
  resolveCharacterModelId,
  type BikeModelId,
  type CharacterModelId,
  type StuntArenaId,
} from '@/data/modelRegistry';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { useShopStore } from '@/store/useShopStore';
import {
  sanitizeRoomCode,
  useStuntStore,
  type ActiveRaceState,
  type RaceEntrant,
  type RemotePeerMeta,
} from './useStuntStore';
import type { StuntTimeOfDayMode } from './nashvilleSky';

export interface LocalRiderBroadcastPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
  speed: number;
  smoke: boolean;
  bailed: boolean;
  airborne: boolean;
  raceId?: string;
  raceLap?: number;
  raceFinished?: boolean;
  raceFinishTimeSec?: number | null;
}

export interface RemoteRiderState {
  id: string;
  handle: string;
  bikeId: BikeModelId;
  characterId: CharacterModelId;
  target: LocalRiderBroadcastPose;
  current: LocalRiderBroadcastPose;
  lastSeenMs: number;
}

interface BroadcastPosePacket extends LocalRiderBroadcastPose {
  id: string;
  handle: string;
  bikeId: BikeModelId;
  characterId: CharacterModelId;
}

interface PresencePayload {
  id?: string;
  handle?: string;
  bikeId?: string;
  characterId?: string;
  roomTimeOfDay?: StuntTimeOfDayMode;
}

interface RoomEnvPayload {
  roomCode: string;
  timeOfDay: StuntTimeOfDayMode;
}

interface RaceLobbyPayload {
  raceId: string;
  hostId: string;
  arenaId: StuntArenaId;
  totalLaps: number;
  timeOfDay?: StuntTimeOfDayMode;
  entrants: Record<string, RaceEntrant>;
}

interface RaceJoinPayload {
  raceId: string;
  entrant: RaceEntrant;
}

interface RaceGoPayload {
  raceId: string;
  totalLaps: number;
  timeOfDay?: StuntTimeOfDayMode;
  gridOrder: string[];
  countdownMs: number;
}

interface RaceFinishPayload {
  raceId: string;
  id: string;
  finishTimeSec: number;
}

interface RaceCancelPayload {
  raceId: string;
}

export const MAX_VISIBLE_REMOTE_RIDERS = 10;
const BROADCAST_INTERVAL_MS = 100; // 10 Hz smooth relay
const LOBBY_REANNOUNCE_MS = 1500;
const STALE_SWEEP_INTERVAL_MS = 2000;
const STALE_PEER_TIMEOUT_MS = 12000;
const COUNTDOWN_DURATION_MS = 3500;

/**
 * Shared mutable pose written at 60 FPS by StuntBikeController and sampled at 10 Hz by the bridge.
 */
export const localRiderPose: LocalRiderBroadcastPose = {
  x: 0,
  y: 0.85,
  z: 18,
  yaw: Math.PI,
  pitch: 0,
  roll: 0,
  steer: 0,
  speed: 0,
  smoke: false,
  bailed: false,
  airborne: false,
};

/**
 * Shared mutable map read at 60 FPS by RemoteRidersLayer for zero-re-render smooth interpolation.
 */
export const remoteRidersMap = new Map<string, RemoteRiderState>();

type EventSender = (event: string, payload: unknown) => void;
let activeEventSender: EventSender | null = null;
let cachedLocalPeerId: string | null = null;
let cachedGuestHandle: string | null = null;

export function getOrCreateLocalPeerId(): string {
  if (cachedLocalPeerId) return cachedLocalPeerId;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    cachedLocalPeerId = crypto.randomUUID();
  } else {
    cachedLocalPeerId = `rider-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  return cachedLocalPeerId;
}

export function getEffectiveRiderHandle(
  storeHandle: string,
  profileHandle?: string | null,
): string {
  const cleanStore = storeHandle.trim();
  if (cleanStore) return cleanStore.slice(0, 18);
  const cleanProfile = (profileHandle ?? '').trim();
  if (cleanProfile) return cleanProfile.slice(0, 18);
  if (!cachedGuestHandle) {
    const suffix = Math.floor(100 + Math.random() * 900);
    cachedGuestHandle = `RIDER-${suffix}`;
  }
  return cachedGuestHandle;
}

export function buildCrewChannelName(
  arenaId: StuntArenaId,
  roomCode: string,
): string {
  const clean = sanitizeRoomCode(roomCode);
  return clean
    ? `hardr:stunt:${arenaId}:crew-${clean}`
    : `hardr:stunt:${arenaId}:public`;
}

function sendRaceEvent(event: string, payload: unknown): void {
  try {
    activeEventSender?.(event, payload);
  } catch {
    // Ignore transient closed-channel send errors
  }
}

function buildLocalEntrant(gridSlot: number): RaceEntrant {
  const store = useStuntStore.getState();
  const profileHandle = useShopStore.getState().userProfile?.mechanic_handle ?? null;
  return {
    id: getOrCreateLocalPeerId(),
    handle: getEffectiveRiderHandle(store.riderHandle, profileHandle),
    bikeId: store.bikeId,
    gridSlot,
    lap: 0,
    finished: false,
    finishTimeSec: null,
  };
}

function reassignGridSlots(
  entrants: Record<string, RaceEntrant>,
  order?: string[],
): Record<string, RaceEntrant> {
  const keys = order
    ? order.filter((k) => Boolean(entrants[k]))
    : Object.keys(entrants).sort((a, b) => a.localeCompare(b));
  const next: Record<string, RaceEntrant> = {};
  keys.forEach((k, idx) => {
    next[k] = { ...entrants[k], gridSlot: idx };
  });
  return next;
}

export function broadcastRoomTimeOfDay(timeOfDay: StuntTimeOfDayMode): void {
  const store = useStuntStore.getState();
  if (!store.roomCode) return;
  store.setRoomTimeOfDay(timeOfDay);
  sendRaceEvent('room_env', {
    roomCode: store.roomCode,
    timeOfDay,
  } satisfies RoomEnvPayload);
}

export function hostRaceLobby(totalLaps: number, timeOfDay?: StuntTimeOfDayMode): void {
  const store = useStuntStore.getState();
  const selfId = getOrCreateLocalPeerId();
  const clampedLaps = Math.max(1, Math.min(10, Math.round(totalLaps)));
  const resolvedTod: StuntTimeOfDayMode =
    timeOfDay ?? (store.roomCode ? store.roomTimeOfDay : 'live');
  const raceId = `race-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const selfEntrant = buildLocalEntrant(0);
  const entrants: Record<string, RaceEntrant> = { [selfId]: selfEntrant };

  const race: ActiveRaceState = {
    raceId,
    hostId: selfId,
    arenaId: store.arenaId,
    totalLaps: clampedLaps,
    timeOfDay: resolvedTod,
    phase: 'lobby',
    countdownEndsAtMs: 0,
    startedAtMs: 0,
    joined: true,
    localGridSlot: 0,
    entrants,
  };
  store.setRaceState(race);

  const payload: RaceLobbyPayload = {
    raceId,
    hostId: selfId,
    arenaId: store.arenaId,
    totalLaps: clampedLaps,
    timeOfDay: resolvedTod,
    entrants,
  };
  sendRaceEvent('race_lobby', payload);
}

export function updateHostRaceLaps(totalLaps: number): void {
  const selfId = getOrCreateLocalPeerId();
  const clampedLaps = Math.max(1, Math.min(10, Math.round(totalLaps)));
  useStuntStore.getState().patchRaceState((prev) => {
    if (!prev || prev.hostId !== selfId || prev.phase !== 'lobby') return prev;
    const next = { ...prev, totalLaps: clampedLaps };
    sendRaceEvent('race_lobby', {
      raceId: next.raceId,
      hostId: next.hostId,
      arenaId: next.arenaId,
      totalLaps: next.totalLaps,
      timeOfDay: next.timeOfDay,
      entrants: next.entrants,
    } satisfies RaceLobbyPayload);
    return next;
  });
}

export function updateHostRaceTimeOfDay(timeOfDay: StuntTimeOfDayMode): void {
  const selfId = getOrCreateLocalPeerId();
  useStuntStore.getState().patchRaceState((prev) => {
    if (!prev || prev.hostId !== selfId || prev.phase !== 'lobby') return prev;
    const next = { ...prev, timeOfDay };
    sendRaceEvent('race_lobby', {
      raceId: next.raceId,
      hostId: next.hostId,
      arenaId: next.arenaId,
      totalLaps: next.totalLaps,
      timeOfDay: next.timeOfDay,
      entrants: next.entrants,
    } satisfies RaceLobbyPayload);
    return next;
  });
}

export function joinActiveRace(): void {
  const store = useStuntStore.getState();
  const race = store.race;
  if (!race || race.phase !== 'lobby') return;

  const selfId = getOrCreateLocalPeerId();
  const existingKeys = Object.keys(race.entrants).filter((k) => k !== selfId);
  const selfEntrant = buildLocalEntrant(existingKeys.length);
  const merged = reassignGridSlots({
    ...race.entrants,
    [selfId]: selfEntrant,
  });

  store.setRaceState({
    ...race,
    joined: true,
    localGridSlot: merged[selfId]?.gridSlot ?? 0,
    entrants: merged,
  });

  sendRaceEvent('race_join', {
    raceId: race.raceId,
    entrant: merged[selfId] ?? selfEntrant,
  } satisfies RaceJoinPayload);
}

export function startRaceCountdown(): void {
  const store = useStuntStore.getState();
  const race = store.race;
  const selfId = getOrCreateLocalPeerId();
  if (!race || race.hostId !== selfId || race.phase !== 'lobby') return;

  const gridOrder = Object.keys(race.entrants).sort((a, b) => a.localeCompare(b));
  if (!gridOrder.includes(selfId)) {
    gridOrder.unshift(selfId);
  }
  const orderedEntrants = reassignGridSlots(race.entrants, gridOrder);
  const localSlot = orderedEntrants[selfId]?.gridSlot ?? 0;

  store.setRaceState({
    ...race,
    phase: 'countdown',
    countdownEndsAtMs: performance.now() + COUNTDOWN_DURATION_MS,
    startedAtMs: 0,
    joined: true,
    localGridSlot: localSlot,
    entrants: orderedEntrants,
  });
  store.triggerRaceGridSnap();

  sendRaceEvent('race_go', {
    raceId: race.raceId,
    totalLaps: race.totalLaps,
    timeOfDay: race.timeOfDay,
    gridOrder,
    countdownMs: COUNTDOWN_DURATION_MS,
  } satisfies RaceGoPayload);
}

export function announceLocalRaceFinish(finishTimeSec: number): void {
  const store = useStuntStore.getState();
  const race = store.race;
  if (!race || !race.joined || race.phase !== 'racing') return;

  const selfId = getOrCreateLocalPeerId();
  const rounded = Number(Math.max(0.1, finishTimeSec).toFixed(2));
  const prevEntrant = race.entrants[selfId] ?? buildLocalEntrant(race.localGridSlot);

  store.setRaceState({
    ...race,
    phase: 'finished',
    entrants: {
      ...race.entrants,
      [selfId]: {
        ...prevEntrant,
        lap: race.totalLaps,
        finished: true,
        finishTimeSec: rounded,
      },
    },
  });

  sendRaceEvent('race_finish', {
    raceId: race.raceId,
    id: selfId,
    finishTimeSec: rounded,
  } satisfies RaceFinishPayload);
}

export function leaveOrCancelRace(): void {
  const store = useStuntStore.getState();
  const race = store.race;
  const selfId = getOrCreateLocalPeerId();
  if (race && race.hostId === selfId && race.phase === 'lobby') {
    sendRaceEvent('race_cancel', { raceId: race.raceId } satisfies RaceCancelPayload);
  }
  store.setRaceState(null);
}

function emptyPose(src?: Partial<LocalRiderBroadcastPose>): LocalRiderBroadcastPose {
  return {
    x: typeof src?.x === 'number' ? src.x : 0,
    y: typeof src?.y === 'number' ? src.y : 0.85,
    z: typeof src?.z === 'number' ? src.z : 18,
    yaw: typeof src?.yaw === 'number' ? src.yaw : Math.PI,
    pitch: typeof src?.pitch === 'number' ? src.pitch : 0,
    roll: typeof src?.roll === 'number' ? src.roll : 0,
    steer: typeof src?.steer === 'number' ? src.steer : 0,
    speed: typeof src?.speed === 'number' ? src.speed : 0,
    smoke: Boolean(src?.smoke),
    bailed: Boolean(src?.bailed),
    airborne: Boolean(src?.airborne),
    raceId: src?.raceId,
    raceLap: src?.raceLap,
    raceFinished: src?.raceFinished,
    raceFinishTimeSec: src?.raceFinishTimeSec ?? null,
  };
}

function toPeerMetaList(selfId: string): { onlineCount: number; remotePeers: RemotePeerMeta[] } {
  const list: RemotePeerMeta[] = [];
  for (const r of remoteRidersMap.values()) {
    if (r.id === selfId) continue;
    list.push({
      id: r.id,
      handle: r.handle,
      bikeId: r.bikeId,
      characterId: r.characterId,
    });
  }
  list.sort((a, b) => a.id.localeCompare(b.id));
  const capped = list.slice(0, MAX_VISIBLE_REMOTE_RIDERS);
  return {
    onlineCount: list.length + 1,
    remotePeers: capped,
  };
}

function metaSignature(peers: RemotePeerMeta[]): string {
  return peers.map((p) => `${p.id}|${p.handle}|${p.bikeId}|${p.characterId}`).join(';');
}

function upsertRemotePose(packet: BroadcastPosePacket, selfId: string): boolean {
  if (!packet || typeof packet.id !== 'string' || !packet.id || packet.id === selfId) {
    return false;
  }
  const now = performance.now();
  const handle = (typeof packet.handle === 'string' && packet.handle.trim()
    ? packet.handle.trim()
    : 'RIDER'
  ).slice(0, 18);
  const bikeId = resolveBikeModelId(packet.bikeId);
  const characterId = resolveCharacterModelId(packet.characterId);
  const pose = emptyPose(packet);

  const existing = remoteRidersMap.get(packet.id);
  if (!existing) {
    remoteRidersMap.set(packet.id, {
      id: packet.id,
      handle,
      bikeId,
      characterId,
      target: { ...pose },
      current: { ...pose },
      lastSeenMs: now,
    });
  } else {
    const metaChanged =
      existing.handle !== handle ||
      existing.bikeId !== bikeId ||
      existing.characterId !== characterId;
    existing.handle = handle;
    existing.bikeId = bikeId;
    existing.characterId = characterId;
    existing.target = pose;
    existing.lastSeenMs = now;
    // Piggyback race lap progress onto existing 10 Hz pose relay (zero extra network traffic!)
    syncRaceProgressFromPose(packet);
    return metaChanged;
  }

  syncRaceProgressFromPose(packet);
  return true;
}

function syncRaceProgressFromPose(packet: BroadcastPosePacket): void {
  if (!packet.raceId) return;
  const store = useStuntStore.getState();
  const race = store.race;
  if (!race || race.raceId !== packet.raceId) return;
  const ent = race.entrants[packet.id];
  if (!ent) return;

  const nextLap = typeof packet.raceLap === 'number' ? packet.raceLap : ent.lap;
  const nextFinished = Boolean(packet.raceFinished) || ent.finished;
  const nextFinishTime =
    typeof packet.raceFinishTimeSec === 'number'
      ? packet.raceFinishTimeSec
      : ent.finishTimeSec;

  if (
    nextLap !== ent.lap ||
    nextFinished !== ent.finished ||
    nextFinishTime !== ent.finishTimeSec
  ) {
    store.patchRaceState((prev) => {
      if (!prev || prev.raceId !== packet.raceId || !prev.entrants[packet.id]) return prev;
      return {
        ...prev,
        entrants: {
          ...prev.entrants,
          [packet.id]: {
            ...prev.entrants[packet.id],
            lap: nextLap,
            finished: nextFinished,
            finishTimeSec: nextFinishTime,
          },
        },
      };
    });
  }
}

function handleRaceLobbyPacket(payload: RaceLobbyPayload, selfId: string): void {
  if (!payload || typeof payload.raceId !== 'string' || payload.hostId === selfId) return;
  const store = useStuntStore.getState();
  if (payload.arenaId !== store.arenaId) return;

  store.patchRaceState((prev) => {
    if (prev && (prev.phase === 'countdown' || prev.phase === 'racing')) {
      return prev;
    }
    const alreadyJoinedSame = Boolean(prev && prev.raceId === payload.raceId && prev.joined);
    const mergedEntrants: Record<string, RaceEntrant> = {
      ...(prev && prev.raceId === payload.raceId ? prev.entrants : {}),
      ...payload.entrants,
    };
    const ordered = reassignGridSlots(mergedEntrants);
    return {
      raceId: payload.raceId,
      hostId: payload.hostId,
      arenaId: payload.arenaId,
      totalLaps: payload.totalLaps,
      timeOfDay:
        payload.timeOfDay === 'day' || payload.timeOfDay === 'night' || payload.timeOfDay === 'live'
          ? payload.timeOfDay
          : 'live',
      phase: 'lobby',
      countdownEndsAtMs: 0,
      startedAtMs: 0,
      joined: alreadyJoinedSame,
      localGridSlot: ordered[selfId]?.gridSlot ?? 0,
      entrants: ordered,
    };
  });
}

function handleRaceJoinPacket(payload: RaceJoinPayload, selfId: string): void {
  if (!payload || !payload.entrant || payload.entrant.id === selfId) return;
  useStuntStore.getState().patchRaceState((prev) => {
    if (!prev || prev.raceId !== payload.raceId || prev.phase !== 'lobby') return prev;
    const merged = reassignGridSlots({
      ...prev.entrants,
      [payload.entrant.id]: payload.entrant,
    });
    return {
      ...prev,
      localGridSlot: merged[selfId]?.gridSlot ?? prev.localGridSlot,
      entrants: merged,
    };
  });
}

function handleRaceGoPacket(payload: RaceGoPayload, selfId: string): void {
  if (!payload || typeof payload.raceId !== 'string') return;
  const store = useStuntStore.getState();
  const prev = store.race;
  if (!prev || prev.raceId !== payload.raceId) return;
  if (!prev.joined && !payload.gridOrder.includes(selfId)) return;

  const ordered = reassignGridSlots(prev.entrants, payload.gridOrder);
  const localSlot = ordered[selfId]?.gridSlot ?? 0;
  store.setRaceState({
    ...prev,
    totalLaps: payload.totalLaps,
    timeOfDay:
      payload.timeOfDay === 'day' || payload.timeOfDay === 'night' || payload.timeOfDay === 'live'
        ? payload.timeOfDay
        : prev.timeOfDay ?? 'live',
    phase: 'countdown',
    countdownEndsAtMs: performance.now() + payload.countdownMs,
    startedAtMs: 0,
    joined: true,
    localGridSlot: localSlot,
    entrants: ordered,
  });
  store.triggerRaceGridSnap();
}

function handleRaceFinishPacket(payload: RaceFinishPayload, selfId: string): void {
  if (!payload || payload.id === selfId) return;
  useStuntStore.getState().patchRaceState((prev) => {
    if (!prev || prev.raceId !== payload.raceId) return prev;
    const existing = prev.entrants[payload.id];
    if (!existing) return prev;
    return {
      ...prev,
      entrants: {
        ...prev.entrants,
        [payload.id]: {
          ...existing,
          lap: prev.totalLaps,
          finished: true,
          finishTimeSec: payload.finishTimeSec,
        },
      },
    };
  });
}

function handleRaceCancelPacket(payload: RaceCancelPayload): void {
  if (!payload) return;
  useStuntStore.getState().patchRaceState((prev) => {
    if (!prev || prev.raceId !== payload.raceId) return prev;
    return null;
  });
}

function handleRoomEnvPacket(payload: RoomEnvPayload): void {
  if (!payload || typeof payload.roomCode !== 'string') return;
  const tod = payload.timeOfDay;
  if (tod !== 'live' && tod !== 'day' && tod !== 'night') return;
  const store = useStuntStore.getState();
  if (!store.roomCode || sanitizeRoomCode(payload.roomCode) !== store.roomCode) return;
  store.setRoomTimeOfDay(tod);
}

export function StuntMultiplayerBridge() {
  const arenaId = useStuntStore((s) => s.arenaId);
  const roomCode = useStuntStore((s) => s.roomCode);
  const roomTimeOfDay = useStuntStore((s) => s.roomTimeOfDay);
  const multiplayerEnabled = useStuntStore((s) => s.multiplayerEnabled);
  const bikeId = useStuntStore((s) => s.bikeId);
  const characterId = useStuntStore((s) => s.characterId);
  const riderHandle = useStuntStore((s) => s.riderHandle);
  const profileHandle = useShopStore((s) => s.userProfile?.mechanic_handle ?? null);

  const activeChannelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  const latestMetaRef = useRef<{
    bikeId: BikeModelId;
    characterId: CharacterModelId;
    handle: string;
    roomTimeOfDay: StuntTimeOfDayMode;
  }>({
    bikeId,
    characterId,
    handle: riderHandle || profileHandle || 'RIDER',
    roomTimeOfDay,
  });

  // Sync latest identity refs & push updated presence metadata without reconnecting channel
  useEffect(() => {
    const handle = getEffectiveRiderHandle(riderHandle, profileHandle);
    latestMetaRef.current = { bikeId, characterId, handle, roomTimeOfDay };

    const channel = activeChannelRef.current;
    if (channel && subscribedRef.current) {
      const selfId = getOrCreateLocalPeerId();
      void channel.track({
        id: selfId,
        handle,
        bikeId,
        characterId,
        ...(roomCode ? { roomTimeOfDay } : {}),
      });
    }
  }, [bikeId, characterId, riderHandle, profileHandle, roomCode, roomTimeOfDay]);

  // Countdown transition + host lobby re-announce timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      const store = useStuntStore.getState();
      const race = store.race;
      if (!race) return;

      if (race.phase === 'countdown' && performance.now() >= race.countdownEndsAtMs) {
        store.setRaceState({
          ...race,
          phase: 'racing',
          startedAtMs: performance.now(),
        });
      }
    }, 150);

    const reannounce = window.setInterval(() => {
      const race = useStuntStore.getState().race;
      const selfId = getOrCreateLocalPeerId();
      if (race && race.hostId === selfId && race.phase === 'lobby') {
        sendRaceEvent('race_lobby', {
          raceId: race.raceId,
          hostId: race.hostId,
          arenaId: race.arenaId,
          totalLaps: race.totalLaps,
          timeOfDay: race.timeOfDay,
          entrants: race.entrants,
        } satisfies RaceLobbyPayload);
      }
    }, LOBBY_REANNOUNCE_MS);

    return () => {
      window.clearInterval(timer);
      window.clearInterval(reannounce);
    };
  }, []);

  useEffect(() => {
    if (!multiplayerEnabled) {
      activeEventSender = null;
      remoteRidersMap.clear();
      useStuntStore.getState().setMultiplayerSnapshot({
        mpStatus: 'offline',
        onlineCount: 1,
        remotePeers: [],
      });
      return undefined;
    }

    const selfId = getOrCreateLocalPeerId();
    const channelName = buildCrewChannelName(arenaId, roomCode);
    const supabase = getSupabaseClient();
    let lastSig = '';
    let activePresenceIds = new Set<string>();

    remoteRidersMap.clear();
    useStuntStore.getState().setMultiplayerSnapshot({
      mpStatus: 'connecting',
      onlineCount: 1,
      remotePeers: [],
    });

    const syncStorePeers = () => {
      const snap = toPeerMetaList(selfId);
      const sig = `${snap.onlineCount}:${metaSignature(snap.remotePeers)}`;
      if (sig !== lastSig) {
        lastSig = sig;
        useStuntStore.getState().setMultiplayerSnapshot(snap);
      }
    };

    const buildPacket = (): BroadcastPosePacket => {
      const meta = latestMetaRef.current;
      return {
        id: selfId,
        handle: meta.handle,
        bikeId: meta.bikeId,
        characterId: meta.characterId,
        x: Number(localRiderPose.x.toFixed(2)),
        y: Number(localRiderPose.y.toFixed(2)),
        z: Number(localRiderPose.z.toFixed(2)),
        yaw: Number(localRiderPose.yaw.toFixed(3)),
        pitch: Number(localRiderPose.pitch.toFixed(3)),
        roll: Number(localRiderPose.roll.toFixed(3)),
        steer: Number(localRiderPose.steer.toFixed(3)),
        speed: Number(localRiderPose.speed.toFixed(2)),
        smoke: localRiderPose.smoke,
        bailed: localRiderPose.bailed,
        airborne: localRiderPose.airborne,
        raceId: localRiderPose.raceId,
        raceLap: localRiderPose.raceLap,
        raceFinished: localRiderPose.raceFinished,
        raceFinishTimeSec: localRiderPose.raceFinishTimeSec ?? null,
      };
    };

    const handleIncomingEvent = (event: string, payload: unknown) => {
      switch (event) {
        case 'pose':
          if (upsertRemotePose(payload as BroadcastPosePacket, selfId)) {
            syncStorePeers();
          }
          break;
        case 'race_lobby':
          handleRaceLobbyPacket(payload as RaceLobbyPayload, selfId);
          break;
        case 'race_join':
          handleRaceJoinPacket(payload as RaceJoinPayload, selfId);
          break;
        case 'race_go':
          handleRaceGoPacket(payload as RaceGoPayload, selfId);
          break;
        case 'race_finish':
          handleRaceFinishPacket(payload as RaceFinishPayload, selfId);
          break;
        case 'race_cancel':
          handleRaceCancelPacket(payload as RaceCancelPayload);
          break;
        case 'room_env':
          handleRoomEnvPacket(payload as RoomEnvPayload);
          break;
        default:
          break;
      }
    };

    // Offline / no-env fallback using same-origin BroadcastChannel (works across browser tabs!)
    if (!supabase) {
      if (typeof BroadcastChannel === 'undefined') {
        activeEventSender = null;
        useStuntStore.getState().setMultiplayerSnapshot({
          mpStatus: 'offline',
          onlineCount: 1,
          remotePeers: [],
        });
        return undefined;
      }

      const bc = new BroadcastChannel(channelName);
      activeEventSender = (event, payload) => {
        bc.postMessage({ type: event, payload });
      };
      useStuntStore.getState().setMultiplayerSnapshot({
        mpStatus: 'live',
        onlineCount: 1,
        remotePeers: [],
      });

      bc.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as { type?: string; id?: string; payload?: unknown };
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'leave' && typeof msg.id === 'string') {
          remoteRidersMap.delete(msg.id);
          syncStorePeers();
        } else if (typeof msg.type === 'string') {
          handleIncomingEvent(msg.type, msg.payload);
        }
      };

      const sendTimer = window.setInterval(() => {
        try {
          bc.postMessage({ type: 'pose', payload: buildPacket() });
        } catch {
          // Ignore closed channel
        }
      }, BROADCAST_INTERVAL_MS);

      const sweepTimer = window.setInterval(() => {
        const now = performance.now();
        let removed = false;
        for (const [id, r] of remoteRidersMap.entries()) {
          if (now - r.lastSeenMs > STALE_PEER_TIMEOUT_MS) {
            remoteRidersMap.delete(id);
            removed = true;
          }
        }
        if (removed) syncStorePeers();
      }, STALE_SWEEP_INTERVAL_MS);

      return () => {
        activeEventSender = null;
        window.clearInterval(sendTimer);
        window.clearInterval(sweepTimer);
        try {
          bc.postMessage({ type: 'leave', id: selfId });
          bc.close();
        } catch {
          // Ignore cleanup errors
        }
        remoteRidersMap.clear();
      };
    }

    // Supabase Realtime Presence + Broadcast relay (zero Postgres writes!)
    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: selfId, enabled: true },
      },
    });
    activeChannelRef.current = channel;
    subscribedRef.current = false;
    activeEventSender = (event, payload) => {
      if (!subscribedRef.current) return;
      void channel.send({
        type: 'broadcast',
        event,
        payload,
      });
    };

    const refreshPresenceState = () => {
      const state = channel.presenceState<PresencePayload>();
      const nextIds = new Set<string>();
      const now = performance.now();

      for (const [key, entries] of Object.entries(state)) {
        if (key === selfId || !Array.isArray(entries) || entries.length === 0) continue;
        nextIds.add(key);
        const latest = entries[entries.length - 1] ?? {};
        const handle = (typeof latest.handle === 'string' && latest.handle.trim()
          ? latest.handle.trim()
          : 'RIDER'
        ).slice(0, 18);
        const pBike = resolveBikeModelId(latest.bikeId);
        const pChar = resolveCharacterModelId(latest.characterId);

        // Adopt private room sky from existing peers if joining with default 'live'
        if (roomCode && (latest.roomTimeOfDay === 'day' || latest.roomTimeOfDay === 'night')) {
          const st = useStuntStore.getState();
          if (st.roomCode === roomCode && st.roomTimeOfDay === 'live') {
            st.setRoomTimeOfDay(latest.roomTimeOfDay);
          }
        }

        const existing = remoteRidersMap.get(key);
        if (!existing) {
          const initialPose = emptyPose();
          remoteRidersMap.set(key, {
            id: key,
            handle,
            bikeId: pBike,
            characterId: pChar,
            target: { ...initialPose },
            current: { ...initialPose },
            lastSeenMs: now,
          });
        } else {
          existing.handle = handle;
          existing.bikeId = pBike;
          existing.characterId = pChar;
          existing.lastSeenMs = now;
        }
      }

      activePresenceIds = nextIds;
      for (const [id, r] of remoteRidersMap.entries()) {
        if (!nextIds.has(id) && now - r.lastSeenMs > 3000) {
          remoteRidersMap.delete(id);
        }
      }
      syncStorePeers();
    };

    channel.on('presence', { event: 'sync' }, refreshPresenceState);
    channel.on('presence', { event: 'join' }, refreshPresenceState);
    channel.on('presence', { event: 'leave' }, ({ key }) => {
      if (key && key !== selfId) {
        remoteRidersMap.delete(key);
        activePresenceIds.delete(key);
        syncStorePeers();
      }
    });

    for (const evt of ['pose', 'race_lobby', 'race_join', 'race_go', 'race_finish', 'race_cancel', 'room_env']) {
      channel.on('broadcast', { event: evt }, ({ payload }) => {
        handleIncomingEvent(evt, payload);
      });
    }

    let sendTimer: number | null = null;
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        subscribedRef.current = true;
        useStuntStore.getState().setMultiplayerSnapshot({ mpStatus: 'live' });
        const meta = latestMetaRef.current;
        void channel.track({
          id: selfId,
          handle: meta.handle,
          bikeId: meta.bikeId,
          characterId: meta.characterId,
          ...(roomCode ? { roomTimeOfDay: meta.roomTimeOfDay } : {}),
        });
        if (sendTimer === null) {
          sendTimer = window.setInterval(() => {
            void channel.send({
              type: 'broadcast',
              event: 'pose',
              payload: buildPacket(),
            });
          }, BROADCAST_INTERVAL_MS);
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        subscribedRef.current = false;
        useStuntStore.getState().setMultiplayerSnapshot({ mpStatus: 'offline' });
      }
    });

    const sweepTimer = window.setInterval(() => {
      const now = performance.now();
      let removed = false;
      for (const [id, r] of remoteRidersMap.entries()) {
        if (!activePresenceIds.has(id) && now - r.lastSeenMs > STALE_PEER_TIMEOUT_MS) {
          remoteRidersMap.delete(id);
          removed = true;
        }
      }
      if (removed) syncStorePeers();
    }, STALE_SWEEP_INTERVAL_MS);

    return () => {
      subscribedRef.current = false;
      activeChannelRef.current = null;
      activeEventSender = null;
      if (sendTimer !== null) {
        window.clearInterval(sendTimer);
      }
      window.clearInterval(sweepTimer);
      remoteRidersMap.clear();
      void supabase.removeChannel(channel);
    };
  }, [arenaId, roomCode, multiplayerEnabled]);

  return null;
}
