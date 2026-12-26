'use client';

import {
  ArrowLeft,
  CheckCircle2,
  Clapperboard,
  Lock,
  MessageSquare,
  PenTool,
  Send,
  ShoppingBag,
  Sparkles,
  ThumbsUp,
  Tv,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { SsoSignInButtons } from '@/components/auth/SsoSignInButtons';
import { resolveStaffReply } from '@/data/staffDialogue';
import { resolveCustomerMemoryState } from '@/features/npc-memory/resolver';
import { trackShopEvent } from '@/lib/analytics';
import { ENABLE_SKIT_MODULE } from '@/lib/featureFlags';
import { useShopStore } from '@/store/useShopStore';
import type {
  EpisodeKnowledgeRecord,
  SkitBlankRecord,
  SkitContestRecord,
  SkitsApiResponse,
  SkitSubmissionRecord,
} from './types';

function formatPhaseDeadline(iso: string): string {
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'Window closed';
  const hrs = Math.floor(diff / 3_600_000);
  const days = Math.floor(hrs / 24);
  if (days >= 1) return `${days}d ${hrs % 24}h left`;
  const mins = Math.max(1, Math.floor((diff % 3_600_000) / 60_000));
  return hrs >= 1 ? `${hrs}h ${mins % 60}m left` : `${mins}m left`;
}

export function ShopTvSkitModal() {
  if (!ENABLE_SKIT_MODULE) return null;
  return <ShopTvSkitModalInner />;
}

function ShopTvSkitModalInner() {
  const openDrawer = useShopStore((s) => s.openDrawer);
  const skitInitialTab = useShopStore((s) => s.skitInitialTab);
  const authAccessToken = useShopStore((s) => s.authAccessToken);
  const products = useShopStore((s) => s.products);
  const customerMemory = useShopStore((s) => s.customerMemory);
  const userProfile = useShopStore((s) => s.userProfile);
  const userOrders = useShopStore((s) => s.userOrders);

  const isOpen = openDrawer === 'SKIT_TV';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [activeTab, setActiveTab] = useState<'skit' | 'archive'>('skit');
  const [loading, setLoading] = useState(false);
  const [migrationReady, setMigrationReady] = useState(true);
  const [activeContest, setActiveContest] =
    useState<SkitContestRecord | null>(null);
  const [blanks, setBlanks] = useState<SkitBlankRecord[]>([]);
  const [submissions, setSubmissions] = useState<SkitSubmissionRecord[]>([]);
  const [mySubmissions, setMySubmissions] = useState<SkitSubmissionRecord[]>(
    [],
  );
  const [myVotesByBlank, setMyVotesByBlank] = useState<Record<string, string>>(
    {},
  );
  const [episodes, setEpisodes] = useState<EpisodeKnowledgeRecord[]>([]);

  const [draftByBlank, setDraftByBlank] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const card = dialog.querySelector('[data-skit-card="true"]');
      if (!card) return false;
      const r = card.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const fetchSkitsData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/skits', {
        headers: authAccessToken
          ? { Authorization: `Bearer ${authAccessToken}` }
          : undefined,
      });
      if (!res.ok) return;
      const json = (await res.json()) as SkitsApiResponse;
      setMigrationReady(json.migrationReady !== false);
      setActiveContest(json.activeContest ?? null);
      setBlanks(json.blanks ?? []);
      setSubmissions(json.submissions ?? []);
      setMySubmissions(json.mySubmissions ?? []);
      setMyVotesByBlank(json.myVotesByBlank ?? {});
      setEpisodes(json.episodes ?? []);

      const store = useShopStore.getState();
      store.setShopTvState(json.episodes ?? [], json.shopTvSummary ?? null);
    } catch {
      // Ignore transient offline failures
    } finally {
      setLoading(false);
    }
  }, [authAccessToken]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (cancelled) return;
      if (skitInitialTab) {
        setActiveTab(skitInitialTab);
      }
      setStatusMsg(null);
      setErrorMsg(null);
      void fetchSkitsData();
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, skitInitialTab, fetchSkitsData]);

  const handleClose = () => {
    useShopStore.getState().setOpenDrawer(null);
  };

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const nextIdx = idx === 0 ? 1 : 0;
    const nextTab = nextIdx === 0 ? 'skit' : 'archive';
    setActiveTab(nextTab);
    tabRefs.current[nextIdx]?.focus();
  };

  const submissionsByBlank = useMemo(() => {
    const map = new Map<string, SkitSubmissionRecord[]>();
    for (const sub of submissions) {
      const list = map.get(sub.blank_id) ?? [];
      list.push(sub);
      map.set(sub.blank_id, list);
    }
    return map;
  }, [submissions]);

  const mySubmissionByBlank = useMemo(() => {
    const map = new Map<string, SkitSubmissionRecord>();
    for (const sub of mySubmissions) {
      if (sub.moderation_status !== 'rejected') {
        map.set(sub.blank_id, sub);
      }
    }
    return map;
  }, [mySubmissions]);

  const liveFillMap = useMemo(() => {
    const fills = new Map<string, string>();
    for (const blank of blanks) {
      const list = submissionsByBlank.get(blank.id) ?? [];
      const winning =
        (blank.winning_submission_id
          ? list.find((s) => s.id === blank.winning_submission_id)
          : undefined) ?? list[0];
      fills.set(
        blank.blank_key,
        winning?.entry_text ||
          draftByBlank[blank.id]?.trim() ||
          `[${blank.blank_key}]`,
      );
    }
    return fills;
  }, [blanks, submissionsByBlank, draftByBlank]);

  const handleSubmitBlank = async (blank: SkitBlankRecord) => {
    if (!authAccessToken || !activeContest) {
      setErrorMsg('Sign in with Google or Apple to submit skit lines.');
      return;
    }
    const text = (draftByBlank[blank.id] ?? '').trim();
    if (!text) return;

    setBusyKey(`submit-${blank.id}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/skits/submit', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contestId: activeContest.id,
          blankId: blank.id,
          entryText: text,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        submission?: SkitSubmissionRecord;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Could not submit skit entry.');
        return;
      }

      setDraftByBlank((prev) => ({ ...prev, [blank.id]: '' }));
      setStatusMsg(
        json.submission?.moderation_status === 'flagged'
          ? `Submitted [${blank.blank_key}] for admin review.`
          : `Posted your [${blank.blank_key}] punchline to the board!`,
      );
      await fetchSkitsData();
    } catch {
      setErrorMsg('Network error submitting skit blank.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleVoteSubmission = async (sub: SkitSubmissionRecord) => {
    if (!authAccessToken) {
      setErrorMsg('Sign in with Google or Apple to vote (1 vote per blank).');
      return;
    }
    setBusyKey(`vote-${sub.id}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/skits/vote', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ submissionId: sub.id }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        voted?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Unable to record vote.');
        return;
      }
      await fetchSkitsData();
    } catch {
      setErrorMsg('Network error saving vote.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAskCrewAboutEpisode = (ep: EpisodeKnowledgeRecord) => {
    const memState = resolveCustomerMemoryState(
      customerMemory,
      userProfile,
      userOrders,
    );
    const reply = resolveStaffReply(
      'dick',
      ep.title,
      products,
      memState,
      episodes,
    );
    trackShopEvent(
      'episode_archive_view',
      { episodeId: ep.episode_id, source: 'ask_crew' },
      authAccessToken,
    );
    const store = useShopStore.getState();
    store.setOpenDrawer(null);
    store.setActiveDialogue(reply);
  };

  const handleShopEpisodeDrop = (sku: string) => {
    const matched = products.find(
      (p) => p.active && p.handle.toLowerCase() === sku.toLowerCase(),
    );
    const store = useShopStore.getState();
    store.setHighlightedDrop(matched?.handle ?? null, matched ? null : sku);
    if (matched?.department === 'PARTS') {
      store.setOpenDrawer('PARTS');
      return;
    }
    const targetRack =
      matched && matched.rack_slot !== 'parts_shelf'
        ? matched.rack_slot
        : 'ALL';
    store.setOpenDrawer('APPAREL', targetRack);
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="shop-tv-modal-title"
      onClose={(e) => {
        e.currentTarget.returnValue = '';
        if (useShopStore.getState().openDrawer === 'SKIT_TV') {
          useShopStore.getState().setOpenDrawer(null);
        }
      }}
      className="m-auto max-h-[93dvh] w-[min(96dvw,980px)] overflow-y-auto border-0 bg-transparent p-0 text-black"
    >
      <div
        data-skit-card="true"
        className="rounded-3xl border-4 border-black bg-amber-50 p-4 shadow-[12px_12px_0px_#000] sm:p-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-4 border-black pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-3 border-black bg-red-500 text-white shadow-[3px_3px_0px_#000]">
              <Tv className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-red-700">
                HARD R TOONS • SHOP TV &amp; MAD-LIBS WRITER&apos;S ROOM
              </p>
              <h1
                id="shop-tv-modal-title"
                className="text-xl font-black uppercase leading-tight sm:text-2xl"
              >
                Write the Episode &amp; Shop TV
              </h1>
            </div>
          </div>

          <button
            type="button"
            autoFocus
            onClick={handleClose}
            aria-label="Back to full shop"
            className="flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-3 py-1.5 text-xs font-black uppercase text-black shadow-[2px_2px_0px_#000] hover:bg-amber-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>

        {/* Accessible Tabs (Color + Bottom Border Shape Indicator) */}
        <div
          role="tablist"
          aria-label="Shop TV and Skit Engine Sections"
          className="mt-3 flex gap-2 border-b-2 border-black/15 pb-2"
        >
          <button
            ref={(el) => {
              tabRefs.current[0] = el;
            }}
            id="skit-tab-write"
            type="button"
            role="tab"
            aria-selected={activeTab === 'skit'}
            tabIndex={activeTab === 'skit' ? 0 : -1}
            onKeyDown={(e) => handleTabKeyDown(e, 0)}
            onClick={() => setActiveTab('skit')}
            className={`relative min-h-11 flex-1 cursor-pointer rounded-t-xl border-2 border-black px-3 text-xs font-black uppercase ${
              activeTab === 'skit'
                ? 'border-b-4 border-b-amber-400 bg-zinc-900 text-amber-300'
                : 'bg-white text-black hover:bg-amber-100'
            }`}
          >
            Write the Episode (Mad-Libs)
          </button>
          <button
            ref={(el) => {
              tabRefs.current[1] = el;
            }}
            id="skit-tab-archive"
            type="button"
            role="tab"
            aria-selected={activeTab === 'archive'}
            tabIndex={activeTab === 'archive' ? 0 : -1}
            onKeyDown={(e) => handleTabKeyDown(e, 1)}
            onClick={() => setActiveTab('archive')}
            className={`relative min-h-11 flex-1 cursor-pointer rounded-t-xl border-2 border-black px-3 text-xs font-black uppercase ${
              activeTab === 'archive'
                ? 'border-b-4 border-b-emerald-400 bg-zinc-900 text-emerald-300'
                : 'bg-white text-black hover:bg-amber-100'
            }`}
          >
            Shop TV Archive ({episodes.length})
          </button>
        </div>

        {!migrationReady ? (
          <div
            role="status"
            className="mt-3 rounded-2xl border-3 border-black bg-amber-200 p-3 text-xs font-bold text-black"
          >
            Skit Mad-Libs migration 008 is not applied yet.
          </div>
        ) : null}

        {statusMsg ? (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl border-2 border-black bg-emerald-200 px-3 py-2 text-xs font-black text-emerald-950"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
        ) : null}
        {errorMsg ? (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border-2 border-red-700 bg-red-100 px-3 py-2 text-xs font-black text-red-900"
          >
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {/* TAB 1: WRITE THE EPISODE (MAD-LIBS CONTEST) */}
        <div
          role="tabpanel"
          aria-labelledby="skit-tab-write"
          hidden={activeTab !== 'skit'}
        >
          <div className="mt-3 space-y-4">
            {loading && !activeContest ? (
              <div className="rounded-2xl border-3 border-black bg-white p-8 text-center text-xs font-black uppercase text-zinc-500">
                Loading Weekly Mad-Libs Skit Board...
              </div>
            ) : !activeContest ? (
              <div className="rounded-2xl border-3 border-black bg-white p-6 text-center text-xs font-bold text-zinc-600">
                No active Mad-Libs skit prompt right now — check the Shop TV Archive tab!
              </div>
            ) : (
              <>
                {/* Contest Banner + Live Script Preview */}
                <div className="rounded-2xl border-3 border-black bg-zinc-900 p-4 text-white shadow-[5px_5px_0px_#000]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-black bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase text-black">
                        {activeContest.episode_code}
                      </span>
                      <span className="rounded-md border border-black bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase text-black">
                        Phase: {activeContest.status}
                      </span>
                      <span className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-black uppercase text-zinc-200">
                        {activeContest.status === 'submitting'
                          ? `Submissions: ${formatPhaseDeadline(activeContest.submission_closes_at)}`
                          : activeContest.status === 'voting'
                            ? `Voting: ${formatPhaseDeadline(activeContest.voting_closes_at)}`
                            : 'Script Locked'}
                      </span>
                    </div>
                    {activeContest.merch_drop_sku ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/60 bg-zinc-800 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Drop Tied: {activeContest.merch_drop_sku}
                      </span>
                    ) : null}
                  </div>

                  <h2 className="mt-2 text-lg font-black uppercase text-amber-300">
                    {activeContest.title}
                  </h2>
                  <p className="mt-1 text-xs font-bold text-zinc-300">
                    {activeContest.premise}
                  </p>

                  {/* Live Script Beat Preview */}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {activeContest.template_beats.map((beat) => {
                      const renderedPrompt = beat.prompt_template.replace(
                        /\[([A-Z][A-Z0-9_]{1,31})\]/g,
                        (_m, key: string) => liveFillMap.get(key) ?? `[${key}]`,
                      );
                      const dialogueSnippet =
                        renderedPrompt.match(/"([^"]+)"/)?.[0] ??
                        renderedPrompt.slice(-110);
                      return (
                        <div
                          key={beat.beat_id}
                          className="rounded-xl border border-zinc-700 bg-zinc-800/90 p-2.5 text-[11px]"
                        >
                          <p className="font-black uppercase text-emerald-300">
                            Beat {beat.beat_id} ({beat.duration_sec}s) •{' '}
                            {beat.speaker}
                          </p>
                          <p className="mt-1 font-bold text-zinc-100">
                            {dialogueSnippet}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {!authAccessToken ? (
                  <div className="rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                    <p className="mb-2 text-xs font-black uppercase text-black">
                      Sign in with Google or Apple to submit comedic fills &amp; vote for winning writers:
                    </p>
                    <SsoSignInButtons compact />
                  </div>
                ) : null}

                {/* Ordered Fill-in-the-Blanks Cards */}
                <div className="grid gap-4 lg:grid-cols-2">
                  {blanks.map((blank) => {
                    const list = submissionsByBlank.get(blank.id) ?? [];
                    const mySub = mySubmissionByBlank.get(blank.id);
                    const myVotedSubId = myVotesByBlank[blank.id] ?? null;

                    return (
                      <section
                        key={blank.id}
                        className="flex flex-col justify-between rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 border-b-2 border-black/15 pb-2">
                            <div>
                              <span className="rounded bg-zinc-900 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                                [{blank.blank_key}]
                              </span>
                              <h3 className="mt-1 text-xs font-black uppercase text-black">
                                {blank.prompt_label}
                              </h3>
                            </div>
                            <span className="text-[10px] font-black uppercase text-zinc-500">
                              {list.length} entries
                            </span>
                          </div>

                          {/* Submission Box (SSO-only when active) */}
                          {activeContest.status === 'submitting' ? (
                            mySub ? (
                              <div className="mt-2.5 rounded-xl border-2 border-black bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950">
                                Your pitch: &ldquo;{mySub.entry_text}&rdquo; (
                                {mySub.moderation_status})
                              </div>
                            ) : authAccessToken ? (
                              <div className="mt-2.5 flex gap-2">
                                <label
                                  htmlFor={`blank-input-${blank.id}`}
                                  className="sr-only"
                                >
                                  {blank.prompt_label}
                                </label>
                                <input
                                  id={`blank-input-${blank.id}`}
                                  type="text"
                                  maxLength={blank.max_chars}
                                  value={draftByBlank[blank.id] ?? ''}
                                  onChange={(e) =>
                                    setDraftByBlank((prev) => ({
                                      ...prev,
                                      [blank.id]: e.target.value,
                                    }))
                                  }
                                  placeholder={`e.g. ${blank.placeholder_example}`}
                                  className="min-h-10 flex-1 rounded-xl border-2 border-black bg-amber-50 px-3 text-sm font-bold text-black"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    busyKey === `submit-${blank.id}` ||
                                    !(draftByBlank[blank.id] ?? '').trim()
                                  }
                                  onClick={() => handleSubmitBlank(blank)}
                                  className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase text-black hover:bg-amber-200 disabled:opacity-50"
                                >
                                  <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Pitch</span>
                                </button>
                              </div>
                            ) : null
                          ) : null}

                          {/* Community Entries & Voting */}
                          {list.length === 0 ? (
                            <p className="py-4 text-center text-xs font-bold text-zinc-500">
                              No approved entries yet — pitch the first gag!
                            </p>
                          ) : (
                            <ul className="mt-2.5 max-h-[200px] space-y-1.5 overflow-y-auto pr-1">
                              {list.map((sub) => {
                                const isVoted = myVotedSubId === sub.id;
                                const isWinner =
                                  blank.winning_submission_id === sub.id;
                                return (
                                  <li
                                    key={sub.id}
                                    className={`flex items-center justify-between gap-2 rounded-xl border-2 border-black px-2.5 py-2 text-xs ${
                                      isWinner
                                        ? 'bg-amber-200'
                                        : 'bg-amber-50'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="font-black text-black">
                                        &ldquo;{sub.entry_text}&rdquo;
                                      </p>
                                      <p className="text-[10px] font-bold text-zinc-600">
                                        {sub.writer_handle}
                                        {isWinner ? ' • LOCKED WINNER' : ''}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={
                                        busyKey === `vote-${sub.id}` ||
                                        !['submitting', 'voting'].includes(
                                          activeContest.status,
                                        )
                                      }
                                      onClick={() => handleVoteSubmission(sub)}
                                      aria-pressed={isVoted}
                                      className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl border-2 border-black px-2.5 text-xs font-black ${
                                        isVoted
                                          ? 'bg-emerald-400 text-black shadow-[2px_2px_0px_#000]'
                                          : 'bg-white text-black hover:bg-amber-100'
                                      } disabled:opacity-50`}
                                    >
                                      <ThumbsUp
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>{sub.vote_count}</span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* TAB 2: SHOP TV ARCHIVE */}
        <div
          role="tabpanel"
          aria-labelledby="skit-tab-archive"
          hidden={activeTab !== 'archive'}
        >
          <div className="mt-3 space-y-3">
            {episodes.length === 0 ? (
              <div className="rounded-2xl border-3 border-black bg-white p-8 text-center text-xs font-bold text-zinc-600">
                No synced cartoon episodes on Shop TV yet!
              </div>
            ) : (
              episodes.map((ep) => (
                <article
                  key={ep.id}
                  className="grid gap-4 rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000] md:grid-cols-12"
                >
                  <div className="md:col-span-5">
                    {ep.video_url &&
                    /\.(mp4|webm|mov)(?:\?|$)/i.test(ep.video_url) ? (
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={ep.video_url}
                        className="aspect-[9/16] max-h-72 w-full rounded-xl border-2 border-black bg-black object-contain"
                      />
                    ) : (
                      <div className="flex h-full min-h-[168px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-black bg-zinc-900 p-4 text-center text-white">
                        <Clapperboard
                          className="h-8 w-8 text-amber-300"
                          aria-hidden="true"
                        />
                        <p className="text-xs font-black uppercase text-amber-300">
                          {ep.episode_id} • HardRToons
                        </p>
                        <p className="text-[11px] font-bold text-zinc-300">
                          Cast: {ep.character_appearances.join(', ') || 'Shop Crew'}
                        </p>
                        {ep.video_url ? (
                          <a
                            href={ep.video_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl border-2 border-black bg-red-600 px-3 py-1.5 text-xs font-black uppercase text-white hover:bg-red-500"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            Watch Episode ↗
                          </a>
                        ) : (
                          <span className="rounded-lg bg-zinc-800 px-2.5 py-1 text-[10px] font-black uppercase text-zinc-300">
                            In Production / Lore Active
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col justify-between space-y-3 md:col-span-7">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-black bg-zinc-900 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                          {ep.episode_id}
                        </span>
                        {ep.winning_writers.map((w) => (
                          <span
                            key={w}
                            className="rounded border border-black bg-emerald-200 px-2 py-0.5 text-[10px] font-black text-black"
                          >
                            Writer: {w}
                          </span>
                        ))}
                      </div>

                      <h2 className="text-lg font-black uppercase text-black">
                        {ep.title}
                      </h2>
                      <p className="text-xs font-bold leading-relaxed text-zinc-700">
                        {ep.summary}
                      </p>

                      {ep.catchphrases.length > 0 ? (
                        <div className="rounded-xl border-2 border-black bg-amber-50 p-2.5 text-xs font-black text-black">
                          &ldquo;{ep.catchphrases[0]}&rdquo;
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleAskCrewAboutEpisode(ep)}
                        className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase text-black hover:bg-amber-200"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Ask Dick About This Episode
                      </button>
                      {ep.associated_sku ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleShopEpisodeDrop(ep.associated_sku!)
                          }
                          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase text-black hover:bg-emerald-300"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                          Shop Episode Merch
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
