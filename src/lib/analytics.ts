export const FLAT_RATE_MASTER_REF_CODE = 'ZUPH9BXM';

export const FLAT_RATE_MASTER_REFERRAL_URL =
  'https://app.motophileusa.com/sign-up?ref=ZUPH9BXM';

export type ShopAnalyticsEventName =
  | 'poster_open_flatratemaster'
  | 'poster_click_flatratemaster'
  | 'deep_link_landed'
  | 'atlas_open'
  | 'atlas_checkin'
  | 'diagnostic_decode'
  | 'diagnostic_frm_handoff'
  | 'roast_card_open'
  | 'roast_card_share'
  | 'selfie_station_open'
  | 'selfie_gate_blocked'
  | 'selfie_v_circle_opt_in'
  | 'selfie_download_share'
  | 'selfie_contest_submit'
  | 'selfie_contest_vote'
  | 'skit_tv_open'
  | 'skit_blank_submit'
  | 'skit_vote'
  | 'episode_archive_view'
  | 'stunt_lot_enter'
  | 'stunt_run_complete'
  | 'stunt_model_fallback';

/**
 * Builds the tracked Flat Rate Master partner referral URL (`ref=ZUPH9BXM`),
 * optionally appending a sanitized 17-character alphanumeric VIN query param.
 */
export function buildFlatRateMasterReferralUrl(vin?: string): string {
  const url = new URL(FLAT_RATE_MASTER_REFERRAL_URL);
  url.searchParams.set('ref', FLAT_RATE_MASTER_REF_CODE);

  if (vin) {
    const normalized = vin.trim().replace(/[\s-]+/g, '').toUpperCase();
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(normalized)) {
      url.searchParams.set('vin', normalized);
    }
  }

  return url.toString();
}

export type ShopAnalyticsMetadata = Record<
  string,
  string | number | boolean | null | undefined
>;

/**
 * Emits a lightweight analytics custom DOM event and non-blocking POST beacon
 * to `/api/events` (silently tolerating offline or pre-migration environments).
 */
export function trackShopEvent(
  eventName: ShopAnalyticsEventName,
  metadata?: ShopAnalyticsMetadata,
  authToken?: string,
): void {
  if (typeof window === 'undefined') return;

  const cleanMetadata: Record<string, string | number | boolean | null> = {};
  if (metadata) {
    for (const [key, value] of Object.entries(metadata)) {
      if (value !== undefined) {
        cleanMetadata[key] = value;
      }
    }
  }

  window.dispatchEvent(
    new CustomEvent('hardr:analytics', {
      detail: {
        eventName,
        metadata: cleanMetadata,
        ts: Date.now(),
      },
    }),
  );

  fetch('/api/events', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify({
      eventName,
      metadata: cleanMetadata,
    }),
    keepalive: true,
  }).catch(() => undefined);
}
