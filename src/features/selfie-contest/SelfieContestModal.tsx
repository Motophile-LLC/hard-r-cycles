'use client';

import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  Lock,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import Image from 'next/image';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { SsoSignInButtons } from '@/components/auth/SsoSignInButtons';
import { trackShopEvent } from '@/lib/analytics';
import { ENABLE_SELFIE_STATION } from '@/lib/featureFlags';
import { useShopStore } from '@/store/useShopStore';
import type { UserProfile } from '@/types/shop';
import { ArSelfieCameraBooth } from './ArSelfieCameraBooth';
import { captureShop3DSnapshot } from './canvasCaptureBridge';
import {
  AR_BIKE_PROPS,
  buildSelfieShareCaption,
  DEFAULT_AR_SCENE_CONFIG,
  evaluateAllSelfieGates,
  SELFIE_BACKDROPS,
  SELFIE_CHARACTER_META,
  SELFIE_SOCIAL_PLATFORMS,
} from './gates';
import {
  downloadSelfieAsset,
  shareSelfieAsset,
  type RenderedSelfieAsset,
} from './selfieCanvasRenderer';
import type {
  ArCharacterDepth,
  ArCharacterSide,
  ArSceneConfig,
  CharacterSelfieEntry,
  SelfieAspect,
  SelfieBackdropId,
  SelfieCharacterId,
  SelfieContestRecord,
  SelfiesApiResponse,
  SelfieSocialPlatform,
} from './types';

function formatCountdown(iso: string): string {
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'Cycle Ended';
  const hrs = Math.floor(diff / 3_600_000);
  const days = Math.floor(hrs / 24);
  if (days >= 1) return `${days}d ${hrs % 24}h left`;
  const mins = Math.max(1, Math.floor((diff % 3_600_000) / 60_000));
  return hrs >= 1 ? `${hrs}h ${mins % 60}m left` : `${mins}m left`;
}

export function SelfieContestModal() {
  if (!ENABLE_SELFIE_STATION) return null;
  return <SelfieContestModalInner />;
}

function SelfieContestModalInner() {
  const openDrawer = useShopStore((s) => s.openDrawer);
  const selfieInitialCharacter = useShopStore((s) => s.selfieInitialCharacter);
  const authAccessToken = useShopStore((s) => s.authAccessToken);
  const userProfile = useShopStore((s) => s.userProfile);
  const customerMemory = useShopStore((s) => s.customerMemory);
  const userOrders = useShopStore((s) => s.userOrders);

  const isOpen = openDrawer === 'SELFIE_CONTEST';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [activeTab, setActiveTab] = useState<'booth' | 'gallery'>('booth');
  const [selectedCharacter, setSelectedCharacter] =
    useState<SelfieCharacterId>('scooter');
  const [poseId, setPoseId] = useState<string>(
    SELFIE_CHARACTER_META.scooter.poses[0].id,
  );
  const [aspect, setAspect] = useState<SelfieAspect>('square');
  const [backdrop, setBackdrop] = useState<SelfieBackdropId>('service_bay');
  const [liveSnapshot, setLiveSnapshot] = useState<string | null>(null);
  const [arConfig, setArConfig] = useState<ArSceneConfig>(
    DEFAULT_AR_SCENE_CONFIG,
  );
  const [caption, setCaption] = useState<string>(
    SELFIE_CHARACTER_META.scooter.captionPresets[0],
  );
  const [socialPlatform, setSocialPlatform] =
    useState<SelfieSocialPlatform>('instagram');
  const [socialHandle, setSocialHandle] = useState<string>('');
  const [declinedVCircle, setDeclinedVCircle] = useState(false);

  // Server data
  const [migrationReady, setMigrationReady] = useState(true);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [activeContest, setActiveContest] =
    useState<SelfieContestRecord | null>(null);
  const [latestWinner, setLatestWinner] =
    useState<CharacterSelfieEntry | null>(null);
  const [entries, setEntries] = useState<CharacterSelfieEntry[]>([]);
  const [myEntries, setMyEntries] = useState<CharacterSelfieEntry[]>([]);
  const [serverGateOrders, setServerGateOrders] = useState<number | null>(null);
  const [serverVCircleOptIn, setServerVCircleOptIn] = useState<boolean | null>(
    null,
  );

  // Gallery filters & lightbox
  const [galleryCharFilter, setGalleryCharFilter] = useState<
    'all' | SelfieCharacterId
  >('all');
  const [gallerySort, setGallerySort] = useState<'votes' | 'newest'>('votes');
  const [lightboxEntry, setLightboxEntry] =
    useState<CharacterSelfieEntry | null>(null);
  const [showVoterSsoPrompt, setShowVoterSsoPrompt] = useState(false);

  // Composer rendering & submission feedback
  const [activeAsset, setActiveAsset] = useState<RenderedSelfieAsset | null>(
    null,
  );
  const [actionBusy, setActionBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  // Native <dialog> open/close sync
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
      const card = dialog.querySelector('[data-selfie-card="true"]');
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

  const fetchContestData = useCallback(
    async (sortMode: 'votes' | 'newest' = gallerySort) => {
      setLoadingGallery(true);
      try {
        const res = await fetch(`/api/selfies?sort=${sortMode}`, {
          headers: authAccessToken
            ? { Authorization: `Bearer ${authAccessToken}` }
            : undefined,
        });
        if (!res.ok) return;
        const json = (await res.json()) as SelfiesApiResponse;
        setMigrationReady(json.migrationReady !== false);
        setActiveContest(json.activeContest ?? null);
        setLatestWinner(json.latestWinner ?? null);
        setEntries(json.entries ?? []);
        setMyEntries(json.myEntries ?? []);
        setServerGateOrders(json.gateStatus?.totalOrders ?? null);
        setServerVCircleOptIn(json.gateStatus?.vCircleOptIn ?? null);
        if (json.boardSummary) {
          useShopStore.getState().setSelfieWinnerSummary(json.boardSummary);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setLoadingGallery(false);
      }
    },
    [authAccessToken, gallerySort],
  );

  // Sync initial character, live 3D snapshot, social handle & data when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (cancelled) return;
      const snap = captureShop3DSnapshot();
      if (snap) {
        setLiveSnapshot(snap);
      }
      if (selfieInitialCharacter) {
        setSelectedCharacter(selfieInitialCharacter);
        setPoseId(SELFIE_CHARACTER_META[selfieInitialCharacter].poses[0].id);
        setCaption(
          SELFIE_CHARACTER_META[selfieInitialCharacter].captionPresets[0],
        );
      }
      if (userProfile?.social_handle) {
        setSocialHandle((prev) => prev || userProfile.social_handle || '');
      }
      setDeclinedVCircle(false);
      setStatusNotice(null);
      setErrorNotice(null);
      void fetchContestData(gallerySort);
    });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    selfieInitialCharacter,
    userProfile?.social_handle,
    fetchContestData,
    gallerySort,
  ]);

  const effectiveTotalOrders = Math.max(
    customerMemory?.total_orders ?? 0,
    userOrders.filter((o) =>
      ['paid', 'fulfilling', 'shipped', 'delivered'].includes(o.status),
    ).length,
    serverGateOrders ?? 0,
  );
  const effectiveIsVip =
    effectiveTotalOrders >= 3 ||
    Number(customerMemory?.lifetime_spend ?? 0) >= 150;
  const effectiveVCircleOptIn = Boolean(
    userProfile?.v_circle_opt_in || serverVCircleOptIn,
  );

  const gateSummary = useMemo(
    () =>
      evaluateAllSelfieGates({
        isSignedIn: Boolean(authAccessToken),
        totalOrders: effectiveTotalOrders,
        isVip: effectiveIsVip,
        vCircleOptIn: effectiveVCircleOptIn,
      }),
    [
      authAccessToken,
      effectiveTotalOrders,
      effectiveIsVip,
      effectiveVCircleOptIn,
    ],
  );

  const activeGate = gateSummary.characters[selectedCharacter];

  const riderDisplayName =
    userProfile?.mechanic_handle ||
    userProfile?.display_name ||
    userProfile?.full_name ||
    'Hard R Rider';

  const firstBike = userProfile?.garage_bikes?.[0];
  const riderBikeLabel = firstBike
    ? [firstBike.year, firstBike.make, firstBike.model]
        .filter(Boolean)
        .join(' ')
        .trim()
    : 'Custom Sled';

  const handleUpdateArConfig = useCallback((patch: Partial<ArSceneConfig>) => {
    setArConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const existingEntryForChar = myEntries.find(
    (entry) =>
      entry.character_name === selectedCharacter &&
      entry.moderation_status !== 'rejected',
  );

  const handleClose = () => {
    setLightboxEntry(null);
    useShopStore.getState().setOpenDrawer(null);
  };

  const handleSelectCharacter = (char: SelfieCharacterId) => {
    setSelectedCharacter(char);
    setPoseId(SELFIE_CHARACTER_META[char].poses[0].id);
    setCaption(SELFIE_CHARACTER_META[char].captionPresets[0]);
    setDeclinedVCircle(false);
    setStatusNotice(null);
    setErrorNotice(null);

    const gate = gateSummary.characters[char];
    if (!gate.unlocked) {
      trackShopEvent(
        'selfie_gate_blocked',
        { character: char, reason: gate.reason },
        authAccessToken,
      );
    }
  };

  const handleResnap3D = () => {
    const snap = captureShop3DSnapshot();
    if (snap) {
      setLiveSnapshot(snap);
      setBackdrop('live_3d');
      setStatusNotice('Captured fresh live 3D shop frame!');
    } else {
      setErrorNotice('3D canvas snapshot unavailable — try a 2D shop backdrop.');
    }
  };

  const handleJoinVCircle = async () => {
    if (!authAccessToken || actionBusy) return;
    setActionBusy(true);
    setErrorNotice(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${authAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ v_circle_opt_in: true }),
      });
      const json = (await res.json()) as {
        profile?: UserProfile;
        error?: string;
      };
      if (!res.ok || !json.profile) {
        setErrorNotice(json.error ?? "Unable to opt into V's Exclusive Circle.");
        return;
      }
      const store = useShopStore.getState();
      store.setAuthState(
        authAccessToken,
        json.profile,
        store.isAdminUser,
        store.customerMemory,
      );
      setServerVCircleOptIn(true);
      setDeclinedVCircle(false);
      trackShopEvent(
        'selfie_v_circle_opt_in',
        { source: 'selfie_booth' },
        authAccessToken,
      );
      setStatusNotice("Welcome behind the velvet rope! V's booth is unlocked.");
    } catch {
      setErrorNotice('Network error updating Exclusive Circle preference.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleShare = async () => {
    if (!activeAsset) return;
    const outcome = await shareSelfieAsset(activeAsset, {
      character: selectedCharacter,
      socialHandle,
      caption,
    });
    if (outcome === 'cancelled') return;

    trackShopEvent(
      'selfie_download_share',
      { character: selectedCharacter, aspect, method: outcome },
      authAccessToken,
    );
    setStatusNotice(
      outcome === 'shared'
        ? 'Shared your shop selfie!'
        : 'Saved high-res selfie PNG to downloads!',
    );
  };

  const handleDownload = () => {
    if (!activeAsset) return;
    downloadSelfieAsset(activeAsset);
    trackShopEvent(
      'selfie_download_share',
      { character: selectedCharacter, aspect, method: 'download' },
      authAccessToken,
    );
    setStatusNotice('Downloaded selfie PNG!');
  };

  const handleCopyShareCaption = async () => {
    const text = buildSelfieShareCaption({
      character: selectedCharacter,
      socialHandle,
      caption,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2200);
    } catch {
      setErrorNotice('Clipboard blocked — copy caption manually.');
    }
  };

  const handleSubmitEntry = async () => {
    if (!authAccessToken || !activeAsset || !activeContest || actionBusy) return;
    setActionBusy(true);
    setErrorNotice(null);
    setStatusNotice(null);
    try {
      const form = new FormData();
      form.append('contestId', activeContest.id);
      form.append('character', selectedCharacter);
      form.append('poseId', poseId);
      form.append('aspect', aspect);
      form.append('caption', caption);
      form.append('socialPlatform', socialPlatform);
      form.append('socialHandle', socialHandle);
      form.append(
        'image',
        new File([activeAsset.uploadBlob], `selfie-${selectedCharacter}.jpg`, {
          type: activeAsset.uploadMime,
        }),
      );

      const res = await fetch('/api/selfies/submit', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authAccessToken}` },
        body: form,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        setErrorNotice(json.error ?? 'Unable to submit selfie.');
        return;
      }

      setStatusNotice(
        'Submitted to the moderation queue! Once approved by /admin, riders can vote on it in the Gallery.',
      );
      await fetchContestData(gallerySort);
    } catch {
      setErrorNotice('Network error uploading selfie.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleVote = async (entry: CharacterSelfieEntry) => {
    if (!authAccessToken) {
      setShowVoterSsoPrompt(true);
      setErrorNotice('Sign in with Google or Apple to vote (1 vote per entry).');
      return;
    }
    if (actionBusy) return;
    setActionBusy(true);
    setErrorNotice(null);
    try {
      const res = await fetch('/api/selfies/vote', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          selfieId: entry.id,
          action: entry.hasVoted ? 'unvote' : 'vote',
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        voted?: boolean;
        voteCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorNotice(json.error ?? 'Unable to record vote.');
        return;
      }

      setEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id
            ? {
                ...item,
                hasVoted: Boolean(json.voted),
                vote_count: json.voteCount ?? item.vote_count,
              }
            : item,
        ),
      );
      await fetchContestData(gallerySort);
    } catch {
      setErrorNotice('Network error saving vote.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const nextIdx = idx === 0 ? 1 : 0;
    const nextTab = nextIdx === 0 ? 'booth' : 'gallery';
    setActiveTab(nextTab);
    tabRefs.current[nextIdx]?.focus();
  };

  const filteredGallery = useMemo(() => {
    const base =
      galleryCharFilter === 'all'
        ? entries
        : entries.filter((e) => e.character_name === galleryCharFilter);
    return [...base].sort((a, b) => {
      if (gallerySort === 'votes') {
        return b.vote_count - a.vote_count;
      }
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [entries, galleryCharFilter, gallerySort]);

  const charMeta = SELFIE_CHARACTER_META[selectedCharacter];

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="selfie-modal-title"
      onClose={(e) => {
        e.currentTarget.returnValue = '';
        if (useShopStore.getState().openDrawer === 'SELFIE_CONTEST') {
          useShopStore.getState().setOpenDrawer(null);
        }
      }}
      className="m-auto max-h-[93dvh] w-[min(96dvw,980px)] overflow-y-auto border-0 bg-transparent p-0 text-black"
    >
      <div
        data-selfie-card="true"
        className="rounded-3xl border-4 border-black bg-amber-50 p-4 shadow-[12px_12px_0px_#000] sm:p-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-4 border-black pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-3 border-black bg-amber-300 shadow-[3px_3px_0px_#000]">
              <Camera className="h-6 w-6 text-black" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-red-700">
                HARD R CYCLES • IN-SITE CONTEST STATION
              </p>
              <h1
                id="selfie-modal-title"
                className="text-xl font-black uppercase leading-tight sm:text-2xl"
              >
                Selfie Contest Booth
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

        {/* Active Contest & Winner Spotlight Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-3 border-black bg-zinc-900 p-3 text-white shadow-[4px_4px_0px_#000]">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md border border-black bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase text-black">
                {activeContest ? activeContest.status : 'Standby'}
              </span>
              {activeContest ? (
                <span className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                  {activeContest.cadence} • {formatCountdown(activeContest.ends_at)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate text-sm font-black uppercase text-amber-200">
              {activeContest?.title ?? 'Hard R Shop Selfie Showdown'}
            </p>
            <p className="text-[11px] font-bold text-zinc-300">
              Top voted selfie wins the Shop Wall Spotlight + 1 curated official channel shoutout.
            </p>
          </div>

          {latestWinner ? (
            <div className="flex items-center gap-2.5 rounded-xl border-2 border-amber-300 bg-zinc-800 px-2.5 py-1.5">
              {/* Public Supabase Storage thumbnail */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={latestWinner.image_url}
                alt={`Winner ${latestWinner.rider_display_name}`}
                className="h-11 w-11 rounded-lg border border-black object-cover"
              />
              <div className="text-xs">
                <p className="flex items-center gap-1 font-black uppercase text-amber-300">
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  {latestWinner.isWinner ? 'Reigning Winner' : '#1 Leader'}
                </p>
                <p className="font-bold text-white">
                  {latestWinner.user_social_handle || latestWinner.rider_display_name}{' '}
                  <span className="text-emerald-300">▲ {latestWinner.vote_count}</span>
                </p>
                {latestWinner.external_post_url ? (
                  <a
                    href={latestWinner.external_post_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] font-black uppercase text-sky-300 underline"
                  >
                    Official Shoutout ↗
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {!migrationReady ? (
          <div
            role="status"
            className="mt-3 rounded-2xl border-3 border-black bg-amber-200 p-3 text-xs font-bold text-black"
          >
            Selfie Contest database tables are not applied yet — local PNG downloads still work immediately!
          </div>
        ) : null}

        {/* Accessible Tabs (Color + Bottom Border Shape Indicator) */}
        <div
          role="tablist"
          aria-label="Selfie Contest Sections"
          className="mt-3 flex gap-2 border-b-2 border-black/15 pb-2"
        >
          <button
            ref={(el) => {
              tabRefs.current[0] = el;
            }}
            id="selfie-tab-booth"
            type="button"
            role="tab"
            aria-selected={activeTab === 'booth'}
            tabIndex={activeTab === 'booth' ? 0 : -1}
            onKeyDown={(e) => handleTabKeyDown(e, 0)}
            onClick={() => setActiveTab('booth')}
            className={`relative min-h-11 flex-1 cursor-pointer rounded-t-xl border-2 border-black px-3 text-xs font-black uppercase ${
              activeTab === 'booth'
                ? 'border-b-4 border-b-amber-400 bg-zinc-900 text-amber-300'
                : 'bg-white text-black hover:bg-amber-100'
            }`}
          >
            Photo Booth
          </button>
          <button
            ref={(el) => {
              tabRefs.current[1] = el;
            }}
            id="selfie-tab-gallery"
            type="button"
            role="tab"
            aria-selected={activeTab === 'gallery'}
            tabIndex={activeTab === 'gallery' ? 0 : -1}
            onKeyDown={(e) => handleTabKeyDown(e, 1)}
            onClick={() => setActiveTab('gallery')}
            className={`relative min-h-11 flex-1 cursor-pointer rounded-t-xl border-2 border-black px-3 text-xs font-black uppercase ${
              activeTab === 'gallery'
                ? 'border-b-4 border-b-emerald-400 bg-zinc-900 text-emerald-300'
                : 'bg-white text-black hover:bg-amber-100'
            }`}
          >
            Gallery &amp; Votes ({entries.length})
          </button>
        </div>

        {/* Status / Error Alerts */}
        {statusNotice ? (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl border-2 border-black bg-emerald-200 px-3 py-2 text-xs font-black text-emerald-950"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusNotice}</span>
          </div>
        ) : null}
        {errorNotice ? (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border-2 border-red-700 bg-red-100 px-3 py-2 text-xs font-black text-red-900"
          >
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorNotice}</span>
          </div>
        ) : null}

        {/* TAB 1: PHOTO BOOTH */}
        <div
          role="tabpanel"
          aria-labelledby="selfie-tab-booth"
          hidden={activeTab !== 'booth'}
        >
          <div className="mt-3 space-y-4">
            {/* Character Selector Strip */}
            <div className="grid gap-2 sm:grid-cols-3">
              {(['scooter', 'v', 'dick'] as const).map((char) => {
                const meta = SELFIE_CHARACTER_META[char];
                const gate = gateSummary.characters[char];
                const isSelected = selectedCharacter === char;
                return (
                  <button
                    key={char}
                    type="button"
                    onClick={() => handleSelectCharacter(char)}
                    aria-pressed={isSelected}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border-3 border-black p-2.5 text-left transition-transform ${
                      isSelected
                        ? 'bg-zinc-900 text-white shadow-[4px_4px_0px_#000]'
                        : 'bg-white text-black hover:bg-amber-100'
                    }`}
                  >
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 border-black bg-amber-200">
                      <Image
                        src={gate.unlocked ? meta.portraitSrc : meta.lockedPortraitSrc}
                        alt={meta.displayName}
                        fill
                        className="object-contain object-top"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black uppercase">
                        {meta.displayName}
                      </p>
                      <span
                        className={`mt-0.5 inline-block rounded border border-black px-1.5 py-0.5 text-[9px] font-black uppercase ${
                          gate.unlocked
                            ? 'bg-emerald-300 text-black'
                            : 'bg-amber-200 text-black'
                        }`}
                      >
                        {gate.unlocked ? gate.badge : `LOCKED • ${gate.badge}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {!activeGate.unlocked ? (
              /* Character Gate Card */
              <div className="rounded-3xl border-4 border-black bg-white p-4 shadow-[6px_6px_0px_#000] sm:p-5">
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-3 border-black bg-amber-200 shadow-[3px_3px_0px_#000]">
                    <Image
                      src={charMeta.lockedPortraitSrc}
                      alt={`${charMeta.displayName} gate`}
                      fill
                      className="object-contain object-top"
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <span className="inline-flex items-center gap-1 rounded-md border border-black bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      {activeGate.badge}
                    </span>
                    <h2 className="text-lg font-black uppercase text-black">
                      {activeGate.headline}
                    </h2>
                    <p className="text-sm font-bold leading-snug text-zinc-800">
                      &ldquo;
                      {declinedVCircle && activeGate.declineRoast
                        ? activeGate.declineRoast
                        : activeGate.roastLine}
                      &rdquo;
                    </p>
                  </div>
                </div>

                {activeGate.reason === 'unauthenticated' ? (
                  <div className="mt-4 rounded-2xl border-2 border-black bg-amber-50 p-3">
                    <SsoSignInButtons compact />
                  </div>
                ) : activeGate.reason === 'v_circle_required' ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleJoinVCircle}
                      className="min-h-11 cursor-pointer rounded-2xl border-3 border-black bg-emerald-400 px-4 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-300 disabled:opacity-50"
                    >
                      {actionBusy
                        ? 'Unlocking Circle...'
                        : "Join V's Exclusive Circle"}
                    </button>
                    {!declinedVCircle ? (
                      <button
                        type="button"
                        onClick={() => setDeclinedVCircle(true)}
                        className="min-h-11 cursor-pointer rounded-2xl border-2 border-black bg-zinc-100 px-4 text-xs font-black uppercase text-black hover:bg-zinc-200"
                      >
                        No Thanks
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSelectCharacter('scooter')}
                        className="min-h-11 cursor-pointer rounded-2xl border-2 border-black bg-sky-300 px-4 text-xs font-black uppercase text-black hover:bg-sky-200"
                      >
                        Snap with Scooter Instead
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        useShopStore
                          .getState()
                          .setOpenDrawer('APPAREL', 'ALL');
                      }}
                      className="min-h-11 cursor-pointer rounded-2xl border-3 border-black bg-amber-300 px-4 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200"
                    >
                      {activeGate.ctaLabel ?? 'Hit the Apparel Racks →'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectCharacter('scooter')}
                      className="min-h-11 cursor-pointer rounded-2xl border-2 border-black bg-sky-200 px-4 text-xs font-black uppercase text-black hover:bg-sky-300"
                    >
                      Switch to Scooter Booth
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Unlocked Composer Grid */
              <div className="grid gap-4 lg:grid-cols-12">
                {/* Left Column: Composer Controls */}
                <div className="space-y-3 lg:col-span-5">
                  <div className="space-y-3 rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                    <div>
                      <span className="mb-1 block text-[11px] font-black uppercase text-zinc-700">
                        {charMeta.displayName}&apos;s Pose
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {charMeta.poses.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setPoseId(p.id)}
                            aria-pressed={poseId === p.id}
                            className={`cursor-pointer rounded-xl border-2 border-black px-2 py-2 text-[10px] font-black uppercase ${
                              poseId === p.id
                                ? 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-zinc-700">
                          Shop Backdrop
                        </span>
                        <button
                          type="button"
                          onClick={handleResnap3D}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase hover:bg-amber-200"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          Re-Snap 3D View
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {SELFIE_BACKDROPS.map((bg) => (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() => setBackdrop(bg.id)}
                            aria-pressed={backdrop === bg.id}
                            className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-2 text-left ${
                              backdrop === bg.id
                                ? 'bg-emerald-300 text-black shadow-[2px_2px_0px_#000]'
                                : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                            }`}
                          >
                            <span className="block text-[11px] font-black uppercase">
                              {bg.label}
                            </span>
                            <span className="block text-[9px] font-bold text-zinc-700">
                              {bg.subtitle}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-1 block text-[11px] font-black uppercase text-zinc-700">
                        AR Scene Framing ({charMeta.displayName} &amp; Bike)
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['left', 'center', 'right'] as ArCharacterSide[]).map(
                          (side) => (
                            <button
                              key={side}
                              type="button"
                              onClick={() =>
                                handleUpdateArConfig({ characterSide: side })
                              }
                              aria-pressed={arConfig.characterSide === side}
                              className={`cursor-pointer rounded-xl border-2 border-black px-2 py-1.5 text-[10px] font-black uppercase ${
                                arConfig.characterSide === side
                                  ? 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                              }`}
                            >
                              {side}
                            </button>
                          ),
                        )}
                      </div>

                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ['behind_user', 'Behind You (AR)'],
                            ['side_by_side', 'Side-by-Side'],
                          ] as Array<[ArCharacterDepth, string]>
                        ).map(([depth, label]) => (
                          <button
                            key={depth}
                            type="button"
                            onClick={() =>
                              handleUpdateArConfig({ characterDepth: depth })
                            }
                            aria-pressed={arConfig.characterDepth === depth}
                            className={`cursor-pointer rounded-xl border-2 border-black px-2 py-1.5 text-[10px] font-black uppercase ${
                              arConfig.characterDepth === depth
                                ? 'bg-emerald-300 text-black shadow-[2px_2px_0px_#000]'
                                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        {AR_BIKE_PROPS.map((bike) => (
                          <button
                            key={bike.id}
                            type="button"
                            onClick={() =>
                              handleUpdateArConfig({ bikeProp: bike.id })
                            }
                            aria-pressed={arConfig.bikeProp === bike.id}
                            className={`cursor-pointer rounded-xl border-2 border-black px-2 py-1.5 text-[10px] font-black uppercase ${
                              arConfig.bikeProp === bike.id
                                ? 'bg-zinc-900 text-amber-300'
                                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                            }`}
                          >
                            {bike.label}
                          </button>
                        ))}
                      </div>

                      <div className="mt-2 grid grid-cols-2 gap-2.5">
                        <label className="block text-[10px] font-black uppercase text-zinc-700">
                          {charMeta.displayName} Size ({Math.round(arConfig.characterScale * 100)}%)
                          <input
                            type="range"
                            min={0.65}
                            max={1.35}
                            step={0.05}
                            value={arConfig.characterScale}
                            onChange={(e) =>
                              handleUpdateArConfig({
                                characterScale: Number(e.target.value),
                              })
                            }
                            className="mt-1 w-full accent-black"
                          />
                        </label>
                        <label className="block text-[10px] font-black uppercase text-zinc-700">
                          Your Size ({Math.round(arConfig.userScale * 100)}%)
                          <input
                            type="range"
                            min={0.65}
                            max={1.35}
                            step={0.05}
                            value={arConfig.userScale}
                            onChange={(e) =>
                              handleUpdateArConfig({
                                userScale: Number(e.target.value),
                              })
                            }
                            className="mt-1 w-full accent-black"
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="selfie-caption-input"
                        className="mb-1 block text-[11px] font-black uppercase text-zinc-700"
                      >
                        Comic Caption (Optional)
                      </label>
                      <input
                        id="selfie-caption-input"
                        type="text"
                        maxLength={140}
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        placeholder="Drop a caption or pick a shop preset..."
                        className="min-h-10 w-full rounded-xl border-2 border-black bg-amber-50 px-3 text-sm font-bold text-black"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {charMeta.captionPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setCaption(preset)}
                            className="cursor-pointer rounded-lg border border-black bg-zinc-100 px-2 py-1 text-[10px] font-bold text-zinc-800 hover:bg-amber-200"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Canvas Preview + Export + Contest Submit */}
                <div className="space-y-3 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl border-2 border-black bg-white p-0.5 shadow-[2px_2px_0px_#000]">
                      <button
                        type="button"
                        onClick={() => setAspect('square')}
                        className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-black uppercase ${
                          aspect === 'square'
                            ? 'bg-zinc-900 text-amber-300'
                            : 'text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        Square (1:1)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAspect('story')}
                        className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-black uppercase ${
                          aspect === 'story'
                            ? 'bg-zinc-900 text-amber-300'
                            : 'text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        Story (9:16)
                      </button>
                    </div>
                    <span className="text-[11px] font-black uppercase text-zinc-600">
                      $0 On-Device AR Cartoon Cam
                    </span>
                  </div>

                  <ArSelfieCameraBooth
                    isActive={
                      isOpen && activeTab === 'booth' && activeGate.unlocked
                    }
                    character={selectedCharacter}
                    poseId={poseId}
                    aspect={aspect}
                    backdrop={backdrop}
                    liveSnapshotDataUrl={liveSnapshot}
                    arConfig={arConfig}
                    riderDisplayName={riderDisplayName}
                    riderBikeLabel={riderBikeLabel}
                    socialHandle={socialHandle}
                    caption={caption}
                    isVip={effectiveIsVip}
                    onUpdateArConfig={handleUpdateArConfig}
                    onAssetReady={setActiveAsset}
                    onCameraError={setErrorNotice}
                  />

                  {/* Instant Personal Share / Download */}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={!activeAsset}
                      onClick={handleShare}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-3 border-black bg-amber-300 px-4 py-2.5 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-amber-200 disabled:opacity-50"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Share / Save PNG
                    </button>
                    <button
                      type="button"
                      disabled={!activeAsset}
                      onClick={handleDownload}
                      className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-3 border-black bg-emerald-400 px-4 py-2.5 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-emerald-300 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyShareCaption}
                      className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-3 border-black bg-white px-3.5 py-2.5 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] hover:bg-zinc-100"
                    >
                      {copiedCaption ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" aria-hidden="true" />
                          Caption
                        </>
                      )}
                    </button>
                  </div>

                  {/* Contest Entry Box */}
                  <div className="rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-1.5 text-xs font-black uppercase text-black">
                        <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                        Enter Active Selfie Contest
                      </h2>
                      <span className="text-[10px] font-black uppercase text-zinc-500">
                        1 entry per character / cycle
                      </span>
                    </div>

                    {!activeContest || activeContest.status !== 'active' ? (
                      <p className="mt-2 text-xs font-bold text-zinc-600">
                        {activeContest?.status === 'voting'
                          ? 'Submissions are locked for this cycle while community voting wraps up. You can still download & share your PNG above!'
                          : 'No open submission window right now — check back soon or share your PNG directly!'}
                      </p>
                    ) : existingEntryForChar ? (
                      <div className="mt-2 rounded-xl border-2 border-black bg-amber-50 p-2.5 text-xs font-bold text-zinc-800">
                        You already entered with{' '}
                        <strong>{charMeta.displayName}</strong> in this cycle (Status:{' '}
                        <span className="uppercase">{existingEntryForChar.moderation_status}</span>
                        ). Try another booth or view your entry in Gallery &amp; Votes!
                      </div>
                    ) : (
                      <div className="mt-2.5 space-y-2.5">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="selfie-social-platform"
                              className="mb-1 block text-[11px] font-black uppercase text-zinc-700"
                            >
                              Shoutout Channel
                            </label>
                            <select
                              id="selfie-social-platform"
                              value={socialPlatform}
                              onChange={(e) =>
                                setSocialPlatform(
                                  e.target.value as SelfieSocialPlatform,
                                )
                              }
                              className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-2.5 text-sm font-bold"
                            >
                              {SELFIE_SOCIAL_PLATFORMS.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  {sp.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="selfie-social-handle"
                              className="mb-1 block text-[11px] font-black uppercase text-zinc-700"
                            >
                              Your @Handle (Winner Tag)
                            </label>
                            <input
                              id="selfie-social-handle"
                              type="text"
                              maxLength={48}
                              value={socialHandle}
                              onChange={(e) => setSocialHandle(e.target.value)}
                              placeholder="@yourhandle"
                              className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!activeAsset || actionBusy || !migrationReady}
                          onClick={handleSubmitEntry}
                          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-3 border-black bg-zinc-900 px-4 text-xs font-black uppercase text-amber-300 shadow-[4px_4px_0px_#000] hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Send className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {actionBusy
                              ? 'Uploading to Contest...'
                              : 'Submit Entry for Gallery Review'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* TAB 2: GALLERY & VOTES */}
        <div
          role="tabpanel"
          aria-labelledby="selfie-tab-gallery"
          hidden={activeTab !== 'gallery'}
        >
          <div className="mt-3 space-y-3">
            {/* Filter & Sort Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All Booths'],
                    ['scooter', 'Scooter'],
                    ['v', 'V'],
                    ['dick', 'Dick'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setGalleryCharFilter(val)}
                    className={`cursor-pointer rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase ${
                      galleryCharFilter === val
                        ? 'bg-zinc-900 text-amber-300'
                        : 'bg-white text-black hover:bg-amber-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setGallerySort('votes')}
                  className={`cursor-pointer rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase ${
                    gallerySort === 'votes'
                      ? 'bg-emerald-300 text-black'
                      : 'bg-white text-zinc-700'
                  }`}
                >
                  Top Voted
                </button>
                <button
                  type="button"
                  onClick={() => setGallerySort('newest')}
                  className={`cursor-pointer rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase ${
                    gallerySort === 'newest'
                      ? 'bg-emerald-300 text-black'
                      : 'bg-white text-zinc-700'
                  }`}
                >
                  Newest
                </button>
              </div>
            </div>

            {showVoterSsoPrompt && !authAccessToken ? (
              <div className="rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                <p className="mb-2 text-xs font-black uppercase text-black">
                  Sign in with Google or Apple to vote (1 vote per entry):
                </p>
                <SsoSignInButtons compact />
              </div>
            ) : null}

            {/* Signed-in Rider's Own Submissions Status */}
            {myEntries.length > 0 ? (
              <div className="rounded-2xl border-2 border-black bg-white p-3">
                <p className="text-[11px] font-black uppercase text-zinc-700">
                  Your Submissions in This Contest ({myEntries.length})
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {myEntries.map((me) => (
                    <div
                      key={me.id}
                      className="flex items-center gap-2 rounded-xl border-2 border-black bg-amber-50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-black uppercase">
                        {SELFIE_CHARACTER_META[me.character_name].displayName}
                      </span>
                      <span
                        className={`rounded border border-black px-1.5 py-0.5 text-[10px] font-black uppercase ${
                          me.moderation_status === 'approved'
                            ? 'bg-emerald-300 text-black'
                            : me.moderation_status === 'rejected'
                              ? 'bg-red-200 text-red-900'
                              : 'bg-amber-200 text-black'
                        }`}
                      >
                        {me.moderation_status}
                      </span>
                      {me.moderation_note ? (
                        <span className="text-[11px] font-bold text-zinc-600">
                          — {me.moderation_note}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {loadingGallery && entries.length === 0 ? (
              <div className="rounded-2xl border-3 border-black bg-white p-8 text-center text-xs font-black uppercase text-zinc-500">
                Loading approved contest gallery...
              </div>
            ) : filteredGallery.length === 0 ? (
              <div className="rounded-2xl border-3 border-black bg-white p-8 text-center text-xs font-bold text-zinc-600">
                No approved selfies on the board yet — snap one in Photo Booth and enter!
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredGallery.map((entry) => {
                  const meta = SELFIE_CHARACTER_META[entry.character_name];
                  return (
                    <article
                      key={entry.id}
                      className="flex flex-col overflow-hidden rounded-2xl border-3 border-black bg-white shadow-[4px_4px_0px_#000]"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxEntry(entry)}
                        aria-label={`Inspect selfie by ${entry.rider_display_name}`}
                        className="relative aspect-square w-full cursor-pointer overflow-hidden border-b-3 border-black bg-zinc-900"
                      >
                        {/* Public contest entry image */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={entry.image_url}
                          alt={`Selfie with ${meta.displayName} by ${entry.rider_display_name}`}
                          loading="lazy"
                          className="h-full w-full object-contain"
                        />
                        {entry.isWinner ? (
                          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-lg border-2 border-black bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase text-black shadow-[2px_2px_0px_#000]">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Winner
                          </span>
                        ) : null}
                        <span className="absolute top-2 right-2 rounded-lg border-2 border-black bg-zinc-900 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                          {meta.displayName}
                        </span>
                      </button>

                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div>
                          <p className="truncate text-xs font-black text-black">
                            {entry.user_social_handle || entry.rider_display_name}
                          </p>
                          {entry.caption ? (
                            <p className="mt-1 line-clamp-2 text-[11px] font-bold text-zinc-700">
                              &ldquo;{entry.caption}&rdquo;
                            </p>
                          ) : null}
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase text-zinc-500">
                            {entry.social_platform !== 'none'
                              ? entry.social_platform
                              : 'Shop Floor'}
                          </span>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleVote(entry)}
                            aria-pressed={Boolean(entry.hasVoted)}
                            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black px-3 text-xs font-black uppercase ${
                              entry.hasVoted
                                ? 'bg-emerald-400 text-black shadow-[2px_2px_0px_#000]'
                                : 'bg-amber-100 text-black hover:bg-amber-200'
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{entry.vote_count}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Lightbox Overlay Inside Modal */}
        {lightboxEntry ? (
          <div
            role="presentation"
            onClick={() => setLightboxEntry(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[88dvh] max-w-xl rounded-3xl border-4 border-black bg-amber-50 p-3 shadow-[10px_10px_0px_#000]"
            >
              <button
                type="button"
                onClick={() => setLightboxEntry(null)}
                aria-label="Close enlarged selfie"
                className="absolute top-3 right-3 z-10 flex cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-white p-2 hover:bg-zinc-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
              {/* Enlarged gallery image */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxEntry.image_url}
                alt={`Enlarged selfie by ${lightboxEntry.rider_display_name}`}
                className="max-h-[70dvh] w-full rounded-2xl border-2 border-black bg-zinc-900 object-contain"
              />
              <div className="mt-2 flex items-center justify-between gap-2 px-1 text-xs">
                <div>
                  <p className="font-black text-black">
                    {lightboxEntry.user_social_handle ||
                      lightboxEntry.rider_display_name}
                  </p>
                  {lightboxEntry.caption ? (
                    <p className="font-bold text-zinc-700">
                      &ldquo;{lightboxEntry.caption}&rdquo;
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => handleVote(lightboxEntry)}
                  className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-emerald-300 px-3 text-xs font-black uppercase text-black"
                >
                  <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>▲ {lightboxEntry.vote_count}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
