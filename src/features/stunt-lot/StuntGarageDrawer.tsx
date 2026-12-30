'use client';

import {
  Bike,
  Check,
  Clock,
  Copy,
  Crown,
  Gauge,
  Lock,
  MapPin,
  Moon,
  Radio,
  Shuffle,
  Smartphone,
  Sun,
  User,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { evaluateCharacterUnlock } from '@/data/characterProgression';
import {
  BIKE_MODEL_LIST,
  CHARACTER_MODEL_LIST,
  STUNT_ARENAS,
  type StuntArenaId,
} from '@/data/modelRegistry';
import { resolveCustomerMemoryState } from '@/features/npc-memory/resolver';
import { useGameStore } from '@/store/useGameStore';
import { useShopStore } from '@/store/useShopStore';
import { useCoarsePointer } from '@/utils/useCoarsePointer';
import { formatNashvilleTimeLabel, type StuntTimeOfDayMode } from './nashvilleSky';
import { broadcastRoomTimeOfDay } from './stuntMultiplayer';
import { useStuntStore } from './useStuntStore';

const ARENA_LIST: StuntArenaId[] = ['stunt_lot', 'flat_track', 'laguna_seca'];

function MiniStat({
  label,
  value,
  colorClass,
}: {
  label: string;
  value: number;
  colorClass: string;
}) {
  const pct = Math.max(8, Math.min(100, value));
  return (
    <div className="flex items-center gap-1 text-[8px] font-black uppercase leading-none">
      <span className="w-6 text-zinc-600">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-black/80 bg-zinc-200">
        <div className={`h-full ${colorClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-4 text-right font-mono text-zinc-900">{value}</span>
    </div>
  );
}

export function StuntGarageDrawer() {
  const isCoarsePointer = useCoarsePointer();
  const garageOpen = useStuntStore((s) => s.garageOpen);
  const arenaId = useStuntStore((s) => s.arenaId);
  const bikeId = useStuntStore((s) => s.bikeId);
  const characterId = useStuntStore((s) => s.characterId);
  const mode = useStuntStore((s) => s.mode);
  const autoGas = useStuntStore((s) => s.autoGas);
  const trackAssist = useStuntStore((s) => s.trackAssist);
  const touchControlsOverride = useStuntStore((s) => s.touchControlsOverride);
  const multiplayerEnabled = useStuntStore((s) => s.multiplayerEnabled);
  const roomCode = useStuntStore((s) => s.roomCode);
  const roomTimeOfDay = useStuntStore((s) => s.roomTimeOfDay);
  const riderHandle = useStuntStore((s) => s.riderHandle);
  const mpStatus = useStuntStore((s) => s.mpStatus);
  const onlineCount = useStuntStore((s) => s.onlineCount);
  const userProfile = useShopStore((s) => s.userProfile);
  const customerMemory = useShopStore((s) => s.customerMemory);
  const userOrders = useShopStore((s) => s.userOrders);
  const isAdminUser = useShopStore((s) => s.isAdminUser);
  const careerProgress = useGameStore((s) => s.careerProgress);
  const [inviteCopied, setInviteCopied] = useState(false);

  useEffect(() => {
    if (garageOpen) {
      useGameStore.getState().hydrateCareerProgress();
    }
  }, [garageOpen]);

  if (!garageOpen) return null;

  const memState = resolveCustomerMemoryState(customerMemory, userProfile, userOrders);
  const entitlementOpts = { hasVipAccess: memState.hasVipAccess, isAdminUser };

  const showTouchControls = touchControlsOverride ?? isCoarsePointer;
  const closeDrawer = () => useStuntStore.getState().setGarageOpen(false);

  const handleGenerateRoomCode = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    useStuntStore.getState().setRoomCode(code);
  };

  const handleCopyInvite = async () => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams({
      dept: 'stunt',
      arena: arenaId,
    });
    if (roomCode) {
      params.set('room', roomCode);
      if (roomTimeOfDay !== 'live') {
        params.set('tod', roomTimeOfDay);
      }
    }
    const url = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // Fallback share sheet if clipboard blocked
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'Ride with me on Hard R Cycles',
            url,
          });
        } catch {
          // User cancelled share
        }
      }
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-end justify-center bg-black/65 p-2 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={closeDrawer}
      role="dialog"
      aria-modal="true"
      aria-label="Hard R Cycles Garage"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-4 border-black bg-amber-50 text-black shadow-[8px_8px_0px_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-4 border-black bg-zinc-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-amber-300" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-black uppercase tracking-wide sm:text-base">
                Roll-Out Garage
              </h2>
              <p className="text-[10px] font-bold uppercase text-zinc-400">
                Pick Track • Bike • Rider • Phone Assist
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Garage"
            onClick={closeDrawer}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000] hover:bg-amber-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-3.5 sm:p-5">
          {/* Track Picker */}
          <section>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-black uppercase text-zinc-800">
              <MapPin className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <span>Track / Arena</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {ARENA_LIST.map((aid) => {
                const cfg = STUNT_ARENAS[aid];
                const selected = arenaId === aid;
                return (
                  <button
                    key={aid}
                    type="button"
                    onClick={() => useStuntStore.getState().setArenaId(aid)}
                    className={`cursor-pointer rounded-2xl border-3 border-black p-2.5 text-left transition ${
                      selected
                        ? 'bg-sky-400 shadow-[4px_4px_0px_#000]'
                        : 'bg-white hover:bg-sky-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black uppercase">{cfg.shortLabel}</span>
                      {selected ? (
                        <Check className="h-4 w-4 shrink-0 text-black" aria-hidden="true" />
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[10px] font-bold leading-snug text-zinc-800">
                      {cfg.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Compact Bike Garage Grid with Rendered Studio Icons */}
          <section>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 text-xs font-black uppercase text-zinc-800">
                <Bike className="h-4 w-4 text-orange-600" aria-hidden="true" />
                <span>Bikes ({BIKE_MODEL_LIST.length} Ready)</span>
              </div>
              {(() => {
                const curBike = BIKE_MODEL_LIST.find((b) => b.id === bikeId);
                return curBike ? (
                  <span className="truncate text-[10px] font-bold text-zinc-600">
                    {curBike.tagline}
                  </span>
                ) : null;
              })()}
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
              {BIKE_MODEL_LIST.map((bike) => {
                const selected = bikeId === bike.id;
                const disabled = bike.status === 'coming_soon';
                return (
                  <button
                    key={bike.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => useStuntStore.getState().setBikeId(bike.id)}
                    className={`cursor-pointer rounded-xl border-2 border-black p-1.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      selected
                        ? 'bg-amber-300 shadow-[3px_3px_0px_#000]'
                        : 'bg-white hover:bg-amber-100'
                    }`}
                  >
                    <div className="relative flex h-14 items-center justify-center overflow-hidden rounded-lg border border-black/20 bg-zinc-100 sm:h-16">
                      {bike.iconSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={bike.iconSrc}
                          alt={bike.displayName}
                          loading="lazy"
                          className="h-full w-full object-contain p-0.5"
                        />
                      ) : (
                        <Bike className="h-7 w-7 text-zinc-400" aria-hidden="true" />
                      )}
                      <span
                        className="absolute top-1 left-1 rounded border border-black px-1 py-px text-[7px] font-black uppercase leading-none text-white"
                        style={{ backgroundColor: bike.accentColor }}
                      >
                        {bike.category}
                      </span>
                      {selected ? (
                        <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full border border-black bg-emerald-400 text-black">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-1 line-clamp-1 text-[10px] font-black uppercase leading-tight sm:text-[11px]">
                      {bike.displayName}
                    </h3>
                    <div className="mt-1 grid grid-cols-2 gap-x-1.5 gap-y-0.5">
                      <MiniStat label="TQ" value={bike.torqueStat} colorClass="bg-red-500" />
                      <MiniStat label="WHL" value={bike.wheelieStat} colorClass="bg-amber-500" />
                      <MiniStat label="DFT" value={bike.driftStat} colorClass="bg-orange-500" />
                      <MiniStat label="SPD" value={bike.topSpeedStat} colorClass="bg-sky-500" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Rider + Mode + Phone Assist Row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <section className="rounded-2xl border-3 border-black bg-white p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-black uppercase text-zinc-800">
                <User className="h-4 w-4 text-rose-600" aria-hidden="true" />
                <span>Rider</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {CHARACTER_MODEL_LIST.map((charCfg) => {
                  const unlock = evaluateCharacterUnlock(charCfg.id, careerProgress, entitlementOpts);
                  const selected = characterId === charCfg.id;
                  const isVip = charCfg.unlockKind === 'vip';
                  return (
                    <button
                      key={charCfg.id}
                      type="button"
                      disabled={!unlock.unlocked}
                      onClick={() => {
                        if (!unlock.unlocked) return;
                        useStuntStore.getState().setCharacterId(charCfg.id);
                        useGameStore.getState().setPlayerCharacterId(charCfg.id);
                      }}
                      title={unlock.unlocked ? charCfg.roleTitle : unlock.hint}
                      className={`flex flex-col items-center justify-center rounded-xl border-2 border-black px-2 py-1.5 text-center text-[10px] font-black uppercase transition disabled:cursor-not-allowed ${
                        selected
                          ? 'bg-rose-400 text-black shadow-[2px_2px_0px_#000]'
                          : unlock.unlocked
                            ? 'cursor-pointer bg-zinc-100 text-zinc-900 hover:bg-zinc-200'
                            : isVip
                              ? 'bg-amber-50 text-zinc-600 opacity-85'
                              : 'bg-zinc-200 text-zinc-500 opacity-75'
                      }`}
                    >
                      <span className="flex items-center gap-1 leading-tight">
                        {!unlock.unlocked ? (
                          isVip ? (
                            <Crown className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                          ) : (
                            <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          )
                        ) : null}
                        <span className="truncate">{charCfg.displayName}</span>
                      </span>
                      <span className="mt-0.5 text-[8px] font-extrabold text-zinc-600">
                        {unlock.unlocked ? unlock.badge : unlock.progressText}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[9px] font-bold text-zinc-600">
                Play Flat Rate Panic to unlock Techs • VIP Supporter unlocks V &amp; Dick
              </p>
              <div className="mt-3 mb-1.5 flex items-center gap-1.5 text-xs font-black uppercase text-zinc-800">
                <Gauge className="h-4 w-4 text-orange-600" aria-hidden="true" />
                <span>Session Mode</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => useStuntStore.getState().setMode('free_ride')}
                  className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-2 text-[11px] font-black uppercase ${
                    mode === 'free_ride'
                      ? 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                      : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                  }`}
                >
                  Free Ride
                </button>
                <button
                  type="button"
                  onClick={() => useStuntStore.getState().setMode('jam_2m')}
                  className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-2 text-[11px] font-black uppercase ${
                    mode === 'jam_2m'
                      ? 'bg-orange-500 text-black shadow-[2px_2px_0px_#000]'
                      : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                  }`}
                >
                  2-Min Jam
                </button>
              </div>
            </section>

            <section className="flex flex-col justify-between gap-2.5 rounded-2xl border-3 border-black bg-white p-3">
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-black uppercase text-zinc-800">
                  <Smartphone className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>Phone Controls & Assist</span>
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => useStuntStore.getState().toggleAutoGas()}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl border-2 border-black px-3 py-2 text-left text-[11px] font-black uppercase ${
                      autoGas
                        ? 'bg-emerald-400 text-black shadow-[2px_2px_0px_#000]'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      Auto-Gas (1-Hand Play)
                    </span>
                    <span className="rounded bg-black px-1.5 py-0.5 text-[9px] text-white">
                      {autoGas ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => useStuntStore.getState().toggleTrackAssist()}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl border-2 border-black px-3 py-2 text-left text-[11px] font-black uppercase ${
                      trackAssist
                        ? 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    <span>Track Turn Assist</span>
                    <span className="rounded bg-black px-1.5 py-0.5 text-[9px] text-white">
                      {trackAssist ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      useStuntStore.getState().toggleTouchControlsOverride(isCoarsePointer)
                    }
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl border-2 border-black px-3 py-2 text-left text-[11px] font-black uppercase ${
                      showTouchControls
                        ? 'bg-sky-400 text-black shadow-[2px_2px_0px_#000]'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    <span>On-Screen Touch Pad</span>
                    <span className="rounded bg-black px-1.5 py-0.5 text-[9px] text-white">
                      {showTouchControls ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
              <p className="text-[10px] font-bold leading-snug text-zinc-600">
                Tip: Drag the left slider to steer. Tap <strong>Wheelie</strong> to toggle, hold{' '}
                <strong>Drift</strong> to slide, or hold <strong>Gas</strong> to rip!{' '}
                <strong>Track Turn Assist</strong> keeps Dirt Track &amp; Nashville GP fast and
                on-track on a phone.
              </p>
            </section>
          </div>
          {/* Live Multiplayer & Crew Room */}
          <section className="rounded-2xl border-3 border-black bg-white p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black uppercase text-zinc-800">
                <Users className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Live Multiplayer</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border border-black px-2 py-0.5 text-[9px] font-black uppercase ${
                    mpStatus === 'live'
                      ? 'bg-emerald-400 text-black'
                      : mpStatus === 'connecting'
                        ? 'bg-amber-300 text-black'
                        : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  <Radio className="h-3 w-3" aria-hidden="true" />
                  {mpStatus === 'live'
                    ? `Live • ${onlineCount}`
                    : mpStatus === 'connecting'
                      ? 'Connecting'
                      : 'Solo'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => useStuntStore.getState().setMultiplayerEnabled(!multiplayerEnabled)}
                className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-1 text-[10px] font-black uppercase ${
                  multiplayerEnabled
                    ? 'bg-emerald-400 text-black shadow-[2px_2px_0px_#000]'
                    : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {multiplayerEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => useStuntStore.getState().setRoomCode('')}
                    className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-1.5 text-[10px] font-black uppercase ${
                      roomCode === ''
                        ? 'bg-sky-400 text-black shadow-[2px_2px_0px_#000]'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    Public Lobby
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!roomCode) handleGenerateRoomCode();
                    }}
                    className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-1.5 text-[10px] font-black uppercase ${
                      roomCode !== ''
                        ? 'bg-purple-400 text-black shadow-[2px_2px_0px_#000]'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    Private Crew
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={8}
                    value={roomCode}
                    onChange={(e) => useStuntStore.getState().setRoomCode(e.target.value)}
                    placeholder="Crew code (e.g. NASH)"
                    aria-label="Crew room code"
                    className="min-w-0 flex-1 rounded-xl border-2 border-black bg-zinc-50 px-2.5 py-1.5 font-mono text-xs font-black uppercase text-black"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateRoomCode}
                    title="Generate random Crew Code"
                    aria-label="Generate random Crew Code"
                    className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-amber-200 px-2.5 hover:bg-amber-300"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-1.5">
                <input
                  type="text"
                  maxLength={18}
                  value={riderHandle}
                  onChange={(e) => useStuntStore.getState().setRiderHandle(e.target.value)}
                  placeholder="Your nametag (e.g. DICK)"
                  aria-label="Your nametag"
                  className="w-full rounded-xl border-2 border-black bg-zinc-50 px-2.5 py-1.5 text-xs font-black uppercase text-black"
                />
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-black bg-amber-300 px-3 py-1.5 text-[10px] font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-amber-200"
                >
                  {inviteCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Invite Link Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {roomCode ? `Copy Crew Invite (${roomCode})` : 'Copy Track Invite Link'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mt-2.5 border-t border-zinc-200 pt-2.5">
              {roomCode === '' ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-black bg-sky-100 px-2.5 py-1 text-[10px] font-black uppercase text-zinc-900">
                  <Clock className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                  <span>{formatNashvilleTimeLabel('live')}</span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase text-zinc-700">
                    Private Room Sky
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'live', label: 'Nashville Live', Icon: Clock },
                        { id: 'day', label: 'Day', Icon: Sun },
                        { id: 'night', label: 'Night', Icon: Moon },
                      ] as Array<{ id: StuntTimeOfDayMode; label: string; Icon: typeof Clock }>
                    ).map(({ id, label, Icon }) => {
                      const active = roomTimeOfDay === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => broadcastRoomTimeOfDay(id)}
                          className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border-2 border-black px-2.5 py-1 text-[10px] font-black uppercase ${
                            active
                              ? id === 'night'
                                ? 'bg-indigo-900 text-amber-200 shadow-[2px_2px_0px_#000]'
                                : id === 'day'
                                  ? 'bg-sky-400 text-black shadow-[2px_2px_0px_#000]'
                                  : 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                              : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                          }`}
                        >
                          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer CTA */}
        <div className="border-t-4 border-black bg-zinc-900 p-3">
          <button
            type="button"
            onClick={closeDrawer}
            className="w-full cursor-pointer rounded-2xl border-3 border-black bg-emerald-400 py-2.5 text-sm font-black uppercase tracking-wider text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-300 active:translate-y-0.5"
          >
            Roll Out →
          </button>
        </div>
      </div>
    </div>
  );
}
