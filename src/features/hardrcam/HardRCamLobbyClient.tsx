'use client';

import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  Download,
  Film,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { SsoSignInButtons } from '@/components/auth/SsoSignInButtons';
import { getSupabaseBrowserAuthClient } from '@/lib/supabaseClient';
import {
  STUDIO_BACKDROPS,
  STUDIO_CHARACTER_RIGS,
  type StudioCastMemberRecord,
  type StudioCharacterId,
  type StudioSessionRecord,
  type StudioTakeRecord,
} from './types';

interface AccessResponse {
  authorized: boolean;
  migrationReady: boolean;
  error?: string;
  user?: {
    userId: string;
    email: string;
    actorName: string;
    isAdmin: boolean;
    defaultCharacter: StudioCharacterId;
  };
  castMembers?: StudioCastMemberRecord[];
}

export function HardRCamLobbyClient() {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [loading, setLoading] = useState(false);
  const [access, setAccess] = useState<AccessResponse | null>(null);
  const [sessions, setSessions] = useState<StudioSessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [takes, setTakes] = useState<StudioTakeRecord[]>([]);
  const [loadingTakes, setLoadingTakes] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create session form
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomCode, setNewRoomCode] = useState('EP04-TAKE1');
  const [newEpisodeSlug, setNewEpisodeSlug] = useState('Ep04_Studio');
  const [newTitle, setNewTitle] = useState('Episode 4 Bench Banter');
  const [newBackdrop, setNewBackdrop] = useState('service_bay');

  // Cast allowlist form (Admin)
  const [castEmail, setCastEmail] = useState('');
  const [castName, setCastName] = useState('');
  const [castDefaultChar, setCastDefaultChar] =
    useState<StudioCharacterId>('v');

  // Bootstrap Supabase SSO session on /studio
  useEffect(() => {
    const client = getSupabaseBrowserAuthClient();
    if (!client) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) setAuthReady(true);
      });
      return () => {
        cancelled = true;
      };
    }

    let mounted = true;
    void client.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setAccessToken(data.session?.access_token ?? null);
      setAuthReady(true);
    });

    const { data: sub } = client.auth.onAuthStateChange((_evt, session) => {
      if (!mounted) return;
      setAccessToken(session?.access_token ?? null);
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const loadTakes = useCallback(
    async (sessionId: string, token: string) => {
      if (!sessionId || !token) {
        setTakes([]);
        return;
      }
      setLoadingTakes(true);
      try {
        const res = await fetch(`/api/studio/takes?sessionId=${sessionId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as { takes?: StudioTakeRecord[] };
        setTakes(json.takes ?? []);
      } finally {
        setLoadingTakes(false);
      }
    },
    [],
  );

  const loadWorkspace = useCallback(
    async (token: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const accRes = await fetch('/api/studio/access', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const accJson = (await accRes.json()) as AccessResponse;
        setAccess(accJson);

        if (!accRes.ok || !accJson.authorized) {
          setSessions([]);
          setTakes([]);
          return;
        }

        const sessRes = await fetch('/api/studio/sessions', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (sessRes.ok) {
          const sessJson = (await sessRes.json()) as {
            sessions?: StudioSessionRecord[];
          };
          const list = sessJson.sessions ?? [];
          setSessions(list);
          setSelectedSessionId((prev) => {
            const kept = list.find((s) => s.id === prev)?.id;
            const chosen = kept ?? list[0]?.id ?? '';
            if (chosen) {
              void loadTakes(chosen, token);
            } else {
              setTakes([]);
            }
            return chosen;
          });
        }
      } catch {
        setErrorMsg('Network error loading HardRCam Studio.');
      } finally {
        setLoading(false);
      }
    },
    [loadTakes],
  );

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadWorkspace(accessToken);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, loadWorkspace]);

  const selectedSession =
    sessions.find((s) => s.id === selectedSessionId) ?? null;

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg('Clipboard blocked — copy manually.');
    }
  };

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setNotice(null);

    const res = await fetch('/api/studio/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        roomCode: newRoomCode,
        episodeSlug: newEpisodeSlug,
        title: newTitle,
        backdropId: newBackdrop,
      }),
    });
    const json = (await res.json()) as {
      session?: StudioSessionRecord;
      error?: string;
    };
    if (!res.ok || !json.session) {
      setErrorMsg(json.error ?? 'Unable to create recording room.');
      return;
    }

    setShowCreateRoom(false);
    setSelectedSessionId(json.session.id);
    setNotice(`Created room ${json.session.room_code}! Share a character link to phones.`);
    await loadWorkspace(accessToken);
  };

  const handleAddCastMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !castEmail.trim()) return;
    setErrorMsg(null);
    setNotice(null);

    const res = await fetch('/api/studio/cast', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: castEmail.trim(),
        displayName: castName.trim(),
        defaultCharacter: castDefaultChar,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(json.error ?? 'Unable to add cast member.');
      return;
    }
    setCastEmail('');
    setCastName('');
    setNotice('Added cast member to HardRCam allowlist!');
    await loadWorkspace(accessToken);
  };

  const handleRemoveCastMember = async (email: string) => {
    if (!accessToken) return;
    const res = await fetch(
      `/api/studio/cast?email=${encodeURIComponent(email)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!res.ok) {
      setErrorMsg('Unable to remove cast member.');
      return;
    }
    setNotice(`Removed ${email} from cast allowlist.`);
    await loadWorkspace(accessToken);
  };

  const handleDeleteTake = async (takeId: string) => {
    if (!accessToken || !selectedSessionId) return;
    const res = await fetch(`/api/studio/takes?id=${encodeURIComponent(takeId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      setErrorMsg('Unable to delete take.');
      return;
    }
    setNotice('Deleted take & cleaned up storage files.');
    await loadTakes(selectedSessionId, accessToken);
  };

  // Group takes by take_number
  const groupedTakes = takes.reduce<Record<number, StudioTakeRecord[]>>(
    (acc, take) => {
      const list = acc[take.take_number] ?? [];
      list.push(take);
      acc[take.take_number] = list;
      return acc;
    },
    {},
  );
  const takeNumbers = Object.keys(groupedTakes)
    .map(Number)
    .sort((a, b) => b - a);

  const buildCharacterHref = (charId: StudioCharacterId) =>
    selectedSession
      ? `/studio/${charId}?room=${encodeURIComponent(selectedSession.room_code)}`
      : `/studio/${charId}`;

  return (
    <main className="min-h-dvh bg-stone-900 px-3 py-5 text-black sm:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-4 border-black bg-amber-50 p-4 shadow-[8px_8px_0px_#000]">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-3 border-black bg-red-600 text-white shadow-[3px_3px_0px_#000]">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-red-700">
                HARD R TOONS • MULTI-PHONE PUPPET BOOTH
              </p>
              <h1 className="text-xl font-black uppercase leading-tight sm:text-2xl">
                HardRCam Studio Lobby
              </h1>
            </div>
          </div>

          <Link
            href="/"
            className="flex min-h-11 items-center gap-1.5 rounded-2xl border-3 border-black bg-amber-300 px-4 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Shop Floor
          </Link>
        </header>

        {notice ? (
          <div
            role="status"
            className="rounded-2xl border-3 border-black bg-emerald-200 px-4 py-2.5 text-xs font-black text-emerald-950"
          >
            {notice}
          </div>
        ) : null}

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-2xl border-3 border-red-800 bg-red-100 px-4 py-2.5 text-xs font-black text-red-900"
          >
            {errorMsg}
          </div>
        ) : null}

        {/* Auth Gate */}
        {!authReady ? (
          <div className="rounded-3xl border-4 border-black bg-white p-8 text-center text-xs font-black uppercase shadow-[6px_6px_0px_#000]">
            Checking studio session...
          </div>
        ) : !accessToken ? (
          <section className="rounded-3xl border-4 border-black bg-white p-5 shadow-[8px_8px_0px_#000]">
            <h2 className="text-lg font-black uppercase">
              Cast Sign-In Required
            </h2>
            <p className="mt-1 text-sm font-bold text-zinc-700">
              Sign in with Google or Apple on your phone to unlock your character booth and sync timecode across devices.
            </p>
            <div className="mt-4 max-w-md rounded-2xl border-2 border-black bg-amber-50 p-4">
              <SsoSignInButtons />
            </div>
          </section>
        ) : loading && !access ? (
          <div className="rounded-3xl border-4 border-black bg-white p-8 text-center text-xs font-black uppercase shadow-[6px_6px_0px_#000]">
            Loading HardRCam Cast Studio...
          </div>
        ) : access && !access.authorized ? (
          <section className="rounded-3xl border-4 border-black bg-white p-5 shadow-[8px_8px_0px_#000]">
            <h2 className="text-lg font-black uppercase text-red-700">
              Cast Allowlist Required
            </h2>
            <p className="mt-1 text-sm font-bold text-zinc-800">
              {access.error}
            </p>
            <p className="mt-2 text-xs font-bold text-zinc-500">
              Your account is signed in, but only Admin accounts and invited cast emails can record on HardRCam.
            </p>
          </section>
        ) : (
          <>
            {/* 1. Active Recording Room Selector */}
            <section className="rounded-3xl border-4 border-black bg-white p-4 shadow-[8px_8px_0px_#000] sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                    Signed In As {access?.user?.actorName} ({access?.user?.email})
                  </p>
                  <h2 className="text-base font-black uppercase">
                    1. Pick or Create a Synced Recording Room
                  </h2>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => accessToken && void loadWorkspace(accessToken)}
                    disabled={loading}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-zinc-100 px-3 text-xs font-black uppercase hover:bg-zinc-200"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateRoom((v) => !v)}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase hover:bg-amber-200"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New Room
                  </button>
                </div>
              </div>

              {showCreateRoom ? (
                <form
                  onSubmit={handleCreateRoom}
                  className="mt-3 grid gap-2.5 rounded-2xl border-2 border-black bg-amber-50 p-3 sm:grid-cols-2"
                >
                  <label className="block text-xs font-black uppercase">
                    Room Code
                    <input
                      type="text"
                      required
                      value={newRoomCode}
                      onChange={(e) => setNewRoomCode(e.target.value.toUpperCase())}
                      placeholder="EP04-TAKE1"
                      className="mt-1 min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
                    />
                  </label>
                  <label className="block text-xs font-black uppercase">
                    Episode Folder Slug
                    <input
                      type="text"
                      required
                      value={newEpisodeSlug}
                      onChange={(e) => setNewEpisodeSlug(e.target.value)}
                      placeholder="Ep04_BrakeFluid"
                      className="mt-1 min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
                    />
                  </label>
                  <label className="block text-xs font-black uppercase">
                    Scene Title
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Dick vs Scooter at the Counter"
                      className="mt-1 min-h-10 w-full rounded-xl border-2 border-black bg-white px-3 text-sm font-bold"
                    />
                  </label>
                  <label className="block text-xs font-black uppercase">
                    Default Shop Backdrop
                    <select
                      value={newBackdrop}
                      onChange={(e) => setNewBackdrop(e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-xl border-2 border-black bg-white px-2.5 text-sm font-bold"
                    >
                      {STUDIO_BACKDROPS.map((bg) => (
                        <option key={bg.id} value={bg.id}>
                          {bg.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="submit"
                    className="min-h-11 cursor-pointer rounded-xl border-2 border-black bg-emerald-400 px-4 text-xs font-black uppercase text-black hover:bg-emerald-300 sm:col-span-2"
                  >
                    Create Synced Studio Room
                  </button>
                </form>
              ) : null}

              {sessions.length === 0 ? (
                <p className="mt-3 rounded-2xl border-2 border-dashed border-black bg-amber-50 p-3 text-xs font-bold text-zinc-700">
                  No active rooms yet — tap <strong>New Room</strong> to start a synced multi-phone session, or tap a character below for Solo Social Mode.
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {sessions.map((sess) => {
                    const active = sess.id === selectedSessionId;
                    return (
                      <button
                        key={sess.id}
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(sess.id);
                          if (accessToken) {
                            void loadTakes(sess.id, accessToken);
                          }
                        }}
                        className={`cursor-pointer rounded-2xl border-3 border-black px-3.5 py-2 text-left transition-transform ${
                          active
                            ? 'bg-zinc-900 text-white shadow-[4px_4px_0px_#000]'
                            : 'bg-amber-50 text-black hover:bg-amber-100'
                        }`}
                      >
                        <p className="text-xs font-black uppercase text-amber-400">
                          {sess.room_code} • {sess.takeCount ?? 0} takes
                        </p>
                        <p className="text-sm font-black">{sess.title}</p>
                        <p
                          className={`text-[10px] font-bold ${
                            active ? 'text-zinc-300' : 'text-zinc-600'
                          }`}
                        >
                          Folder: {sess.episode_slug}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. Launch Character Camera Booths */}
            <section className="rounded-3xl border-4 border-black bg-white p-4 shadow-[8px_8px_0px_#000] sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-black uppercase">
                    2. Open Character Booth on Each Phone
                  </h2>
                  <p className="text-xs font-bold text-zinc-600">
                    {selectedSession
                      ? `All phones opening links below will sync into room ${selectedSession.room_code}.`
                      : 'No room selected — links below open in Solo Social Mode.'}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  ['dick', 'v', 'scooter', 'dynabro'] as StudioCharacterId[]
                ).map((charId) => {
                  const rig = STUDIO_CHARACTER_RIGS[charId];
                  const href = buildCharacterHref(charId);
                  return (
                    <div
                      key={charId}
                      className="flex flex-col justify-between rounded-2xl border-3 border-black bg-amber-50 p-3 shadow-[4px_4px_0px_#000]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 border-black bg-white">
                          <Image
                            src={rig.moods[0].portraitUrl}
                            alt={rig.displayName}
                            fill
                            className="object-contain object-top"
                          />
                        </div>
                        <div>
                          <h3 className="text-base font-black uppercase">
                            {rig.displayName}
                          </h3>
                          <p className="text-[11px] font-bold text-zinc-600">
                            {rig.roleTitle}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex gap-1.5">
                        <Link
                          href={href}
                          className="flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase text-black hover:bg-emerald-300"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          Open Cam
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            const fullUrl =
                              typeof window !== 'undefined'
                                ? `${window.location.origin}${href}`
                                : href;
                            void handleCopyText(`link-${charId}`, fullUrl);
                          }}
                          title="Copy invite link for phone"
                          className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-white px-2.5 text-xs font-black uppercase hover:bg-amber-200"
                        >
                          {copiedKey === `link-${charId}` ? (
                            <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Synced Takes Vault */}
            {selectedSession ? (
              <section className="rounded-3xl border-4 border-black bg-white p-4 shadow-[8px_8px_0px_#000] sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-black uppercase">
                      <Film className="h-4 w-4 text-red-600" aria-hidden="true" />
                      3. Uploaded Synced Takes ({selectedSession.room_code})
                    </h2>
                    <p className="text-xs font-bold text-zinc-600">
                      Auto-uploaded from phones with matched server timecode. Pull straight into HardRToons with one command.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        'pull-cmd',
                        `node D:\\HardRToons\\tools\\pull-studio-take.mjs --room ${selectedSession.room_code}`,
                      )
                    }
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border-2 border-black bg-zinc-900 px-3 text-xs font-black uppercase text-amber-300 hover:bg-zinc-800"
                  >
                    {copiedKey === 'pull-cmd' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copiedKey === 'pull-cmd'
                      ? 'Copied Pull Command!'
                      : 'Copy PC Pull Command'}
                  </button>
                </div>

                {loadingTakes ? (
                  <p className="mt-4 text-xs font-black uppercase text-zinc-500">
                    Loading room takes...
                  </p>
                ) : takeNumbers.length === 0 ? (
                  <p className="mt-4 rounded-2xl border-2 border-dashed border-black bg-amber-50 p-4 text-xs font-bold text-zinc-600">
                    No takes uploaded to {selectedSession.room_code} yet. Open a character cam above on your phones and hit Synced Record!
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    {takeNumbers.map((takeNum) => {
                      const list = groupedTakes[takeNum] ?? [];
                      const minStart = Math.min(
                        ...list.map((t) => Number(t.actual_start_ms)),
                      );
                      return (
                        <div
                          key={takeNum}
                          className="rounded-2xl border-3 border-black bg-amber-50 p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black/15 pb-2">
                            <span className="text-sm font-black uppercase">
                              Take #{takeNum} • {list.length} Character Track(s)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyText(
                                  `pull-${takeNum}`,
                                  `node D:\\HardRToons\\tools\\pull-studio-take.mjs --room ${selectedSession.room_code} --take ${takeNum}`,
                                )
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black bg-white px-2.5 py-1 text-[10px] font-black uppercase hover:bg-amber-200"
                            >
                              <Terminal className="h-3 w-3" aria-hidden="true" />
                              {copiedKey === `pull-${takeNum}`
                                ? 'Copied!'
                                : `Pull Take #${takeNum}`}
                            </button>
                          </div>

                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {list.map((take) => {
                              const rig =
                                STUDIO_CHARACTER_RIGS[take.character_id] ??
                                STUDIO_CHARACTER_RIGS.dick;
                              const deltaMs =
                                Number(take.actual_start_ms) - minStart;
                              return (
                                <div
                                  key={take.id}
                                  className="rounded-xl border-2 border-black bg-white p-3"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <span className="inline-block rounded border border-black bg-zinc-900 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                                        {rig.displayName}
                                      </span>
                                      <span className="ml-2 text-xs font-black">
                                        {take.actor_name}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteTake(take.id)}
                                      aria-label="Delete take"
                                      className="cursor-pointer rounded-lg border border-black bg-red-100 p-1 text-red-900 hover:bg-red-200"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>

                                  <p className="mt-1 text-[11px] font-bold text-zinc-600">
                                    {(take.duration_ms / 1000).toFixed(1)}s •{' '}
                                    {take.frame_count} face frames • Sync Δ +
                                    {deltaMs}ms
                                  </p>

                                  {take.videoUrl ? (
                                    <video
                                      controls
                                      playsInline
                                      preload="metadata"
                                      src={take.videoUrl}
                                      className="mt-2 max-h-44 w-full rounded-lg border border-black bg-black object-contain"
                                    />
                                  ) : take.audioUrl ? (
                                    <audio
                                      controls
                                      preload="none"
                                      src={take.audioUrl}
                                      className="mt-2 h-8 w-full"
                                    />
                                  ) : null}

                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {take.audioUrl ? (
                                      <a
                                        href={take.audioUrl}
                                        download={`${take.character_id}-take-${take.take_number}.webm`}
                                        className="inline-flex items-center gap-1 rounded-lg border border-black bg-emerald-200 px-2 py-1 text-[10px] font-black uppercase hover:bg-emerald-300"
                                      >
                                        <Download className="h-3 w-3" aria-hidden="true" />
                                        Audio
                                      </a>
                                    ) : null}
                                    {take.videoUrl ? (
                                      <a
                                        href={take.videoUrl}
                                        download={`${take.character_id}-take-${take.take_number}-clip.webm`}
                                        className="inline-flex items-center gap-1 rounded-lg border border-black bg-amber-200 px-2 py-1 text-[10px] font-black uppercase hover:bg-amber-300"
                                      >
                                        <Download className="h-3 w-3" aria-hidden="true" />
                                        9:16 Video
                                      </a>
                                    ) : null}
                                    {take.motionUrl ? (
                                      <a
                                        href={take.motionUrl}
                                        download={`${take.character_id}-take-${take.take_number}-motion.json`}
                                        className="inline-flex items-center gap-1 rounded-lg border border-black bg-sky-200 px-2 py-1 text-[10px] font-black uppercase hover:bg-sky-300"
                                      >
                                        <Download className="h-3 w-3" aria-hidden="true" />
                                        Motion JSON
                                      </a>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {/* 4. Cast Allowlist Manager (Admin Only) */}
            {access?.user?.isAdmin ? (
              <section className="rounded-3xl border-4 border-black bg-white p-4 shadow-[8px_8px_0px_#000] sm:p-5">
                <h2 className="flex items-center gap-2 text-base font-black uppercase">
                  <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  4. Cast Access Allowlist (Admin)
                </h2>
                <p className="text-xs font-bold text-zinc-600">
                  Add your wife&apos;s or co-host&apos;s Google/Apple email here so they can log into HardRCam on their phone. Admins are always allowed automatically.
                </p>

                <form
                  onSubmit={handleAddCastMember}
                  className="mt-3 grid gap-2 sm:grid-cols-4"
                >
                  <input
                    type="email"
                    required
                    value={castEmail}
                    onChange={(e) => setCastEmail(e.target.value)}
                    placeholder="wife@gmail.com"
                    className="min-h-10 rounded-xl border-2 border-black bg-amber-50 px-3 text-sm font-bold sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={castName}
                    onChange={(e) => setCastName(e.target.value)}
                    placeholder="Name (optional)"
                    className="min-h-10 rounded-xl border-2 border-black bg-amber-50 px-3 text-sm font-bold"
                  />
                  <div className="flex gap-2">
                    <select
                      value={castDefaultChar}
                      onChange={(e) =>
                        setCastDefaultChar(e.target.value as StudioCharacterId)
                      }
                      className="min-h-10 flex-1 rounded-xl border-2 border-black bg-amber-50 px-2 text-xs font-black uppercase"
                    >
                      <option value="v">V</option>
                      <option value="dick">Dick</option>
                      <option value="scooter">Scooter</option>
                      <option value="dynabro">Dyna-Bro</option>
                    </select>
                    <button
                      type="submit"
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase hover:bg-emerald-300"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Add
                    </button>
                  </div>
                </form>

                {(access.castMembers?.length ?? 0) > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {access.castMembers?.map((member) => (
                      <div
                        key={member.email}
                        className="flex items-center gap-2 rounded-xl border-2 border-black bg-amber-50 px-3 py-1.5 text-xs"
                      >
                        <span className="font-black uppercase text-emerald-800">
                          {member.default_character}
                        </span>
                        <span className="font-bold">
                          {member.display_name} ({member.email})
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveCastMember(member.email)}
                          aria-label={`Remove ${member.email}`}
                          className="cursor-pointer rounded border border-black bg-red-100 p-0.5 text-red-900 hover:bg-red-200"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
