'use client';

import { Check, Flame, Gauge, Sparkles, Wrench, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HOTSPOT_LABELS, TOOL_MAP, getJobPacing } from '@/data/shiftJobs';
import { isTutorialTraining, useGameStore } from '@/store/useGameStore';
import { shopAudio } from '@/utils/audio';

const GRIME_SPOTS = [
  { id: 0, label: 'Oil Film', corner: 'top-left' },
  { id: 1, label: 'Road Tar', corner: 'top-right' },
  { id: 2, label: 'Chain Lube', corner: 'bot-left' },
  { id: 3, label: 'Carbon Grime', corner: 'bot-right' },
] as const;

function DegreaseScrubBoard({ onDone }: { onDone: () => void }) {
  const [cleaned, setCleaned] = useState<number[]>([]);
  const draggingRef = useRef(false);
  const doneRef = useRef(false);

  const scrubSpot = useCallback(
    (spotId: number) => {
      if (doneRef.current) return;
      setCleaned((prev) => {
        if (prev.includes(spotId)) return prev;
        shopAudio.playOilSpill();
        const next = [...prev, spotId];
        if (next.length >= GRIME_SPOTS.length && !doneRef.current) {
          doneRef.current = true;
          window.setTimeout(onDone, 90);
        }
        return next;
      });
    },
    [onDone],
  );

  // Allow pressing [Space] on desktop to blast the next remaining grime spot!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const st = useGameStore.getState();
      if (!st.torqueActive || st.phase !== 'playing') return;
      e.preventDefault();
      const nextSpot = GRIME_SPOTS.find((s) => !cleaned.includes(s.id));
      if (nextSpot) scrubSpot(nextSpot.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cleaned, scrubSpot]);

  return (
    <div
      onPointerDown={() => {
        draggingRef.current = true;
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerLeave={() => {
        draggingRef.current = false;
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      className="select-none touch-none"
    >
      <div className="mb-2 flex items-center justify-between text-xs font-extrabold">
        <span>TAP OR SWIPE ALL 4 GREASY SPOTS</span>
        <span className="rounded bg-zinc-900 px-2 py-0.5 text-[11px] font-black text-emerald-300">
          {cleaned.length} / {GRIME_SPOTS.length} CLEAN
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 rounded-xl border-3 border-black bg-zinc-800 p-2.5">
        {GRIME_SPOTS.map((spot) => {
          const isClean = cleaned.includes(spot.id);
          return (
            <button
              key={spot.id}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                draggingRef.current = true;
                scrubSpot(spot.id);
              }}
              onPointerEnter={() => {
                if (draggingRef.current) scrubSpot(spot.id);
              }}
              className={`flex min-h-[58px] cursor-pointer flex-col items-center justify-center rounded-xl border-3 border-black text-xs font-black uppercase transition-all ${
                isClean
                  ? 'scale-[0.98] bg-emerald-400 text-black'
                  : 'bg-amber-900/90 text-amber-100 shadow-[3px_3px_0px_#000] hover:bg-amber-800 active:scale-95'
              }`}
            >
              {isClean ? (
                <>
                  <Check className="h-5 w-5" aria-hidden="true" />
                  <span>SPOTLESS!</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>{spot.label}</span>
                  <span className="text-[9px] font-bold text-amber-200/80">SWIPE / TAP</span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TorqueMiniGame() {
  const torqueActive = useGameStore((s) => s.torqueActive);
  const torquePhase = useGameStore((s) => s.torquePhase);
  const activeHazard = useGameStore((s) => s.activeHazard);
  const shiftJobs = useGameStore((s) => s.shiftJobs);
  const currentJobIndex = useGameStore((s) => s.currentJobIndex);
  const currentStepIndex = useGameStore((s) => s.currentStepIndex);
  const torqueTargetCenter = useGameStore((s) => s.torqueTargetCenter);
  const torqueTargetWidth = useGameStore((s) => s.torqueTargetWidth);
  const frenzyActive = useGameStore((s) => s.frenzyActive);
  const tutorialStep = useGameStore((s) => s.tutorialStep);
  const wrenchStreak = useGameStore((s) => s.wrenchStreak);
  const torchOverheatFlash = useGameStore((s) => s.torchOverheatFlash);

  const needleRef = useRef<HTMLDivElement>(null);
  const torchNeedleRef = useRef<HTMLDivElement>(null);
  const holdBarRef = useRef<HTMLDivElement>(null);
  const holdPctRef = useRef<HTMLSpanElement>(null);

  const job = shiftJobs[currentJobIndex] ?? shiftJobs[0];
  const pacing = getJobPacing(currentJobIndex);
  const step = job.steps[currentStepIndex];

  const isTorchFeather =
    torquePhase === 'extract_heat' ||
    (activeHazard !== 'BOLT_STRIPPED' &&
      step?.interactionType === 'hold' &&
      step?.requiredTool === 'propane_torch');

  const isDegreaseScrub =
    activeHazard !== 'BOLT_STRIPPED' &&
    step?.interactionType === 'hold' &&
    step?.requiredTool !== 'propane_torch';

  useEffect(() => {
    if (!torqueActive || isDegreaseScrub) return;

    let rafId = 0;
    const syncDom = () => {
      const state = useGameStore.getState();
      if (needleRef.current && !isTorchFeather) {
        needleRef.current.style.left = `calc(${state.torqueNeedle}% - 6px)`;
      }
      if (torchNeedleRef.current && isTorchFeather) {
        torchNeedleRef.current.style.left = `calc(${state.torchTemp}% - 6px)`;
      }
      if (holdBarRef.current && isTorchFeather) {
        holdBarRef.current.style.width = `${state.holdProgress}%`;
      }
      if (holdPctRef.current && isTorchFeather) {
        holdPctRef.current.textContent = `${Math.round(state.holdProgress)}%`;
      }
      rafId = window.requestAnimationFrame(syncDom);
    };

    rafId = window.requestAnimationFrame(syncDom);
    return () => window.cancelAnimationFrame(rafId);
  }, [torqueActive, isDegreaseScrub, isTorchFeather]);

  if (!torqueActive || !step) return null;

  const effectiveWidth = frenzyActive ? torqueTargetWidth * 0.9 : torqueTargetWidth;
  const zoneLeft = Math.max(0, torqueTargetCenter - effectiveWidth / 2);
  const bullseyeWidth = Math.max(6.4, effectiveWidth * 0.34);
  const bullseyeLeft = Math.max(0, torqueTargetCenter - bullseyeWidth / 2);
  const activeTool =
    torquePhase === 'extract_heat'
      ? TOOL_MAP.propane_torch
      : torquePhase === 'extract_turn'
        ? TOOL_MAP.ez_out
        : TOOL_MAP[step.requiredTool];

  return (
    <div className="pointer-events-auto fixed inset-x-0 bottom-[max(11rem,calc(10.5rem+env(safe-area-inset-bottom)))] z-30 mx-auto w-[min(94dvw,540px)] px-2 sm:bottom-28 sm:px-3 [@media(max-height:520px)]:bottom-[3.8rem]">
      <div
        className={`rounded-2xl border-4 border-black p-3.5 text-black shadow-[8px_8px_0px_#111] sm:p-4 ${
          torchOverheatFlash > 0 ? 'bg-red-200' : 'bg-amber-50'
        }`}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-black text-white shadow-[2px_2px_0px_#000]"
              style={{ backgroundColor: activeTool.color }}
            >
              {isTorchFeather || isDegreaseScrub ? (
                <Flame className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Gauge className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-zinc-600">
                {HOTSPOT_LABELS[step.hotspot]} • {activeTool.shortName}
              </p>
              <h3 className="text-base font-black leading-tight">
                {torquePhase === 'extract_heat'
                  ? 'FEATHER STUD IN CHERRY-RED!'
                  : torquePhase === 'extract_turn'
                    ? 'EXTRACT WITH EZ-OUT!'
                    : isDegreaseScrub
                      ? 'DEGREASE & SCRUB CASE!'
                      : step.label}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {wrenchStreak >= 2 ? (
              <span className="rounded-lg border-2 border-black bg-orange-400 px-2 py-0.5 text-[10px] font-black uppercase text-black">
                🔥 {wrenchStreak}X
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => useGameStore.getState().cancelActiveOverlay()}
              className="flex cursor-pointer items-center justify-center rounded-lg border-2 border-black bg-white p-1.5 hover:bg-zinc-200"
              aria-label="Step back from bike"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {isDegreaseScrub ? (
          <DegreaseScrubBoard
            key={`${currentJobIndex}-${currentStepIndex}`}
            onDone={() => useGameStore.getState().completeDegreaseScrub()}
          />
        ) : isTorchFeather ? (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-extrabold">
              <span>
                {torchOverheatFlash > 0
                  ? 'OVERHEAT! BACK OFF THE TRIGGER!'
                  : 'KEEP NEEDLE IN CHERRY-RED (58%–84%)'}
              </span>
              <span ref={holdPctRef} className="font-mono font-black text-orange-700">
                0%
              </span>
            </div>

            {/* Live Cherry-Red Heat Gauge */}
            <div className="relative h-9 w-full overflow-hidden rounded-xl border-3 border-black bg-zinc-900">
              {/* Cool zone */}
              <div className="absolute inset-y-0 left-0 w-[58%] bg-zinc-700/80" />
              {/* Cherry-Red Sweet Zone (58%–84%) */}
              <div className="absolute inset-y-0 left-[58%] w-[26%] border-x-2 border-black bg-gradient-to-r from-orange-500 via-red-500 to-orange-400" />
              {/* Danger Overheat Zone (94%–100%) */}
              <div className="absolute inset-y-0 left-[94%] right-0 bg-yellow-300" />
              {/* Moving Heat Needle */}
              <div
                ref={torchNeedleRef}
                className="absolute inset-y-0 w-3 rounded-sm border-2 border-black bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                style={{ left: '20%' }}
              />
            </div>

            {/* Secondary Heat Lock Progress */}
            <div className="mt-2 h-3.5 w-full overflow-hidden rounded-full border-2 border-black bg-zinc-900">
              <div
                ref={holdBarRef}
                className="h-full bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-400 transition-none"
                style={{ width: '0%' }}
              />
            </div>

            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={() => useGameStore.getState().setHoldingActive(true)}
              onPointerUp={() => useGameStore.getState().setHoldingActive(false)}
              onPointerLeave={() => useGameStore.getState().setHoldingActive(false)}
              onPointerCancel={() => useGameStore.getState().setHoldingActive(false)}
              className="touch-hold-surface mt-2.5 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-3 border-black bg-orange-500 py-2.5 text-xs font-black uppercase text-white shadow-[4px_4px_0px_#000] active:translate-y-0.5 sm:text-sm"
            >
              <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
              HOLD TO HEAT / RELEASE TO COOL <span className="hidden sm:inline">[SPACE]</span>
            </button>
          </div>
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-extrabold">
              <span>
                {frenzyActive ? 'FULL SEND 1.35X SPEED!' : 'HIT GREEN • ★ GOLD BULLSEYE = +2s'}
              </span>
              <span className="shrink-0 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-black text-red-700">
                {isTutorialTraining(tutorialStep)
                  ? 'TRAINING • NO PENALTY'
                  : `MISS = SNAP (-${pacing.snapTimerPenalty}s)`}
              </span>
            </div>

            <div className="relative h-10 w-full overflow-hidden rounded-xl border-3 border-black bg-zinc-900">
              {/* Green sweet spot */}
              <div
                className="absolute inset-y-0 border-x-2 border-black bg-emerald-400/90"
                style={{
                  left: `${zoneLeft}%`,
                  width: `${effectiveWidth}%`,
                }}
              />
              {/* Gold dead-center Bullseye band */}
              <div
                className="absolute inset-y-0 border-x border-black/70 bg-amber-300/95"
                style={{
                  left: `${bullseyeLeft}%`,
                  width: `${bullseyeWidth}%`,
                }}
              />
              {/* Center bullseye tick */}
              <div
                className="absolute inset-y-0 w-0.5 bg-white/90"
                style={{ left: `${torqueTargetCenter}%` }}
              />
              {/* Moving Needle */}
              <div
                ref={needleRef}
                className="absolute inset-y-0 w-3 rounded-sm border-2 border-black bg-yellow-300 shadow-[0_0_8px_rgba(250,204,21,0.9)]"
                style={{ left: '10%' }}
              />
            </div>

            <button
              type="button"
              onClick={() => useGameStore.getState().attemptTorqueStop()}
              className="mt-3 flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-3 border-black bg-emerald-500 py-2.5 text-sm font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-400 active:translate-y-0.5 sm:text-base"
            >
              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
              HIT TORQUE SPEC! <span className="hidden sm:inline">[SPACE]</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
