'use client';

import { Maximize2, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useShopStore } from '@/store/useShopStore';

const SESSION_KEY = 'hardr_fs_prompt_dismissed_v1';

export function FullscreenPrompt() {
  const isAgeVerified = useShopStore((s) => s.isAgeVerified);
  const [visible, setVisible] = useState(false);
  const [canRequestFs, setCanRequestFs] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || !isAgeVerified) return;

    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const nav = navigator as Navigator & { standalone?: boolean };

    const rafId = window.requestAnimationFrame(() => {
      const isStandalone =
        Boolean(nav.standalone) || window.matchMedia?.('(display-mode: standalone)').matches;
      const isFullscreen = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      const dismissed = (() => {
        try {
          return window.sessionStorage.getItem(SESSION_KEY) === '1';
        } catch {
          return false;
        }
      })();
      const supportsFs =
        typeof root.requestFullscreen === 'function' ||
        typeof root.webkitRequestFullscreen === 'function';
      setCanRequestFs(supportsFs);

      if (!isStandalone && !isFullscreen && !dismissed) {
        setVisible(true);
      }
    });

    const onFsChange = () => {
      const nowFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      if (nowFs) setVisible(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [isAgeVerified]);

  if (!isAgeVerified || !visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const enterFullscreen = async () => {
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen();
        setVisible(false);
        return;
      }
      if (typeof root.webkitRequestFullscreen === 'function') {
        await root.webkitRequestFullscreen();
        setVisible(false);
        return;
      }
    } catch {
      // Fall through to iOS tip
    }
    setCanRequestFs(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Fullscreen Mode Prompt"
      className="pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-50 w-[min(94dvw,440px)] -translate-x-1/2 rounded-2xl border-3 border-black bg-zinc-950/95 px-3.5 py-2.5 text-white shadow-[5px_5px_0px_#000] backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-black bg-amber-300 text-black">
            {canRequestFs ? (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Share2 className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase leading-tight text-amber-300">
              Best in Fullscreen
            </p>
            <p className="truncate text-[10px] font-bold text-zinc-300">
              {canRequestFs
                ? 'Hide browser bars for the full shop & track view.'
                : 'Tap Share → Add to Home Screen for Fullscreen!'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canRequestFs ? (
            <button
              type="button"
              onClick={() => void enterFullscreen()}
              className="cursor-pointer rounded-xl border-2 border-black bg-amber-300 px-2.5 py-1.5 text-[10px] font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-amber-200 active:translate-y-0.5"
            >
              Go Fullscreen
            </button>
          ) : null}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss fullscreen prompt"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border-2 border-black bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
