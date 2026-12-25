import { NextResponse } from 'next/server';
import { BIKE_MODELS, CHARACTER_MODELS, type BikeModelId, type CharacterModelId } from '@/data/modelRegistry';
import { recordStuntRunInCustomerMemory } from '@/features/npc-memory/serverSync';
import { getAuthenticatedUser } from '@/lib/adminAuth';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';
import { getSupabaseClient } from '@/lib/supabaseClient';

export interface StuntRunRecord {
  id?: string;
  rider_handle: string;
  character_id: CharacterModelId;
  bike_id: BikeModelId;
  mode: 'jam_2m' | 'free_ride';
  total_score: number;
  best_combo: number;
  longest_wheelie_ft: number;
  bail_count: number;
  created_at?: string;
  is_permanent_pacesetter?: boolean;
}

export const TY_PERMANENT_PACE_SETTER_RECORD: StuntRunRecord = {
  id: 'permanent-ty-sender261',
  rider_handle: 'TY • SENDER261',
  character_id: 'ty',
  bike_id: 'bike-blue-261',
  mode: 'jam_2m',
  total_score: 999261,
  best_combo: 261000,
  longest_wheelie_ft: 2610.0,
  bail_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  is_permanent_pacesetter: true,
};

function withPermanentPaceSetter(
  rows: StuntRunRecord[],
  mode: string,
  limit: number,
): StuntRunRecord[] {
  if (mode !== 'jam_2m') {
    return rows.slice(0, limit);
  }
  const filtered = rows.filter((r) => r.id !== TY_PERMANENT_PACE_SETTER_RECORD.id);
  return [TY_PERMANENT_PACE_SETTER_RECORD, ...filtered].slice(0, limit);
}

export const FALLBACK_STUNT_LEADERBOARD: StuntRunRecord[] = [
  {
    id: 'seed-stunt-1',
    rider_handle: 'MasterTech Dick',
    character_id: 'dick',
    bike_id: 'track-bagger',
    mode: 'jam_2m',
    total_score: 18450,
    best_combo: 5400,
    longest_wheelie_ft: 142.5,
    bail_count: 1,
    created_at: '2026-12-01T12:00:00Z',
  },
  {
    id: 'seed-stunt-2',
    rider_handle: 'V_RunninFloor',
    character_id: 'v',
    bike_id: 'club-dyna',
    mode: 'jam_2m',
    total_score: 15200,
    best_combo: 4850,
    longest_wheelie_ft: 118.0,
    bail_count: 0,
    created_at: '2026-12-01T12:15:00Z',
  },
  {
    id: 'seed-stunt-3',
    rider_handle: 'ScooterSendIt',
    character_id: 'scooter',
    bike_id: 'bigwheel-bagger',
    mode: 'jam_2m',
    total_score: 9650,
    best_combo: 3100,
    longest_wheelie_ft: 84.2,
    bail_count: 4,
    created_at: '2026-12-01T12:30:00Z',
  },
];

const VALID_CHARACTERS = new Set<string>(Object.keys(CHARACTER_MODELS));
const VALID_BIKES = new Set<string>(Object.keys(BIKE_MODELS));
const VALID_MODES = new Set(['jam_2m', 'free_ride']);

function sanitizeHandle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 24);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const modeParam = (searchParams.get('mode') ?? 'jam_2m').trim().toLowerCase();
  const mode = VALID_MODES.has(modeParam) ? modeParam : 'jam_2m';
  const limitRaw = Number.parseInt(searchParams.get('limit') ?? '25', 10);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, limitRaw)) : 25;

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json({
      source: 'local',
      records: withPermanentPaceSetter(
        FALLBACK_STUNT_LEADERBOARD.filter((r) => r.mode === mode),
        mode,
        limit,
      ),
    });
  }

  try {
    const { data, error } = await supabase
      .from('stunt_runs')
      .select(
        'id, rider_handle, character_id, bike_id, mode, total_score, best_combo, longest_wheelie_ft, bail_count, created_at',
      )
      .eq('mode', mode)
      .order('total_score', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return NextResponse.json({
        source: 'local',
        warning: error.message,
        records: withPermanentPaceSetter(
          FALLBACK_STUNT_LEADERBOARD.filter((r) => r.mode === mode),
          mode,
          limit,
        ),
      });
    }

    return NextResponse.json({
      source: 'supabase',
      records: withPermanentPaceSetter((data ?? []) as StuntRunRecord[], mode, limit),
    });
  } catch (err) {
    return NextResponse.json({
      source: 'local',
      warning: err instanceof Error ? err.message : 'Leaderboard unreachable',
      records: withPermanentPaceSetter(
        FALLBACK_STUNT_LEADERBOARD.filter((r) => r.mode === mode),
        mode,
        limit,
      ),
    });
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const riderHandle = sanitizeHandle(body.rider_handle) || 'Anonymous Rider';
  const characterId = typeof body.character_id === 'string' ? body.character_id.trim().toLowerCase() : '';
  const bikeId = typeof body.bike_id === 'string' ? body.bike_id.trim().toLowerCase() : '';
  const mode = typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : 'jam_2m';

  const totalScoreRaw = Number(body.total_score);
  const bestComboRaw = Number(body.best_combo ?? 0);
  const longestWheelieRaw = Number(body.longest_wheelie_ft ?? 0);
  const bailCountRaw = Number(body.bail_count ?? 0);

  if (riderHandle.length < 1 || riderHandle.length > 24) {
    return NextResponse.json(
      { error: 'rider_handle must be 1 to 24 characters' },
      { status: 400 },
    );
  }
  if (!VALID_CHARACTERS.has(characterId)) {
    return NextResponse.json({ error: 'Invalid character_id' }, { status: 400 });
  }
  if (!VALID_BIKES.has(bikeId)) {
    return NextResponse.json({ error: 'Invalid bike_id' }, { status: 400 });
  }
  if (!VALID_MODES.has(mode)) {
    return NextResponse.json({ error: 'Invalid mode' }, { status: 400 });
  }
  if (!Number.isFinite(totalScoreRaw) || totalScoreRaw < 0 || totalScoreRaw > 500000) {
    return NextResponse.json(
      { error: 'total_score must be between 0 and 500000' },
      { status: 400 },
    );
  }
  if (!Number.isFinite(bestComboRaw) || bestComboRaw < 0 || bestComboRaw > 500000) {
    return NextResponse.json(
      { error: 'best_combo must be between 0 and 500000' },
      { status: 400 },
    );
  }
  if (!Number.isFinite(longestWheelieRaw) || longestWheelieRaw < 0 || longestWheelieRaw > 9999.99) {
    return NextResponse.json(
      { error: 'longest_wheelie_ft must be between 0 and 9999.99' },
      { status: 400 },
    );
  }
  if (!Number.isFinite(bailCountRaw) || bailCountRaw < 0 || bailCountRaw > 999) {
    return NextResponse.json(
      { error: 'bail_count must be between 0 and 999' },
      { status: 400 },
    );
  }

  const payload: StuntRunRecord = {
    rider_handle: riderHandle,
    character_id: characterId as StuntRunRecord['character_id'],
    bike_id: bikeId as StuntRunRecord['bike_id'],
    mode: mode as StuntRunRecord['mode'],
    total_score: Math.round(totalScoreRaw),
    best_combo: Math.round(bestComboRaw),
    longest_wheelie_ft: Math.round(longestWheelieRaw * 100) / 100,
    bail_count: Math.round(bailCountRaw),
  };

  const authRes = await getAuthenticatedUser(request);
  const authenticatedUserId = authRes.user?.userId ?? null;

  const adminDb = getSupabaseAdminClient();
  if (!adminDb) {
    return NextResponse.json(
      {
        source: 'local',
        record: {
          ...payload,
          id: `local-${Date.now()}`,
          created_at: new Date().toISOString(),
        },
      },
      { status: 201 },
    );
  }

  try {
    const { data, error } = await adminDb
      .from('stunt_runs')
      .insert({
        ...payload,
        ...(authenticatedUserId ? { user_id: authenticatedUserId } : {}),
      })
      .select(
        'id, rider_handle, character_id, bike_id, mode, total_score, best_combo, longest_wheelie_ft, bail_count, created_at',
      )
      .single();

    if (error) {
      return NextResponse.json(
        {
          source: 'local',
          warning: error.message,
          record: {
            ...payload,
            id: `local-${Date.now()}`,
            created_at: new Date().toISOString(),
          },
        },
        { status: 201 },
      );
    }

    if (authenticatedUserId) {
      try {
        await recordStuntRunInCustomerMemory(adminDb, {
          userId: authenticatedUserId,
          totalScore: payload.total_score,
        });
      } catch (memErr) {
        console.warn('[stunt-runs] customer_memory sync failed:', memErr);
      }
    }

    return NextResponse.json(
      {
        source: 'supabase',
        record: data,
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        source: 'local',
        warning: err instanceof Error ? err.message : 'Insert failed',
        record: {
          ...payload,
          id: `local-${Date.now()}`,
          created_at: new Date().toISOString(),
        },
      },
      { status: 201 },
    );
  }
}
