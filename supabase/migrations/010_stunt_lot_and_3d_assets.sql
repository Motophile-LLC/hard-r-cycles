-- 010_stunt_lot_and_3d_assets.sql
-- Back Stunt Lot arcade leaderboard & customer stunt high-score memory

create table if not exists public.stunt_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  rider_handle text not null default 'Anonymous Rider'
    check (char_length(btrim(rider_handle)) between 1 and 24),
  character_id text not null check (character_id in ('v', 'dick', 'scooter')),
  bike_id text not null check (bike_id in ('track-bagger', 'bigwheel-bagger', 'club-dyna')),
  mode text not null default 'jam_2m' check (mode in ('jam_2m', 'free_ride')),
  total_score integer not null check (total_score between 0 and 500000),
  best_combo integer not null default 0 check (best_combo between 0 and 500000),
  longest_wheelie_ft numeric(7, 2) not null default 0
    check (longest_wheelie_ft between 0 and 9999.99),
  bail_count integer not null default 0 check (bail_count between 0 and 999),
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_stunt_runs_leaderboard
  on public.stunt_runs (mode, total_score desc, created_at desc);

create index if not exists idx_stunt_runs_user_id
  on public.stunt_runs (user_id)
  where user_id is not null;

alter table if exists public.customer_memory
  add column if not exists stunt_high_score integer not null default 0
  check (stunt_high_score between 0 and 500000);

alter table public.stunt_runs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'stunt_runs'
      and policyname = 'Public read stunt leaderboard'
  ) then
    create policy "Public read stunt leaderboard"
      on public.stunt_runs
      for select
      to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'stunt_runs'
      and policyname = 'Server-only insert to stunt_runs'
  ) then
    create policy "Server-only insert to stunt_runs"
      on public.stunt_runs
      for insert
      to anon, authenticated
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'stunt_runs'
      and policyname = 'Server-only update to stunt_runs'
  ) then
    create policy "Server-only update to stunt_runs"
      on public.stunt_runs
      for update
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'stunt_runs'
      and policyname = 'Server-only delete to stunt_runs'
  ) then
    create policy "Server-only delete to stunt_runs"
      on public.stunt_runs
      for delete
      to anon, authenticated
      using (false);
  end if;
end $$;
