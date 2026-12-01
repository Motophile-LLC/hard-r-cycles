import { withSpriteVersion } from '../../utils/spriteVersion';
import type {
  ArBikePropId,
  ArSceneConfig,
  CharacterSelfieEntry,
  SelfieBackdropId,
  SelfieCharacterId,
  SelfieGateEvaluation,
  SelfieGateStatusSummary,
  SelfiePoseOption,
  SelfieSocialPlatform,
} from './types';

export interface SelfieCharacterMeta {
  id: SelfieCharacterId;
  displayName: string;
  roleTitle: string;
  portraitSrc: string;
  lockedPortraitSrc: string;
  accentHex: string;
  badgeText: string;
  frameTagline: string;
  poses: SelfiePoseOption[];
  captionPresets: string[];
}

export const SELFIE_CHARACTER_META: Record<SelfieCharacterId, SelfieCharacterMeta> = {
  scooter: {
    id: 'scooter',
    displayName: 'Scooter',
    roleTitle: 'Shop Apprentice',
    portraitSrc: withSpriteVersion('/sprites/portraits/scooter-hyped.png'),
    lockedPortraitSrc: withSpriteVersion('/sprites/portraits/scooter-pop.png'),
    accentHex: '#38bdf8',
    badgeText: 'OPEN • SSO',
    frameTagline: '10MM STILL MISSING',
    poses: [
      {
        id: 'parts-pitch',
        label: 'Hyped Parts Pitch',
        spriteUrl: withSpriteVersion('/sprites/characters/scooter/parts-pitch.png'),
      },
      {
        id: 'sweeping',
        label: 'Sweeping Floor',
        spriteUrl: withSpriteVersion('/sprites/characters/scooter/sweeping.png'),
      },
      {
        id: 'dropped-it',
        label: 'Dropped Torque Wrench',
        spriteUrl: withSpriteVersion('/sprites/characters/scooter/dropped-it.png'),
      },
    ],
    captionPresets: [
      'Helped Scooter hunt for his missing 10mm.',
      'First round on the shop floor — zero supervision.',
      'Left Scooter alone by the Talkin Braap rack.',
    ],
  },
  v: {
    id: 'v',
    displayName: 'V',
    roleTitle: 'Apparel & Merch Boss',
    portraitSrc: withSpriteVersion('/sprites/portraits/v-smirk.png'),
    lockedPortraitSrc: withSpriteVersion('/sprites/portraits/v-eyeroll.png'),
    accentHex: '#34d399',
    badgeText: 'EXCLUSIVE CIRCLE',
    frameTagline: "V'S EXCLUSIVE CIRCLE",
    poses: [
      {
        id: 'front',
        label: 'Showroom Boss',
        spriteUrl: withSpriteVersion('/sprites/characters/v/front.png'),
      },
      {
        id: 'action',
        label: 'Rack Check',
        spriteUrl: withSpriteVersion('/sprites/characters/v/action.png'),
      },
      {
        id: 'three-quarter',
        label: 'Side Smirk',
        spriteUrl: withSpriteVersion('/sprites/characters/v/three-quarter.png'),
      },
    ],
    captionPresets: [
      "Passed the velvet rope at V's showroom racks.",
      'V approved this fit. Dick did not.',
      "Behind the counter with the real boss of Hard R.",
    ],
  },
  dick: {
    id: 'dick',
    displayName: 'Dick',
    roleTitle: 'Owner & Master Mechanic',
    portraitSrc: withSpriteVersion('/sprites/portraits/dick-stoked.png'),
    lockedPortraitSrc: withSpriteVersion('/sprites/portraits/dick-glaring.png'),
    accentHex: '#fbbf24',
    badgeText: 'VERIFIED BUYER',
    frameTagline: 'PAYING CUSTOMERS ONLY',
    poses: [
      {
        id: 'leaning',
        label: 'Counter Lean',
        spriteUrl: withSpriteVersion('/sprites/characters/dick/leaning.png'),
      },
      {
        id: 'clipboard',
        label: 'RO Clipboard Audit',
        spriteUrl: withSpriteVersion('/sprites/characters/dick/clipboard.png'),
      },
      {
        id: 'get-out',
        label: 'Get Out Point',
        spriteUrl: withSpriteVersion('/sprites/characters/dick/get-out.png'),
      },
    ],
    captionPresets: [
      'Bought the shirt. Earned 8 seconds with Dick.',
      'Dick audited my receipt before this photo.',
      'Officially off the tire-kicker list.',
    ],
  },
};

export const SELFIE_BACKDROPS: Array<{
  id: SelfieBackdropId;
  label: string;
  subtitle: string;
  imageUrl?: string;
}> = [
  {
    id: 'service_bay',
    label: 'Work Bay',
    subtitle: '2D cartoon lift & garage',
    imageUrl: withSpriteVersion('/backgrounds/interior-bay.jpg'),
  },
  {
    id: 'showroom_wood',
    label: 'Service Counter',
    subtitle: 'Illustrated shop desk',
    imageUrl: withSpriteVersion('/backgrounds/service-counter.jpg'),
  },
  {
    id: 'apparel_racks',
    label: 'Apparel Racks',
    subtitle: 'Merch racks & hat wall',
    imageUrl: withSpriteVersion('/backgrounds/apparel-racks.jpg'),
  },
  {
    id: 'parts_tv_lounge',
    label: 'Parts & Shop TV',
    subtitle: 'Atlas, TV cart & parts',
    imageUrl: withSpriteVersion('/backgrounds/parts-tv-lounge.jpg'),
  },
  {
    id: 'exterior_shop',
    label: 'Storefront',
    subtitle: 'Outside Hard R Cycles',
    imageUrl: withSpriteVersion('/backgrounds/exterior-storefront.jpg'),
  },
  {
    id: 'shop_stage',
    label: 'Wide Floor',
    subtitle: 'Full cartoon shop stage',
    imageUrl: withSpriteVersion('/backgrounds/shop-stage-wide.jpg'),
  },
  {
    id: 'lift_track_bagger',
    label: 'Track Bagger Lift',
    subtitle: 'Orange bagger on lift',
    imageUrl: withSpriteVersion('/backgrounds/lift-track-bagger.jpg'),
  },
  {
    id: 'lift_bigwheel_bagger',
    label: 'Big-Wheel Lift',
    subtitle: '26" red bagger on lift',
    imageUrl: withSpriteVersion('/backgrounds/lift-bigwheel-bagger.jpg'),
  },
  {
    id: 'lift_club_dyna',
    label: 'Club Dyna Lift',
    subtitle: 'T-bar Dyna on lift',
    imageUrl: withSpriteVersion('/backgrounds/lift-club-dyna.jpg'),
  },
  {
    id: 'live_3d',
    label: 'Live 3D Shop',
    subtitle: 'Snap current 3D floor view',
  },
  {
    id: 'neon_night',
    label: 'After Hours',
    subtitle: 'Neon midnight garage',
  },
];

export const AR_BIKE_PROPS: Array<{
  id: ArBikePropId;
  label: string;
  spriteUrl: string | null;
}> = [
  { id: 'none', label: 'No Bike', spriteUrl: null },
  {
    id: 'club-dyna',
    label: 'Club Dyna',
    spriteUrl: withSpriteVersion('/sprites/bikes/club-dyna.png'),
  },
  {
    id: 'track-bagger',
    label: 'Track Bagger',
    spriteUrl: withSpriteVersion('/sprites/bikes/track-bagger.png'),
  },
  {
    id: 'bigwheel-bagger',
    label: 'Big-Wheel',
    spriteUrl: withSpriteVersion('/sprites/bikes/bigwheel-bagger.png'),
  },
];

export const DEFAULT_AR_SCENE_CONFIG: ArSceneConfig = {
  inkStyle: 'bold',
  cutoutEnabled: true,
  mirrorCamera: true,
  characterSide: 'right',
  characterDepth: 'behind_user',
  characterScale: 1,
  userScale: 1,
  userOffsetX: 0,
  bikeProp: 'none',
};

export const SELFIE_SOCIAL_PLATFORMS: Array<{
  id: SelfieSocialPlatform;
  label: string;
}> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'x', label: 'X / Twitter' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'none', label: 'No Social Tag' },
];

export interface SelfieGateContext {
  isSignedIn: boolean;
  totalOrders: number;
  isVip: boolean;
  vCircleOptIn: boolean;
}

export function evaluateSelfieGate(
  character: SelfieCharacterId,
  ctx: SelfieGateContext,
): SelfieGateEvaluation {
  if (!ctx.isSignedIn) {
    return {
      character,
      unlocked: false,
      reason: 'unauthenticated',
      badge: 'SSO REQUIRED',
      headline: `Sign In to Snap with ${SELFIE_CHARACTER_META[character].displayName}`,
      roastLine:
        character === 'dick'
          ? "Sign in with Google or Apple first — I don't take mugshots with anonymous ghosts."
          : character === 'v'
            ? 'Sign in with Google or Apple so we know whose handle to tag if you win.'
            : 'Sign in with Google or Apple to unlock Photo Mode and submit your selfie!',
      ctaLabel: 'Sign In with Google / Apple',
    };
  }

  if (character === 'scooter') {
    return {
      character: 'scooter',
      unlocked: true,
      reason: 'open_sso',
      badge: 'OPEN • SSO',
      headline: "Scooter's Floor Cam Unlocked",
      roastLine:
        '*POP!* Yo! Step right up — just do not tell Dick I am using shop time for selfies!',
    };
  }

  if (character === 'v') {
    if (ctx.vCircleOptIn) {
      return {
        character: 'v',
        unlocked: true,
        reason: 'v_circle_opted_in',
        badge: 'EXCLUSIVE CIRCLE',
        headline: "V's Exclusive Circle Unlocked",
        roastLine:
          "Looking sharp. Step behind the velvet rope and pick your angle before Dick starts yelling.",
      };
    }

    return {
      character: 'v',
      unlocked: false,
      reason: 'v_circle_required',
      badge: 'CIRCLE OPT-IN',
      headline: "V's Exclusive Circle Only",
      roastLine:
        "Hon, V's booth is invite-only. Opt into V's Exclusive Circle on your profile to step behind the velvet rope.",
      declineRoast:
        "No pressure, hon — velvet rope stays shut. Scooter's over by the parts shelf if you still want a snap.",
      ctaLabel: "Join V's Exclusive Circle",
    };
  }

  // Dick (Paying Customer Gate)
  if (ctx.totalOrders >= 1) {
    return {
      character: 'dick',
      unlocked: true,
      reason: 'dick_verified_buyer',
      badge: ctx.isVip ? 'VIP GOLD BUYER' : 'VERIFIED BUYER',
      headline: ctx.isVip
        ? 'VIP Stash Buyer — Dick Approved'
        : 'Verified Hard R Buyer Unlocked',
      roastLine: ctx.isVip
        ? "VIP on my ledger? Alright, stand next to the counter — make it quick, I'm on the clock."
        : "You actually paid for real Hard R gear instead of kicking tires. Fine, take one picture.",
    };
  }

  return {
    character: 'dick',
    unlocked: false,
    reason: 'dick_purchase_required',
    badge: 'BUYER GATE',
    headline: 'Paying Hard R Customers Only',
    roastLine:
      "Nice try, freeloader! Buy at least one Hard R Originals item from our Cart before asking for a selfie with the owner. Until then, go stand next to Scooter.",
    ctaLabel: 'Hit the Apparel Racks →',
  };
}

export function evaluateAllSelfieGates(
  ctx: SelfieGateContext,
): SelfieGateStatusSummary {
  return {
    isSignedIn: ctx.isSignedIn,
    totalOrders: Math.max(0, Math.floor(ctx.totalOrders || 0)),
    isVip: Boolean(ctx.isVip),
    vCircleOptIn: Boolean(ctx.vCircleOptIn),
    characters: {
      scooter: evaluateSelfieGate('scooter', ctx),
      v: evaluateSelfieGate('v', ctx),
      dick: evaluateSelfieGate('dick', ctx),
    },
  };
}

const BLOCKED_POLICY_TERMS: readonly RegExp[] = [
  /\b(?:nigg(?:a|er|ers)|fagg?ot|kike|chink|spic|wetback|tranny|retard(?:ed)?)\b/i,
  /\b(?:kill\s+yourself|kys|rape|molest|pedophil|incest|bestiality|gore)\b/i,
  /\b(?:cocaine|heroin|methamphetamine|fentanyl)\b/i,
  /https?:\/\/\S+/i,
];

export function hasBlockedSelfieLanguage(text: string): boolean {
  return BLOCKED_POLICY_TERMS.some((pattern) => pattern.test(text));
}

export function sanitizeSocialHandle(raw: string): {
  cleaned: string;
  blocked: boolean;
  reason?: string;
} {
  const stripped = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9_@.-]/g, '')
    .slice(0, 48);

  if (!stripped) {
    return { cleaned: '', blocked: false };
  }

  if (hasBlockedSelfieLanguage(stripped)) {
    return {
      cleaned: '',
      blocked: true,
      reason: 'Social handle contains disallowed terms.',
    };
  }

  const normalized = stripped.startsWith('@')
    ? `@${stripped.slice(1).replace(/^@+/, '')}`
    : `@${stripped}`;

  return {
    cleaned: normalized.slice(0, 48),
    blocked: false,
  };
}

export function sanitizeSelfieCaption(raw: string): {
  cleaned: string;
  blocked: boolean;
  reason?: string;
} {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

  if (!cleaned) {
    return { cleaned: '', blocked: false };
  }

  if (hasBlockedSelfieLanguage(cleaned)) {
    return {
      cleaned: '',
      blocked: true,
      reason: 'Caption contains disallowed language or links. Keep it clean shop banter.',
    };
  }

  return { cleaned, blocked: false };
}

export function parseSelfieCharacterParam(
  raw: string | null | undefined,
): SelfieCharacterId | null {
  const norm = (raw ?? '').trim().toLowerCase();
  if (norm === 'scooter' || norm === 'v' || norm === 'dick') {
    return norm;
  }
  return null;
}

export function parseSelfieSocialPlatform(
  raw: string | null | undefined,
): SelfieSocialPlatform {
  const norm = (raw ?? '').trim().toLowerCase();
  if (
    norm === 'instagram' ||
    norm === 'tiktok' ||
    norm === 'x' ||
    norm === 'youtube' ||
    norm === 'facebook' ||
    norm === 'none'
  ) {
    return norm;
  }
  return 'instagram';
}

export function buildSelfieShareCaption(params: {
  character: SelfieCharacterId;
  socialHandle?: string;
  caption?: string;
}): string {
  const name = SELFIE_CHARACTER_META[params.character].displayName;
  const line = params.caption?.trim()
    ? `"${params.caption.trim()}" — `
    : '';
  const tag = params.socialHandle?.trim() ? ` (${params.socialHandle.trim()})` : '';
  return `${line}Snapped a 3D shop selfie with ${name}${tag} at Hard R Cycles! Enter & vote: https://hardrcycles.com/?dept=selfies`;
}

export function buildWinnerShoutoutCaption(
  entry: Pick<
    CharacterSelfieEntry,
    'character_name' | 'rider_display_name' | 'user_social_handle' | 'vote_count' | 'caption'
  >,
  contestTitle: string,
): string {
  const charMeta = SELFIE_CHARACTER_META[entry.character_name];
  const handle = entry.user_social_handle?.trim() || entry.rider_display_name;
  const quote = entry.caption?.trim() ? ` "${entry.caption.trim()}"` : '';

  if (entry.character_name === 'dick') {
    return `Official Winner (${contestTitle}): ${handle} actually paid for gear and took the crown with ${entry.vote_count} votes.${quote} Don't make it weird. Enter next cycle: https://hardrcycles.com/?dept=selfies`;
  }
  if (entry.character_name === 'v') {
    return `${charMeta.displayName}'s Exclusive Circle Winner (${contestTitle}): Congrats ${handle} (${entry.vote_count} votes)!${quote} Walk the 3D showroom: https://hardrcycles.com/?dept=selfies`;
  }
  return `*POP!* ${charMeta.displayName}'s Selfie Winner (${contestTitle}): ${handle} crushed it with ${entry.vote_count} votes!${quote} Come hang out on the shop floor: https://hardrcycles.com/?dept=selfies`;
}
