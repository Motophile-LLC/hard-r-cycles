import {
  CHARACTER_MODEL_LIST,
  CHARACTER_MODELS,
  type CharacterModelId,
} from '@/data/modelRegistry';

const CAREER_PROGRESS_STORAGE_KEY = 'hardr_career_progress_v1';

/** Temporary testing flag: opens all 7 rigged characters in the shop & stunt lot. */
export const TEST_UNLOCK_ALL_CHARACTERS = true;

export interface CareerProgress {
  jobsCompleted: number;
  shiftsCompleted: number;
  bestEfficiency: number;
}

export interface CharacterUnlockStatus {
  unlocked: boolean;
  badge: string;
  hint: string;
  progressPct: number;
  progressText: string;
}

export interface UnlockEntitlementOpts {
  hasVipAccess: boolean;
  isAdminUser?: boolean;
}

export const DEFAULT_CAREER_PROGRESS: CareerProgress = {
  jobsCompleted: 0,
  shiftsCompleted: 0,
  bestEfficiency: 0,
};

function sanitizeProgress(raw: unknown): CareerProgress {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CAREER_PROGRESS };
  const obj = raw as Partial<CareerProgress>;
  return {
    jobsCompleted:
      typeof obj.jobsCompleted === 'number' && Number.isFinite(obj.jobsCompleted)
        ? Math.max(0, Math.floor(obj.jobsCompleted))
        : 0,
    shiftsCompleted:
      typeof obj.shiftsCompleted === 'number' && Number.isFinite(obj.shiftsCompleted)
        ? Math.max(0, Math.floor(obj.shiftsCompleted))
        : 0,
    bestEfficiency:
      typeof obj.bestEfficiency === 'number' && Number.isFinite(obj.bestEfficiency)
        ? Math.max(0, Math.round(obj.bestEfficiency))
        : 0,
  };
}

export function readCareerProgress(): CareerProgress {
  if (typeof window === 'undefined') return { ...DEFAULT_CAREER_PROGRESS };
  try {
    const raw = window.localStorage.getItem(CAREER_PROGRESS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAREER_PROGRESS };
    return sanitizeProgress(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CAREER_PROGRESS };
  }
}

export function saveCareerProgress(progress: CareerProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CAREER_PROGRESS_STORAGE_KEY,
      JSON.stringify(sanitizeProgress(progress)),
    );
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

export function evaluateCharacterUnlock(
  id: CharacterModelId,
  progress: CareerProgress,
  opts: UnlockEntitlementOpts,
): CharacterUnlockStatus {
  const cfg = CHARACTER_MODELS[id];

  if (TEST_UNLOCK_ALL_CHARACTERS) {
    return {
      unlocked: true,
      badge: cfg.unlockTierLabel.toUpperCase(),
      hint: cfg.unlockHint,
      progressPct: 100,
      progressText: 'Test Unlocked',
    };
  }

  if (cfg.unlockKind === 'free') {
    return {
      unlocked: true,
      badge: 'STARTER',
      hint: cfg.unlockHint,
      progressPct: 100,
      progressText: 'Ready',
    };
  }

  if (cfg.unlockKind === 'vip') {
    const unlocked = Boolean(opts.hasVipAccess || opts.isAdminUser);
    return {
      unlocked,
      badge: 'VIP',
      hint: cfg.unlockHint,
      progressPct: unlocked ? 100 : 0,
      progressText: unlocked ? 'VIP Unlocked' : 'VIP Locked',
    };
  }

  const criteria = cfg.unlockCriteria ?? {};
  const checks: Array<{ met: boolean; pct: number; text: string }> = [];

  if (typeof criteria.minJobs === 'number' && criteria.minJobs > 0) {
    const cur = Math.min(progress.jobsCompleted, criteria.minJobs);
    checks.push({
      met: progress.jobsCompleted >= criteria.minJobs,
      pct: Math.min(100, Math.round((cur / criteria.minJobs) * 100)),
      text: `${cur}/${criteria.minJobs} Jobs`,
    });
  }

  if (typeof criteria.minShifts === 'number' && criteria.minShifts > 0) {
    const cur = Math.min(progress.shiftsCompleted, criteria.minShifts);
    checks.push({
      met: progress.shiftsCompleted >= criteria.minShifts,
      pct: Math.min(100, Math.round((cur / criteria.minShifts) * 100)),
      text: `${cur}/${criteria.minShifts} Shifts`,
    });
  }

  if (typeof criteria.minBestEfficiency === 'number' && criteria.minBestEfficiency > 0) {
    const cur = Math.min(progress.bestEfficiency, criteria.minBestEfficiency);
    checks.push({
      met: progress.bestEfficiency >= criteria.minBestEfficiency,
      pct: Math.min(100, Math.round((cur / criteria.minBestEfficiency) * 100)),
      text: `${cur}%/${criteria.minBestEfficiency}% Eff`,
    });
  }

  const unlocked = checks.some((c) => c.met);
  const bestCheck =
    checks.reduce<{ met: boolean; pct: number; text: string } | null>(
      (best, cur) => (!best || cur.pct > best.pct ? cur : best),
      null,
    ) ?? { met: false, pct: 0, text: 'Locked' };

  return {
    unlocked,
    badge: cfg.unlockTierLabel.toUpperCase(),
    hint: cfg.unlockHint,
    progressPct: unlocked ? 100 : bestCheck.pct,
    progressText: unlocked ? 'Unlocked' : bestCheck.text,
  };
}

function diffNewlyUnlockedCareer(
  before: CareerProgress,
  after: CareerProgress,
): CharacterModelId[] {
  const lockedOpts: UnlockEntitlementOpts = { hasVipAccess: false, isAdminUser: false };
  const unlockedNow: CharacterModelId[] = [];
  for (const cfg of CHARACTER_MODEL_LIST) {
    if (cfg.unlockKind !== 'career') continue;
    const wasUnlocked = evaluateCharacterUnlock(cfg.id, before, lockedOpts).unlocked;
    const isUnlocked = evaluateCharacterUnlock(cfg.id, after, lockedOpts).unlocked;
    if (!wasUnlocked && isUnlocked) {
      unlockedNow.push(cfg.id);
    }
  }
  return unlockedNow;
}

export function recordJobCompletedProgress(prev?: CareerProgress): {
  next: CareerProgress;
  newlyUnlocked: CharacterModelId[];
} {
  const base = prev ? sanitizeProgress(prev) : readCareerProgress();
  const next: CareerProgress = {
    ...base,
    jobsCompleted: base.jobsCompleted + 1,
  };
  saveCareerProgress(next);
  return {
    next,
    newlyUnlocked: diffNewlyUnlockedCareer(base, next),
  };
}

export function recordShiftCompletedProgress(
  efficiency: number,
  prev?: CareerProgress,
): {
  next: CareerProgress;
  newlyUnlocked: CharacterModelId[];
} {
  const base = prev ? sanitizeProgress(prev) : readCareerProgress();
  const next: CareerProgress = {
    ...base,
    shiftsCompleted: base.shiftsCompleted + 1,
    bestEfficiency: Math.max(base.bestEfficiency, Math.round(efficiency)),
  };
  saveCareerProgress(next);
  return {
    next,
    newlyUnlocked: diffNewlyUnlockedCareer(base, next),
  };
}

export function resolveUnlockedCharacterId(
  requested: CharacterModelId,
  progress: CareerProgress,
  opts: UnlockEntitlementOpts,
): CharacterModelId {
  return evaluateCharacterUnlock(requested, progress, opts).unlocked ? requested : 'scooter';
}
