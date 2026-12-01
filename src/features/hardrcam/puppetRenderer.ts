'use client';

import { getCachedCanvasImage } from '../selfie-contest/selfieCanvasRenderer';
import {
  STUDIO_BACKDROPS,
  STUDIO_CHARACTER_RIGS,
  type StudioCharacterId,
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
  headRoll: number;
  headYaw: number;
  showWatermark: boolean;
  recLabel?: string;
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

function drawMouthOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  mw: number,
  mh: number,
  viseme: VisemeCode,
  skinPatchHex: string,
  mouthShadowHex: string,
): void {
  // 1. Clean skin/beard patch covering the static portrait mouth when actively animating
  if (viseme !== 'X') {
    ctx.save();
    ctx.fillStyle = skinPatchHex;
    ctx.beginPath();
    ctx.ellipse(cx, cy, mw * 0.56, mh * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle lower lip shadow
    ctx.fillStyle = mouthShadowHex;
    ctx.beginPath();
    ctx.ellipse(cx, cy + mh * 0.34, mw * 0.24, mh * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // If resting ('X'), keep the artist's hand-drawn resting mouth untouched for crispest look
  if (viseme === 'X') return;

  const inkWidth = Math.max(3, mw * 0.065);
  ctx.save();
  ctx.lineWidth = inkWidth;
  ctx.strokeStyle = '#09090b';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (viseme === 'A') {
    // Pressed closed mouth (M / B / P)
    ctx.beginPath();
    ctx.moveTo(cx - mw * 0.4, cy);
    ctx.quadraticCurveTo(cx, cy + mh * 0.14, cx + mw * 0.4, cy - mh * 0.03);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (viseme === 'F') {
    // Upper teeth biting lower lip (F / V)
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.roundRect(cx - mw * 0.34, cy - mh * 0.22, mw * 0.68, mh * 0.3, 4);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - mw * 0.38, cy + mh * 0.08);
    ctx.quadraticCurveTo(cx, cy + mh * 0.28, cx + mw * 0.38, cy + mh * 0.08);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (viseme === 'E') {
    // Rounded O / OO / W shape
    const rx = mw * 0.25;
    const ry = mh * 0.42;
    ctx.fillStyle = '#2a0909';
    ctx.beginPath();
    ctx.ellipse(cx, cy + mh * 0.05, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#dc6b6b';
    ctx.beginPath();
    ctx.ellipse(cx, cy + mh * 0.24, rx * 0.55, ry * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Open mouth shapes: B (narrow teeth), C (mid open), D (wide open)
  const openScale = viseme === 'D' ? 0.58 : viseme === 'C' ? 0.38 : 0.22;
  const openW = mw * (viseme === 'B' ? 0.46 : 0.42);
  const openH = mh * openScale;

  ctx.beginPath();
  ctx.moveTo(cx - openW, cy - openH * 0.35);
  ctx.quadraticCurveTo(cx, cy - openH * 0.55, cx + openW, cy - openH * 0.35);
  ctx.quadraticCurveTo(cx + openW * 0.85, cy + openH, cx, cy + openH * 1.05);
  ctx.quadraticCurveTo(cx - openW * 0.85, cy + openH, cx - openW, cy - openH * 0.35);
  ctx.closePath();

  ctx.fillStyle = '#2a0909';
  ctx.fill();

  // Clip interior teeth & tongue cleanly
  ctx.save();
  ctx.clip();

  // Upper teeth bar
  ctx.fillStyle = '#fefce8';
  ctx.fillRect(
    cx - openW,
    cy - openH * 0.55,
    openW * 2,
    Math.max(4, openH * (viseme === 'B' ? 0.65 : 0.42)),
  );

  // Tongue on C / D
  if (viseme === 'C' || viseme === 'D') {
    ctx.fillStyle = '#e06c75';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy + openH * 0.78,
      openW * 0.62,
      openH * 0.42,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  // Outer crisp comic ink stroke
  ctx.stroke();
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

    const targetH = height * 0.74;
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

    // 3. Animated 2D Comic Viseme Mouth
    const mx = drawX + targetW * rig.mouthAnchor.x;
    const my = drawY + targetH * rig.mouthAnchor.y;
    const mw = targetW * rig.mouthAnchor.w;
    const mh = targetH * rig.mouthAnchor.h;
    drawMouthOverlay(
      ctx,
      mx,
      my,
      mw,
      mh,
      input.viseme,
      rig.skinPatchHex,
      rig.mouthShadowHex,
    );

    // 4. Blinking Eyelids (skipped for sunglasses characters)
    if (!rig.skipEyeBlink && rig.eyeAnchors.length >= 2) {
      const blinkStates = [input.blinkL, input.blinkR];
      rig.eyeAnchors.forEach((eye, idx) => {
        if ((blinkStates[idx] ?? 0) > 0.45) {
          const ex = drawX + targetW * eye.x;
          const ey = drawY + targetH * eye.y;
          const ew = targetW * eye.w;
          ctx.fillStyle = rig.skinPatchHex;
          ctx.beginPath();
          ctx.ellipse(ex, ey, ew * 0.56, ew * 0.3, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = Math.max(3, ew * 0.14);
          ctx.beginPath();
          ctx.moveTo(ex - ew * 0.5, ey);
          ctx.quadraticCurveTo(ex, ey + ew * 0.22, ex + ew * 0.5, ey);
          ctx.stroke();
        }
      });
    }

    ctx.restore();
  }

  // 5. Optional Social Watermark Overlay (toggle OFF for clean raw episode takes)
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
