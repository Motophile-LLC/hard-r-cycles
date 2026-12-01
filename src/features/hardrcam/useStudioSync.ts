'use client';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserAuthClient } from '@/lib/supabaseClient';
import type { StudioCharacterId } from './types';

export type StudioPeerState =
  | 'idle'
  | 'ready'
  | 'countdown'
  | 'recording'
  | 'uploading';

export interface StudioPeerPresence {
  userId: string;
  actorName: string;
  characterId: StudioCharacterId;
  state: StudioPeerState;
  updatedAt: number;
}

export interface StudioTakeStartCommand {
  takeNumber: number;
  scheduledStartMs: number;
  backdropId: string;
  playSlateBeep: boolean;
  issuedBy: string;
}

interface UseStudioSyncOptions {
  roomCode: string | null;
  userId: string | null;
  actorName: string;
  characterId: StudioCharacterId;
  peerState: StudioPeerState;
  onStartTakeCommand: (cmd: StudioTakeStartCommand) => void;
  onStopTakeCommand: () => void;
  onBackdropCommand: (backdropId: string) => void;
}

export function playSyncSlateBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
    window.setTimeout(() => {
      void ctx.close();
    }, 250);
  } catch {
    // Ignore audio beep errors
  }
}

export function useStudioSync({
  roomCode,
  userId,
  actorName,
  characterId,
  peerState,
  onStartTakeCommand,
  onStopTakeCommand,
  onBackdropCommand,
}: UseStudioSyncOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const [connected, setConnected] = useState(false);
  const [peers, setPeers] = useState<StudioPeerPresence[]>([]);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [syncingClock, setSyncingClock] = useState(false);

  const callbacksRef = useRef({
    onStartTakeCommand,
    onStopTakeCommand,
    onBackdropCommand,
  });

  useEffect(() => {
    callbacksRef.current = {
      onStartTakeCommand,
      onStopTakeCommand,
      onBackdropCommand,
    };
  }, [onStartTakeCommand, onStopTakeCommand, onBackdropCommand]);

  const calibrateClock = useCallback(async () => {
    setSyncingClock(true);
    try {
      const samples: Array<{ offset: number; rtt: number }> = [];
      for (let i = 0; i < 4; i++) {
        const t0 = performance.now();
        const clientMidWall = Date.now();
        const res = await fetch('/api/studio/time', { cache: 'no-store' });
        const t1 = performance.now();
        if (!res.ok) continue;
        const json = (await res.json()) as { serverNowMs: number };
        const rtt = Math.round(t1 - t0);
        const estimatedLocalAtServer = clientMidWall + rtt / 2;
        const offset = Math.round(json.serverNowMs - estimatedLocalAtServer);
        samples.push({ offset, rtt });
      }
      if (samples.length > 0) {
        samples.sort((a, b) => a.rtt - b.rtt);
        // Use the lowest-RTT sample for tightest clock accuracy
        setClockOffsetMs(samples[0].offset);
        setRttMs(samples[0].rtt);
      }
    } catch {
      // Keep previous offset if offline
    } finally {
      setSyncingClock(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void calibrateClock();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [calibrateClock]);

  const getSyncedServerNowMs = useCallback(
    () => Date.now() + clockOffsetMs,
    [clockOffsetMs],
  );

  // Join Supabase Realtime room channel
  useEffect(() => {
    if (!roomCode || !userId) {
      return;
    }

    const client = getSupabaseBrowserAuthClient();
    if (!client) return;

    const channel = client.channel(`studio-room:${roomCode}`, {
      config: {
        presence: { key: userId },
        broadcast: { self: true },
      },
    });
    channelRef.current = channel;

    const syncPresenceList = () => {
      const state = channel.presenceState<StudioPeerPresence>();
      const list: StudioPeerPresence[] = [];
      for (const key of Object.keys(state)) {
        const entries = state[key];
        if (entries && entries.length > 0) {
          list.push(entries[entries.length - 1]);
        }
      }
      setPeers(list);
    };

    channel
      .on('presence', { event: 'sync' }, syncPresenceList)
      .on('presence', { event: 'join' }, syncPresenceList)
      .on('presence', { event: 'leave' }, syncPresenceList)
      .on('broadcast', { event: 'START_TAKE' }, ({ payload }) => {
        if (payload) {
          callbacksRef.current.onStartTakeCommand(
            payload as StudioTakeStartCommand,
          );
        }
      })
      .on('broadcast', { event: 'STOP_TAKE' }, () => {
        callbacksRef.current.onStopTakeCommand();
      })
      .on('broadcast', { event: 'SET_BACKDROP' }, ({ payload }) => {
        if (payload && typeof payload.backdropId === 'string') {
          callbacksRef.current.onBackdropCommand(payload.backdropId);
        }
      })
      .subscribe((status) => {
        const isSub = status === 'SUBSCRIBED';
        setConnected(isSub);
        if (isSub) {
          void channel.track({
            userId,
            actorName,
            characterId,
            state: peerState,
            updatedAt: Date.now(),
          });
        }
      });

    return () => {
      channelRef.current = null;
      setConnected(false);
      setPeers([]);
      void client.removeChannel(channel);
    };
    // Intentionally reconnect only when roomCode or userId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, userId]);

  // Update presence metadata cleanly when character or recording state changes
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch || !connected || !userId) return;
    void ch.track({
      userId,
      actorName,
      characterId,
      state: peerState,
      updatedAt: Date.now(),
    });
  }, [connected, userId, actorName, characterId, peerState]);

  const broadcastStartTake = useCallback(
    async (
      takeNumber: number,
      backdropId: string,
      playSlateBeep = true,
      leadMs = 3500,
    ) => {
      const scheduledStartMs = getSyncedServerNowMs() + leadMs;
      const payload: StudioTakeStartCommand = {
        takeNumber,
        scheduledStartMs,
        backdropId,
        playSlateBeep,
        issuedBy: actorName,
      };
      if (channelRef.current && connected) {
        await channelRef.current.send({
          type: 'broadcast',
          event: 'START_TAKE',
          payload,
        });
      } else {
        callbacksRef.current.onStartTakeCommand(payload);
      }
      return scheduledStartMs;
    },
    [actorName, connected, getSyncedServerNowMs],
  );

  const broadcastStopTake = useCallback(async () => {
    if (channelRef.current && connected) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'STOP_TAKE',
        payload: { issuedBy: actorName },
      });
    } else {
      callbacksRef.current.onStopTakeCommand();
    }
  }, [actorName, connected]);

  const broadcastBackdrop = useCallback(
    async (backdropId: string) => {
      if (channelRef.current && connected) {
        await channelRef.current.send({
          type: 'broadcast',
          event: 'SET_BACKDROP',
          payload: { backdropId },
        });
      }
    },
    [connected],
  );

  return {
    connected,
    peers,
    clockOffsetMs,
    rttMs,
    syncingClock,
    calibrateClock,
    getSyncedServerNowMs,
    broadcastStartTake,
    broadcastStopTake,
    broadcastBackdrop,
  };
}
