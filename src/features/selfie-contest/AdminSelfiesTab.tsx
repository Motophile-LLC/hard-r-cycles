'use client';

import {
  Camera,
  Check,
  Copy,
  Crown,
  Plus,
  RefreshCw,
  ThumbsUp,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  buildWinnerShoutoutCaption,
  SELFIE_CHARACTER_META,
} from './gates';
import type {
  AdminCharacterSelfieEntry,
  AdminSelfiesApiResponse,
  SelfieContestCadence,
  SelfieContestRecord,
  SelfieContestStatus,
  SelfieModerationStatus,
} from './types';

interface AdminSelfiesTabProps {
  accessToken: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onPendingCountChange?: (count: number) => void;
}

export function AdminSelfiesTab({
  accessToken,
  onNotice,
  onError,
  onPendingCountChange,
}: AdminSelfiesTabProps) {
  const [loading, setLoading] = useState(false);
  const [migrationReady, setMigrationReady] = useState(true);
  const [contests, setContests] = useState<SelfieContestRecord[]>([]);
  const [entries, setEntries] = useState<AdminCharacterSelfieEntry[]>([]);
  const [counts, setCounts] = useState({
    pending: 0,
    approved: 0,
    rejected: 0,
    total: 0,
  });
  const [filterStatus, setFilterStatus] = useState<
    'all' | SelfieModerationStatus
  >('pending');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [shoutoutUrlDrafts, setShoutoutUrlDrafts] = useState<
    Record<string, string>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create New Contest Form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCadence, setNewCadence] = useState<SelfieContestCadence>('weekly');
  const [newDurationDays, setNewDurationDays] = useState('7');
  const [closePrevious, setClosePrevious] = useState(true);

  const loadSelfies = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/selfies', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        onError(errJson.error ?? 'Failed to load Selfie Contest queue.');
        return;
      }
      const json = (await res.json()) as AdminSelfiesApiResponse;
      setMigrationReady(json.migrationReady !== false);
      setContests(json.contests ?? []);
      const loadedEntries = json.entries ?? [];
      setEntries(loadedEntries);
      const nextCounts = json.counts ?? {
        pending: 0,
        approved: 0,
        rejected: 0,
        total: 0,
      };
      setCounts(nextCounts);
      onPendingCountChange?.(nextCounts.pending);

      const nextNotes: Record<string, string> = {};
      const nextUrls: Record<string, string> = {};
      for (const e of loadedEntries) {
        nextNotes[e.id] = e.moderation_note ?? '';
        nextUrls[e.id] = e.external_post_url ?? '';
      }
      setNoteDrafts(nextNotes);
      setShoutoutUrlDrafts(nextUrls);
    } catch {
      onError('Network error loading Selfie Contest moderation queue.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, onError, onPendingCountChange]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadSelfies();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, loadSelfies]);

  const activeContest =
    contests.find((c) => c.status === 'active') ?? contests[0] ?? null;

  const handleModerate = async (
    entry: AdminCharacterSelfieEntry,
    status: SelfieModerationStatus,
  ) => {
    if (!accessToken) return;
    const res = await fetch('/api/admin/selfies', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'moderate_entry',
        entryId: entry.id,
        moderationStatus: status,
        moderationNote: noteDrafts[entry.id] ?? '',
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to update entry moderation status.');
      return;
    }
    onNotice(`Marked selfie from ${entry.rider_display_name} as ${status}.`);
    await loadSelfies();
  };

  const handleSaveShoutoutUrl = async (entry: AdminCharacterSelfieEntry) => {
    if (!accessToken) return;
    const res = await fetch('/api/admin/selfies', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'set_shoutout_url',
        entryId: entry.id,
        externalPostUrl: shoutoutUrlDrafts[entry.id] ?? '',
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to save official shoutout URL.');
      return;
    }
    onNotice('Saved official shoutout post URL.');
    await loadSelfies();
  };

  const handleCrownWinner = async (
    contestId: string,
    entryId?: string,
    closeContest = false,
  ) => {
    if (!accessToken) return;
    const res = await fetch('/api/admin/selfies', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'crown_winner',
        contestId,
        entryId,
        closeContest,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to crown winner.');
      return;
    }
    onNotice(
      closeContest
        ? 'Crowned #1 winner and closed contest cycle!'
        : 'Crowned winner on the 3D Shop Wall Board!',
    );
    await loadSelfies();
  };

  const handleContestStatus = async (
    contestId: string,
    status: SelfieContestStatus,
  ) => {
    if (!accessToken) return;
    const res = await fetch('/api/admin/selfies', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'set_contest_status',
        contestId,
        status,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to update contest status.');
      return;
    }
    onNotice(`Updated contest status to "${status}".`);
    await loadSelfies();
  };

  const handleCreateContest = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newTitle.trim()) return;
    const res = await fetch('/api/admin/selfies', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: newTitle.trim(),
        cadence: newCadence,
        durationDays: Number.parseInt(newDurationDays, 10) || 7,
        closePreviousActive: closePrevious,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to create contest.');
      return;
    }
    setNewTitle('');
    setShowCreateForm(false);
    onNotice('Launched new Selfie Contest cycle!');
    await loadSelfies();
  };

  const handleDeleteEntry = async (entry: AdminCharacterSelfieEntry) => {
    if (!accessToken) return;
    const res = await fetch(`/api/admin/selfies?entryId=${entry.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      onError(json.error ?? 'Unable to delete selfie entry.');
      return;
    }
    onNotice('Deleted entry and purged image from Storage.');
    await loadSelfies();
  };

  const handleCopyShoutout = async (entry: AdminCharacterSelfieEntry) => {
    const contest =
      contests.find((c) => c.id === entry.contest_id) ?? activeContest;
    const caption = buildWinnerShoutoutCaption(
      entry,
      contest?.title ?? 'Hard R Selfie Showdown',
    );
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedId(entry.id);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      onError('Clipboard access blocked.');
    }
  };

  const visibleEntries =
    filterStatus === 'all'
      ? entries
      : entries.filter((e) => e.moderation_status === filterStatus);

  if (!migrationReady) {
    return (
      <div className="rounded-2xl border-3 border-black bg-amber-200 p-4 text-xs font-bold text-black shadow-[3px_3px_0px_#000]">
        Run <code>supabase/migrations/007_selfie_contests.sql</code> in Supabase SQL Editor to enable live Selfie Contest moderation and winner spotlight management.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Contest Cycle Manager */}
      <div className="rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
              Active / Latest Selfie Contest Cycle
            </p>
            <h3 className="flex items-center gap-2 text-base font-black uppercase text-black">
              <Camera className="h-4 w-4 text-amber-600" aria-hidden="true" />
              {activeContest?.title ?? 'No Contests Created Yet'}
            </h3>
            {activeContest ? (
              <p className="text-xs font-bold text-zinc-600">
                Status:{' '}
                <span className="uppercase text-black">{activeContest.status}</span>{' '}
                • Cadence: {activeContest.cadence} • Ends:{' '}
                {new Date(activeContest.ends_at).toLocaleDateString()}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSelfies()}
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
              New Contest
            </button>
          </div>
        </div>

        {activeContest ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3">
            {(['active', 'voting', 'closed'] as const).map((st) => (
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
                Set {st}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                handleCrownWinner(activeContest.id, undefined, true)
              }
              className="ml-auto flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase text-black hover:bg-emerald-300"
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              Crown Top #1 &amp; Close Cycle
            </button>
          </div>
        ) : null}

        {showCreateForm ? (
          <form
            onSubmit={handleCreateContest}
            className="mt-3 grid gap-3 rounded-2xl border-2 border-black bg-amber-50 p-3 sm:grid-cols-4"
          >
            <div className="sm:col-span-2">
              <label
                htmlFor="contest-title"
                className="mb-1 block text-xs font-black uppercase"
              >
                Contest Title
              </label>
              <input
                id="contest-title"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Bike Night Selfie Showdown"
                className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
              />
            </div>
            <div>
              <label
                htmlFor="contest-cadence"
                className="mb-1 block text-xs font-black uppercase"
              >
                Cadence
              </label>
              <select
                id="contest-cadence"
                value={newCadence}
                onChange={(e) =>
                  setNewCadence(e.target.value as SelfieContestCadence)
                }
                className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-2.5 text-sm font-bold"
              >
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="contest-days"
                className="mb-1 block text-xs font-black uppercase"
              >
                Duration (Days)
              </label>
              <input
                id="contest-days"
                type="number"
                min={1}
                max={30}
                value={newDurationDays}
                onChange={(e) => setNewDurationDays(e.target.value)}
                className="min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold sm:col-span-3">
              <input
                type="checkbox"
                checked={closePrevious}
                onChange={(e) => setClosePrevious(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
              Close currently active contest cycles automatically
            </label>
            <button
              type="submit"
              className="min-h-10 cursor-pointer rounded-xl border-2 border-black bg-emerald-400 px-4 text-xs font-black uppercase text-black hover:bg-emerald-300"
            >
              Launch Contest
            </button>
          </form>
        ) : null}
      </div>

      {/* Moderation Queue Filters */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['pending', `Pending (${counts.pending})`],
            ['approved', `Approved (${counts.approved})`],
            ['rejected', `Rejected (${counts.rejected})`],
            ['all', `All (${counts.total})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterStatus(key)}
            className={`min-h-10 cursor-pointer rounded-xl border-2 border-black px-3 text-xs font-black uppercase ${
              filterStatus === key
                ? 'bg-zinc-900 text-amber-300 shadow-[2px_2px_0px_#000]'
                : 'bg-white text-black hover:bg-amber-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Queue List */}
      {visibleEntries.length === 0 ? (
        <div className="rounded-2xl border-3 border-black bg-white p-6 text-center text-xs font-bold text-zinc-600">
          No selfie entries in &ldquo;{filterStatus}&rdquo; right now.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleEntries.map((entry) => {
            const meta = SELFIE_CHARACTER_META[entry.character_name];
            return (
              <div
                key={entry.id}
                className="grid gap-4 rounded-2xl border-3 border-black bg-white p-4 shadow-[4px_4px_0px_#000] md:grid-cols-12"
              >
                <div className="md:col-span-3">
                  {/* Admin moderation thumbnail */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={entry.image_url}
                    alt={`Entry by ${entry.rider_display_name}`}
                    className="max-h-52 w-full rounded-xl border-2 border-black bg-zinc-900 object-contain"
                  />
                </div>

                <div className="space-y-2.5 md:col-span-9">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded border border-black bg-zinc-900 px-2 py-0.5 font-black uppercase text-amber-300">
                        {meta.displayName}
                      </span>
                      <span
                        className={`rounded border border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                          entry.moderation_status === 'approved'
                            ? 'bg-emerald-300 text-black'
                            : entry.moderation_status === 'rejected'
                              ? 'bg-red-200 text-red-900'
                              : 'bg-amber-200 text-black'
                        }`}
                      >
                        {entry.moderation_status}
                      </span>
                      {entry.isWinner ? (
                        <span className="inline-flex items-center gap-1 rounded border border-black bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase">
                          <Crown className="h-3 w-3" aria-hidden="true" />
                          Crowned Winner
                        </span>
                      ) : null}
                      <span className="font-black text-black">
                        {entry.user_social_handle || entry.rider_display_name}
                      </span>
                      <span className="font-bold text-zinc-500">
                        ({entry.rider_email || 'SSO Rider'} • {entry.social_platform})
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 rounded-lg border border-black bg-emerald-100 px-2 py-0.5 text-xs font-black">
                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                      {entry.vote_count}
                    </span>
                  </div>

                  {entry.caption ? (
                    <p className="rounded-xl border border-zinc-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-zinc-800">
                      &ldquo;{entry.caption}&rdquo;
                    </p>
                  ) : null}

                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        aria-label={`Moderation note for ${entry.id}`}
                        value={noteDrafts[entry.id] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [entry.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional approval/rejection note..."
                        className="min-h-9 flex-1 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        aria-label={`Official social shoutout URL for ${entry.id}`}
                        value={shoutoutUrlDrafts[entry.id] ?? ''}
                        onChange={(e) =>
                          setShoutoutUrlDrafts((prev) => ({
                            ...prev,
                            [entry.id]: e.target.value,
                          }))
                        }
                        placeholder="https://instagram.com/p/... (Winner shoutout URL)"
                        className="min-h-9 flex-1 rounded-xl border-2 border-black bg-white px-2.5 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveShoutoutUrl(entry)}
                        className="min-h-9 cursor-pointer rounded-xl border-2 border-black bg-zinc-100 px-2.5 text-[10px] font-black uppercase hover:bg-zinc-200"
                      >
                        Save URL
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {entry.moderation_status !== 'approved' ? (
                      <button
                        type="button"
                        onClick={() => handleModerate(entry, 'approved')}
                        className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase text-black hover:bg-emerald-300"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve
                      </button>
                    ) : null}

                    {entry.moderation_status !== 'rejected' ? (
                      <button
                        type="button"
                        onClick={() => handleModerate(entry, 'rejected')}
                        className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-red-200 px-3 text-xs font-black uppercase text-red-950 hover:bg-red-300"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject
                      </button>
                    ) : null}

                    {entry.moderation_status === 'approved' ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleCrownWinner(entry.contest_id, entry.id, false)
                        }
                        className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase text-black hover:bg-amber-200"
                      >
                        <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                        Crown Winner
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => handleCopyShoutout(entry)}
                      className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-white px-3 text-xs font-black uppercase hover:bg-zinc-100"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {copiedId === entry.id
                        ? 'Copied Shoutout!'
                        : 'Copy Shoutout Caption'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteEntry(entry)}
                      aria-label={`Delete selfie entry ${entry.id}`}
                      className="ml-auto flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-red-100 px-3 text-xs font-black uppercase text-red-900 hover:bg-red-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
