'use client';

import { Clock, Flag, Moon, Play, Sun, Trophy, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BIKE_MODELS,
  STUNT_ARENAS,
  type StuntArenaId,
} from '@/data/modelRegistry';
import { stuntAudio } from './stuntAudioEngine';
import type { StuntTimeOfDayMode } from './nashvilleSky';
import {
  getOrCreateLocalPeerId,
  hostRaceLobby,
  joinActiveRace,
  leaveOrCancelRace,
  startRaceCountdown,
  updateHostRaceLaps,
  updateHostRaceTimeOfDay,
} from './stuntMultiplayer';
import { useStuntStore, type RaceEntrant } from './useStuntStore';

const RACE_TRACKS: StuntArenaId[] = ['flat_track', 'laguna_seca'];
const LAP_OPTIONS = [1, 3, 5] as const;
const TOD_OPTIONS: ReadonlyArray<{ id: StuntTimeOfDayMode; label: string; shortLabel: string }> = [
  { id: 'live', label: 'Nashville Live', shortLabel: 'Live' },
  { id: 'day', label: 'Day', shortLabel: 'Day' },
  { id: 'night', label: 'Night', shortLabel: 'Night' },
];

function formatRaceTodLabel(mode: StuntTimeOfDayMode | undefined): string {
  if (mode === 'day') return 'Day';
  if (mode === 'night') return 'Night';
  return 'Nashville Live';
}

function sortEntrantsByStanding(entrants: RaceEntrant[]): RaceEntrant[] {
  return [...entrants].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (b.lap !== a.lap) return b.lap - a.lap;
    return a.gridSlot - b.gridSlot;
  });
}

function formatFinishTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return 'RACING...';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0
    ? `${mins}:${rem.toFixed(1).padStart(4, '0')}`
    : `${rem.toFixed(2)}s`;
}

export function RaceSetupModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const arenaId = useStuntStore((s) => s.arenaId);
  const roomCode = useStuntStore((s) => s.roomCode);
  const roomTimeOfDay = useStuntStore((s) => s.roomTimeOfDay);
  const [selectedTrack, setSelectedTrack] = useState<StuntArenaId>(
    arenaId === 'stunt_lot' ? 'flat_track' : arenaId,
  );
  const [selectedLaps, setSelectedLaps] = useState<number>(3);
  const [pickedTod, setPickedTod] = useState<StuntTimeOfDayMode | null>(null);
  const selectedTod = pickedTod ?? (roomCode ? roomTimeOfDay : 'live');

  if (!open) return null;

  const handleClose = () => {
    setPickedTod(null);
    onClose();
  };

  const handleHost = () => {
    const store = useStuntStore.getState();
    if (store.arenaId !== selectedTrack) {
      store.setArenaId(selectedTrack);
    }
    hostRaceLobby(selectedLaps, selectedTod);
    setPickedTod(null);
    onClose();
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 backdrop-blur-[2px]"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Start Multiplayer Race"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border-4 border-black bg-amber-50 text-black shadow-[8px_8px_0px_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-4 border-black bg-zinc-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Flag className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-black uppercase">Start Live Race</h2>
              <p className="text-[10px] font-bold uppercase text-zinc-400">
                Everyone in this lobby / crew gets invited
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Race Setup"
            onClick={handleClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-white text-black hover:bg-amber-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <div>
            <p className="mb-1.5 text-[11px] font-black uppercase text-zinc-700">
              1. Pick Track
            </p>
            <div className="grid grid-cols-2 gap-2">
              {RACE_TRACKS.map((tid) => {
                const cfg = STUNT_ARENAS[tid];
                const selected = selectedTrack === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setSelectedTrack(tid)}
                    className={`cursor-pointer rounded-2xl border-3 border-black p-2.5 text-left ${
                      selected
                        ? 'bg-sky-400 shadow-[3px_3px_0px_#000]'
                        : 'bg-white hover:bg-sky-100'
                    }`}
                  >
                    <div className="text-xs font-black uppercase">{cfg.shortLabel}</div>
                    <div className="mt-0.5 text-[10px] font-bold text-zinc-800">
                      {tid === 'flat_track' ? 'Fast oval battles' : '2.2 mi Nashville hills'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-black uppercase text-zinc-700">
              2. Laps
            </p>
            <div className="grid grid-cols-3 gap-2">
              {LAP_OPTIONS.map((laps) => (
                <button
                  key={laps}
                  type="button"
                  onClick={() => setSelectedLaps(laps)}
                  className={`cursor-pointer rounded-xl border-3 border-black py-2 text-xs font-black uppercase ${
                    selectedLaps === laps
                      ? 'bg-amber-300 shadow-[3px_3px_0px_#000]'
                      : 'bg-white hover:bg-amber-100'
                  }`}
                >
                  {laps} {laps === 1 ? 'Lap' : 'Laps'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-black uppercase text-zinc-700">
              3. Lighting
            </p>
            <div className="grid grid-cols-3 gap-2">
              {TOD_OPTIONS.map(({ id, label }) => {
                const Icon = id === 'day' ? Sun : id === 'night' ? Moon : Clock;
                const active = selectedTod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPickedTod(id)}
                    className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border-3 border-black py-2 text-[11px] font-black uppercase ${
                      active
                        ? id === 'night'
                          ? 'bg-indigo-900 text-amber-200 shadow-[3px_3px_0px_#000]'
                          : id === 'day'
                            ? 'bg-sky-400 text-black shadow-[3px_3px_0px_#000]'
                            : 'bg-amber-300 text-black shadow-[3px_3px_0px_#000]'
                        : 'bg-white text-black hover:bg-amber-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleHost}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-3 border-black bg-emerald-400 py-2.5 text-sm font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-300 active:translate-y-0.5"
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            Open Race Lobby →
          </button>
        </div>
      </div>
    </div>
  );
}

export function StuntRaceOverlay() {
  const race = useStuntStore((s) => s.race);
  const lapCount = useStuntStore((s) => s.lapCount);
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [showGoFlash, setShowGoFlash] = useState(false);
  const lastBeepNumRef = useRef<number>(0);

  // Sync countdown number + audio beep without reading performance.now() during render
  useEffect(() => {
    if (!race || race.phase !== 'countdown') {
      lastBeepNumRef.current = 0;
      return undefined;
    }
    const tick = () => {
      const remainingMs = Math.max(0, race.countdownEndsAtMs - performance.now());
      const nextNum = Math.max(1, Math.ceil(remainingMs / 1000));
      setCountdownNum(nextNum);
      if (nextNum !== lastBeepNumRef.current) {
        lastBeepNumRef.current = nextNum;
        stuntAudio.playRaceBeep(false);
      }
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [race]);

  // Brief "GO!" flash + high GO beep right after race transitions to racing
  useEffect(() => {
    if (!race || race.phase !== 'racing' || !race.joined) return undefined;
    stuntAudio.playRaceBeep(true);
    const showTimer = window.setTimeout(() => setShowGoFlash(true), 0);
    const hideTimer = window.setTimeout(() => setShowGoFlash(false), 1100);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [race?.phase, race?.raceId, race?.joined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!race) return null;

  const selfId = getOrCreateLocalPeerId();
  const isHost = race.hostId === selfId;
  const entrantList = Object.values(race.entrants);
  const sortedStandings = sortEntrantsByStanding(
    entrantList.map((e) =>
      e.id === selfId && race.phase === 'racing' ? { ...e, lap: lapCount } : e,
    ),
  );
  const selfPos = Math.max(
    1,
    sortedStandings.findIndex((e) => e.id === selfId) + 1,
  );

  // 1. Open Lobby Invite Banner (for riders who haven't joined yet)
  if (race.phase === 'lobby' && !race.joined) {
    return (
      <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-3 rounded-2xl border-4 border-black bg-emerald-400 px-3.5 py-2 text-black shadow-[5px_5px_0px_#000]">
        <Flag className="h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 text-left">
          <div className="text-xs font-black uppercase">
            Race Open • {race.totalLaps} {race.totalLaps === 1 ? 'Lap' : 'Laps'} •{' '}
            {formatRaceTodLabel(race.timeOfDay)}
          </div>
          <div className="text-[10px] font-bold uppercase text-zinc-900">
            {entrantList.length} {entrantList.length === 1 ? 'Rider' : 'Riders'} Ready
          </div>
        </div>
        <button
          type="button"
          onClick={joinActiveRace}
          className="cursor-pointer rounded-xl border-3 border-black bg-white px-3 py-1.5 text-xs font-black uppercase shadow-[2px_2px_0px_#000] hover:bg-amber-200"
        >
          Join
        </button>
      </div>
    );
  }

  // 2. Staging Lobby Card (when joined and waiting for host start)
  if (race.phase === 'lobby' && race.joined) {
    return (
      <div className="pointer-events-auto w-full max-w-sm rounded-3xl border-4 border-black bg-amber-50 p-4 text-black shadow-[6px_6px_0px_#000]">
        <div className="flex items-center justify-between border-b-2 border-black pb-2">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <h3 className="text-xs font-black uppercase">
              Race Grid • {STUNT_ARENAS[race.arenaId].shortLabel}
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-black bg-emerald-300 px-2 py-0.5 text-[10px] font-black uppercase">
            <Users className="h-3 w-3" aria-hidden="true" />
            {entrantList.length}
          </span>
        </div>

        <div className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto">
          {[...entrantList]
            .sort((a, b) => a.gridSlot - b.gridSlot)
            .map((ent) => (
              <div
                key={ent.id}
                className="flex items-center justify-between rounded-xl border-2 border-black bg-white px-2.5 py-1.5 text-[11px] font-bold"
              >
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300">
                    P{ent.gridSlot + 1}
                  </span>
                  <span className="font-black uppercase">
                    {ent.handle}
                    {ent.id === selfId ? ' (YOU)' : ''}
                  </span>
                </div>
                <span className="text-[10px] uppercase text-zinc-600">
                  {BIKE_MODELS[ent.bikeId].displayName.replace('T-Bar ', '')}
                </span>
              </div>
            ))}
        </div>

        {isHost ? (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              {LAP_OPTIONS.map((laps) => (
                <button
                  key={laps}
                  type="button"
                  onClick={() => updateHostRaceLaps(laps)}
                  className={`cursor-pointer rounded-xl border-2 border-black py-1 text-[10px] font-black uppercase ${
                    race.totalLaps === laps
                      ? 'bg-amber-300 text-black'
                      : 'bg-white text-zinc-700 hover:bg-amber-100'
                  }`}
                >
                  {laps} {laps === 1 ? 'Lap' : 'Laps'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {TOD_OPTIONS.map(({ id, shortLabel }) => {
                const Icon = id === 'day' ? Sun : id === 'night' ? Moon : Clock;
                const active = (race.timeOfDay ?? 'live') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateHostRaceTimeOfDay(id)}
                    className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl border-2 border-black py-1 text-[10px] font-black uppercase ${
                      active
                        ? id === 'night'
                          ? 'bg-indigo-900 text-amber-200'
                          : id === 'day'
                            ? 'bg-sky-400 text-black'
                            : 'bg-amber-300 text-black'
                        : 'bg-white text-zinc-700 hover:bg-amber-100'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{shortLabel}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={startRaceCountdown}
                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-3 border-black bg-emerald-400 py-2 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Start Race (3-2-1)
              </button>
              <button
                type="button"
                onClick={leaveOrCancelRace}
                className="cursor-pointer rounded-2xl border-3 border-black bg-white px-3 py-2 text-xs font-black uppercase hover:bg-zinc-200"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase text-zinc-700">
              Waiting for host ({race.totalLaps} laps • {formatRaceTodLabel(race.timeOfDay)})...
            </span>
            <button
              type="button"
              onClick={leaveOrCancelRace}
              className="cursor-pointer rounded-xl border-2 border-black bg-white px-3 py-1.5 text-[10px] font-black uppercase hover:bg-zinc-200"
            >
              Leave
            </button>
          </div>
        )}
      </div>
    );
  }

  // 3. Synchronized 3-2-1 Countdown Lights
  if (race.phase === 'countdown' && race.joined) {
    return (
      <div className="flex flex-col items-center gap-1">
        <div
          className={`flex h-24 w-24 items-center justify-center rounded-full border-4 border-black font-mono text-6xl font-black text-black shadow-[6px_6px_0px_#000] ${
            countdownNum === 1 ? 'bg-amber-300' : 'bg-red-500 text-white'
          }`}
        >
          {countdownNum}
        </div>
        <span className="rounded-xl border-2 border-black bg-zinc-900 px-3 py-0.5 text-[11px] font-black uppercase text-amber-300">
          Grid Slot P{race.localGridSlot + 1} • Get Ready!
        </span>
      </div>
    );
  }

  // 4. Live Racing Standings Strip (+ brief GO! flash)
  if (race.phase === 'racing' && race.joined) {
    return (
      <div className="flex flex-col items-center gap-1.5">
        {showGoFlash ? (
          <div className="rounded-2xl border-4 border-black bg-emerald-400 px-6 py-1.5 font-mono text-4xl font-black text-black shadow-[5px_5px_0px_#000]">
            GO!
          </div>
        ) : null}
        <div className="flex items-center gap-2 rounded-2xl border-3 border-black bg-zinc-900/95 px-3.5 py-1 text-xs font-black uppercase text-white shadow-[3px_3px_0px_#000]">
          <Flag className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span className="text-amber-300">
            POS {selfPos}/{sortedStandings.length}
          </span>
          <span className="text-zinc-500">•</span>
          <span className="text-sky-300">
            LAP {Math.min(race.totalLaps, lapCount + 1)}/{race.totalLaps}
          </span>
        </div>
      </div>
    );
  }

  // 5. Checkered Flag Podium Card
  if (race.phase === 'finished' && race.joined) {
    return (
      <div className="pointer-events-auto w-full max-w-sm rounded-3xl border-4 border-black bg-amber-50 p-4 text-black shadow-[8px_8px_0px_#000]">
        <div className="flex items-center justify-center gap-2 border-b-2 border-black pb-2">
          <Trophy className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <h2 className="text-base font-black uppercase">Checkered Flag!</h2>
        </div>

        <div className="mt-2.5 space-y-1.5">
          {sortedStandings.map((ent, idx) => (
            <div
              key={ent.id}
              className={`flex items-center justify-between rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black ${
                idx === 0 ? 'bg-amber-300' : 'bg-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono">{idx + 1}.</span>
                <span className="uppercase">
                  {ent.handle}
                  {ent.id === selfId ? ' (YOU)' : ''}
                </span>
              </div>
              <span className="font-mono text-[11px]">
                {formatFinishTime(ent.finishTimeSec)}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => hostRaceLobby(race.totalLaps, race.timeOfDay)}
            className="flex-1 cursor-pointer rounded-2xl border-3 border-black bg-emerald-400 py-2 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300"
          >
            Race Again
          </button>
          <button
            type="button"
            onClick={leaveOrCancelRace}
            className="cursor-pointer rounded-2xl border-3 border-black bg-white px-4 py-2 text-xs font-black uppercase hover:bg-zinc-200"
          >
            Free Ride
          </button>
        </div>
      </div>
    );
  }

  return null;
}
