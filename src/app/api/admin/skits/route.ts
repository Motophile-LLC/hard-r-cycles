import { NextRequest, NextResponse } from 'next/server';
import { isValidUuid } from '@/features/selfie-contest/serverHelpers';
import {
  isSkitMigrationMissing,
  normalizeAdminSkitSubmission,
  normalizeEpisodeKnowledge,
  normalizeSkitBlank,
  normalizeSkitContest,
} from '@/features/skit-madlibs/serverHelpers';
import type {
  AdminSkitsApiResponse,
  SkitBlankRecord,
  SkitContestStatus,
  SkitModerationStatus,
  SkitSubmissionRecord,
  SkitTemplateBeat,
} from '@/features/skit-madlibs/types';
import {
  compileEpisodeManifest,
  scrubSkitEntryText,
} from '@/features/skit-madlibs/veoPolicyFilter';
import { requireAdminAuth } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

function toSlug(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function buildDefaultTemplateBeats(blankKeys: string[]): SkitTemplateBeat[] {
  const k1 = blankKeys[0] || 'ABSURD_TOOL';
  const k2 = blankKeys[1] || 'BIKE_PART';
  const k3 = blankKeys[2] || 'SHOP_EXCUSE';
  const k4 = blankKeys[3] || 'DICK_PUNCHLINE';

  return [
    {
      beat_id: 1,
      duration_sec: 8,
      speaker: 'Dick',
      scene: 'Assets\\BG_03_Service_Counter.jpeg',
      subject: 'Assets\\Dick_Color_Sheet.jpeg',
      prompt_template: `Waist-up Medium Shot, flat unblended cel colors, heavy black ink linework on face, no soft skin shading. The heavy-set master mechanic in his muted olive-grey backwards snapback cap leans over the counter and barks immediately at the start of the clip: "Scooter! Hand me the [${k1}] for this customer's [${k2}] right now!" SFX: Brass service bell ding. Ambient noise: Garage compressor hum.`,
    },
    {
      beat_id: 2,
      duration_sec: 8,
      speaker: 'Scooter',
      scene: 'Assets\\BG_02_Interior_Bay.jpeg',
      subject: 'Assets\\Apprentice_Color_Sheet.jpeg',
      prompt_template: `Waist-up Medium Shot, flat unblended cel colors, heavy black ink linework on face, no soft skin shading. The wide-eyed shop apprentice frantically digs through the parts bin, yelling immediately at the start of the clip: "Wait—I left it right next to the [${k3}]!" SFX: Metallic wrench clatter. Ambient noise: Fluorescent tube hum.`,
    },
    {
      beat_id: 3,
      duration_sec: 8,
      speaker: 'None',
      scene: 'Assets\\BG_02_Interior_Bay.jpeg',
      subject: 'Assets\\Bike_Track_Bagger.jpeg',
      prompt_template: `Rear three-quarter Medium Shot showing the full silhouette of the matte black V-twin bagger on the shop lift with flat cel-shaded color blocks, bold hand-drawn black ink contour lines, and zero photorealistic chrome textures. The apprentice pops out behind the saddlebag inspecting the [${k2}] with wide eyes. SFX: Air hose hiss. Ambient noise: Low garage rumble.`,
    },
    {
      beat_id: 4,
      duration_sec: 8,
      speaker: 'V',
      scene: 'Assets\\BG_03_Service_Counter.jpeg',
      subject: 'Assets\\Customer_Color_Sheet.jpeg',
      prompt_template: `Waist-up Medium Shot, flat unblended cel colors, heavy black ink linework on face, no soft skin shading. The sharp-tongued apparel boss smirks against the rack and says immediately at the start of the clip: "[${k4}]" SFX: Dry rimshot. Ambient noise: Shop stereo playing softly.`,
    },
  ];
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getSupabaseAdminClient()!;
  const [contestsRes, blanksRes, subsRes, episodesRes, profilesRes] =
    await Promise.all([
      adminDb
        .from('skit_contests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20),
      adminDb
        .from('skit_blanks')
        .select('*')
        .order('sort_order', { ascending: true })
        .limit(200),
      adminDb
        .from('skit_submissions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      adminDb
        .from('episode_knowledge')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      adminDb.from('profiles').select('id, email').limit(500),
    ]);

  if (contestsRes.error) {
    if (isSkitMigrationMissing(contestsRes.error)) {
      return NextResponse.json({
        migrationReady: false,
        contests: [],
        blanks: [],
        submissions: [],
        episodes: [],
      } satisfies AdminSkitsApiResponse);
    }
    return NextResponse.json(
      { error: contestsRes.error.message },
      { status: 500 },
    );
  }

  if (blanksRes.error) {
    return NextResponse.json({ error: blanksRes.error.message }, { status: 500 });
  }
  if (subsRes.error) {
    return NextResponse.json({ error: subsRes.error.message }, { status: 500 });
  }

  const emailByUserId = new Map<string, string>();
  for (const p of profilesRes.data ?? []) {
    const rec = p as { id?: string; email?: string };
    if (rec.id && rec.email) {
      emailByUserId.set(rec.id, rec.email);
    }
  }

  return NextResponse.json({
    migrationReady: true,
    contests: (contestsRes.data ?? []).map((row) =>
      normalizeSkitContest(row as Record<string, unknown>),
    ),
    blanks: (blanksRes.data ?? []).map((row) =>
      normalizeSkitBlank(row as Record<string, unknown>),
    ),
    submissions: (subsRes.data ?? []).map((row) =>
      normalizeAdminSkitSubmission(row as Record<string, unknown>, emailByUserId),
    ),
    episodes: (episodesRes.data ?? []).map((row) =>
      normalizeEpisodeKnowledge(row as Record<string, unknown>),
    ),
  } satisfies AdminSkitsApiResponse);
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    title?: unknown;
    episodeCode?: unknown;
    premise?: unknown;
    merchDropSku?: unknown;
    characterAppearances?: unknown;
    blanks?: unknown;
    templateBeats?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const episodeCode =
    typeof body.episodeCode === 'string' ? body.episodeCode.trim() : '';
  const premise = typeof body.premise === 'string' ? body.premise.trim() : '';

  if (title.length < 3 || title.length > 120) {
    return NextResponse.json(
      { error: 'Title must be between 3 and 120 characters.' },
      { status: 400 },
    );
  }
  if (episodeCode.length < 3 || episodeCode.length > 48) {
    return NextResponse.json(
      { error: 'Episode code must be between 3 and 48 characters.' },
      { status: 400 },
    );
  }
  if (premise.length < 10 || premise.length > 400) {
    return NextResponse.json(
      { error: 'Premise must be between 10 and 400 characters.' },
      { status: 400 },
    );
  }

  const rawBlanks = Array.isArray(body.blanks) ? body.blanks : [];
  const cleanedBlanks: Array<{
    sort_order: number;
    blank_key: string;
    prompt_label: string;
    placeholder_example: string;
    max_chars: number;
  }> = [];

  for (let i = 0; i < rawBlanks.length && cleanedBlanks.length < 8; i++) {
    const rec = (
      rawBlanks[i] && typeof rawBlanks[i] === 'object' ? rawBlanks[i] : {}
    ) as Record<string, unknown>;
    const rawKey = String(rec.blank_key ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_');
    const promptLabel = String(rec.prompt_label ?? '').trim().slice(0, 120);
    if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(rawKey) || promptLabel.length < 3) {
      continue;
    }
    cleanedBlanks.push({
      sort_order: cleanedBlanks.length + 1,
      blank_key: rawKey,
      prompt_label: promptLabel,
      placeholder_example: String(rec.placeholder_example ?? '')
        .trim()
        .slice(0, 80),
      max_chars: Math.max(
        8,
        Math.min(120, Math.floor(Number(rec.max_chars ?? 48) || 48)),
      ),
    });
  }

  if (cleanedBlanks.length === 0) {
    return NextResponse.json(
      { error: 'Include at least one valid Mad-Libs blank field.' },
      { status: 400 },
    );
  }

  const slug =
    toSlug(`${episodeCode}-${title}`) || `skit-${Date.now().toString(36)}`;
  const now = Date.now();
  const submissionClosesAt = new Date(
    now + 4 * 24 * 3_600_000,
  ).toISOString();
  const votingClosesAt = new Date(now + 7 * 24 * 3_600_000).toISOString();

  const characterAppearances = Array.isArray(body.characterAppearances)
    ? body.characterAppearances.map(String).filter(Boolean).slice(0, 8)
    : ['Dick', 'Scooter', 'V'];

  const templateBeats =
    Array.isArray(body.templateBeats) && body.templateBeats.length > 0
      ? body.templateBeats
      : buildDefaultTemplateBeats(cleanedBlanks.map((b) => b.blank_key));

  const merchDropSku =
    typeof body.merchDropSku === 'string' && body.merchDropSku.trim()
      ? body.merchDropSku.trim().slice(0, 80)
      : null;

  const adminDb = getSupabaseAdminClient()!;
  const { data: contestRow, error: contestErr } = await adminDb
    .from('skit_contests')
    .insert({
      slug,
      episode_code: episodeCode,
      title,
      premise,
      template_beats: templateBeats,
      character_appearances: characterAppearances,
      merch_drop_sku: merchDropSku,
      submission_closes_at: submissionClosesAt,
      voting_closes_at: votingClosesAt,
      status: 'submitting',
    })
    .select('*')
    .single();

  if (contestErr || !contestRow) {
    if (isSkitMigrationMissing(contestErr)) {
      return NextResponse.json(
        { error: 'Run migration 008_skit_madlibs.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: contestErr?.message ?? 'Unable to create skit contest.' },
      { status: contestErr?.code === '23505' ? 409 : 500 },
    );
  }

  const { data: blankRows, error: blanksErr } = await adminDb
    .from('skit_blanks')
    .insert(
      cleanedBlanks.map((b) => ({
        contest_id: contestRow.id,
        sort_order: b.sort_order,
        blank_key: b.blank_key,
        prompt_label: b.prompt_label,
        placeholder_example: b.placeholder_example,
        max_chars: b.max_chars,
      })),
    )
    .select('*');

  if (blanksErr) {
    await adminDb.from('skit_contests').delete().eq('id', contestRow.id);
    return NextResponse.json({ error: blanksErr.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      ok: true,
      contest: normalizeSkitContest(contestRow as Record<string, unknown>),
      blanks: (blankRows ?? []).map((row) =>
        normalizeSkitBlank(row as Record<string, unknown>),
      ),
    },
    { status: 201 },
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    action?: unknown;
    contestId?: unknown;
    status?: unknown;
    submissionId?: unknown;
    moderationStatus?: unknown;
    moderationReason?: unknown;
    blankId?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient()!;
  const action = typeof body.action === 'string' ? body.action.trim() : '';

  if (action === 'set_status') {
    if (!isValidUuid(body.contestId)) {
      return NextResponse.json({ error: 'Invalid contestId.' }, { status: 400 });
    }
    const status = String(body.status ?? '') as SkitContestStatus;
    if (!['submitting', 'voting', 'locked', 'published'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status.' }, { status: 400 });
    }
    const { data, error } = await adminDb
      .from('skit_contests')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', body.contestId.trim())
      .select('*')
      .single();
    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? 'Contest not found.' },
        { status: error ? 500 : 404 },
      );
    }
    return NextResponse.json({
      ok: true,
      contest: normalizeSkitContest(data as Record<string, unknown>),
    });
  }

  if (action === 'moderate_submission') {
    if (!isValidUuid(body.submissionId)) {
      return NextResponse.json(
        { error: 'Invalid submissionId.' },
        { status: 400 },
      );
    }
    const modStatus = String(
      body.moderationStatus ?? '',
    ) as SkitModerationStatus;
    if (!['approved', 'flagged', 'rejected'].includes(modStatus)) {
      return NextResponse.json(
        { error: 'Invalid moderationStatus.' },
        { status: 400 },
      );
    }
    const reason =
      typeof body.moderationReason === 'string'
        ? body.moderationReason.trim().slice(0, 200)
        : modStatus === 'rejected'
          ? 'Removed by shop admin.'
          : '';
    const { data, error } = await adminDb
      .from('skit_submissions')
      .update({
        moderation_status: modStatus,
        moderation_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.submissionId.trim())
      .select('*')
      .single();
    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? 'Submission not found.' },
        { status: error ? 500 : 404 },
      );
    }
    return NextResponse.json({ ok: true, submission: data });
  }

  if (action === 'set_blank_winner') {
    if (!isValidUuid(body.blankId) || !isValidUuid(body.submissionId)) {
      return NextResponse.json(
        { error: 'Invalid blankId or submissionId.' },
        { status: 400 },
      );
    }
    const blankId = body.blankId.trim();
    const submissionId = body.submissionId.trim();

    const { data: subRow, error: subErr } = await adminDb
      .from('skit_submissions')
      .select('id, blank_id, moderation_status')
      .eq('id', submissionId)
      .maybeSingle();

    if (subErr || !subRow || subRow.blank_id !== blankId) {
      return NextResponse.json(
        { error: 'Submission does not belong to that blank.' },
        { status: 400 },
      );
    }

    const { data: updatedBlank, error: updErr } = await adminDb
      .from('skit_blanks')
      .update({ winning_submission_id: submissionId })
      .eq('id', blankId)
      .select('*')
      .single();

    if (updErr || !updatedBlank) {
      return NextResponse.json(
        { error: updErr?.message ?? 'Blank not found.' },
        { status: 500 },
      );
    }
    return NextResponse.json({
      ok: true,
      blank: normalizeSkitBlank(updatedBlank as Record<string, unknown>),
    });
  }

  if (action === 'compile_manifest') {
    if (!isValidUuid(body.contestId)) {
      return NextResponse.json({ error: 'Invalid contestId.' }, { status: 400 });
    }
    const contestId = body.contestId.trim();

    const [contestRes, blanksRes, subsRes] = await Promise.all([
      adminDb.from('skit_contests').select('*').eq('id', contestId).maybeSingle(),
      adminDb
        .from('skit_blanks')
        .select('*')
        .eq('contest_id', contestId)
        .order('sort_order', { ascending: true }),
      adminDb
        .from('skit_submissions')
        .select('*')
        .eq('contest_id', contestId)
        .eq('moderation_status', 'approved')
        .order('vote_count', { ascending: false })
        .order('created_at', { ascending: true }),
    ]);

    if (contestRes.error || !contestRes.data) {
      return NextResponse.json(
        { error: contestRes.error?.message ?? 'Contest not found.' },
        { status: contestRes.error ? 500 : 404 },
      );
    }

    const contest = normalizeSkitContest(
      contestRes.data as Record<string, unknown>,
    );
    const blanks: SkitBlankRecord[] = (blanksRes.data ?? []).map((row) =>
      normalizeSkitBlank(row as Record<string, unknown>),
    );
    const approvedSubs: SkitSubmissionRecord[] = (subsRes.data ?? []).map(
      (row) => normalizeAdminSkitSubmission(row as Record<string, unknown>),
    );

    const winningByBlankKey: Record<
      string,
      Pick<SkitSubmissionRecord, 'entry_text' | 'writer_handle'> | undefined
    > = {};

    for (const blank of blanks) {
      const explicitWinner = blank.winning_submission_id
        ? approvedSubs.find((s) => s.id === blank.winning_submission_id)
        : undefined;
      const topVoteWinner = approvedSubs.find((s) => s.blank_id === blank.id);
      const chosen = explicitWinner ?? topVoteWinner;
      if (chosen) {
        const cleanCheck = scrubSkitEntryText(chosen.entry_text, blank.max_chars);
        if (!cleanCheck.blocked) {
          winningByBlankKey[blank.blank_key] = {
            entry_text: cleanCheck.cleaned,
            writer_handle: chosen.writer_handle,
          };
        }
      }
    }

    const manifest = compileEpisodeManifest({
      contest,
      blanks,
      winningByBlankKey,
    });

    const { error: saveErr } = await adminDb
      .from('skit_contests')
      .update({
        exported_manifest: manifest,
        updated_at: new Date().toISOString(),
      })
      .eq('id', contest.id);

    if (saveErr) {
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, manifest });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const contestId = req.nextUrl.searchParams.get('id');
  if (!isValidUuid(contestId)) {
    return NextResponse.json({ error: 'Invalid contest id.' }, { status: 400 });
  }

  const adminDb = getSupabaseAdminClient()!;
  const { error } = await adminDb
    .from('skit_contests')
    .delete()
    .eq('id', contestId.trim());

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
