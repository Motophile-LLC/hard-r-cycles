'use client';

import { Check, Clapperboard, Download, Share2, X } from 'lucide-react';
import { useState } from 'react';
import {
  canShareClipFile,
  downloadClipBlob,
  shareClipBlob,
  type RecordedStuntClip,
} from './stuntClipRecorder';

export function StuntClipReviewModal({
  clip,
  open,
  onClose,
}: {
  clip: RecordedStuntClip | null;
  open: boolean;
  onClose: () => void;
}) {
  const [savedFlash, setSavedFlash] = useState(false);

  if (!open || !clip) return null;

  const canShare = canShareClipFile(clip.mimeType);

  const handleSave = () => {
    downloadClipBlob(clip.blob, clip.mimeType);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 2000);
  };

  const handleShare = async () => {
    const shared = await shareClipBlob(clip.blob, clip.mimeType);
    if (!shared) {
      handleSave();
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2.5 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Clip Playback Review"
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-4 border-black bg-amber-50 text-black shadow-[8px_8px_0px_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-4 border-black bg-zinc-900 px-3.5 py-2.5 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <Clapperboard className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <h2 className="truncate text-xs font-black uppercase tracking-wide sm:text-sm">
              {clip.cameraLabel}
            </h2>
            <span className="shrink-0 rounded-md border border-black bg-rose-400 px-1.5 py-0.5 font-mono text-[10px] font-black text-black">
              {clip.durationSec.toFixed(1)}S
            </span>
          </div>
          <button
            type="button"
            aria-label="Close Clip Review"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000] hover:bg-amber-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Video Playback Frame */}
        <div className="flex min-h-0 flex-1 items-center justify-center bg-zinc-950 p-2.5 sm:p-3">
          <video
            key={clip.url}
            src={clip.url}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-[56dvh] max-w-full rounded-xl border-2 border-black bg-black"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t-4 border-black bg-zinc-900 px-3.5 py-2.5">
          {canShare ? (
            <button
              type="button"
              onClick={() => void handleShare()}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-sky-400 px-3 py-2 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-sky-300"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Share</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleSave}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-amber-300 px-3 py-2 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-amber-200"
          >
            {savedFlash ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{savedFlash ? 'Saved!' : 'Save Video'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-emerald-400 px-3.5 py-2 text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-emerald-300"
          >
            <span>Back to Ride</span>
          </button>
        </div>
      </div>
    </div>
  );
}
