'use client';

import { getCachedCanvasImage } from '../selfie-contest/selfieCanvasRenderer';
import {
  STUDIO_BACKDROPS,
  STUDIO_CHARACTER_RIGS,
  type StudioCharacterId,
  type StudioEyeAnchor,
  type StudioMouthAnchor,
  type VisemeCode,
} from './types';

export interface HardRCamFrameInput {
  characterId: StudioCharacterId;
  moodId: string;
  backdropId: string;
  viseme: VisemeCode;
  jawOpen: number;
  blinkL: number;
  blinkR: number;
  browUp?: number;
  browDown?: number;
  headRoll: number;
  headYaw: number;
  showWatermark: boolean;
}

const FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
): void {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (sw <= 0 || sh <= 0) return;

  const scale = Math.max(boxW / sw, boxH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(img, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) {
    return `rgba(140, 125, 115, ${alpha})`;
  }
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function drawMouthOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  mw: number,
  mh: number,
  viseme: VisemeCode,
  jawOpen: number,
  opts: {
    tiltRad?: number;
    mouthPatchHex: string;
    mouthShadowHex?: string;
    lipColorHex?: string;
    hasBeard?: boolean;
  },
): void {
  // Keep original hand-drawn closed/neutral mouth completely untouched at rest
  if (viseme === 'X' || viseme === 'A') return;

  ctx.save();
  ctx.translate(cx, cy);
  if (opts.tiltRad) {
    ctx.rotate(opts.tiltRad);
  }

  // Soft radial-gradient feathered patch (eliminates hard sticker border around mouth)
  ctx.save();
  const safeMw = Math.max(1, mw);
  ctx.scale(1, mh / safeMw);
  const grad = ctx.createRadialGradient(0, 0, safeMw * 0.14, 0, 0, safeMw * 0.54);
  grad.addColorStop(0, hexToRgba(opts.mouthPatchHex, 0.95));
  grad.addColorStop(0.52, hexToRgba(opts.mouthPatchHex, 0.95));
  grad.addColorStop(0.74, hexToRgba(opts.mouthPatchHex, 0.65));
  grad.addColorStop(1, hexToRgba(opts.mouthPatchHex, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, safeMw * 0.54, safeMw * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const inkWidth = Math.max(2.6, mw * 0.06);
  ctx.lineWidth = inkWidth;
  ctx.strokeStyle = '#09090b';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (viseme === 'F') {
    ctx.fillStyle = '#faf5e4';
    ctx.beginPath();
    ctx.roundRect(-mw * 0.3, -mh * 0.2, mw * 0.6, mh * 0.26, 3);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-mw * 0.34, mh * 0.08);
    ctx.quadraticCurveTo(0, mh * 0.24, mw * 0.34, mh * 0.08);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (viseme === 'E') {
    const rx = mw * 0.22;
    const ry = mh * 0.36;
    if (opts.lipColorHex) {
      ctx.fillStyle = opts.lipColorHex;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.25, ry * 1.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#26070a';
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.03, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#c85a62';
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.2, rx * 0.52, ry * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Smooth open mouth shapes: B (narrow smile/teeth), C (mid open), D (wide open)
  const jawBlend = Math.min(1, Math.max(0, jawOpen));
  const baseScale = viseme === 'D' ? 0.62 : viseme === 'C' ? 0.42 : 0.24;
  const openScale = Math.max(baseScale, 0.2 + jawBlend * 0.48);
  const openW = mw * (viseme === 'B' ? 0.42 : 0.38);
  const openH = mh * openScale;

  if (opts.lipColorHex) {
    ctx.fillStyle = opts.lipColorHex;
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.06, openW * 1.15, openH * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(-openW, -openH * 0.32);
  ctx.quadraticCurveTo(0, -openH * 0.52, openW, -openH * 0.32);
  ctx.quadraticCurveTo(openW * 0.82, openH * 0.92, 0, openH * 0.98);
  ctx.quadraticCurveTo(-openW * 0.82, openH * 0.92, -openW, -openH * 0.32);
  ctx.closePath();

  ctx.fillStyle = '#26070a';
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Upper teeth bar
  ctx.fillStyle = '#faf5e4';
  ctx.fillRect(
    -openW,
    -openH * 0.52,
    openW * 2,
    Math.max(3, openH * (viseme === 'B' ? 0.62 : 0.38)),
  );

  // Subtle lower teeth tip on D
  if (viseme === 'D') {
    ctx.fillStyle = '#f5f0dc';
    ctx.fillRect(-openW * 0.6, openH * 0.72, openW * 1.2, openH * 0.26);
  }

  // Tongue on C / D
  if (viseme === 'C' || viseme === 'D') {
    ctx.fillStyle = '#c85a62';
    ctx.beginPath();
    ctx.ellipse(0, openH * 0.68, openW * 0.58, openH * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.stroke();
  ctx.restore();
}

export function drawEyeOverlay(
  ctx: CanvasRenderingContext2D,
  eye: StudioEyeAnchor,
  drawX: number,
  drawY: number,
  targetW: number,
  targetH: number,
  blinkAmount: number,
  eyelidSkinHex: string,
): void {
  if (blinkAmount < 0.22) return;

  const ex = drawX + targetW * eye.x;
  const ey = drawY + targetH * eye.y;
  const rx = targetW * eye.rx;
  const ry = targetH * eye.ry;
  const closeFrac = Math.min(1, (blinkAmount - 0.22) / 0.78);

  ctx.save();
  ctx.translate(ex, ey);
  if (eye.angle) ctx.rotate(eye.angle);

  // Clip strictly around the eye socket
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.04, ry * 1.06, 0, 0, Math.PI * 2);
  ctx.clip();

  if (closeFrac >= 0.72) {
    // Full closed cartoon blink: skin fill + subtle upper lid shadow + crisp lash & crease strictly inside eye
    ctx.fillStyle = eyelidSkinHex;
    ctx.fillRect(-rx * 1.15, -ry * 1.15, rx * 2.3, ry * 2.3);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(-rx * 1.15, -ry * 1.1, rx * 2.3, ry * 0.75);

    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = Math.max(2.6, rx * 0.24);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-rx * 0.92, ry * 0.04);
    ctx.quadraticCurveTo(0, ry * 0.34, rx * 0.92, ry * 0.04);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(9, 9, 11, 0.45)';
    ctx.lineWidth = Math.max(1.2, rx * 0.09);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.78, -ry * 0.36);
    ctx.quadraticCurveTo(0, -ry * 0.52, rx * 0.78, -ry * 0.36);
    ctx.stroke();
  } else {
    // Brief transition frame into/out of blink — lash line stays safely inside clip
    const lidY = -ry * 0.85 + closeFrac * (ry * 1.25);
    ctx.fillStyle = eyelidSkinHex;
    ctx.fillRect(-rx * 1.15, -ry * 1.2, rx * 2.3, lidY + ry * 1.2);

    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = Math.max(2.4, rx * 0.22);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-rx * 0.92, lidY - ry * 0.08);
    ctx.quadraticCurveTo(0, lidY + ry * 0.14, rx * 0.92, lidY - ry * 0.08);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawHardRCamFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  input: HardRCamFrameInput,
): void {
  const rig = STUDIO_CHARACTER_RIGS[input.characterId];
  const mood = rig.moods.find((m) => m.id === input.moodId) ?? rig.moods[0];
  const backdrop =
    STUDIO_BACKDROPS.find((b) => b.id === input.backdropId) ?? STUDIO_BACKDROPS[0];

  // 1. Backdrop (Virtual-shop 2D plate or Chroma Green)
  if (backdrop.solidColor) {
    ctx.fillStyle = backdrop.solidColor;
    ctx.fillRect(0, 0, width, height);
  } else {
    const bgImg = backdrop.imageUrl ? getCachedCanvasImage(backdrop.imageUrl) : null;
    if (bgImg) {
      drawCoverImage(ctx, bgImg, 0, 0, width, height);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.14)';
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#27272a';
      ctx.fillRect(0, 0, width, height);
    }
  }

  // 2. Character Rig Bust (scaled & anchored to bottom center with live tilt/bob)
  const portraitImg = getCachedCanvasImage(mood.portraitUrl);
  if (portraitImg) {
    const sw = portraitImg.naturalWidth || portraitImg.width || 214;
    const sh = portraitImg.naturalHeight || portraitImg.height || 256;

    const targetH = height * 0.72 * (mood.headScale || 1);
    const targetW = targetH * (sw / sh);

    const swayX = input.headYaw * width * 0.08;
    const bounceY = Math.min(1, input.jawOpen * 1.4) * height * 0.008;

    const pivotX = width * 0.5 + swayX;
    const pivotY = height * 0.99 - bounceY;

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(input.headRoll * 0.65);

    const drawX = -targetW / 2;
    const drawY = -targetH;

    // Grounded comic drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, -height * 0.01, targetW * 0.36, height * 0.022, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(portraitImg, drawX, drawY, targetW, targetH);

    // 3. Per-Mood Pixel-Calibrated Animated 2D Comic Mouth
    if (!mood.skipMouthAnim) {
      const ma: StudioMouthAnchor = mood.mouthAnchor;
      const mx = drawX + targetW * ma.x;
      const my = drawY + targetH * ma.y;
      const mw = targetW * ma.w;
      const mh = targetH * ma.h;
      drawMouthOverlay(ctx, mx, my, mw, mh, input.viseme, input.jawOpen, {
        tiltRad: ma.tiltRad,
        mouthPatchHex: rig.mouthPatchHex,
        mouthShadowHex: rig.mouthShadowHex,
        lipColorHex: rig.lipColorHex,
        hasBeard: rig.hasBeard,
      });
    }

    // 4. Per-Mood Pixel-Calibrated Progressive Eyelids & Brows
    if (!rig.skipEyeBlink && mood.eyeAnchors.length >= 2) {
      const blinkStates = [input.blinkL, input.blinkR];
      mood.eyeAnchors.forEach((eye, idx) => {
        drawEyeOverlay(
          ctx,
          eye,
          drawX,
          drawY,
          targetW,
          targetH,
          blinkStates[idx] ?? 0,
          rig.eyelidSkinHex,
        );
      });
    }

    ctx.restore();
  }

  // 5. Optional Social Watermark Overlay
  if (input.showWatermark) {
    const pad = Math.round(width * 0.032);
    const barH = Math.round(height * 0.056);
    const barY = height - pad - barH;

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.roundRect(pad, barY, width - pad * 2, barH, 12);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = rig.accentHex;
    ctx.stroke();

    ctx.fillStyle = rig.accentHex;
    ctx.font = `900 ${Math.round(width * 0.033)}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('HARDRCYCLES.COM', pad + 16, barY + barH / 2);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(width * 0.028)}px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      rig.displayName.toUpperCase(),
      width - pad - 16,
      barY + barH / 2,
    );
    ctx.textAlign = 'left';
  }
}
