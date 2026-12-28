'use client';

import {
  Check,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Tv,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  AdminSkitSubmissionRecord,
  AdminSkitsApiResponse,
  EpisodeKnowledgeRecord,
  EpisodeManifest,
  SkitBlankRecord,
  SkitContestRecord,
  SkitContestStatus,
  SkitModerationStatus,
  SocialDispatchRecord,
} from './types';

interface AdminSkitsTabProps {
  accessToken: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminSkitsTab({
  accessToken,
  onNotice,
  onError,
}: AdminSkitsTabProps) {
  const [loading, setLoading] = useState(false);
  const [migrationReady, setMigrationReady] = useState(true);
  const [contests, setContests] = useState<SkitContestRecord[]>([]);
  const [blanks, setBlanks] = useState<SkitBlankRecord[]>([]);
  const [submissions, setSubmissions] = useState<AdminSkitSubmissionRecord[]>(
    [],
  );
  const [episodes, setEpisodes] = useState<EpisodeKnowledgeRecord[]>([]);
  const [dispatches, setDispatches] = useState<SocialDispatchRecord[]>([]);

  const [manifestPreview, setManifestPreview] = useState<EpisodeManifest | null>(
    null,
  );
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [publishVideoUrl, setPublishVideoUrl] = useState('');
  const [publishSku, setPublishSku] = useState('');
  const [customManifestJson, setCustomManifestJson] = useState('');

  // Create new Skit form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newEpisodeCode, setNewEpisodeCode] = useState('ep_2026_005');
  const [newPremise, setNewPremise] = useState('');
  const [newMerchSku, setNewMerchSku] = useState('');
  const [newToolLabel, setNewToolLabel] = useState('Weird tool or additive');
  const [newPartLabel, setNewPartLabel] = useState('Motorcycle part');
  const [newExcuseLabel, setNewExcuseLabel] = useState('Shop excuse');
  const [newPunchlineLabel, setNewPunchlineLabel] = useState("V's closing roast");

  // Official Social Publisher state
  const [content360Configured, setContent360Configured] = useState(false);
  const [content360WebhookConfigured, setContent360WebhookConfigured] = useState(false);
  const [socialSourceType, setSocialSourceType] = useState<
    'episode_drop' | 'selfie_winner'
  >('episode_drop');
  const [socialMediaUrl, setSocialMediaUrl] = useState('');
  const [socialWinnerHandle, setSocialWinnerHandle] = useState('@WinnerRider');
  const [socialChar, setSocialChar] = useState<'scooter' | 'v' | 'dick'>(
    'scooter',
  );

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [skitRes, socialRes] = await Promise.all([
        fetch('/api/admin/skits', {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
        fetch('/api/admin/social-dispatch', {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
      ]);

      if (skitRes.ok) {
        const sJson = (await skitRes.json()) as AdminSkitsApiResponse;
        setMigrationReady(sJson.migrationReady !== false);
        setContests(sJson.contests ?? []);
        setBlanks(sJson.blanks ?? []);
        setSubmissions(sJson.submissions ?? []);
        setEpisodes(sJson.episodes ?? []);
        const active = sJson.contests?.[0];
        if (active?.exported_manifest) {
          setManifestPreview(active.exported_manifest);
        }
        if (active?.merch_drop_sku) {
          setPublishSku((prev) => prev || active.merch_drop_sku || '');
        }
      }
      if (socialRes.ok) {
        const dJson = (await socialRes.json()) as {
          content360Configured?: boolean;
          content360WebhookConfigured?: boolean;
          dispatches?: SocialDispatchRecord[];
        };
        setContent360Configured(Boolean(dJson.content360Configured));
        setContent360WebhookConfigured(Boolean(dJson.content360WebhookConfigured));
        setDispatches(dJson.dispatches ?? []);
      }
    } catch {
      onError('Network error loading Skits & Shop TV admin workspace.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, onError]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadAll();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, loadAll]);

  const activeContest = contests[0] ?? null;
  const activeBlanks = activeContest
    ? blanks.filter((b) => b.contest_id === activeContest.id)
    : [];

  const handleContestStatus = async (
    contestId: string,
    status: SkitContestStatus,
  ) => {
    const res = await fetch('/api/admin/skits', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'set_status', contestId, status }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Failed to update skit status.');
      return;
    }
    onNotice(`Updated skit status to "${status}".`);
    await loadAll();
  };

  const handleModerateSubmission = async (
    sub: AdminSkitSubmissionRecord,
    moderationStatus: SkitModerationStatus,
  ) => {
    const res = await fetch('/api/admin/skits', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'moderate_submission',
        submissionId: sub.id,
        moderationStatus,
      }),
    });
    if (!res.ok) {
      onError('Unable to update submission status.');
      return;
    }
    onNotice(`Marked "${sub.entry_text}" as ${moderationStatus}.`);
    await loadAll();
  };

  const handleSetBlankWinner = async (
    blankId: string,
    submissionId: string,
  ) => {
    const res = await fetch('/api/admin/skits', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'set_blank_winner',
        blankId,
        submissionId,
      }),
    });
    if (!res.ok) {
      onError('Unable to set winning entry.');
      return;
    }
    onNotice('Locked winning blank entry!');
    await loadAll();
  };

  const handleCompileManifest = async () => {
    if (!activeContest) return;
    const res = await fetch('/api/admin/skits', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'compile_manifest',
        contestId: activeContest.id,
      }),
    });
    const json = (await res.json()) as {
      manifest?: EpisodeManifest;
      error?: string;
    };
    if (!res.ok || !json.manifest) {
      onError(json.error ?? 'Unable to compile EpisodeManifest.');
      return;
    }
    setManifestPreview(json.manifest);
    onNotice(
      `Compiled EpisodeManifest (${json.manifest.episode_id}) with ${json.manifest.winning_writers.length} community writer credit(s)!`,
    );
    await loadAll();
  };

  const handleCopyManifest = async () => {
    if (!manifestPreview) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(manifestPreview, null, 2),
      );
      setCopiedManifest(true);
      window.setTimeout(() => setCopiedManifest(false), 2200);
    } catch {
      onError('Clipboard blocked.');
    }
  };

  const handleDownloadPromptPack = () => {
    if (!manifestPreview) return;
    const blob = new Blob(
      [JSON.stringify(manifestPreview.hardrtoons_prompt_pack, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${manifestPreview.episode_id}_prompt_pack.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handlePublishToEpisodeKnowledge = async (manifestToSync: EpisodeManifest) => {
    const res = await fetch('/api/admin/episodes', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        manifest: manifestToSync,
        contestId: activeContest?.id,
        videoUrl: publishVideoUrl.trim() || null,
        associatedSku: publishSku.trim() || manifestToSync.merch_drop_sku,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to sync episode into Shop TV.');
      return;
    }
    onNotice(
      `Synced "${manifestToSync.title}" into Shop TV & zero-API NPC lore! Dick, V & Scooter now quote it live.`,
    );
    await loadAll();
  };

  const handleSyncCustomManifest = async () => {
    let parsed: EpisodeManifest;
    try {
      parsed = JSON.parse(customManifestJson) as EpisodeManifest;
    } catch {
      onError('Invalid EpisodeManifest JSON.');
      return;
    }
    await handlePublishToEpisodeKnowledge(parsed);
    setCustomManifestJson('');
  };

  const handleCreateContest = async (e: FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/skits', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: newTitle.trim(),
        episodeCode: newEpisodeCode.trim(),
        premise: newPremise.trim(),
        merchDropSku: newMerchSku.trim() || null,
        blanks: [
          {
            blank_key: 'ABSURD_TOOL',
            prompt_label: newToolLabel,
            placeholder_example: 'metric crescent hammer',
            max_chars: 44,
          },
          {
            blank_key: 'BIKE_PART',
            prompt_label: newPartLabel,
            placeholder_example: 'primary gasket',
            max_chars: 36,
          },
          {
            blank_key: 'SHOP_EXCUSE',
            prompt_label: newExcuseLabel,
            placeholder_example: 'missing 10mm socket jar',
            max_chars: 48,
          },
          {
            blank_key: 'DICK_PUNCHLINE',
            prompt_label: newPunchlineLabel,
            placeholder_example: 'Put down the impact gun before I call your mom.',
            max_chars: 96,
          },
        ],
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to create skit contest.');
      return;
    }
    setShowCreateForm(false);
    setNewTitle('');
    setNewPremise('');
    onNotice('Created new weekly Mad-Libs Skit contest!');
    await loadAll();
  };

  const handleDeleteEpisode = async (ep: EpisodeKnowledgeRecord) => {
    const res = await fetch(`/api/admin/episodes?id=${ep.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      onError('Unable to delete episode.');
      return;
    }
    onNotice(`Removed "${ep.title}" from Shop TV archive.`);
    await loadAll();
  };

  const handleSocialDispatch = async (mode: 'dry_run' | 'draft' | 'live') => {
    const latestEp = episodes[0] ?? null;
    const payload =
      socialSourceType === 'episode_drop' && latestEp
        ? {
            mode,
            sourceType: 'episode_drop',
            sourceId: latestEp.episode_id,
            title: latestEp.title,
            summary: latestEp.summary,
            writers: latestEp.winning_writers,
            dropSku: latestEp.associated_sku,
            mediaUrl: socialMediaUrl.trim() || latestEp.video_url || null,
          }
        : {
            mode,
            sourceType: 'selfie_winner',
            sourceId: 'selfie-winner',
            title: 'Weekly Shop Floor Selfie Showdown',
            summary: 'Top voted rider selfie crowned on the Shop Wall Board.',
            selfieWinnerHandle: socialWinnerHandle.trim() || '@Rider',
            selfieCharacter: socialChar,
            mediaUrl: socialMediaUrl.trim() || null,
          };

    const res = await fetch('/api/admin/social-dispatch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as {
      results?: Array<{ status: string }>;
      error?: string;
    };
    if (!res.ok) {
      onError(json.error ?? 'Social dispatch failed.');
      return;
    }
    const okCount = (json.results ?? []).filter(
      (r) =>
        r.status === 'dry_run_ok' ||
        r.status === 'draft' ||
        r.status === 'queued' ||
        r.status === 'published',
    ).length;
    onNotice(
      mode === 'dry_run'
        ? `Dry Run validated ${okCount}/${json.results?.length ?? 0} @HardRCycles posts with 3D deep links!`
        : mode === 'draft'
          ? `Saved Content360 draft covering ${okCount}/${json.results?.length ?? 0} @HardRCycles channels.`
          : `Published/queued ${okCount}/${json.results?.length ?? 0} @HardRCycles posts.`,
    );
    await loadAll();
  };

  if (!migrationReady) {
    return (
      <div className="rounded-2xl border-3 border-black bg-amber-200 p-4 text-xs font-bold text-black shadow-[3px_3px_0px_#000]">
        Run <code>supabase/migrations/008_skit_madlibs.sql</code> in Supabase SQL Editor to enable Weekly Mad-Libs Skits, Shop TV Episode Sync, and Official-API Social Dispatch.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Active Mad-Libs Skit Lifecycle & Manifest Compiler */}
      <div className="rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
              Weekly Mad-Libs Skit Contest
            </p>
            <h3 className="flex items-center gap-2 text-base font-black uppercase text-black">
              <Tv className="h-4 w-4 text-red-600" aria-hidden="true" />
              {activeContest
                ? `${activeContest.episode_code} • ${activeContest.title}`
                : 'No Skit Contest Yet'}
            </h3>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-zinc-100 px-3 text-xs font-black uppercase hover:bg-zinc-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase hover:bg-amber-200"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Weekly Skit
            </button>
          </div>
        </div>

        {activeContest ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3">
            {(['submitting', 'voting', 'locked', 'published'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleContestStatus(activeContest.id, st)}
                  className={`min-h-9 cursor-pointer rounded-xl border-2 border-black px-3 text-xs font-black uppercase ${
                    activeContest.status === st
                      ? 'bg-zinc-900 text-amber-300'
                      : 'bg-zinc-100 text-black hover:bg-amber-100'
                  }`}
                >
                  {st}
                </button>
              ),
            )}
            <button
              type="button"
              onClick={handleCompileManifest}
              className="ml-auto flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase text-black hover:bg-emerald-300"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Compile EpisodeManifest
            </button>
          </div>
        ) : null}

        {showCreateForm ? (
          <form
            onSubmit={handleCreateContest}
            className="mt-3 grid gap-3 rounded-2xl border-2 border-black bg-amber-50 p-3 sm:grid-cols-2"
          >
            <div>
              <label
                htmlFor="skit-new-title"
                className="mb-1 block text-xs font-black uppercase"
              >
                Episode Title
              </label>
              <input
                id="skit-new-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Scooter Torques Plastic Oil Drain Plug"
                className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
              />
            </div>
            <div>
              <label
                htmlFor="skit-new-code"
                className="mb-1 block text-xs font-black uppercase"
              >
                Episode ID &amp; Optional Merch SKU
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id="skit-new-code"
                  type="text"
                  required
                  value={newEpisodeCode}
                  onChange={(e) => setNewEpisodeCode(e.target.value)}
                  className="min-h-10 rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
                />
                <input
                  type="text"
                  aria-label="Merch drop SKU"
                  value={newMerchSku}
                  onChange={(e) => setNewMerchSku(e.target.value)}
                  placeholder="episode-005-tee"
                  className="min-h-10 rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="skit-new-premise"
                className="mb-1 block text-xs font-black uppercase"
              >
                Cartoon Premise
              </label>
              <input
                id="skit-new-premise"
                type="text"
                required
                minLength={10}
                value={newPremise}
                onChange={(e) => setNewPremise(e.target.value)}
                placeholder="Dick catches Scooter using an impact gun on a drain plug while V watches."
                className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
              />
            </div>
            <input
              type="text"
              aria-label="ABSURD_TOOL prompt"
              value={newToolLabel}
              onChange={(e) => setNewToolLabel(e.target.value)}
              className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
            />
            <input
              type="text"
              aria-label="BIKE_PART prompt"
              value={newPartLabel}
              onChange={(e) => setNewPartLabel(e.target.value)}
              className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
            />
            <input
              type="text"
              aria-label="SHOP_EXCUSE prompt"
              value={newExcuseLabel}
              onChange={(e) => setNewExcuseLabel(e.target.value)}
              className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
            />
            <input
              type="text"
              aria-label="DICK_PUNCHLINE prompt"
              value={newPunchlineLabel}
              onChange={(e) => setNewPunchlineLabel(e.target.value)}
              className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
            />
            <button
              type="submit"
              className="min-h-10 cursor-pointer rounded-xl border-2 border-black bg-emerald-400 px-4 text-xs font-black uppercase text-black hover:bg-emerald-300 sm:col-span-2"
            >
              Launch Weekly Mad-Libs Contest
            </button>
          </form>
        ) : null}

        {/* Compiled Manifest Preview + HardRToons Export + Shop TV Sync */}
        {manifestPreview ? (
          <div className="mt-3 space-y-2.5 rounded-2xl border-2 border-black bg-zinc-900 p-3 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black uppercase text-amber-300">
                Compiled EpisodeManifest ({manifestPreview.episode_id}) •
                Writers: {manifestPreview.winning_writers.join(', ')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyManifest}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/30 bg-zinc-800 px-2.5 py-1 text-[10px] font-black uppercase hover:bg-zinc-700"
                >
                  {copiedManifest ? (
                    <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  {copiedManifest ? 'Copied!' : 'Copy Manifest'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPromptPack}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/30 bg-zinc-800 px-2.5 py-1 text-[10px] font-black uppercase hover:bg-zinc-700"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Download prompt_pack.json
                </button>
              </div>
            </div>

            <pre className="max-h-40 overflow-auto rounded-xl bg-black p-2.5 text-[10px] text-emerald-300">
              {JSON.stringify(manifestPreview, null, 2)}
            </pre>

            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="url"
                aria-label="Finished MP4 or video URL"
                value={publishVideoUrl}
                onChange={(e) => setPublishVideoUrl(e.target.value)}
                placeholder="Finished MP4 / video URL (optional)"
                className="min-h-9 rounded-xl border border-zinc-700 bg-zinc-800 px-2.5 text-xs font-bold text-white"
              />
              <input
                type="text"
                aria-label="Associated merch handle"
                value={publishSku}
                onChange={(e) => setPublishSku(e.target.value)}
                placeholder="Associated SKU handle (optional)"
                className="min-h-9 rounded-xl border border-zinc-700 bg-zinc-800 px-2.5 text-xs font-bold text-white"
              />
              <button
                type="button"
                onClick={() => handlePublishToEpisodeKnowledge(manifestPreview)}
                className="min-h-9 cursor-pointer rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase text-black hover:bg-emerald-300"
              >
                Publish to Shop TV &amp; NPC Lore
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* 2. Per-Blank Moderation & Winner Overrides */}
      {activeBlanks.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {activeBlanks.map((blank) => {
            const list = submissions.filter((s) => s.blank_id === blank.id);
            return (
              <div
                key={blank.id}
                className="rounded-2xl border-3 border-black bg-white p-3.5 shadow-[3px_3px_0px_#000]"
              >
                <p className="text-xs font-black uppercase text-black">
                  [{blank.blank_key}] — {blank.prompt_label}
                </p>
                {list.length === 0 ? (
                  <p className="mt-2 text-xs font-bold text-zinc-500">
                    No submissions yet.
                  </p>
                ) : (
                  <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {list.map((sub) => (
                      <li
                        key={sub.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black bg-amber-50 p-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-black text-black">
                            &ldquo;{sub.entry_text}&rdquo;
                          </p>
                          <p className="text-[10px] font-bold text-zinc-600">
                            {sub.writer_handle} ({sub.writer_email || 'SSO'}) • ▲{' '}
                            {sub.vote_count} • {sub.moderation_status}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateSubmission(sub, 'approved')
                            }
                            aria-label="Approve entry"
                            className="cursor-pointer rounded border border-black bg-emerald-300 p-1 text-black"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateSubmission(sub, 'rejected')
                            }
                            aria-label="Reject entry"
                            className="cursor-pointer rounded border border-black bg-red-200 p-1 text-red-900"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleSetBlankWinner(blank.id, sub.id)
                            }
                            className={`cursor-pointer rounded border border-black px-2 py-1 text-[10px] font-black uppercase ${
                              blank.winning_submission_id === sub.id
                                ? 'bg-amber-300 text-black'
                                : 'bg-white text-black hover:bg-amber-100'
                            }`}
                          >
                            {blank.winning_submission_id === sub.id
                              ? 'Winner'
                              : 'Pick'}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* 3. Synced Episode Knowledge + Official-API Social Distribution */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Synced Episode Knowledge */}
        <div className="space-y-3 rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000]">
          <h3 className="text-sm font-black uppercase text-black">
            Synced Episode Lore &amp; Shop TV ({episodes.length})
          </h3>

          <ul className="space-y-2 text-xs">
            {episodes.map((ep) => (
              <li
                key={ep.id}
                className="flex items-start justify-between gap-2 rounded-xl border-2 border-black bg-amber-50 p-2.5"
              >
                <div>
                  <p className="font-black text-black">
                    {ep.episode_id}: {ep.title}
                  </p>
                  <p className="text-[11px] font-bold text-zinc-600">
                    Writers: {ep.winning_writers.join(', ')} • Keywords:{' '}
                    {ep.keywords.slice(0, 5).join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteEpisode(ep)}
                  aria-label={`Delete episode ${ep.episode_id}`}
                  className="cursor-pointer rounded-lg border border-black bg-red-100 p-1.5 text-red-800 hover:bg-red-200"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-zinc-200 pt-2">
            <label
              htmlFor="custom-manifest-json"
              className="block text-[11px] font-black uppercase text-zinc-700"
            >
              Or Paste External EpisodeManifest JSON
            </label>
            <textarea
              id="custom-manifest-json"
              rows={3}
              value={customManifestJson}
              onChange={(e) => setCustomManifestJson(e.target.value)}
              placeholder='{"episode_id":"ep_2026_005","slug":"...","title":"..."}'
              className="w-full rounded-xl border-2 border-black bg-white p-2 text-xs font-bold"
            />
            <button
              type="button"
              disabled={!customManifestJson.trim()}
              onClick={handleSyncCustomManifest}
              className="min-h-9 cursor-pointer rounded-xl border-2 border-black bg-zinc-900 px-3 text-xs font-black uppercase text-amber-300 disabled:opacity-50"
            >
              Sync Custom Manifest to NPCs
            </button>
          </div>
        </div>

        {/* Official-API Multi-Channel Social Publisher */}
        <div className="space-y-3 rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-black uppercase text-black">
              <Share2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Content360 Social Dispatch (@HardRCycles)
            </h3>
            <span
              className={`rounded-full border border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                content360Configured
                  ? 'bg-emerald-300 text-black'
                  : 'bg-zinc-200 text-zinc-700'
              }`}
            >
              {content360Configured ? 'Content360 API Connected' : 'Not Configured'}
            </span>
          </div>
          <p className="text-[11px] font-bold text-zinc-600">
            Locked to YT, FB, IG &amp; TikTok (@HardRCycles only — Motophile blocked). Outgoing webhook:{' '}
            <code className="rounded bg-zinc-100 px-1 text-[10px]">
              https://hardrcycles.com/api/webhooks/content360
            </code>{' '}
            ({content360WebhookConfigured ? 'secret set' : 'secret unset'})
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            <select
              aria-label="Social post source type"
              value={socialSourceType}
              onChange={(e) =>
                setSocialSourceType(
                  e.target.value as 'episode_drop' | 'selfie_winner',
                )
              }
              className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
            >
              <option value="episode_drop">Latest Synced Episode Drop</option>
              <option value="selfie_winner">Selfie Winner Shoutout</option>
            </select>
            <input
              type="url"
              aria-label="Media attachment URL"
              value={socialMediaUrl}
              onChange={(e) => setSocialMediaUrl(e.target.value)}
              placeholder="Media URL (optional)"
              className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
            />
          </div>

          {socialSourceType === 'selfie_winner' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                aria-label="Winning rider handle"
                value={socialWinnerHandle}
                onChange={(e) => setSocialWinnerHandle(e.target.value)}
                placeholder="@WinnerHandle"
                className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
              />
              <select
                aria-label="Winning booth character"
                value={socialChar}
                onChange={(e) =>
                  setSocialChar(e.target.value as 'scooter' | 'v' | 'dick')
                }
                className="min-h-9 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
              >
                <option value="scooter">Scooter Booth</option>
                <option value="v">V Booth</option>
                <option value="dick">Dick Booth</option>
              </select>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSocialDispatch('dry_run')}
              className="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-black bg-zinc-100 px-3 text-xs font-black uppercase text-black hover:bg-zinc-200"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Dry Run
            </button>
            <button
              type="button"
              onClick={() => handleSocialDispatch('draft')}
              className="flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase text-black hover:bg-amber-200"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Save Content360 Draft
            </button>
            <button
              type="button"
              onClick={() => handleSocialDispatch('live')}
              className="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-black bg-zinc-900 px-3 text-xs font-black uppercase text-emerald-300 hover:bg-zinc-800"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Publish Now
            </button>
          </div>

          {dispatches.length > 0 ? (
            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-[11px]">
              {dispatches.slice(0, 8).map((d) => {
                const externalUrl =
                  typeof d.provider_response?.externalUrl === 'string'
                    ? d.provider_response.externalUrl
                    : null;
                return (
                  <li
                    key={d.id}
                    className="rounded-xl border border-zinc-300 bg-amber-50 p-2"
                  >
                    <div className="flex items-center justify-between gap-2 font-black">
                      <span className="uppercase">
                        @{d.channel_handle} • {d.platform}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {externalUrl ? (
                          <a
                            href={externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[9px] uppercase text-emerald-800 underline"
                          >
                            View Post
                          </a>
                        ) : null}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] uppercase ${
                            d.status === 'dry_run_ok' ||
                            d.status === 'published' ||
                            d.status === 'queued'
                              ? 'bg-emerald-300 text-black'
                              : d.status === 'draft'
                                ? 'bg-amber-300 text-black'
                                : 'bg-red-200 text-red-900'
                          }`}
                        >
                          {d.status}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 line-clamp-2 font-bold text-zinc-700">
                      {d.caption}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
