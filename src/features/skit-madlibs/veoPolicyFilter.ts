import type {
  EpisodeManifest,
  EpisodeManifestBeat,
  HardRToonsShotSpec,
  SkitBlankRecord,
  SkitContestRecord,
  SkitSubmissionRecord,
} from './types';

export const HARDRTOONS_STYLE_PREFIX =
  'Flat 2D hand-drawn adult cartoon animation, cel-shaded, thick black ink outlines, bold comic book ink shadows, traditional 2D animation style. No photorealism, no 3D rendering, no live-action textures.';

const DISALLOWED_SLUR_PATTERNS: readonly RegExp[] = [
  /\b(?:nigg(?:a|er|ers)|fagg?ot|kike|chink|spic|wetback|tranny|retard(?:ed)?)\b/i,
  /\b(?:kill\s+yourself|kys|rape|molest|pedophil|incest|bestiality|gore|suicide)\b/i,
  /\b(?:cocaine|heroin|methamphetamine|fentanyl)\b/i,
  /https?:\/\/\S+/i,
];

const VEO_FORBIDDEN_PROMPT_TERMS: readonly RegExp[] = [
  /\b35mm\b/i,
  /\bdepth of field\b/i,
  /\bcinematic\b/i,
  /\btight macro\b/i,
  /\bphotoreal(?:ism|istic)?\b/i,
  /\b3d render(?:ing)?\b/i,
  /\bmtv\b/i,
  /\bliquid television\b/i,
];

export interface SkitTextScrubResult {
  cleaned: string;
  blocked: boolean;
  flagged: boolean;
  reason?: string;
}

export function scrubSkitEntryText(
  raw: string,
  maxChars = 64,
): SkitTextScrubResult {
  const safeMax = Math.max(8, Math.min(120, Math.floor(maxChars)));
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, safeMax);

  if (!cleaned) {
    return {
      cleaned: '',
      blocked: true,
      flagged: false,
      reason: 'Entry cannot be empty.',
    };
  }

  if (DISALLOWED_SLUR_PATTERNS.some((p) => p.test(cleaned))) {
    return {
      cleaned: '',
      blocked: true,
      flagged: false,
      reason:
        'Entry blocked by Hard R safety filter (no slurs, explicit abuse, or URLs).',
    };
  }

  if (VEO_FORBIDDEN_PROMPT_TERMS.some((p) => p.test(cleaned))) {
    return {
      cleaned: '',
      blocked: true,
      flagged: false,
      reason:
        'Entry uses restricted Veo 3.1 camera/brand phrasing (35mm, cinematic, photoreal, MTV, etc.). Keep it pure 2D shop comedy.',
    };
  }

  const flagged = /\b(?:dick|cock|asshole|fuck|shit|bitch)\b/i.test(cleaned);
  return {
    cleaned,
    blocked: false,
    flagged,
    reason: flagged
      ? 'Flagged for admin check before Veo 3.1 export.'
      : undefined,
  };
}

export function sanitizeWriterHandle(raw: string): string {
  const stripped = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9_@.-]/g, '')
    .slice(0, 48);

  if (!stripped) return '@Rider';
  return stripped.startsWith('@')
    ? `@${stripped.slice(1).replace(/^@+/, '')}`
    : `@${stripped}`;
}

/**
 * Replaces standalone "Dick" references with "the mechanic" so Google Flow
 * Veo 3.1 prompt moderation never trips false positives, and prepends the
 * mandatory flat 2D adult cartoon style prefix from d:\HardRToons\GEMINI.md.
 */
export function sanitizeForVeoPrompt(rawPrompt: string): string {
  const stripped = rawPrompt
    .replace(/\bDick's\b/g, "the mechanic's")
    .replace(/\bDick\b/g, 'the mechanic')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.startsWith(HARDRTOONS_STYLE_PREFIX)) {
    return stripped;
  }

  return `${HARDRTOONS_STYLE_PREFIX} ${stripped}`;
}

export function extractKeywordsFromEpisode(params: {
  title: string;
  summary: string;
  catchphrases: string[];
  characterAppearances: string[];
  slug?: string;
}): string[] {
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'that',
    'this',
    'with',
    'from',
    'your',
    'have',
    'into',
    'over',
    'until',
    'before',
    'about',
    'when',
    'what',
    'they',
    'them',
    'more',
    'than',
    'buys',
    'shop',
  ]);

  const rawText = [
    params.title,
    params.summary,
    params.slug ?? '',
    ...params.catchphrases,
    ...params.characterAppearances,
  ]
    .join(' ')
    .toLowerCase();

  const words = rawText
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  return Array.from(new Set(words)).slice(0, 18);
}

export function compileEpisodeManifest(params: {
  contest: SkitContestRecord;
  blanks: SkitBlankRecord[];
  winningByBlankKey: Record<
    string,
    Pick<SkitSubmissionRecord, 'entry_text' | 'writer_handle'> | undefined
  >;
  customCatchphrases?: string[];
  customKeywords?: string[];
}): EpisodeManifest {
  const { contest, blanks, winningByBlankKey } = params;

  const replacementMap = new Map<string, string>();
  const writerSet = new Set<string>();

  for (const blank of blanks) {
    const winner = winningByBlankKey[blank.blank_key];
    const fill =
      winner?.entry_text?.trim() ||
      blank.placeholder_example?.trim() ||
      blank.blank_key.toLowerCase().replace(/_/g, ' ');
    replacementMap.set(blank.blank_key, fill);

    if (winner?.writer_handle?.trim()) {
      writerSet.add(sanitizeWriterHandle(winner.writer_handle));
    }
  }

  const interpolate = (template: string): string =>
    template.replace(/\[([A-Z][A-Z0-9_]{1,31})\]/g, (_match, key: string) => {
      return replacementMap.get(key) ?? key.toLowerCase().replace(/_/g, ' ');
    });

  const hardCutBeats: EpisodeManifestBeat[] = [];
  const shots: HardRToonsShotSpec[] = [];
  const extractedQuotes: string[] = [];

  contest.template_beats.forEach((beat, idx) => {
    const interpolatedRaw = interpolate(beat.prompt_template);
    const veoSafePrompt = sanitizeForVeoPrompt(interpolatedRaw);
    const quoteMatches = interpolatedRaw.match(/"([^"]{4,120})"/g);
    if (quoteMatches) {
      for (const qm of quoteMatches) {
        extractedQuotes.push(qm.replace(/^"|"$/g, '').trim());
      }
    }

    const beatId = beat.beat_id || idx + 1;
    const dur = beat.duration_sec || 8;
    hardCutBeats.push({
      beat_id: beatId,
      duration_sec: dur,
      prompt: veoSafePrompt,
    });

    const paddedNum = String(beatId).padStart(2, '0');
    shots.push({
      shot_number: beatId,
      output_file: `Shot_${paddedNum}.mp4`,
      duration_seconds: dur,
      speaker: beat.speaker || 'None',
      ingredients: [
        {
          slot: 1,
          role: 'Subject',
          file: beat.subject || 'Assets\\Dick_Color_Sheet.jpeg',
        },
        {
          slot: 2,
          role: 'Scene',
          file: beat.scene || 'Assets\\BG_02_Interior_Bay.jpeg',
        },
      ],
      prompt: veoSafePrompt,
    });
  });

  const catchphrases =
    params.customCatchphrases && params.customCatchphrases.length > 0
      ? params.customCatchphrases
      : Array.from(new Set(extractedQuotes)).slice(0, 4);

  const npcMemorySummary = interpolate(
    `${contest.premise} Community fills: ${blanks
      .map((b) => `${b.blank_key}=${replacementMap.get(b.blank_key) ?? ''}`)
      .join(', ')}.`,
  ).slice(0, 320);

  const keywords =
    params.customKeywords && params.customKeywords.length > 0
      ? params.customKeywords
      : extractKeywordsFromEpisode({
          title: contest.title,
          summary: npcMemorySummary,
          catchphrases,
          characterAppearances: contest.character_appearances,
          slug: contest.slug,
        });

  const winningWriters =
    writerSet.size > 0 ? Array.from(writerSet) : ['@HardRCrew'];

  return {
    episode_id: contest.episode_code,
    slug: contest.slug,
    title: contest.title,
    winning_writers: winningWriters,
    hard_cut_beats: hardCutBeats,
    character_appearances:
      contest.character_appearances.length > 0
        ? contest.character_appearances
        : ['Dick', 'Scooter', 'V'],
    catchphrases,
    keywords,
    merch_drop_sku: contest.merch_drop_sku,
    npc_memory_summary: npcMemorySummary,
    hardrtoons_prompt_pack: {
      episode: contest.episode_code,
      title: contest.title,
      aspect_ratio: '9:16',
      duration_per_shot_seconds: 8,
      model: 'Veo 3.1 - Lite',
      mode: 'Frames to Video',
      shots,
    },
  };
}
