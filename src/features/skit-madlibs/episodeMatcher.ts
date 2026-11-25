import type {
  ResolvedNpcMemoryState,
  ShopProduct,
  StaffDialogueState,
  StaffId,
} from '../../types/shop';
import { withSpriteVersion } from '../../utils/spriteVersion';
import type { EpisodeKnowledgeRecord } from './types';

const GENERIC_EPISODE_QUERY =
  /\b(?:episode|episodes|cartoon|cartoons|skit|skits|mad-?libs|shop tv|show|video|watch|writer|writers)\b/i;

export function matchEpisodeLoreForQuery(
  rawQuery: string,
  episodes: EpisodeKnowledgeRecord[],
): EpisodeKnowledgeRecord | null {
  if (!Array.isArray(episodes) || episodes.length === 0) return null;
  const q = rawQuery.trim().toLowerCase();
  if (!q) return null;

  let bestEpisode: EpisodeKnowledgeRecord | null = null;
  let bestScore = 0;

  for (const ep of episodes) {
    let score = 0;
    const titleLower = ep.title.toLowerCase();
    const slugLower = ep.slug.toLowerCase().replace(/-/g, ' ');
    const epIdLower = ep.episode_id.toLowerCase();

    if (q.includes(titleLower) || q.includes(slugLower) || q.includes(epIdLower)) {
      score += 12;
    }

    for (const kw of ep.keywords) {
      const cleanKw = kw.trim().toLowerCase();
      if (cleanKw.length >= 3 && q.includes(cleanKw)) {
        score += cleanKw.includes(' ') ? 6 : 4;
      }
    }

    for (const phrase of ep.catchphrases) {
      for (const word of phrase.toLowerCase().split(/\s+/)) {
        const cleanWord = word.replace(/[^a-z0-9]/g, '');
        if (cleanWord.length >= 5 && q.includes(cleanWord)) {
          score += 2;
        }
      }
    }

    for (const word of titleLower.split(/\s+/)) {
      const cleanWord = word.replace(/[^a-z0-9]/g, '');
      if (cleanWord.length >= 4 && q.includes(cleanWord)) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestEpisode = ep;
    }
  }

  if (bestEpisode && bestScore >= 4) {
    return bestEpisode;
  }

  if (GENERIC_EPISODE_QUERY.test(q)) {
    return episodes[0] ?? null;
  }

  return null;
}

export function buildEpisodeLoreDialogue(params: {
  staffId: StaffId;
  episode: EpisodeKnowledgeRecord;
  products: ShopProduct[];
  memoryState: ResolvedNpcMemoryState;
  quickReplies: { label: string; query: string }[];
}): StaffDialogueState {
  const { staffId, episode, products, memoryState, quickReplies } = params;
  const tierBadge = memoryState.isSignedIn ? memoryState.tierBadge : undefined;
  const quote = episode.catchphrases[0]
    ? `"${episode.catchphrases[0]}"`
    : `"${episode.title}"`;
  const writers =
    episode.winning_writers.length > 0
      ? episode.winning_writers.join(', ')
      : '@HardRCrew';

  const tiedProduct = episode.associated_sku
    ? products.find(
        (p) =>
          p.active &&
          p.handle.toLowerCase() === episode.associated_sku!.toLowerCase(),
      )
    : undefined;

  const dropNote = tiedProduct
    ? ` Grab the tied drop (${tiedProduct.title}) right here on the rack.`
    : '';

  if (staffId === 'dick') {
    return {
      staffId,
      portraitId: withSpriteVersion('/sprites/portraits/dick-smartass.png'),
      moodLabel: 'EPISODE ARCHIVE',
      tierBadge,
      speakerName: 'Dick',
      speakerRole: 'Owner & Master Mechanic',
      message: `Yeah, I remember "${episode.title}" (${episode.episode_id}) — written by ${writers}. ${episode.summary} Like I said on camera: ${quote}${dropNote}`,
      suggestedProducts: tiedProduct ? [tiedProduct] : [],
      quickReplies,
      actionButton: {
        label: 'Open Shop TV & Skit Board',
        drawer: 'SKIT_TV',
      },
    };
  }

  if (staffId === 'v') {
    return {
      staffId,
      portraitId: withSpriteVersion('/sprites/portraits/v-smirk.png'),
      moodLabel: 'SHOP TV PREMIERE',
      tierBadge,
      speakerName: 'V',
      speakerRole: 'Apparel & Merch Boss',
      message: `That episode ("${episode.title}") was pure chaos—shoutout to writers ${writers}. Favorite line: ${quote} ${episode.summary}${dropNote}`,
      suggestedProducts: tiedProduct ? [tiedProduct] : [],
      quickReplies,
      actionButton: {
        label: 'Open Shop TV & Skit Board',
        drawer: 'SKIT_TV',
      },
    };
  }

  return {
    staffId,
    portraitId: withSpriteVersion('/sprites/portraits/scooter-hyped.png'),
    moodLabel: 'WE MADE A CARTOON!',
    tierBadge,
    speakerName: 'Scooter',
    speakerRole: 'Shop Apprentice',
    message: `*POP!* Yo, ${writers} wrote "${episode.title}"! ${quote} Watch it or help write next week's Mad-Libs episode on the Shop TV cart!${dropNote}`,
    suggestedProducts: tiedProduct ? [tiedProduct] : [],
    quickReplies,
    actionButton: {
      label: 'Open Shop TV & Skit Board',
      drawer: 'SKIT_TV',
    },
  };
}
