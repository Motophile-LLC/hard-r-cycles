import crypto from 'node:crypto';
import type { SocialDispatchStatus, SocialPlatformId } from '@/features/skit-madlibs/types';

export type Content360Platform = 'youtube' | 'facebook' | 'instagram' | 'tiktok';

export const DEFAULT_CONTENT360_BASE_URL = 'https://app.content360.io/os';

export const DEFAULT_HARDR_ACCOUNT_IDS: Record<Content360Platform, number> = {
  youtube: 232265,
  facebook: 232272,
  instagram: 232273,
  tiktok: 232271,
};

/** Motophile LLC account IDs that must NEVER be targeted by Hard R Cycles automation. */
export const BLOCKED_MOTOPHILE_ACCOUNT_IDS = new Set<number>([
  157137, 157140, 157145, 157155, 232250,
]);

const SINGLE_UPLOAD_MAX_BYTES = 9 * 1024 * 1024;
const CHUNK_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_REMOTE_MEDIA_BYTES = 50 * 1024 * 1024;

export interface Content360Config {
  baseUrl: string;
  workspaceId: string;
  accessToken: string;
  webhookSecret: string;
  apiBase: string;
  dashboardUrl: string;
  accounts: Record<Content360Platform, number>;
}

function parseAccountId(envValue: string | undefined, platform: Content360Platform): number {
  const fallback = DEFAULT_HARDR_ACCOUNT_IDS[platform];
  const parsed = envValue && envValue.trim() ? Number(envValue.trim()) : fallback;
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid Content360 account ID configured for ${platform}.`);
  }
  if (BLOCKED_MOTOPHILE_ACCOUNT_IDS.has(parsed)) {
    throw new Error(
      `SAFETY BLOCK: Content360 account ID ${parsed} (${platform}) belongs to Motophile LLC and is blocked.`,
    );
  }
  return parsed;
}

export function isContent360Configured(): boolean {
  return Boolean(
    process.env.CONTENT360_WORKSPACE_ID?.trim() &&
      process.env.CONTENT360_ACCESS_TOKEN?.trim(),
  );
}

export function getContent360Config(): Content360Config {
  const baseUrl = (
    process.env.CONTENT360_BASE_URL?.trim() || DEFAULT_CONTENT360_BASE_URL
  ).replace(/\/+$/, '');
  const workspaceId = process.env.CONTENT360_WORKSPACE_ID?.trim() || '';
  const accessToken = process.env.CONTENT360_ACCESS_TOKEN?.trim() || '';
  const webhookSecret = process.env.CONTENT360_WEBHOOK_SECRET?.trim() || '';

  if (!workspaceId || !accessToken) {
    throw new Error(
      'Content360 API is not configured (set CONTENT360_WORKSPACE_ID and CONTENT360_ACCESS_TOKEN).',
    );
  }

  return {
    baseUrl,
    workspaceId,
    accessToken,
    webhookSecret,
    apiBase: `${baseUrl}/api/${workspaceId}`,
    dashboardUrl: `${baseUrl}/${workspaceId}/posts`,
    accounts: {
      youtube: parseAccountId(process.env.CONTENT360_ACCOUNT_YOUTUBE, 'youtube'),
      facebook: parseAccountId(process.env.CONTENT360_ACCOUNT_FACEBOOK, 'facebook'),
      instagram: parseAccountId(process.env.CONTENT360_ACCOUNT_INSTAGRAM, 'instagram'),
      tiktok: parseAccountId(process.env.CONTENT360_ACCOUNT_TIKTOK, 'tiktok'),
    },
  };
}

export function getContent360AccountSummary(): Array<{
  platform: Content360Platform;
  label: string;
  handle: string;
}> {
  return [
    { platform: 'youtube', label: 'Hard R Cycles', handle: '@hardrcycles' },
    { platform: 'facebook', label: 'Hard R Cycles', handle: 'Facebook Page' },
    { platform: 'instagram', label: 'hardrcycles', handle: '@hardrcycles' },
    { platform: 'tiktok', label: 'Hard R Cycles', handle: '@hard.r.cycles' },
  ];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function textToMixpostHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<div>${escapeHtml(line)}</div>`)
    .join('');
}

async function content360FetchJson(
  config: Content360Config,
  relPath: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; json: Record<string, unknown>; text: string }> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${config.accessToken}`);
  headers.set('Accept', 'application/json');

  const res = await fetch(`${config.apiBase}${relPath}`, {
    ...init,
    headers,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    const parsed = text ? (JSON.parse(text) as unknown) : {};
    json = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json, text };
}

function unwrapData(json: Record<string, unknown>): Record<string, unknown> {
  if (json.data && typeof json.data === 'object' && !Array.isArray(json.data)) {
    return json.data as Record<string, unknown>;
  }
  return json;
}

export interface UploadedContent360Media {
  id: number;
  uuid: string | null;
  isVideo: boolean;
  mimeType: string;
  url: string | null;
}

function guessFilenameFromUrl(mediaUrl: string, mimeType: string): string {
  try {
    const u = new URL(mediaUrl);
    const base = u.pathname.split('/').filter(Boolean).pop();
    if (base && /\.[a-z0-9]{2,5}$/i.test(base)) {
      return base.replace(/[^a-zA-Z0-9._-]/g, '_');
    }
  } catch {
    // Ignore malformed URL fallback
  }
  if (mimeType.startsWith('video/')) return 'hardr-video.mp4';
  if (mimeType === 'image/png') return 'hardr-image.png';
  if (mimeType === 'image/webp') return 'hardr-image.webp';
  return 'hardr-image.jpg';
}

export async function uploadRemoteMediaToContent360(
  mediaUrl: string,
): Promise<UploadedContent360Media> {
  const trimmed = mediaUrl.trim();
  if (!/^https:\/\//i.test(trimmed)) {
    throw new Error('mediaUrl must use https:// for Content360 remote media upload.');
  }

  const config = getContent360Config();
  const downloadRes = await fetch(trimmed);
  if (!downloadRes.ok) {
    throw new Error(`Failed to fetch remote media (${downloadRes.status}).`);
  }

  const contentTypeHeader = downloadRes.headers.get('content-type') || '';
  const mimeType = contentTypeHeader.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const isVideo = mimeType.startsWith('video/') || /\.(mp4|mov|m4v)(\?|$)/i.test(trimmed);
  const resolvedMime =
    mimeType === 'application/octet-stream' && isVideo ? 'video/mp4' : mimeType;

  const arrayBuf = await downloadRes.arrayBuffer();
  if (arrayBuf.byteLength === 0) {
    throw new Error('Remote media file is empty.');
  }
  if (arrayBuf.byteLength > MAX_REMOTE_MEDIA_BYTES) {
    throw new Error(
      `Remote media exceeds 50 MB server upload limit (${(arrayBuf.byteLength / (1024 * 1024)).toFixed(1)} MB). Use D:\\HardRToons\\tools\\publish-content360.mjs for large local videos.`,
    );
  }

  const buffer = Buffer.from(arrayBuf);
  const filename = guessFilenameFromUrl(trimmed, resolvedMime);
  let uploaded: Record<string, unknown>;

  if (buffer.length <= SINGLE_UPLOAD_MAX_BYTES) {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: resolvedMime }), filename);
    const res = await content360FetchJson(config, '/media', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      throw new Error(`Content360 POST /media failed (${res.status}): ${res.text.slice(0, 300)}`);
    }
    uploaded = unwrapData(res.json);
  } else {
    const totalChunks = Math.ceil(buffer.length / CHUNK_SIZE_BYTES);
    const initRes = await content360FetchJson(config, '/media/chunked/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename,
        mime_type: resolvedMime,
        file_size: buffer.length,
        total_chunks: totalChunks,
      }),
    });
    if (!initRes.ok) {
      throw new Error(
        `Content360 chunked upload initiate failed (${initRes.status}): ${initRes.text.slice(0, 300)}`,
      );
    }
    const initData = unwrapData(initRes.json);
    const uploadUuid = String(initData.upload_uuid ?? initData.uuid ?? '');
    if (!uploadUuid) {
      throw new Error('Content360 chunked upload did not return upload_uuid.');
    }

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE_BYTES;
      const end = Math.min(start + CHUNK_SIZE_BYTES, buffer.length);
      const form = new FormData();
      form.append(
        'chunk',
        new Blob([buffer.subarray(start, end)], { type: resolvedMime }),
        filename,
      );
      form.append('chunk_index', String(i));
      form.append('total_chunks', String(totalChunks));

      const chunkRes = await content360FetchJson(
        config,
        `/media/chunked/${encodeURIComponent(uploadUuid)}`,
        { method: 'POST', body: form },
      );
      if (!chunkRes.ok) {
        throw new Error(
          `Content360 chunk ${i + 1}/${totalChunks} failed (${chunkRes.status}).`,
        );
      }
    }

    const completeRes = await content360FetchJson(
      config,
      `/media/chunked/${encodeURIComponent(uploadUuid)}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename }),
      },
    );
    if (!completeRes.ok) {
      throw new Error(
        `Content360 chunked upload complete failed (${completeRes.status}).`,
      );
    }
    uploaded = unwrapData(completeRes.json);
  }

  const mediaId = Number(uploaded.id);
  if (!Number.isFinite(mediaId) || mediaId <= 0) {
    throw new Error('Content360 media upload did not return a numeric media id.');
  }

  if (uploaded.is_processing === true) {
    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      const poll = await content360FetchJson(config, `/media/${mediaId}`);
      if (!poll.ok) continue;
      const data = unwrapData(poll.json);
      if (data.is_processing !== true) {
        uploaded = data;
        break;
      }
    }
  }

  return {
    id: mediaId,
    uuid: typeof uploaded.uuid === 'string' ? uploaded.uuid : null,
    isVideo: Boolean(uploaded.is_video ?? isVideo),
    mimeType: typeof uploaded.mime_type === 'string' ? uploaded.mime_type : resolvedMime,
    url: typeof uploaded.url === 'string' ? uploaded.url : null,
  };
}

export interface CreateContent360PostInput {
  platforms: Content360Platform[];
  baseCaption: string;
  platformCaptions?: Partial<Record<Content360Platform, string>>;
  youtubeTitle?: string;
  youtubeTags?: string[];
  mediaId: number | null;
  isVideo: boolean;
  mode: 'draft' | 'live';
  scheduleDate?: string;
  scheduleTime?: string;
  timezone?: string;
}

export interface CreateContent360PostResult {
  ok: boolean;
  httpStatus: number;
  postId: string | null;
  postUuid: string | null;
  status: string;
  dashboardUrl: string;
  raw: Record<string, unknown>;
}

export async function createContent360Post(
  input: CreateContent360PostInput,
): Promise<CreateContent360PostResult> {
  const config = getContent360Config();
  const uniquePlatforms = Array.from(new Set(input.platforms));
  const accountIds = uniquePlatforms.map((p) => {
    const id = config.accounts[p];
    if (BLOCKED_MOTOPHILE_ACCOUNT_IDS.has(id)) {
      throw new Error(`SAFETY BLOCK: Refusing to target Motophile account ID ${id}.`);
    }
    return id;
  });

  if (accountIds.length === 0) {
    throw new Error('At least one allowed Hard R Cycles Content360 platform is required.');
  }

  const postType = input.isVideo ? 'reel' : 'post';
  const mediaList = input.mediaId !== null ? [input.mediaId] : [];
  const tiktokId = config.accounts.tiktok;
  const fallbackTitle =
    input.baseCaption.split(/\r?\n/).find((l) => l.trim())?.trim() || 'Hard R Cycles';
  const youtubeTitle = (input.youtubeTitle?.trim() || fallbackTitle).slice(0, 100);

  const options = {
    facebook_page: {
      type: postType,
      share_to_story: false,
      loop_count: 0,
      livestream_title: null,
    },
    instagram: {
      type: postType,
      collaborators: [],
      share_to_story: false,
      is_trial_reel: false,
      trial_graduation_strategy: 'MANUAL',
    },
    youtube: {
      type: 'video',
      title: youtubeTitle,
      status: 'public',
      made_for_kids: false,
      loop_count: 0,
      tags: input.youtubeTags ?? [],
    },
    tiktok: {
      privacy_level: {
        'account-0': null,
        [`account-${tiktokId}`]: 'PUBLIC_TO_EVERYONE',
      },
      allow_comments: {
        'account-0': false,
        [`account-${tiktokId}`]: true,
      },
      allow_duet: {
        'account-0': false,
        [`account-${tiktokId}`]: true,
      },
      allow_stitch: {
        'account-0': false,
        [`account-${tiktokId}`]: true,
      },
      is_aigc: {
        'account-0': false,
        [`account-${tiktokId}`]: false,
      },
      content_disclosure: {
        'account-0': false,
        [`account-${tiktokId}`]: false,
      },
      brand_organic_toggle: {
        'account-0': false,
        [`account-${tiktokId}`]: false,
      },
      brand_content_toggle: {
        'account-0': false,
        [`account-${tiktokId}`]: false,
      },
    },
  };

  const versions: Array<Record<string, unknown>> = [
    {
      account_id: 0,
      is_original: true,
      content: [
        {
          body: textToMixpostHtml(input.baseCaption),
          media: mediaList,
        },
      ],
      options,
    },
  ];

  for (const p of uniquePlatforms) {
    const override = input.platformCaptions?.[p];
    if (override && override.trim() && override.trim() !== input.baseCaption.trim()) {
      versions.push({
        account_id: config.accounts[p],
        is_original: false,
        content: [
          {
            body: textToMixpostHtml(override.trim()),
            media: mediaList,
          },
        ],
        options: {},
      });
    }
  }

  const isScheduled =
    input.mode === 'live' && Boolean(input.scheduleDate && input.scheduleTime);
  const payload: Record<string, unknown> = {
    accounts: accountIds,
    schedule: isScheduled,
    schedule_now: input.mode === 'live' && !isScheduled,
    versions,
  };
  if (isScheduled) {
    payload.date = input.scheduleDate;
    payload.time = input.scheduleTime;
    payload.timezone = input.timezone || 'America/Chicago';
  }

  const res = await content360FetchJson(config, '/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = unwrapData(res.json);
  return {
    ok: res.ok,
    httpStatus: res.status,
    postId: data.id !== undefined && data.id !== null ? String(data.id) : null,
    postUuid: typeof data.uuid === 'string' ? data.uuid : null,
    status: typeof data.status === 'string' ? data.status : input.mode,
    dashboardUrl: config.dashboardUrl,
    raw: res.json,
  };
}

export function isContent360Platform(platform: SocialPlatformId): platform is Content360Platform {
  return (
    platform === 'youtube' ||
    platform === 'facebook' ||
    platform === 'instagram' ||
    platform === 'tiktok'
  );
}

export function verifyContent360WebhookRequest(
  rawBody: Buffer,
  headers: Headers,
): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.CONTENT360_WEBHOOK_SECRET?.trim() || '';
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'CONTENT360_WEBHOOK_SECRET is not configured.',
    };
  }

  const providedRaw =
    headers.get('x-signature')?.trim() ||
    headers.get('x-mixpost-signature')?.trim() ||
    '';
  if (!providedRaw) {
    return {
      ok: false,
      status: 401,
      error: 'Missing webhook signature header.',
    };
  }

  const providedHex = providedRaw.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) {
    return {
      ok: false,
      status: 401,
      error: 'Malformed webhook signature.',
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid webhook signature.',
    };
  }

  return { ok: true };
}

export interface ParsedContent360WebhookEvent {
  eventType: string;
  postId: string | null;
  postUuid: string | null;
  nextDispatchStatus: SocialDispatchStatus | null;
  externalUrls: Record<string, string>;
  errors: Record<string, unknown>;
}

export function parseContent360WebhookEvent(
  payload: unknown,
): ParsedContent360WebhookEvent {
  const root =
    payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const eventType = typeof root.event === 'string' ? root.event.trim().toLowerCase() : 'unknown';
  const data =
    root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root;

  const postId = data.id !== undefined && data.id !== null ? String(data.id) : null;
  const postUuid = typeof data.uuid === 'string' && data.uuid.trim() ? data.uuid.trim() : null;

  let nextDispatchStatus: SocialDispatchStatus | null = null;
  if (eventType === 'post.published') nextDispatchStatus = 'published';
  else if (eventType === 'post.publishing_failed') nextDispatchStatus = 'failed';
  else if (eventType === 'post.scheduled') nextDispatchStatus = 'queued';
  else if (eventType === 'post.deleted') nextDispatchStatus = 'failed';

  const externalUrls: Record<string, string> = {};
  const errors: Record<string, unknown> = {};
  if (Array.isArray(data.accounts)) {
    for (const acc of data.accounts) {
      if (!acc || typeof acc !== 'object') continue;
      const rec = acc as Record<string, unknown>;
      const provider = typeof rec.provider === 'string' ? rec.provider : String(rec.id ?? 'unknown');
      const normalizedKey = provider === 'facebook_page' ? 'facebook' : provider;
      if (typeof rec.external_url === 'string' && rec.external_url.trim()) {
        externalUrls[normalizedKey] = rec.external_url.trim();
      }
      if (Array.isArray(rec.errors) && rec.errors.length > 0) {
        errors[normalizedKey] = rec.errors;
      }
    }
  }

  return {
    eventType,
    postId,
    postUuid,
    nextDispatchStatus,
    externalUrls,
    errors,
  };
}
