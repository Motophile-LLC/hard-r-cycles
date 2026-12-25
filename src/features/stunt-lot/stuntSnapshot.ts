'use client';

import { captureShop3DSnapshot } from '@/features/selfie-contest/canvasCaptureBridge';

export interface StuntActionSnapshotParams {
  riderName: string;
  bikeName: string;
  score: number;
  wheelieFt: number;
  bestCombo: number;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Captures the live Back Stunt Lot 3D WebGL frame via Photo Mode's shared canvas bridge,
 * stamps a comic-book Hard R Cycles scorecard frame around it, and triggers PNG download.
 */
export async function downloadStuntActionSnapshot(
  params: StuntActionSnapshotParams,
): Promise<boolean> {
  if (typeof document === 'undefined') return false;

  const dataUrl = captureShop3DSnapshot();
  if (!dataUrl) return false;

  const img = await loadImageElement(dataUrl);
  if (!img) return false;

  const W = 1200;
  const H = 675;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // Draw cover-fitted 3D capture
  const scale = Math.max(W / img.width, H / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  ctx.drawImage(img, (W - drawW) / 2, (H - drawH) / 2, drawW, drawH);

  // Comic black outer border
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, W - 18, H - 18);

  // Top-left Hard R Cycles badge
  ctx.fillStyle = '#facc15';
  ctx.fillRect(28, 28, 430, 54);
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, 430, 54);
  ctx.fillStyle = '#111111';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('HARD R CYCLES • BACK STUNT LOT', 44, 55);

  // Bottom scorecard bar
  ctx.fillStyle = 'rgba(24, 24, 27, 0.92)';
  ctx.fillRect(28, H - 96, W - 56, 68);
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, H - 96, W - 56, 68);

  ctx.fillStyle = '#facc15';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText(
    `${params.riderName.toUpperCase()} ON ${params.bikeName.toUpperCase()}`,
    48,
    H - 62,
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    `SCORE ${params.score.toLocaleString()}  •  WHEELIE ${params.wheelieFt.toFixed(0)}FT  •  BEST ${params.bestCombo.toLocaleString()}`,
    W - 48,
    H - 62,
  );

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
  if (!blob) return false;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = `${params.riderName}-${params.bikeName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  link.href = url;
  link.download = `hardr-stunt-lot-${slug}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
