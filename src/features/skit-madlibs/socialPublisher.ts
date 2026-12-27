import type {
  SocialChannelId,
  SocialDispatchStatus,
  SocialPlatformId,
} from './types';

export interface OfficialChannelProfile {
  channel: SocialChannelId;
  displayName: string;
  handle: string;
  defaultPlatform: SocialPlatformId;
  voiceNote: string;
}

export const OFFICIAL_CHANNELS: Record<SocialChannelId, OfficialChannelProfile> = {
  hardrcycles: {
    channel: 'hardrcycles',
    displayName: 'Hard R Cycles',
    handle: '@HardRCycles',
    defaultPlatform: 'youtube',
    voiceNote: 'Single official brand account across YouTube, Instagram, TikTok, Facebook & X',
  },
  // Legacy voice aliases kept for historical public.social_dispatch_queue rows;
  // all live/dry-run dispatch routes through @HardRCycles.
  dick: {
    channel: 'dick',
    displayName: "Dick's Garage Counter",
    handle: '@HardRCycles',
    defaultPlatform: 'x',
    voiceNote: 'Legacy alias — grumpy shop roasts posted on @HardRCycles',
  },
  v: {
    channel: 'v',
    displayName: "V's Showroom Floor",
    handle: '@HardRCycles',
    defaultPlatform: 'instagram',
    voiceNote: 'Legacy alias — apparel drops & selfies posted on @HardRCycles',
  },
  scooter: {
    channel: 'scooter',
    displayName: "Scooter's Parts Shelf",
    handle: '@HardRCycles',
    defaultPlatform: 'tiktok',
    voiceNote: 'Legacy alias — apprentice chaos posted on @HardRCycles',
  },
};

const BOOTH_DISPLAY_LABELS: Record<'scooter' | 'v' | 'dick', string> = {
  scooter: "Scooter's Parts Shelf",
  v: "V's Showroom Floor",
  dick: "Dick's Garage Counter",
};

export interface SocialDraftItem {
  channel_handle: SocialChannelId;
  platform: SocialPlatformId;
  caption: string;
  deep_link_url: string;
  media_url: string | null;
}

export interface BuildSocialBatchInput {
  sourceType: 'episode_drop' | 'selfie_winner' | 'manual';
  sourceId?: string | null;
  title: string;
  summary: string;
  writers?: string[];
  dropSku?: string | null;
  selfieWinnerHandle?: string | null;
  selfieCharacter?: 'scooter' | 'v' | 'dick';
  mediaUrl?: string | null;
  siteUrl?: string;
}

function cleanSiteBase(siteUrl?: string): string {
  const raw = (siteUrl || 'https://hardrcycles.com').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(raw) ? raw : 'https://hardrcycles.com';
}

function clampCaption(text: string, platform: SocialPlatformId): string {
  const limit = platform === 'x' ? 280 : 2200;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= limit) return cleaned;
  return `${cleaned.slice(0, limit - 3).trim()}...`;
}

export function buildOfficialSocialBatch(
  input: BuildSocialBatchInput,
): SocialDraftItem[] {
  const baseUrl = cleanSiteBase(input.siteUrl);
  const mediaUrl =
    input.mediaUrl && /^https?:\/\//i.test(input.mediaUrl.trim())
      ? input.mediaUrl.trim()
      : null;

  if (input.sourceType === 'selfie_winner') {
    const winner = input.selfieWinnerHandle?.trim() || '@Rider';
    const boothChar = input.selfieCharacter ?? 'scooter';
    const boothLabel = BOOTH_DISPLAY_LABELS[boothChar];
    const selfieLink = `${baseUrl}/?dept=selfies&character=${boothChar}&ref=${boothChar}`;

    return [
      {
        channel_handle: 'hardrcycles',
        platform: 'instagram',
        deep_link_url: selfieLink,
        media_url: mediaUrl,
        caption: clampCaption(
          `New Shop Wall Selfie Winner: congrats ${winner} on taking "${input.title}" in the ${boothLabel} booth! Step onto the 3D floor & enter next cycle: ${selfieLink}`,
          'instagram',
        ),
      },
      {
        channel_handle: 'hardrcycles',
        platform: 'x',
        deep_link_url: selfieLink,
        media_url: mediaUrl,
        caption: clampCaption(
          `Congrats ${winner} on winning "${input.title}" in the ${boothLabel} booth! Snap yours in the 3D shop: ${selfieLink}`,
          'x',
        ),
      },
    ];
  }

  const writersText =
    input.writers && input.writers.length > 0
      ? `Written by ${input.writers.slice(0, 4).join(', ')}`
      : 'Written by the Hard R community';
  const dropQuery = input.dropSku
    ? `dept=apparel&drop=${encodeURIComponent(input.dropSku)}`
    : 'dept=skit';

  const deepLinks = {
    youtube: `${baseUrl}/?${dropQuery}`,
    instagram: input.dropSku
      ? `${baseUrl}/?dept=apparel&drop=${encodeURIComponent(input.dropSku)}&ref=v`
      : `${baseUrl}/?dept=apparel&ref=v`,
    tiktok: `${baseUrl}/?dept=skit&ref=scooter`,
    x: `${baseUrl}/?dept=skit&ref=dick`,
  };

  return [
    {
      channel_handle: 'hardrcycles',
      platform: 'youtube',
      deep_link_url: deepLinks.youtube,
      media_url: mediaUrl,
      caption: clampCaption(
        `NEW EPISODE: "${input.title}" — ${writersText}! ${input.summary} Watch on Shop TV & write next week's skit with Dick, V & Scooter: ${deepLinks.youtube}`,
        'youtube',
      ),
    },
    {
      channel_handle: 'hardrcycles',
      platform: 'instagram',
      deep_link_url: deepLinks.instagram,
      media_url: mediaUrl,
      caption: clampCaption(
        `Fresh episode premiere: "${input.title}" (${writersText}). Walk the 3D showroom racks & Shop TV with Dick, V & Scooter: ${deepLinks.instagram}`,
        'instagram',
      ),
    },
    {
      channel_handle: 'hardrcycles',
      platform: 'tiktok',
      deep_link_url: deepLinks.tiktok,
      media_url: mediaUrl,
      caption: clampCaption(
        `*POP!* We turned ${writersText}'s jokes into "${input.title}"! Help Scooter, Dick & V write next week's episode on Shop TV: ${deepLinks.tiktok}`,
        'tiktok',
      ),
    },
    {
      channel_handle: 'hardrcycles',
      platform: 'x',
      deep_link_url: deepLinks.x,
      media_url: mediaUrl,
      caption: clampCaption(
        `"${input.title}" is live. ${writersText} somehow made it past HR. Write next week's gag or quit loitering: ${deepLinks.x}`,
        'x',
      ),
    },
  ];
}

export interface OfficialDispatchAttemptResult {
  item: SocialDraftItem;
  status: SocialDispatchStatus;
  external_post_id: string | null;
  provider_response: Record<string, unknown>;
}

export async function executeOfficialSocialDispatch(
  drafts: SocialDraftItem[],
  mode: 'dry_run' | 'live',
): Promise<OfficialDispatchAttemptResult[]> {
  const apiUrl = process.env.SOCIAL_PUBLISHER_API_URL?.trim() || '';
  const apiKey = process.env.SOCIAL_PUBLISHER_API_KEY?.trim() || '';

  const results: OfficialDispatchAttemptResult[] = [];

  for (const item of drafts) {
    const validDeepLink = /^https?:\/\/\S+$/i.test(item.deep_link_url);
    const maxLen = item.platform === 'x' ? 280 : 2200;
    const withinBudget =
      item.caption.trim().length >= 3 && item.caption.trim().length <= maxLen;

    if (!validDeepLink || !withinBudget) {
      results.push({
        item,
        status: 'failed',
        external_post_id: null,
        provider_response: {
          mode,
          validDeepLink,
          withinBudget,
          charCount: item.caption.length,
          error: 'Draft failed deep-link URL or character budget validation.',
        },
      });
      continue;
    }

    if (mode === 'dry_run') {
      results.push({
        item,
        status: 'dry_run_ok',
        external_post_id: `dryrun-${item.channel_handle}-${item.platform}-${Date.now().toString(36)}`,
        provider_response: {
          mode: 'dry_run',
          validated: true,
          channel: OFFICIAL_CHANNELS[item.channel_handle].handle,
          platform: item.platform,
          charCount: item.caption.length,
          deepLinkUrl: item.deep_link_url,
        },
      });
      continue;
    }

    // Live Official Publishing API dispatch (configured via SOCIAL_PUBLISHER_API_URL + API_KEY)
    if (!apiUrl || !apiKey) {
      results.push({
        item,
        status: 'failed',
        external_post_id: null,
        provider_response: {
          mode: 'live',
          error:
            'Official publishing API credentials not configured (set SOCIAL_PUBLISHER_API_URL and SOCIAL_PUBLISHER_API_KEY). Run Dry Run or connect official scheduler API first.',
        },
      });
      continue;
    }

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          channel: OFFICIAL_CHANNELS[item.channel_handle].handle,
          platform: item.platform,
          caption: item.caption,
          deepLinkUrl: item.deep_link_url,
          mediaUrl: item.media_url,
        }),
      });
      const rawJson = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!res.ok) {
        results.push({
          item,
          status: 'failed',
          external_post_id: null,
          provider_response: {
            mode: 'live',
            httpStatus: res.status,
            response: rawJson,
          },
        });
      } else {
        const postId =
          typeof rawJson.id === 'string'
            ? rawJson.id
            : typeof rawJson.postId === 'string'
              ? rawJson.postId
              : `ext-${Date.now().toString(36)}`;
        results.push({
          item,
          status: 'queued',
          external_post_id: postId,
          provider_response: {
            mode: 'live',
            httpStatus: res.status,
            response: rawJson,
          },
        });
      }
    } catch (err) {
      results.push({
        item,
        status: 'failed',
        external_post_id: null,
        provider_response: {
          mode: 'live',
          error: err instanceof Error ? err.message : 'Network error calling official API.',
        },
      });
    }
  }

  return results;
}
