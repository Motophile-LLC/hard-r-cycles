'use client';

import { getCachedCanvasImage } from '../selfie-contest/selfieCanvasRenderer';
import {
  STUDIO_BACKDROPS,
  STUDIO_CHARACTER_RIGS,
  type StudioBrowAnchor,
  type StudioCharacterId,
  type StudioEyeAnchor,
  type StudioMouthAnchor,
  type StudioMouthStyle,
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
  eyeGazeX?: number;
  eyeGazeY?: number;
  browL?: number;
  browR?: number;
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

function traceOpenMouthPath(
  openW: number,
  openH: number,
  style: StudioMouthStyle,
): Path2D {
  const path = new Path2D();
  if (style === 'gruff') {
    path.moveTo(-openW, -openH * 0.16);
    path.quadraticCurveTo(0, -openH * 0.42, openW, -openH * 0.16);
    path.quadraticCurveTo(openW * 0.86, openH * 0.82, 0, openH * 0.88);
    path.quadraticCurveTo(-openW * 0.86, openH * 0.82, -openW, -openH * 0.16);
    path.closePath();
    return path;
  }
  if (style === 'feminine') {
    path.moveTo(-openW, -openH * 0.22);
    path.quadraticCurveTo(-openW * 0.42, -openH * 0.48, 0, -openH * 0.3);
    path.quadraticCurveTo(openW * 0.42, -openH * 0.48, openW, -openH * 0.22);
    path.quadraticCurveTo(openW * 0.82, openH * 0.84, 0, openH * 0.88);
    path.quadraticCurveTo(-openW * 0.82, openH * 0.84, -openW, -openH * 0.22);
    path.closePath();
    return path;
  }
  path.moveTo(-openW, -openH * 0.28);
  path.quadraticCurveTo(0, -openH * 0.46, openW, -openH * 0.28);
  path.quadraticCurveTo(openW * 0.84, openH * 0.88, 0, openH * 0.92);
  path.quadraticCurveTo(-openW * 0.84, openH * 0.88, -openW, -openH * 0.28);
  path.closePath();
  return path;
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
    mouthStyle?: StudioMouthStyle;
    lipColorHex?: string;
    lipSkinHex?: string;
    hasBeard?: boolean;
  },
): void {
  // Keep original hand-drawn closed/neutral mouth untouched at rest or when jaw closes
  if (viseme === 'X' || viseme === 'A' || (viseme === 'B' && jawOpen < 0.03)) {
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);
  if (opts.tiltRad) {
    ctx.rotate(opts.tiltRad);
  }

  // Tight soft radial-gradient feathered patch keeping mustache & beard texture crisp
  ctx.save();
  const safeMw = Math.max(1, mw);
  ctx.scale(1, mh / safeMw);
  const grad = ctx.createRadialGradient(0, 0, safeMw * 0.12, 0, 0, safeMw * 0.48);
  grad.addColorStop(0, hexToRgba(opts.mouthPatchHex, 0.95));
  grad.addColorStop(0.52, hexToRgba(opts.mouthPatchHex, 0.95));
  grad.addColorStop(0.74, hexToRgba(opts.mouthPatchHex, 0.65));
  grad.addColorStop(1, hexToRgba(opts.mouthPatchHex, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, safeMw * 0.48, safeMw * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const inkWidth = Math.max(2.6, mw * 0.06);
  ctx.lineWidth = inkWidth;
  ctx.strokeStyle = '#09090b';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const jawBlend = Math.min(1, Math.max(0, jawOpen));

  if (viseme === 'F') {
    const fW = mw * 0.29;
    const fH = mh * 0.26;
    const fPath = new Path2D();
    fPath.roundRect(-fW, -fH * 0.72, fW * 2, fH, 4);
    ctx.fillStyle = '#faf5e4';
    ctx.fill(fPath);

    // Subtle upper teeth divider ticks
    ctx.save();
    ctx.clip(fPath);
    ctx.strokeStyle = 'rgba(9, 9, 11, 0.32)';
    ctx.lineWidth = Math.max(1, mw * 0.018);
    for (const tx of [-fW * 0.45, 0, fW * 0.45]) {
      ctx.beginPath();
      ctx.moveTo(tx, -fH * 0.68);
      ctx.lineTo(tx, fH * 0.25);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = inkWidth;
    ctx.stroke(fPath);

    ctx.beginPath();
    ctx.moveTo(-mw * 0.31, fH * 0.38);
    ctx.quadraticCurveTo(0, fH * 0.95, mw * 0.31, fH * 0.38);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (viseme === 'E') {
    const rx = mw * 0.19;
    const ry = mh * Math.max(0.28, 0.24 + jawBlend * 0.3);
    const ePath = new Path2D();
    ePath.ellipse(0, mh * 0.04, rx, ry, 0, 0, Math.PI * 2);

    if (opts.lipColorHex) {
      ctx.save();
      ctx.strokeStyle = opts.lipColorHex;
      ctx.lineWidth = inkWidth * 2;
      ctx.stroke(ePath);
      ctx.restore();
    }

    ctx.fillStyle = '#26070a';
    ctx.fill(ePath);

    ctx.save();
    ctx.clip(ePath);
    ctx.fillStyle = '#b84a54';
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.04 + ry * 0.56, rx * 0.54, ry * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = inkWidth;
    ctx.stroke(ePath);
    ctx.restore();
    return;
  }

  // Smooth continuous talking mouth shapes: B (subtle), C (mid open), D (wide open)
  const style: StudioMouthStyle = opts.mouthStyle ?? 'cartoon';
  const openW =
    mw *
    (style === 'gruff'
      ? viseme === 'D'
        ? 0.34
        : 0.31
      : viseme === 'B'
        ? 0.36
        : 0.35);
  const openScale =
    viseme === 'D'
      ? Math.max(0.48, 0.22 + jawBlend * 0.56)
      : viseme === 'C'
        ? Math.max(0.32, 0.18 + jawBlend * 0.45)
        : 0.13 + jawBlend * 0.38;
  const openH = mh * openScale;

  const mouthPath = traceOpenMouthPath(openW, openH, style);

  if (opts.lipColorHex) {
    ctx.save();
    ctx.strokeStyle = opts.lipColorHex;
    ctx.lineWidth = inkWidth * 2.2;
    ctx.stroke(mouthPath);
    ctx.restore();
  } else if (opts.lipSkinHex) {
    ctx.save();
    ctx.strokeStyle = hexToRgba(opts.lipSkinHex, 0.85);
    ctx.lineWidth = Math.max(2, inkWidth * 0.9);
    ctx.beginPath();
    ctx.moveTo(-openW * 0.68, openH * 0.92);
    ctx.quadraticCurveTo(0, openH * 1.12, openW * 0.68, openH * 0.92);
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = '#26070a';
  ctx.fill(mouthPath);

  ctx.save();
  ctx.clip(mouthPath);

  // Warm-cream upper teeth band
  const teethH = Math.max(3, openH * (viseme === 'B' ? 0.54 : 0.34));
  const teethBottom = -openH * 0.46 + teethH;
  ctx.fillStyle = '#faf5e4';
  ctx.fillRect(-openW, -openH * 0.48, openW * 2, teethBottom + openH * 0.48);

  ctx.strokeStyle = 'rgba(9, 9, 11, 0.38)';
  ctx.lineWidth = Math.max(1, mw * 0.015);
  ctx.beginPath();
  ctx.moveTo(-openW, teethBottom);
  ctx.lineTo(openW, teethBottom);
  ctx.stroke();

  if (viseme === 'C' || viseme === 'D') {
    ctx.strokeStyle = 'rgba(9, 9, 11, 0.22)';
    for (const tx of [-openW * 0.34, 0, openW * 0.34]) {
      ctx.beginPath();
      ctx.moveTo(tx, -openH * 0.45);
      ctx.lineTo(tx, teethBottom);
      ctx.stroke();
    }

    // Soft inner tongue mound deep inside lower mouth cavity (no outline stroke!)
    ctx.fillStyle = '#b84a54';
    ctx.beginPath();
    ctx.ellipse(0, openH * 0.72, openW * 0.52, openH * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#cf646d';
    ctx.beginPath();
    ctx.ellipse(-openW * 0.08, openH * 0.62, openW * 0.24, openH * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle lower teeth glimpse on wide D
  if (viseme === 'D') {
    ctx.fillStyle = '#efe8d2';
    ctx.fillRect(-openW * 0.55, openH * 0.78, openW * 1.1, openH * 0.22);
  }
  ctx.restore();

  // Stroke actual mouth cavity path (Path2D avoids path-overwrite bug)
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = inkWidth;
  ctx.stroke(mouthPath);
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
  opts: {
    eyeWhiteHex: string;
    irisHex: string;
    eyelidSkinHex: string;
    gazeX?: number;
    gazeY?: number;
  },
): void {
  const ex = drawX + targetW * eye.x;
  const ey = drawY + targetH * eye.y;
  const rx = targetW * eye.rx;
  const ry = targetH * eye.ry;
  const gazeX = Math.max(-1, Math.min(1, opts.gazeX ?? 0));
  const gazeY = Math.max(-1, Math.min(1, opts.gazeY ?? 0));

  ctx.save();
  ctx.translate(ex, ey);
  if (eye.angle) ctx.rotate(eye.angle);

  // Round ellipse for big toon eyes (Scooter), crisp almond arch for narrower eyes (Dick, V)
  const isRoundEye = ry >= rx * 0.45;
  const eyePath = new Path2D();
  if (isRoundEye) {
    eyePath.ellipse(0, 0, rx, ry * 0.94, 0, 0, Math.PI * 2);
  } else {
    eyePath.moveTo(-rx, 0);
    eyePath.quadraticCurveTo(0, -ry * 1.82, rx, 0);
    eyePath.quadraticCurveTo(0, ry * 1.68, -rx, 0);
    eyePath.closePath();
  }

  if (blinkAmount < 0.78) {
    ctx.fillStyle = opts.eyeWhiteHex;
    ctx.fill(eyePath);

    ctx.save();
    ctx.clip(eyePath);

    // Subtle upper-lid cast shadow across top edge of eye
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(-rx * 1.1, -ry * 1.1, rx * 2.2, ry * 0.62);

    // Live moving iris + pupil + specular catchlight
    const ix = gazeX * rx * 0.42;
    const iy = gazeY * ry * 0.36;
    const irisR = Math.min(rx * 0.36, ry * (isRoundEye ? 0.56 : 0.72));

    ctx.fillStyle = opts.irisHex;
    ctx.beginPath();
    ctx.arc(ix, iy, irisR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(9, 9, 11, 0.55)';
    ctx.lineWidth = Math.max(1.2, irisR * 0.14);
    ctx.stroke();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ix, iy, irisR * 0.52, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(
      ix - irisR * 0.28,
      iy - irisR * 0.28,
      Math.max(1.3, irisR * 0.24),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    // Crisp upper & lower cartoon eye outline matching eyePath
    if (isRoundEye) {
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = Math.max(2, rx * 0.12);
      ctx.stroke(eyePath);
    } else {
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = Math.max(2.2, rx * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.quadraticCurveTo(0, -ry * 1.82, rx, 0);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(9, 9, 11, 0.75)';
      ctx.lineWidth = Math.max(1.2, rx * 0.08);
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.quadraticCurveTo(0, ry * 1.68, rx, 0);
      ctx.stroke();
    }
  }

  // Eyelid drop / full blink over expanded lid oval
  if (blinkAmount >= 0.22) {
    const closeFrac = Math.min(1, (blinkAmount - 0.22) / 0.78);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.18, ry * 1.42, 0, 0, Math.PI * 2);
    ctx.clip();

    if (closeFrac >= 0.72) {
      ctx.fillStyle = opts.eyelidSkinHex;
      ctx.fillRect(-rx * 1.25, -ry * 1.48, rx * 2.5, ry * 2.96);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(-rx * 1.25, -ry * 1.48, rx * 2.5, ry * 1.04);

      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = Math.max(2.6, rx * 0.22);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-rx * 1.02, ry * 0.06);
      ctx.quadraticCurveTo(0, ry * 0.38, rx * 1.02, ry * 0.06);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(9, 9, 11, 0.45)';
      ctx.lineWidth = Math.max(1.2, rx * 0.09);
      ctx.beginPath();
      ctx.moveTo(-rx * 0.8, -ry * 0.44);
      ctx.quadraticCurveTo(0, -ry * 0.62, rx * 0.8, -ry * 0.44);
      ctx.stroke();
    } else {
      const lidY = -ry * 1.05 + closeFrac * (ry * 1.55);
      ctx.fillStyle = opts.eyelidSkinHex;
      ctx.fillRect(-rx * 1.25, -ry * 1.5, rx * 2.5, lidY + ry * 1.5);

      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = Math.max(2.4, rx * 0.2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-rx * 1.0, lidY - ry * 0.08);
      ctx.quadraticCurveTo(0, lidY + ry * 0.16, rx * 1.0, lidY - ry * 0.08);
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.restore();
}

export function drawBrowOverlay(
  ctx: CanvasRenderingContext2D,
  brow: StudioBrowAnchor,
  sideIdx: number,
  drawX: number,
  drawY: number,
  targetW: number,
  targetH: number,
  browVal: number,
  opts: {
    foreheadSkinHex: string;
    browColorHex: string;
  },
): void {
  const bx = drawX + targetW * brow.x;
  const by = drawY + targetH * brow.y;
  const bw = targetW * brow.w;
  const bh = targetH * brow.h;

  // Feathered radial forehead skin patch centered on resting brow position
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(brow.angle);
  const safeBw = Math.max(1, bw);
  const maskW = safeBw * 0.72;
  const maskH = Math.max(5, bh * 2.1);
  ctx.scale(1, maskH / maskW);
  const maskGrad = ctx.createRadialGradient(0, 0, maskW * 0.24, 0, 0, maskW);
  maskGrad.addColorStop(0, hexToRgba(opts.foreheadSkinHex, 0.98));
  maskGrad.addColorStop(0.58, hexToRgba(opts.foreheadSkinHex, 0.98));
  maskGrad.addColorStop(0.82, hexToRgba(opts.foreheadSkinHex, 0.72));
  maskGrad.addColorStop(1, hexToRgba(opts.foreheadSkinHex, 0));
  ctx.fillStyle = maskGrad;
  ctx.beginPath();
  ctx.arc(0, 0, maskW, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Live animated tapered comic-book eyebrow
  const clamped = Math.max(-1, Math.min(1, browVal));
  const shiftY = -clamped * targetH * 0.022;
  const tiltDelta = (sideIdx === 0 ? 1 : -1) * (-clamped * 0.16);

  ctx.save();
  ctx.translate(bx, by + shiftY);
  ctx.rotate(brow.angle + tiltDelta);

  const innerX = sideIdx === 0 ? bw * 0.48 : -bw * 0.48;
  const outerX = -innerX;
  const archLift = bh * (1.2 + brow.arch * 1.8) + Math.max(0, clamped) * bh * 0.75;

  const browPath = new Path2D();
  browPath.moveTo(innerX, -bh * 0.44);
  browPath.quadraticCurveTo(0, -archLift, outerX, bh * 0.12);
  browPath.quadraticCurveTo(0, -archLift * 0.35 + bh * 0.42, innerX, bh * 0.44);
  browPath.closePath();

  ctx.fillStyle = opts.browColorHex;
  ctx.fill(browPath);
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = Math.max(1.8, bh * 0.26);
  ctx.lineJoin = 'round';
  ctx.stroke(browPath);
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
        mouthStyle: mood.mouthStyle ?? rig.mouthStyle,
        lipColorHex: rig.lipColorHex,
        lipSkinHex: rig.lipSkinHex,
        hasBeard: rig.hasBeard,
      });
    }

    // 4. Per-Mood Live Eye Gaze, Blinking Eyelids & Animated Eyebrows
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
          {
            eyeWhiteHex: rig.eyeWhiteHex,
            irisHex: rig.irisHex,
            eyelidSkinHex: rig.eyelidSkinHex,
            gazeX: input.eyeGazeX ?? 0,
            gazeY: input.eyeGazeY ?? 0,
          },
        );
      });
    }

    if (mood.browAnchors && mood.browAnchors.length >= 2) {
      const browStates = [input.browL ?? 0, input.browR ?? 0];
      mood.browAnchors.forEach((brow, idx) => {
        drawBrowOverlay(
          ctx,
          brow,
          idx,
          drawX,
          drawY,
          targetW,
          targetH,
          browStates[idx] ?? 0,
          {
            foreheadSkinHex: rig.foreheadSkinHex,
            browColorHex: rig.browColorHex,
          },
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
