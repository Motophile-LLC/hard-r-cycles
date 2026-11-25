import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  evaluateSelfieGate,
  parseSelfieCharacterParam,
  parseSelfieSocialPlatform,
  sanitizeSelfieCaption,
  sanitizeSocialHandle,
  SELFIE_CHARACTER_META,
} from '@/features/selfie-contest/gates';
import {
  detectImageMagicBytes,
  isSelfieMigrationMissing,
  isValidUuid,
  normalizeContestRow,
  normalizePublicSelfieRow,
  resolveServerRiderGateInfo,
} from '@/features/selfie-contest/serverHelpers';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const { user, tokenPresent, error } = await getAuthenticatedUser(req);
  if (!tokenPresent || !user) {
    return NextResponse.json(
      {
        error:
          error ??
          'Google or Apple SSO sign-in is required to enter the Selfie Contest.',
      },
      { status: 401 },
    );
  }

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Supabase server credentials are not configured.' },
      { status: 503 },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'Expected multipart form data.' },
      { status: 400 },
    );
  }

  const imageField = formData.get('image');
  if (!(imageField instanceof File)) {
    return NextResponse.json(
      { error: 'Missing composed selfie image file.' },
      { status: 400 },
    );
  }

  if (imageField.size <= 0 || imageField.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: 'Selfie image must be between 1 byte and 3 MB.' },
      { status: 400 },
    );
  }

  const imageBuffer = Buffer.from(await imageField.arrayBuffer());
  const detected = detectImageMagicBytes(imageBuffer);
  if (!detected) {
    return NextResponse.json(
      { error: 'Invalid image binary. Upload a valid PNG, JPEG, or WebP.' },
      { status: 400 },
    );
  }

  const character = parseSelfieCharacterParam(
    typeof formData.get('character') === 'string'
      ? String(formData.get('character'))
      : null,
  );
  if (!character) {
    return NextResponse.json(
      { error: 'Character must be scooter, v, or dick.' },
      { status: 400 },
    );
  }

  const rawPose = String(formData.get('poseId') ?? '').trim();
  const validPose =
    SELFIE_CHARACTER_META[character].poses.find((p) => p.id === rawPose)?.id ??
    SELFIE_CHARACTER_META[character].poses[0].id;

  const aspect =
    String(formData.get('aspect') ?? '').trim() === 'story'
      ? 'story'
      : 'square';

  const socialPlatform = parseSelfieSocialPlatform(
    typeof formData.get('socialPlatform') === 'string'
      ? String(formData.get('socialPlatform'))
      : null,
  );

  const captionCheck = sanitizeSelfieCaption(
    String(formData.get('caption') ?? ''),
  );
  if (captionCheck.blocked) {
    return NextResponse.json(
      { error: captionCheck.reason ?? 'Caption rejected by moderation filter.' },
      { status: 400 },
    );
  }

  const handleCheck = sanitizeSocialHandle(
    String(formData.get('socialHandle') ?? ''),
  );
  if (handleCheck.blocked) {
    return NextResponse.json(
      { error: handleCheck.reason ?? 'Social handle rejected by moderation filter.' },
      { status: 400 },
    );
  }

  const requestedContestId = String(formData.get('contestId') ?? '').trim();

  // Resolve target active contest
  const contestQuery = isValidUuid(requestedContestId)
    ? adminDb
        .from('selfie_contests')
        .select('*')
        .eq('id', requestedContestId)
        .maybeSingle()
    : adminDb
        .from('selfie_contests')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

  const { data: contestRaw, error: contestErr } = await contestQuery;
  if (contestErr) {
    if (isSelfieMigrationMissing(contestErr)) {
      return NextResponse.json(
        { error: 'Run migration 007_selfie_contests.sql first.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: contestErr.message }, { status: 500 });
  }

  if (!contestRaw) {
    return NextResponse.json(
      { error: 'No active Selfie Contest found right now.' },
      { status: 404 },
    );
  }

  const contest = normalizeContestRow(contestRaw as Record<string, unknown>);
  if (
    contest.status !== 'active' ||
    Date.parse(contest.ends_at) <= Date.now()
  ) {
    return NextResponse.json(
      { error: 'This Selfie Contest is no longer accepting submissions.' },
      { status: 400 },
    );
  }

  // Server-side character gate check (cannot be bypassed by client)
  const riderInfo = await resolveServerRiderGateInfo(
    adminDb,
    user.userId,
    user.fullName || user.email.split('@')[0] || 'Rider',
  );

  const gate = evaluateSelfieGate(character, {
    isSignedIn: true,
    totalOrders: riderInfo.gateStatus.totalOrders,
    isVip: riderInfo.gateStatus.isVip,
    vCircleOptIn: riderInfo.gateStatus.vCircleOptIn,
  });

  if (!gate.unlocked) {
    return NextResponse.json(
      {
        error: gate.roastLine,
        code:
          gate.reason === 'v_circle_required'
            ? 'V_CIRCLE_REQUIRED'
            : 'DICK_PURCHASE_REQUIRED',
      },
      { status: 403 },
    );
  }

  // Enforce 1 active (pending or approved) entry per character per contest
  const { data: existingEntry } = await adminDb
    .from('character_selfies')
    .select('id')
    .eq('contest_id', contest.id)
    .eq('user_id', user.userId)
    .eq('character_name', character)
    .neq('moderation_status', 'rejected')
    .maybeSingle();

  if (existingEntry) {
    return NextResponse.json(
      {
        error: `You already submitted a ${SELFIE_CHARACTER_META[character].displayName} selfie for this contest.`,
      },
      { status: 409 },
    );
  }

  const storagePath = `${contest.id}/${user.userId}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${detected.ext}`;

  const { error: uploadErr } = await adminDb.storage
    .from('selfies')
    .upload(storagePath, imageBuffer, {
      contentType: detected.mime,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json({ error: uploadErr.message }, { status: 500 });
  }

  const { data: pubUrlData } = adminDb.storage
    .from('selfies')
    .getPublicUrl(storagePath);

  const resolvedHandle =
    handleCheck.cleaned || riderInfo.profileSocialHandle || '';

  const { data: insertedRow, error: insertErr } = await adminDb
    .from('character_selfies')
    .insert({
      contest_id: contest.id,
      user_id: user.userId,
      character_name: character,
      pose_id: validPose,
      aspect,
      rider_display_name: riderInfo.riderDisplayName,
      caption: captionCheck.cleaned,
      social_platform: socialPlatform,
      user_social_handle: resolvedHandle,
      storage_path: storagePath,
      image_url: pubUrlData.publicUrl,
      moderation_status: 'pending',
    })
    .select('*')
    .single();

  if (insertErr || !insertedRow) {
    // Clean up orphaned Storage file if DB insert fails
    await adminDb.storage.from('selfies').remove([storagePath]);
    const isDuplicate = insertErr?.code === '23505';
    return NextResponse.json(
      {
        error: isDuplicate
          ? `You already submitted a ${SELFIE_CHARACTER_META[character].displayName} selfie for this contest.`
          : insertErr?.message ?? 'Unable to save selfie submission.',
      },
      { status: isDuplicate ? 409 : 500 },
    );
  }

  if (resolvedHandle && !riderInfo.profileSocialHandle) {
    try {
      await adminDb
        .from('profiles')
        .update({
          social_handle: resolvedHandle,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.userId);
    } catch {
      // Non-fatal profile sync
    }
  }

  try {
    await adminDb.from('analytics_events').insert({
      event_name: 'selfie_contest_submit',
      user_id: user.userId,
      metadata: {
        contestId: contest.id,
        character,
        aspect,
        socialPlatform,
      },
    });
  } catch (err) {
    console.warn('[selfies/submit] analytics log error:', err);
  }

  return NextResponse.json(
    {
      ok: true,
      entry: normalizePublicSelfieRow(insertedRow as Record<string, unknown>, {
        viewerUserId: user.userId,
      }),
    },
    { status: 201 },
  );
}
