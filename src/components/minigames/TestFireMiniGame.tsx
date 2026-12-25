'use client';

import { Flame, Gauge } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/store/useGameStore';
import { shopAudio } from '@/utils/audio';

const TOTAL_MS = 4800;
const SWEET_MIN = 50;
const SWEET_MAX = 78;

function TestFireBoard({ bikeName }: { bikeName: string }) {
  const [hits, setHits] = useState(0);
  const hitsRef = useRef(0);
  const rpmRef = useRef(20);
  const needleRef = useRef<HTMLDivElement>(null);
  const timerBarRef = useRef<HTMLDivElement>(null);
  const timerTextRef = useRef<HTMLSpanElement>(null);
  const resolvedRef = useRef(false);

  const finish = useCallback((result: 'perfect' | 'backfire') => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    useGameStore.getState().resolveTestFire(result);
  }, []);

  const handleBlip = useCallback(() => {
    if (resolvedRef.current) return;
    const nextRpm = Math.min(100, rpmRef.current + 32);
    rpmRef.current = nextRpm;

    if (nextRpm >= 94) {
      finish('backfire');
      return;
    }

    shopAudio.playVtwinRev(nextRpm / 100);
    if (nextRpm >= SWEET_MIN && nextRpm <= SWEET_MAX) {
      const nextHits = hitsRef.current + 1;
      hitsRef.current = nextHits;
      setHits(nextHits);
      if (nextHits >= 2) {
        finish('perfect');
      }
    }
  }, [finish]);

  useEffect(() => {
    const start = performance.now();
    let last = start;
    let rafId = 0;

    const tick = (now: number) => {
      if (resolvedRef.current) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const remMs = Math.max(0, TOTAL_MS - (now - start));

      rpmRef.current = Math.max(16, rpmRef.current - dt * 52);
      if (needleRef.current) {
        needleRef.current.style.left = `calc(${rpmRef.current}% - 6px)`;
      }
      if (timerBarRef.current) {
        timerBarRef.current.style.width = `${(remMs / TOTAL_MS) * 100}%`;
      }
      if (timerTextRef.current) {
        timerTextRef.current.textContent = `${(remMs / 1000).toFixed(1)}s`;
      }

      if (remMs <= 0) {
        finish('backfire');
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [finish]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleBlip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBlip]);

  return (
    <div className="pointer-events-auto fixed inset-x-0 bottom-[max(11rem,calc(10.5rem+env(safe-area-inset-bottom)))] z-30 mx-auto w-[min(94dvw,520px)] px-2 sm:bottom-28 sm:px-3 [@media(max-height:520px)]:bottom-[3.8rem]">
      <div className="rounded-2xl border-4 border-black bg-zinc-900 p-3.5 text-white shadow-[8px_8px_0px_#000] sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-black bg-orange-500 text-black">
              <Gauge className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                FINAL CHECK • {bikeName}
              </p>
              <h3 className="text-base font-black leading-tight uppercase">
                Test-Fire V-Twin! ({hits}/2 Clean Blips)
              </h3>
            </div>
          </div>
          <span ref={timerTextRef} className="font-mono text-xs font-black text-emerald-300">
            4.8s
          </span>
        </div>

        {/* Mini Countdown Bar */}
        <div className="mb-2 h-2 w-full overflow-hidden rounded-full border border-black bg-zinc-800">
          <div ref={timerBarRef} className="h-full bg-amber-400" style={{ width: '100%' }} />
        </div>

        {/* Tachometer Bar */}
        <div className="relative h-10 w-full overflow-hidden rounded-xl border-3 border-black bg-zinc-800">
          <div
            className="absolute inset-y-0 border-x-2 border-black bg-emerald-400/90"
            style={{ left: `${SWEET_MIN}%`, width: `${SWEET_MAX - SWEET_MIN}%` }}
          />
          <div className="absolute inset-y-0 left-[90%] right-0 bg-red-600/90" />
          <div
            ref={needleRef}
            className="absolute inset-y-0 w-3 rounded-sm border-2 border-black bg-yellow-300 shadow-[0_0_8px_rgba(250,204,21,0.9)]"
            style={{ left: '20%' }}
          />
        </div>
        <div className="mt-1 flex justify-between text-[10px] font-black uppercase text-zinc-400">
          <span>IDLE</span>
          <span className="text-emerald-300">REV SWEET ZONE (50–78%)</span>
          <span className="text-red-400">REDLINE</span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            handleBlip();
          }}
          className="mt-2.5 flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-3 border-black bg-orange-400 py-2.5 text-sm font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-orange-300 active:translate-y-0.5"
        >
          <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
          BLIP THROTTLE! <span className="hidden sm:inline">[SPACE]</span>
        </button>
      </div>
    </div>
  );
}

export function TestFireMiniGame() {
  const testFireActive = useGameStore((s) => s.testFireActive);
  const shiftJobs = useGameStore((s) => s.shiftJobs);
  const currentJobIndex = useGameStore((s) => s.currentJobIndex);

  if (!testFireActive) return null;
  const job = shiftJobs[currentJobIndex] ?? shiftJobs[0];

  return <TestFireBoard key={`${job.id}-${currentJobIndex}`} bikeName={job.bikeName} />;
}
