-- 007_selfie_contests.sql
-- Phase 2 Wave 4: Modular In-Site Selfie Contest Station
-- Creates selfie_contests, character_selfies, selfie_votes, atomic vote sync trigger,
-- public 'selfies' storage bucket, strict RLS policies, and an initial active contest.

-- 1. Contest Cycles Table
create table if not exists public.selfie_contests (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null check (char_length(btrim(title)) >= 3 and char_length(btrim(title)) <= 120),
  cadence text not null default 'weekly' check (cadence in ('daily', 'weekly')),
  starts_at timestamptz not null default timezone('utc'::text, now()),
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'voting', 'closed')),
  winner_selfie_id uuid,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint selfie_contests_window_check check (ends_at > starts_at)
);

-- 2. User Character Selfie Entries Table
create table if not exists public.character_selfies (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.selfie_contests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  character_name text not null check (character_name in ('scooter', 'v', 'dick')),
  pose_id text not null default 'default' check (char_length(btrim(pose_id)) >= 1 and char_length(btrim(pose_id)) <= 32),
  aspect text not null default 'square' check (aspect in ('square', 'story')),
  rider_display_name text not null default 'Rider' check (char_length(btrim(rider_display_name)) <= 48),
  caption text not null default '' check (char_length(caption) <= 140),
  social_platform text not null default 'instagram' check (social_platform in ('instagram', 'tiktok', 'x', 'youtube', 'facebook', 'none')),
  user_social_handle text not null default '' check (char_length(user_social_handle) <= 48),
  storage_path text not null,
  image_url text not null,
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected')),
  moderation_note text not null default '' check (char_length(moderation_note) <= 200),
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  vote_count integer not null default 0 check (vote_count >= 0),
  external_post_url text check (external_post_url is null or external_post_url ~* '^https?://'),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Link winner_selfie_id safely after character_selfies exists
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.selfie_contests'::regclass
      and conname = 'selfie_contests_winner_selfie_id_fkey'
  ) then
    alter table public.selfie_contests
      add constraint selfie_contests_winner_selfie_id_fkey
      foreign key (winner_selfie_id)
      references public.character_selfies(id)
      on delete set null;
  end if;
end $$;

-- Indexes for selfie_contests & character_selfies
create index if not exists idx_selfie_contests_open
  on public.selfie_contests (ends_at desc)
  where status in ('active', 'voting');

create index if not exists idx_selfie_contests_winner_id
  on public.selfie_contests (winner_selfie_id);

-- Anti-spam limit: max 1 active (pending/approved) entry per character per user per contest
create unique index if not exists uq_character_selfies_active_entry
  on public.character_selfies (contest_id, user_id, character_name)
  where moderation_status <> 'rejected';

create index if not exists idx_character_selfies_contest_created
  on public.character_selfies (contest_id, created_at desc);

create index if not exists idx_character_selfies_contest_approved
  on public.character_selfies (contest_id, vote_count desc, created_at desc)
  where moderation_status = 'approved';

create index if not exists idx_character_selfies_pending_queue
  on public.character_selfies (created_at asc)
  where moderation_status = 'pending';

create index if not exists idx_character_selfies_user_id
  on public.character_selfies (user_id, created_at desc);

create index if not exists idx_character_selfies_moderated_by
  on public.character_selfies (moderated_by);

-- 3. SSO Vote Ledger Table (1 vote per SSO user per entry)
create table if not exists public.selfie_votes (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.selfie_contests(id) on delete cascade,
  selfie_id uuid not null references public.character_selfies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (selfie_id, user_id)
);

create index if not exists idx_selfie_votes_contest_user
  on public.selfie_votes (contest_id, user_id);

create index if not exists idx_selfie_votes_user_id
  on public.selfie_votes (user_id);

-- Atomic vote_count trigger on character_selfies
create or replace function public.sync_character_selfie_vote_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.character_selfies
    set vote_count = vote_count + 1,
        updated_at = timezone('utc'::text, now())
    where id = new.selfie_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.character_selfies
    set vote_count = greatest(0, vote_count - 1),
        updated_at = timezone('utc'::text, now())
    where id = old.selfie_id;
    return old;
  end if;
  return null;
end;
$$;

revoke execute on function public.sync_character_selfie_vote_count() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_sync_character_selfie_vote_count'
      and tgrelid = 'public.selfie_votes'::regclass
  ) then
    create trigger trg_sync_character_selfie_vote_count
      after insert or delete on public.selfie_votes
      for each row
      execute function public.sync_character_selfie_vote_count();
  end if;
end $$;

-- 4. Row-Level Security & Explicit Grants (all writes mediated by server routes)
grant select on public.selfie_contests to anon, authenticated;
alter table public.selfie_contests enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'selfie_contests'
      and policyname = 'Public can read selfie contests'
  ) then
    create policy "Public can read selfie contests"
      on public.selfie_contests
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

grant select on public.character_selfies to anon, authenticated;
alter table public.character_selfies enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'character_selfies'
      and policyname = 'Public can read approved character selfies'
  ) then
    create policy "Public can read approved character selfies"
      on public.character_selfies
      for select
      to anon
      using (moderation_status = 'approved');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'character_selfies'
      and policyname = 'Authenticated can read approved or own character selfies'
  ) then
    create policy "Authenticated can read approved or own character selfies"
      on public.character_selfies
      for select
      to authenticated
      using (moderation_status = 'approved' or (select auth.uid()) = user_id);
  end if;
end $$;

grant select on public.selfie_votes to authenticated;
alter table public.selfie_votes enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'selfie_votes'
      and policyname = 'Users can read own selfie votes'
  ) then
    create policy "Users can read own selfie votes"
      on public.selfie_votes
      for select
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;

-- 5. Public Storage Bucket for Contest Selfies (3 MB limit, image MIME types only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'selfies',
  'selfies',
  true,
  3145728,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read selfies bucket'
  ) then
    create policy "Public read selfies bucket"
      on storage.objects
      for select
      to public
      using (bucket_id = 'selfies');
  end if;
end $$;

-- 6. Idempotent Initial Active Contest Seed
insert into public.selfie_contests (slug, title, cadence, starts_at, ends_at, status)
select
  'opening-week-shop-selfie',
  'Opening Week Shop Floor Selfie Showdown',
  'weekly',
  timezone('utc'::text, now()),
  timezone('utc'::text, now()) + interval '7 days',
  'active'
where not exists (select 1 from public.selfie_contests);
