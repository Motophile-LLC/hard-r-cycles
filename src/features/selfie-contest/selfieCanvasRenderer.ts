'use client';

import {
  AR_BIKE_PROPS,
  buildSelfieShareCaption,
  DEFAULT_AR_SCENE_CONFIG,
  SELFIE_BACKDROPS,
  SELFIE_CHARACTER_META,
} from './gates';
import type {
  ArSceneConfig,
  SelfieAspect,
  SelfieBackdropId,
  SelfieCharacterId,
} from './types';

export interface SelfieComposerRenderInput {
  character: SelfieCharacterId;
  poseId: string;
  aspect: SelfieAspect;
  backdrop: SelfieBackdropId;
  liveSnapshotDataUrl?: string | null;
  riderPhotoUrl?: string | null;
  riderAvatarUrl?: string | null;
  riderDisplayName: string;
  riderBikeLabel?: string;
  socialHandle?: string;
  caption?: string;
  isVip?: boolean;
  arConfig?: ArSceneConfig;
  arSubjectCanvas?: HTMLCanvasElement | null;
}

export interface ArStageDrawInput {
  character: SelfieCharacterId;
  poseId: string;
  aspect: SelfieAspect;
  backdrop: SelfieBackdropId;
  arConfig: ArSceneConfig;
  arSubjectCanvas?: HTMLCanvasElement | null;
  liveSnapshotImg?: HTMLImageElement | null;
  riderDisplayName: string;
  riderBikeLabel?: string;
  socialHandle?: string;
  caption?: string;
  isVip?: boolean;
  showRiderPassBadge?: boolean;
}

export interface RenderedSelfieAsset {
  previewDataUrl: string;
  pngBlob: Blob;
  uploadBlob: Blob;
  uploadMime: 'image/jpeg';
  filename: string;
}

interface CharacterFrameTheme {
  frameOuter: string;
  frameAccent: string;
  badgeBg: string;
  badgeText: string;
  bannerBg: string;
}

const CHARACTER_THEMES: Record<SelfieCharacterId, CharacterFrameTheme> = {
  scooter: {
    frameOuter: '#0ea5e9',
    frameAccent: '#a855f7',
    badgeBg: '#38bdf8',
    badgeText: '#09090b',
    bannerBg: '#0c4a6e',
  },
  v: {
    frameOuter: '#10b981',
    frameAccent: '#fbbf24',
    badgeBg: '#34d399',
    badgeText: '#09090b',
    bannerBg: '#064e3b',
  },
  dick: {
    frameOuter: '#dc2626',
    frameAccent: '#fbbf24',
    badgeBg: '#fbbf24',
    badgeText: '#09090b',
    bannerBg: '#18181b',
  },
};

const FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MAX_CONTEST_UPLOAD_BYTES = 2_800_000;

interface CachedImageEntry {
  status: 'loading' | 'loaded' | 'error';
  img: HTMLImageElement | null;
  promise: Promise<HTMLImageElement | null>;
}

const imageCache = new Map<string, CachedImageEntry>();

export function getCachedCanvasImage(
  src: string | null | undefined,
): HTMLImageElement | null {
  if (!src || typeof window === 'undefined') return null;
  const existing = imageCache.get(src);
  if (existing) {
    return existing.status === 'loaded' ? existing.img : null;
  }
  void loadCanvasImage(src);
  return null;
}

export function loadCanvasImage(
  src: string | null | undefined,
  timeoutMs = 5000,
): Promise<HTMLImageElement | null> {
  if (!src || typeof window === 'undefined') return Promise.resolve(null);

  const cached = imageCache.get(src);
  if (cached) {
    return cached.promise;
  }

  const entry: CachedImageEntry = {
    status: 'loading',
    img: null,
    promise: Promise.resolve(null),
  };
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    let settled = false;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      entry.status = result ? 'loaded' : 'error';
      entry.img = result;
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });

  entry.promise = promise;
  // Skip caching ephemeral blob/data URLs forever
  if (!src.startsWith('blob:') && !src.startsWith('data:')) {
    imageCache.set(src, entry);
  }
  return promise;
}

export async function preloadArAssets(urls: Array<string | null | undefined>): Promise<void> {
  const unique = Array.from(new Set(urls.filter((u): u is string => Boolean(u))));
  await Promise.all(unique.map((u) => loadCanvasImage(u)));
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawComicPanel(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
    fill: string;
    stroke?: string;
    lineWidth?: number;
    shadowOffset?: number;
  },
): void {
  const shadow = opts.shadowOffset ?? 6;
  if (shadow > 0) {
    ctx.fillStyle = '#000000';
    drawRoundedRectPath(
      ctx,
      opts.x + shadow,
      opts.y + shadow,
      opts.w,
      opts.h,
      opts.r,
    );
    ctx.fill();
  }

  ctx.fillStyle = opts.fill;
  drawRoundedRectPath(ctx, opts.x, opts.y, opts.w, opts.h, opts.r);
  ctx.fill();

  ctx.lineWidth = opts.lineWidth ?? 5;
  ctx.strokeStyle = opts.stroke ?? '#000000';
  ctx.stroke();
}

function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  src: HTMLImageElement | HTMLCanvasElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
): void {
  const sw = src instanceof HTMLImageElement ? src.naturalWidth || src.width : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight || src.height : src.height;
  if (sw <= 0 || sh <= 0) return;

  const scale = Math.max(boxW / sw, boxH / sh);
  const drawW = sw * scale;
  const drawH = sh * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(src, drawX, drawY, drawW, drawH);
}

function drawContainedSource(
  ctx: CanvasRenderingContext2D,
  src: HTMLImageElement | HTMLCanvasElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  alignBottom = false,
): void {
  const sw = src instanceof HTMLImageElement ? src.naturalWidth || src.width : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight || src.height : src.height;
  if (sw <= 0 || sh <= 0) return;

  const scale = Math.min(boxW / sw, boxH / sh);
  const drawW = sw * scale;
  const drawH = sh * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = alignBottom
    ? boxY + (boxH - drawH)
    : boxY + (boxH - drawH) / 2;
  ctx.drawImage(src, drawX, drawY, drawW, drawH);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

function drawProceduralBackdropFallback(
  ctx: CanvasRenderingContext2D,
  backdrop: SelfieBackdropId,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  if (backdrop === 'neon_night') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(x, y + h * 0.65, w, h * 0.35);

    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = Math.max(4, w * 0.008);
    drawRoundedRectPath(ctx, x + w * 0.1, y + h * 0.1, w * 0.8, h * 0.16, 16);
    ctx.stroke();

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = Math.max(2, w * 0.004);
    drawRoundedRectPath(
      ctx,
      x + w * 0.115,
      y + h * 0.115,
      w * 0.77,
      h * 0.13,
      12,
    );
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.round(w * 0.04)}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OPEN LATE • NO WHINING', x + w / 2, y + h * 0.18);
    ctx.textAlign = 'left';
    return;
  }

  // Cel-shaded industrial shop fallback while plate image finishes loading
  ctx.fillStyle = '#334155';
  ctx.fillRect(x, y, w, h * 0.65);
  ctx.fillStyle = '#475569';
  ctx.fillRect(x, y + h * 0.65, w, h * 0.35);

  const stripeY = y + h * 0.65;
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(x, stripeY - 10, w, 20);
  ctx.fillStyle = '#09090b';
  for (let sx = x - 40; sx < x + w + 40; sx += 56) {
    ctx.beginPath();
    ctx.moveTo(sx, stripeY - 10);
    ctx.lineTo(sx + 26, stripeY - 10);
    ctx.lineTo(sx + 10, stripeY + 10);
    ctx.lineTo(sx - 16, stripeY + 10);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawArSelfieStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  input: ArStageDrawInput,
): void {
  const isStory = input.aspect === 'story' || height > width * 1.15;
  const charMeta = SELFIE_CHARACTER_META[input.character];
  const poseObj =
    charMeta.poses.find((p) => p.id === input.poseId) ?? charMeta.poses[0];
  const theme = CHARACTER_THEMES[input.character];
  const arCfg = input.arConfig ?? DEFAULT_AR_SCENE_CONFIG;

  const backdropMeta = SELFIE_BACKDROPS.find((b) => b.id === input.backdrop);
  const backdropPlateImg = backdropMeta?.imageUrl
    ? getCachedCanvasImage(backdropMeta.imageUrl)
    : null;
  const spriteImg = getCachedCanvasImage(poseObj.spriteUrl);
  const logoImg = getCachedCanvasImage('/brand/hard-r-cycles-logo.png');
  const bikeMeta = AR_BIKE_PROPS.find((b) => b.id === arCfg.bikeProp);
  const bikeImg = bikeMeta?.spriteUrl ? getCachedCanvasImage(bikeMeta.spriteUrl) : null;

  // Outer comic frame (slim border so ~88% of canvas is pure AR scene)
  const framePad = Math.round(width * 0.022);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, width, height);

  ctx.lineWidth = Math.max(8, Math.round(width * 0.015));
  ctx.strokeStyle = theme.frameOuter;
  ctx.strokeRect(
    framePad * 0.45,
    framePad * 0.45,
    width - framePad * 0.9,
    height - framePad * 0.9,
  );

  const stageX = framePad;
  const stageY = framePad;
  const stageW = width - framePad * 2;
  const footerH = Math.round(width * 0.068);
  const stageH = height - framePad * 2 - footerH - Math.round(width * 0.012);

  // Clip stage area
  ctx.save();
  drawRoundedRectPath(ctx, stageX, stageY, stageW, stageH, Math.round(width * 0.022));
  ctx.clip();

  // LAYER 1: Shop Backdrop (Illustrated 2D plates, live 3D snapshot, or neon fallback)
  if (input.backdrop === 'live_3d' && input.liveSnapshotImg) {
    drawCoverSource(ctx, input.liveSnapshotImg, stageX, stageY, stageW, stageH);
  } else if (backdropPlateImg) {
    drawCoverSource(ctx, backdropPlateImg, stageX, stageY, stageW, stageH);
  } else {
    drawProceduralBackdropFallback(ctx, input.backdrop, stageX, stageY, stageW, stageH);
  }

  // Subtle top/bottom vignette for crisp foreground contrast
  const topGrad = ctx.createLinearGradient(0, stageY, 0, stageY + stageH * 0.25);
  topGrad.addColorStop(0, 'rgba(9, 9, 11, 0.32)');
  topGrad.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(stageX, stageY, stageW, stageH * 0.25);

  const botGrad = ctx.createLinearGradient(0, stageY + stageH * 0.72, 0, stageY + stageH);
  botGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
  botGrad.addColorStop(1, 'rgba(9, 9, 11, 0.36)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(stageX, stageY + stageH * 0.72, stageW, stageH * 0.28);

  // LAYER 2: Optional Bike Prop in Mid-ground
  if (bikeImg) {
    const bikeW = stageW * 0.68;
    const bikeH = stageH * 0.44;
    const bikeX =
      arCfg.characterSide === 'left'
        ? stageX + stageW * 0.3
        : stageX + stageW * 0.02;
    const bikeY = stageY + stageH - bikeH - stageH * 0.04;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(
      bikeX + bikeW * 0.5,
      stageY + stageH - stageH * 0.045,
      bikeW * 0.38,
      stageH * 0.024,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    drawContainedSource(ctx, bikeImg, bikeX, bikeY, bikeW, bikeH, true);
  }

  // Helper to draw the 2D character sprite (Scooter, V, or Dick)
  const drawCharacterSprite = () => {
    if (!spriteImg) return;
    const hasSubject = Boolean(input.arSubjectCanvas);
    const baseScale = arCfg.characterScale;
    const depthScale =
      hasSubject && arCfg.characterDepth === 'behind_user' ? 0.88 : 1.0;
    const charBoxW = stageW * (isStory ? 0.62 : 0.56) * baseScale * depthScale;
    const charBoxH = stageH * (isStory ? 0.64 : 0.82) * baseScale * depthScale;

    let centerX = stageX + stageW * 0.72;
    if (arCfg.characterSide === 'left') {
      centerX = stageX + stageW * 0.28;
    } else if (arCfg.characterSide === 'center') {
      centerX = stageX + stageW * 0.5;
    } else if (!hasSubject) {
      centerX = stageX + stageW * 0.5;
    }

    const floorY =
      hasSubject && arCfg.characterDepth === 'behind_user'
        ? stageY + stageH - stageH * 0.045
        : stageY + stageH - stageH * 0.015;
    const boxX = centerX - charBoxW / 2;
    const boxY = floorY - charBoxH;

    // Grounded contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(
      centerX,
      floorY - stageH * 0.006,
      charBoxW * 0.3,
      stageH * 0.022,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    drawContainedSource(ctx, spriteImg, boxX, boxY, charBoxW, charBoxH, true);
  };

  // Helper to draw the live or snapped cartoonized rider cutout
  const drawRiderSubject = () => {
    const subj = input.arSubjectCanvas;
    if (!subj || subj.width <= 0 || subj.height <= 0) return;

    if (!arCfg.cutoutEnabled) {
      // Full-frame cartoon mode (great for bike photos or unmasked comic shots)
      drawCoverSource(ctx, subj, stageX, stageY, stageW, stageH);
      return;
    }

    const userScale = arCfg.userScale;
    const targetH = stageH * (isStory ? 0.72 : 0.88) * userScale;
    const aspectRatio = subj.width / subj.height;
    const targetW = targetH * aspectRatio;

    let baseCenterX = stageX + stageW * 0.5 + arCfg.userOffsetX * stageW * 0.32;
    if (arCfg.characterDepth === 'side_by_side') {
      if (arCfg.characterSide === 'right') {
        baseCenterX = stageX + stageW * 0.34 + arCfg.userOffsetX * stageW * 0.25;
      } else if (arCfg.characterSide === 'left') {
        baseCenterX = stageX + stageW * 0.66 + arCfg.userOffsetX * stageW * 0.25;
      }
    }

    const drawX = baseCenterX - targetW / 2;
    const drawY = stageY + stageH - targetH;

    ctx.drawImage(subj, drawX, drawY, targetW, targetH);
  };

  // LAYER 3 & 4: Depth ordering (behind_user vs side_by_side vs idle preview)
  if (input.arSubjectCanvas) {
    if (!arCfg.cutoutEnabled) {
      // Unmasked full-frame mode: cartoonized source fills frame, character stands over corner
      drawRiderSubject();
      drawCharacterSprite();
    } else if (arCfg.characterDepth === 'behind_user') {
      // AR Illusion: Scooter/V/Dick stand in the shop behind your shoulder!
      drawCharacterSprite();
      drawRiderSubject();
    } else {
      // Side-by-side foreground framing
      drawCharacterSprite();
      drawRiderSubject();
    }
  } else {
    // Idle view before camera starts (character standing in the real shop backdrop)
    drawCharacterSprite();

    if (input.showRiderPassBadge) {
      const badgeW = Math.round(stageW * 0.48);
      const badgeH = Math.round(width * 0.115);
      const badgeX = stageX + Math.round(width * 0.025);
      const badgeY = stageY + stageH - badgeH - Math.round(width * 0.03);
      drawComicPanel(ctx, {
        x: badgeX,
        y: badgeY,
        w: badgeW,
        h: badgeH,
        r: 14,
        fill: '#ffffff',
        lineWidth: 4,
        shadowOffset: 5,
      });
      ctx.fillStyle = '#09090b';
      ctx.font = `900 ${Math.round(width * 0.024)}px ${FONT_FAMILY}`;
      ctx.textBaseline = 'top';
      ctx.fillText(
        (input.riderDisplayName || 'HARD R RIDER').toUpperCase().slice(0, 22),
        badgeX + 14,
        badgeY + 12,
      );
      ctx.fillStyle = '#b45309';
      ctx.font = `800 ${Math.round(width * 0.018)}px ${FONT_FAMILY}`;
      ctx.fillText(
        (input.socialHandle || input.riderBikeLabel || 'CUSTOM SLED')
          .toUpperCase()
          .slice(0, 26),
        badgeX + 14,
        badgeY + Math.round(width * 0.052),
      );
    }
  }

  // LAYER 5: Compact Top Shop Badge + Tier Pill
  const badgePad = Math.round(width * 0.022);
  const logoBadgeW = Math.round(width * 0.21);
  const logoBadgeH = Math.round(width * 0.075);
  drawComicPanel(ctx, {
    x: stageX + badgePad,
    y: stageY + badgePad,
    w: logoBadgeW,
    h: logoBadgeH,
    r: 12,
    fill: theme.bannerBg,
    lineWidth: 4,
    shadowOffset: 4,
  });

  if (logoImg) {
    drawContainedSource(
      ctx,
      logoImg,
      stageX + badgePad + 8,
      stageY + badgePad + 6,
      logoBadgeW - 16,
      logoBadgeH - 12,
    );
  } else {
    ctx.fillStyle = '#fbbf24';
    ctx.font = `900 ${Math.round(width * 0.02)}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('HARD R CYCLES', stageX + badgePad + 12, stageY + badgePad + logoBadgeH / 2);
  }

  // Right Character / Tier Pill
  const tierLabel =
    input.character === 'dick' && input.isVip
      ? `${charMeta.displayName.toUpperCase()} • VIP GOLD`
      : `WITH ${charMeta.displayName.toUpperCase()}`;
  const pillFont = Math.round(width * 0.021);
  ctx.font = `900 ${pillFont}px ${FONT_FAMILY}`;
  const pillTextW = ctx.measureText(tierLabel).width;
  const pillW = Math.ceil(pillTextW + width * 0.04);
  const pillH = Math.round(width * 0.058);
  const pillX = stageX + stageW - badgePad - pillW;
  const pillY = stageY + badgePad + 4;

  drawComicPanel(ctx, {
    x: pillX,
    y: pillY,
    w: pillW,
    h: pillH,
    r: 12,
    fill:
      input.character === 'dick' && input.isVip ? '#fde047' : theme.badgeBg,
    lineWidth: 4,
    shadowOffset: 4,
  });
  ctx.fillStyle = theme.badgeText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tierLabel, pillX + pillW / 2, pillY + pillH / 2 + 1);
  ctx.textAlign = 'left';

  // LAYER 6: Optional Comic Caption Speech Strip (floating cleanly at bottom of stage)
  const captionText = (input.caption ?? '').trim();
  if (captionText) {
    const capFontSize = Math.round(width * (isStory ? 0.028 : 0.025));
    ctx.font = `900 ${capFontSize}px ${FONT_FAMILY}`;
    const capMaxW = stageW - badgePad * 2 - 36;
    const lines = wrapLines(ctx, `"${captionText}"`, capMaxW);
    const lineH = Math.round(capFontSize * 1.28);
    const capH = Math.max(Math.round(width * 0.075), lines.length * lineH + 24);
    const capY = stageY + stageH - badgePad - capH;

    drawComicPanel(ctx, {
      x: stageX + badgePad,
      y: capY,
      w: stageW - badgePad * 2,
      h: capH,
      r: 14,
      fill: '#ffffff',
      lineWidth: 4,
      shadowOffset: 5,
    });

    ctx.fillStyle = '#09090b';
    ctx.textBaseline = 'top';
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, stageX + badgePad + 18, capY + 12 + idx * lineH);
    });
  }

  ctx.restore();

  // Stage black border
  ctx.lineWidth = Math.max(5, Math.round(width * 0.008));
  ctx.strokeStyle = '#000000';
  drawRoundedRectPath(ctx, stageX, stageY, stageW, stageH, Math.round(width * 0.022));
  ctx.stroke();

  // Slim Bottom Watermark Strip
  const footerY = stageY + stageH + Math.round(width * 0.012);
  drawComicPanel(ctx, {
    x: stageX,
    y: footerY,
    w: stageW,
    h: footerH,
    r: 12,
    fill: '#18181b',
    lineWidth: 4,
    shadowOffset: 0,
  });

  ctx.fillStyle = '#fbbf24';
  ctx.font = `900 ${Math.round(width * 0.025)}px ${FONT_FAMILY}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('HARDRCYCLES.COM', stageX + 18, footerY + footerH / 2);

  ctx.fillStyle = '#e4e4e7';
  ctx.font = `800 ${Math.round(width * 0.019)}px ${FONT_FAMILY}`;
  const rightFooter =
    (input.socialHandle || input.riderDisplayName || 'AR TOON BOOTH')
      .trim()
      .toUpperCase()
      .slice(0, 26);
  const rw = ctx.measureText(rightFooter).width;
  ctx.fillText(rightFooter, stageX + stageW - 18 - rw, footerY + footerH / 2);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (generated) => {
        if (generated) resolve(generated);
        else reject(new Error('Failed to export canvas image.'));
      },
      mime,
      quality,
    );
  });
}

export async function exportCanvasToSelfieAsset(
  canvas: HTMLCanvasElement,
  character: SelfieCharacterId,
  aspect: SelfieAspect,
): Promise<RenderedSelfieAsset> {
  const pngBlob = await canvasToBlob(canvas, 'image/png');
  let uploadBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  if (uploadBlob.size > MAX_CONTEST_UPLOAD_BYTES) {
    uploadBlob = await canvasToBlob(canvas, 'image/jpeg', 0.78);
  }
  const previewDataUrl = canvas.toDataURL('image/png');
  const filename = `hard-r-selfie-${character}-${aspect}.png`;

  return {
    previewDataUrl,
    pngBlob,
    uploadBlob,
    uploadMime: 'image/jpeg',
    filename,
  };
}

export async function renderSelfieComposerAsset(
  input: SelfieComposerRenderInput,
): Promise<RenderedSelfieAsset> {
  const width = 1080;
  const height = input.aspect === 'story' ? 1920 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas rendering is unavailable.');
  }

  const arConfig = input.arConfig ?? DEFAULT_AR_SCENE_CONFIG;
  const charMeta = SELFIE_CHARACTER_META[input.character];
  const poseObj =
    charMeta.poses.find((p) => p.id === input.poseId) ?? charMeta.poses[0];
  const backdropMeta = SELFIE_BACKDROPS.find((b) => b.id === input.backdrop);
  const bikeMeta = AR_BIKE_PROPS.find((b) => b.id === arConfig.bikeProp);

  await preloadArAssets([
    '/brand/hard-r-cycles-logo.png',
    poseObj.spriteUrl,
    backdropMeta?.imageUrl,
    bikeMeta?.spriteUrl,
  ]);

  const liveSnapshotImg =
    input.backdrop === 'live_3d' && input.liveSnapshotDataUrl
      ? await loadCanvasImage(input.liveSnapshotDataUrl)
      : null;

  let subjectCanvas = input.arSubjectCanvas ?? null;
  if (!subjectCanvas && (input.riderPhotoUrl || input.riderAvatarUrl)) {
    const fallbackImg = await loadCanvasImage(
      input.riderPhotoUrl ?? input.riderAvatarUrl,
    );
    if (fallbackImg) {
      const temp = document.createElement('canvas');
      temp.width = fallbackImg.naturalWidth || fallbackImg.width || 720;
      temp.height = fallbackImg.naturalHeight || fallbackImg.height || 720;
      const tCtx = temp.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(fallbackImg, 0, 0, temp.width, temp.height);
        subjectCanvas = temp;
      }
    }
  }

  drawArSelfieStage(ctx, width, height, {
    character: input.character,
    poseId: input.poseId,
    aspect: input.aspect,
    backdrop: input.backdrop,
    arConfig,
    arSubjectCanvas: subjectCanvas,
    liveSnapshotImg,
    riderDisplayName: input.riderDisplayName,
    riderBikeLabel: input.riderBikeLabel,
    socialHandle: input.socialHandle,
    caption: input.caption,
    isVip: input.isVip,
    showRiderPassBadge: !subjectCanvas,
  });

  return exportCanvasToSelfieAsset(canvas, input.character, input.aspect);
}

export function downloadSelfieAsset(
  asset: Pick<RenderedSelfieAsset, 'pngBlob' | 'filename'>,
): void {
  if (typeof window === 'undefined') return;
  const objectUrl = URL.createObjectURL(asset.pngBlob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = asset.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export async function shareSelfieAsset(
  asset: Pick<RenderedSelfieAsset, 'pngBlob' | 'filename'>,
  params: {
    character: SelfieCharacterId;
    socialHandle?: string;
    caption?: string;
  },
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (typeof window === 'undefined') return 'cancelled';

  const file = new File([asset.pngBlob], asset.filename, { type: 'image/png' });
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function' &&
    nav.canShare({ files: [file] })
  ) {
    try {
      await nav.share({
        title: `Hard R Cycles Selfie with ${SELFIE_CHARACTER_META[params.character].displayName}`,
        text: buildSelfieShareCaption(params),
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  downloadSelfieAsset(asset);
  return 'downloaded';
}
