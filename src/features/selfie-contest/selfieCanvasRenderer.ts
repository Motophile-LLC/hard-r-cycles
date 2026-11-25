'use client';

import {
  buildSelfieShareCaption,
  SELFIE_CHARACTER_META,
} from './gates';
import type {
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
  stripLabel: string;
}

const CHARACTER_THEMES: Record<SelfieCharacterId, CharacterFrameTheme> = {
  scooter: {
    frameOuter: '#0ea5e9',
    frameAccent: '#a855f7',
    badgeBg: '#38bdf8',
    badgeText: '#09090b',
    bannerBg: '#0c4a6e',
    stripLabel: 'APPRENTICE CAM • 10MM STILL MISSING',
  },
  v: {
    frameOuter: '#10b981',
    frameAccent: '#fbbf24',
    badgeBg: '#34d399',
    badgeText: '#09090b',
    bannerBg: '#064e3b',
    stripLabel: "V'S EXCLUSIVE CIRCLE • VELVET ROPE",
  },
  dick: {
    frameOuter: '#dc2626',
    frameAccent: '#fbbf24',
    badgeBg: '#fbbf24',
    badgeText: '#09090b',
    bannerBg: '#18181b',
    stripLabel: 'OWNER BOOTH • PAYING CUSTOMERS ONLY',
  },
};

const FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MAX_CONTEST_UPLOAD_BYTES = 2_800_000;

function loadCanvasImage(
  src: string | null | undefined,
  timeoutMs = 5000,
): Promise<HTMLImageElement | null> {
  if (!src || typeof window === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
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
  const shadow = opts.shadowOffset ?? 10;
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

  ctx.lineWidth = opts.lineWidth ?? 6;
  ctx.strokeStyle = opts.stroke ?? '#000000';
  ctx.stroke();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
): void {
  const scale = Math.max(boxW / img.width, boxH / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function drawContainedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  alignBottom = false,
): void {
  const scale = Math.min(boxW / img.width, boxH / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = alignBottom
    ? boxY + (boxH - drawH)
    : boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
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
  return lines.slice(0, 3);
}

function drawBadgePill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  bg: string,
  fg: string,
  fontSize = 20,
): number {
  const text = label.toUpperCase();
  ctx.font = `900 ${fontSize}px ${FONT_FAMILY}`;
  const textW = ctx.measureText(text).width;
  const padX = 16;
  const h = fontSize + 18;
  const w = Math.ceil(textW + padX * 2);

  ctx.fillStyle = bg;
  drawRoundedRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#000000';
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + h / 2 + 1);
  return w;
}

function drawComicBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: SelfieBackdropId,
  snapshotImg: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 24);
  ctx.clip();

  if (backdrop === 'live_3d' && snapshotImg) {
    drawCoverImage(ctx, snapshotImg, x, y, w, h);
    // Subtle dark vignette for crisp foreground contrast
    ctx.fillStyle = 'rgba(9, 9, 11, 0.18)';
    ctx.fillRect(x, y, w, h);
  } else if (backdrop === 'service_bay') {
    // Cel-shaded industrial concrete garage + hazard floor stripe
    ctx.fillStyle = '#334155';
    ctx.fillRect(x, y, w, h * 0.62);
    ctx.fillStyle = '#475569';
    ctx.fillRect(x, y + h * 0.62, w, h * 0.38);

    // Concrete wall blocks
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    for (let gy = y + 70; gy < y + h * 0.62; gy += 76) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }

    // Roll-up steel door ribs on left
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x + 48, y + 40, w * 0.42, h * 0.56);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 48, y + 40, w * 0.42, h * 0.56);
    for (let ry = y + 84; ry < y + h * 0.6; ry += 42) {
      ctx.beginPath();
      ctx.moveTo(x + 48, ry);
      ctx.lineTo(x + 48 + w * 0.42, ry);
      ctx.stroke();
    }

    // Yellow/black safety stripe along floor edge
    const stripeY = y + h * 0.62;
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x, stripeY - 12, w, 24);
    ctx.fillStyle = '#09090b';
    for (let sx = x - 40; sx < x + w + 40; sx += 56) {
      ctx.beginPath();
      ctx.moveTo(sx, stripeY - 12);
      ctx.lineTo(sx + 26, stripeY - 12);
      ctx.lineTo(sx + 10, stripeY + 12);
      ctx.lineTo(sx - 16, stripeY + 12);
      ctx.closePath();
      ctx.fill();
    }
  } else if (backdrop === 'neon_night') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, y, w, h);

    // Neon comic grid floor
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(x, y + h * 0.64, w, h * 0.36);

    // Neon sign frame on back wall
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 8;
    drawRoundedRectPath(ctx, x + 70, y + 60, w - 140, 170, 20);
    ctx.stroke();

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, x + 84, y + 74, w - 168, 142, 14);
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = `900 42px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OPEN LATE • NO WHINING', x + w / 2, y + 145);
    ctx.textAlign = 'left';
  } else {
    // Showroom wood & olive wainscoting matching DealershipScene
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(x, y, w, h * 0.36);
    ctx.fillStyle = '#6e7463';
    ctx.fillRect(x, y + h * 0.36, w, h * 0.28);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(x, y + h * 0.64, w, h * 0.36);

    // Wood plank lines
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 4;
    for (let py = y + h * 0.64; py < y + h; py += 52) {
      ctx.beginPath();
      ctx.moveTo(x, py);
      ctx.lineTo(x + w, py);
      ctx.stroke();
    }
    ctx.fillStyle = '#18181b';
    ctx.fillRect(x, y + h * 0.63, w, 14);

    // Framed shop plaques on back wall
    ctx.fillStyle = '#18181b';
    ctx.fillRect(x + 70, y + 58, 220, 118);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 70, y + 58, 220, 118);
    ctx.fillStyle = '#fbbf24';
    ctx.font = `900 22px ${FONT_FAMILY}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('CASH OR CARD', x + 94, y + 104);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 18px ${FONT_FAMILY}`;
    ctx.fillText('NO REFUNDS', x + 94, y + 138);
  }

  // Subtle comic halftone dots
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  for (let gx = x + 22; gx < x + w; gx += 34) {
    for (let gy = y + 22; gy < y + h; gy += 34) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  ctx.lineWidth = 8;
  ctx.strokeStyle = '#000000';
  drawRoundedRectPath(ctx, x, y, w, h, 24);
  ctx.stroke();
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

export async function renderSelfieComposerAsset(
  input: SelfieComposerRenderInput,
): Promise<RenderedSelfieAsset> {
  const width = 1080;
  const height = input.aspect === 'story' ? 1920 : 1080;
  const isStory = input.aspect === 'story';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas rendering is unavailable.');
  }

  const charMeta = SELFIE_CHARACTER_META[input.character];
  const poseObj =
    charMeta.poses.find((p) => p.id === input.poseId) ?? charMeta.poses[0];
  const theme = CHARACTER_THEMES[input.character];

  const [logoImg, spriteImg, snapshotImg, riderPhotoImg, avatarImg] =
    await Promise.all([
      loadCanvasImage('/brand/hard-r-cycles-logo.png'),
      loadCanvasImage(poseObj.spriteUrl),
      input.backdrop === 'live_3d' && input.liveSnapshotDataUrl
        ? loadCanvasImage(input.liveSnapshotDataUrl)
        : Promise.resolve(null),
      input.riderPhotoUrl ? loadCanvasImage(input.riderPhotoUrl) : Promise.resolve(null),
      !input.riderPhotoUrl && input.riderAvatarUrl
        ? loadCanvasImage(input.riderAvatarUrl)
        : Promise.resolve(null),
    ]);

  // 1. Character-themed outer comic frame
  ctx.fillStyle = '#fffbeb';
  ctx.fillRect(0, 0, width, height);

  ctx.lineWidth = 22;
  ctx.strokeStyle = theme.frameOuter;
  ctx.strokeRect(11, 11, width - 22, height - 22);

  ctx.lineWidth = 10;
  ctx.strokeStyle = '#000000';
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Corner character accent blocks
  ctx.fillStyle = theme.frameAccent;
  for (const [cx, cy] of [
    [24, 24],
    [width - 54, 24],
    [24, height - 54],
    [width - 54, height - 54],
  ]) {
    ctx.fillRect(cx, cy, 30, 30);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(cx, cy, 30, 30);
  }

  // 2. Top Shop Banner
  const pad = 48;
  const bannerH = isStory ? 156 : 124;
  drawComicPanel(ctx, {
    x: pad,
    y: pad,
    w: width - pad * 2,
    h: bannerH,
    r: 22,
    fill: theme.bannerBg,
    shadowOffset: 8,
  });

  if (logoImg) {
    drawContainedImage(ctx, logoImg, pad + 18, pad + 12, 168, bannerH - 24);
  } else {
    ctx.fillStyle = '#fbbf24';
    ctx.font = `900 30px ${FONT_FAMILY}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('HARD R CYCLES', pad + 24, pad + bannerH / 2);
  }

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.badgeBg;
  ctx.font = `900 ${isStory ? 22 : 19}px ${FONT_FAMILY}`;
  ctx.fillText(theme.stripLabel, pad + 206, pad + (isStory ? 56 : 48));

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${isStory ? 34 : 28}px ${FONT_FAMILY}`;
  ctx.fillText(
    `SELFIE WITH ${charMeta.displayName.toUpperCase()}`,
    pad + 206,
    pad + (isStory ? 104 : 88),
  );

  const tierLabel =
    input.character === 'dick' && input.isVip
      ? 'VIP GOLD'
      : charMeta.badgeText;
  drawBadgePill(
    ctx,
    width - pad - 245,
    pad + (isStory ? 54 : 38),
    tierLabel,
    input.character === 'dick' && input.isVip ? '#fde047' : theme.badgeBg,
    theme.badgeText,
    18,
  );

  // 3. Center Stage Backdrop Panel
  const footerH = 92;
  const footerY = height - pad - footerH;
  const stageY = pad + bannerH + 26;
  const captionText = (input.caption ?? '').trim();
  const captionAreaH = captionText ? (isStory ? 168 : 126) : 0;
  const stageH = footerY - stageY - (captionAreaH ? captionAreaH + 22 : 24);

  drawComicBackdrop(
    ctx,
    input.backdrop,
    snapshotImg,
    pad,
    stageY,
    width - pad * 2,
    stageH,
  );

  // 4. Rider Polaroid / Pass Card on Left + 2D Character Sprite on Right
  const riderDisplay = (input.riderDisplayName || 'Rider').trim().slice(0, 32);
  const socialText = (input.socialHandle || '').trim().slice(0, 32);
  const bikeText = (input.riderBikeLabel || 'Custom Sled').trim().slice(0, 38);
  const activePhoto = riderPhotoImg ?? avatarImg;

  if (isStory) {
    // Story (9:16): Stacked Rider Polaroid top-left + big Character Standee lower-right
    const cardW = 540;
    const cardH = 560;
    const cardX = pad + 44;
    const cardY = stageY + 62;

    ctx.save();
    ctx.translate(cardX + cardW / 2, cardY + cardH / 2);
    ctx.rotate(-0.035);
    drawComicPanel(ctx, {
      x: -cardW / 2,
      y: -cardH / 2,
      w: cardW,
      h: cardH,
      r: 20,
      fill: '#ffffff',
      shadowOffset: 12,
    });

    if (activePhoto) {
      ctx.save();
      drawRoundedRectPath(
        ctx,
        -cardW / 2 + 22,
        -cardH / 2 + 22,
        cardW - 44,
        cardH - 150,
        14,
      );
      ctx.clip();
      drawCoverImage(
        ctx,
        activePhoto,
        -cardW / 2 + 22,
        -cardH / 2 + 22,
        cardW - 44,
        cardH - 150,
      );
      ctx.restore();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(-cardW / 2 + 22, -cardH / 2 + 22, cardW - 44, cardH - 150);
    } else {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-cardW / 2 + 22, -cardH / 2 + 22, cardW - 44, cardH - 150);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(-cardW / 2 + 22, -cardH / 2 + 22, cardW - 44, cardH - 150);

      ctx.fillStyle = '#18181b';
      ctx.font = `900 38px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText('HARD R RIDER PASS', 0, -90);
      ctx.fillStyle = '#dc2626';
      ctx.font = `900 32px ${FONT_FAMILY}`;
      ctx.fillText(bikeText.toUpperCase(), 0, -25);
      ctx.fillStyle = '#52525b';
      ctx.font = `800 22px ${FONT_FAMILY}`;
      ctx.fillText('VERIFIED FLOOR CHECK-IN', 0, 38);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#09090b';
    ctx.font = `900 34px ${FONT_FAMILY}`;
    ctx.textBaseline = 'top';
    ctx.fillText(riderDisplay.toUpperCase(), -cardW / 2 + 26, cardH / 2 - 112);
    ctx.fillStyle = '#b45309';
    ctx.font = `800 24px ${FONT_FAMILY}`;
    ctx.fillText(socialText || bikeText, -cardW / 2 + 26, cardH / 2 - 64);
    ctx.restore();

    // Character standee on lower right
    if (spriteImg) {
      const spriteBoxX = pad + 320;
      const spriteBoxY = stageY + stageH - 760;
      const spriteBoxW = 630;
      const spriteBoxH = 740;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(
        spriteBoxX + spriteBoxW * 0.52,
        stageY + stageH - 28,
        185,
        30,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      drawContainedImage(
        ctx,
        spriteImg,
        spriteBoxX,
        spriteBoxY,
        spriteBoxW,
        spriteBoxH,
        true,
      );
    }
  } else {
    // Square (1:1): Polaroid / Pass Card left + Character Standee right
    const cardW = 410;
    const cardH = Math.min(470, stageH - 70);
    const cardX = pad + 36;
    const cardY = stageY + (stageH - cardH) / 2;

    ctx.save();
    ctx.translate(cardX + cardW / 2, cardY + cardH / 2);
    ctx.rotate(-0.04);
    drawComicPanel(ctx, {
      x: -cardW / 2,
      y: -cardH / 2,
      w: cardW,
      h: cardH,
      r: 20,
      fill: '#ffffff',
      shadowOffset: 10,
    });

    if (activePhoto) {
      ctx.save();
      drawRoundedRectPath(
        ctx,
        -cardW / 2 + 18,
        -cardH / 2 + 18,
        cardW - 36,
        cardH - 126,
        12,
      );
      ctx.clip();
      drawCoverImage(
        ctx,
        activePhoto,
        -cardW / 2 + 18,
        -cardH / 2 + 18,
        cardW - 36,
        cardH - 126,
      );
      ctx.restore();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(-cardW / 2 + 18, -cardH / 2 + 18, cardW - 36, cardH - 126);
    } else {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-cardW / 2 + 18, -cardH / 2 + 18, cardW - 36, cardH - 126);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(-cardW / 2 + 18, -cardH / 2 + 18, cardW - 36, cardH - 126);

      ctx.fillStyle = '#18181b';
      ctx.font = `900 28px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText('RIDER SHOP PASS', 0, -68);
      ctx.fillStyle = '#dc2626';
      ctx.font = `900 24px ${FONT_FAMILY}`;
      ctx.fillText(bikeText.toUpperCase(), 0, -14);
      ctx.fillStyle = '#52525b';
      ctx.font = `800 18px ${FONT_FAMILY}`;
      ctx.fillText('SSO FLOOR CHECK-IN', 0, 38);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#09090b';
    ctx.font = `900 28px ${FONT_FAMILY}`;
    ctx.textBaseline = 'top';
    ctx.fillText(riderDisplay.toUpperCase(), -cardW / 2 + 22, cardH / 2 - 96);
    ctx.fillStyle = '#b45309';
    ctx.font = `800 20px ${FONT_FAMILY}`;
    ctx.fillText(socialText || bikeText, -cardW / 2 + 22, cardH / 2 - 54);
    ctx.restore();

    // Character standee on right
    if (spriteImg) {
      const spriteBoxX = pad + 440;
      const spriteBoxY = stageY + 28;
      const spriteBoxW = width - pad * 2 - 460;
      const spriteBoxH = stageH - 46;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(
        spriteBoxX + spriteBoxW * 0.5,
        stageY + stageH - 22,
        155,
        24,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      drawContainedImage(
        ctx,
        spriteImg,
        spriteBoxX,
        spriteBoxY,
        spriteBoxW,
        spriteBoxH,
        true,
      );
    }
  }

  // 5. Optional Caption Speech Strip
  if (captionText && captionAreaH > 0) {
    const capY = stageY + stageH + 18;
    drawComicPanel(ctx, {
      x: pad,
      y: capY,
      w: width - pad * 2,
      h: captionAreaH,
      r: 20,
      fill: '#ffffff',
      shadowOffset: 8,
    });
    ctx.fillStyle = '#09090b';
    ctx.font = `900 ${isStory ? 34 : 28}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'top';
    const lines = wrapLines(ctx, `"${captionText}"`, width - pad * 2 - 52);
    const lh = isStory ? 44 : 36;
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, pad + 26, capY + 22 + idx * lh);
    });
  }

  // 6. Bottom Watermark Bar
  drawComicPanel(ctx, {
    x: pad,
    y: footerY,
    w: width - pad * 2,
    h: footerH,
    r: 18,
    fill: '#18181b',
    shadowOffset: 8,
  });

  ctx.fillStyle = '#fbbf24';
  ctx.font = `900 28px ${FONT_FAMILY}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('HARDRCYCLES.COM', pad + 26, footerY + footerH / 2);

  ctx.fillStyle = '#f4f4f5';
  ctx.font = `800 21px ${FONT_FAMILY}`;
  const rightFooter = `SELFIE CONTEST • ${poseObj.label.toUpperCase()}`;
  const rw = ctx.measureText(rightFooter).width;
  ctx.fillText(rightFooter, width - pad - 26 - rw, footerY + footerH / 2);

  const pngBlob = await canvasToBlob(canvas, 'image/png');
  let uploadBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  if (uploadBlob.size > MAX_CONTEST_UPLOAD_BYTES) {
    uploadBlob = await canvasToBlob(canvas, 'image/jpeg', 0.78);
  }
  const previewDataUrl = canvas.toDataURL('image/png');
  const filename = `hard-r-selfie-${input.character}-${input.aspect}.png`;

  return {
    previewDataUrl,
    pngBlob,
    uploadBlob,
    uploadMime: 'image/jpeg',
    filename,
  };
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
