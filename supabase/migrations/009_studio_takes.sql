-- 009_studio_takes.sql
-- HardRCam Multi-Phone In-Person Puppet Studio
-- Creates studio_cast_members, studio_sessions, studio_takes, private 'studio-takes' storage bucket,
-- indexes, and strict RLS policies (all reads/writes mediated by server routes + signed URLs).

-- 1. Authorized Studio Cast Allowlist (admins are always authorized automatically)
create table if not exists public.studio_cast_members (
  email text primary key check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  display_name text not null default '' check (char_length(display_name) <= 64),
  default_character text not null default 'v' check (default_character in ('dick', 'v', 'scooter', 'dynabro')),
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_studio_cast_members_added_by
  on public.studio_cast_members (added_by);

-- 2. Synced Recording Room Sessions
create table if not exists public.studio_sessions (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (room_code ~ '^[A-Z0-9-]{3,24}$'),
  episode_slug text not null default 'Ep04_Studio' check (episode_slug ~ '^[A-Za-z0-9_-]{2,64}$'),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  backdrop_id text not null default 'service_bay' check (char_length(btrim(backdrop_id)) between 2 and 48),
  status text not null default 'ready' check (status in ('ready', 'recording', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_studio_sessions_status_created
  on public.studio_sessions (status, created_at desc);

create index if not exists idx_studio_sessions_created_by
  on public.studio_sessions (created_by);

-- 3. Per-Phone Synced Character Takes
create table if not exists public.studio_takes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.studio_sessions(id) on delete cascade,
  take_number integer not null default 1 check (take_number >= 1),
  character_id text not null check (character_id in ('dick', 'v', 'scooter', 'dynabro')),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_name text not null default '' check (char_length(actor_name) <= 64),
  scheduled_start_ms bigint not null check (scheduled_start_ms >= 0),
  actual_start_ms bigint not null check (actual_start_ms >= 0),
  clock_offset_ms integer not null default 0,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  backdrop_id text not null default 'service_bay',
  audio_storage_path text,
  audio_mime text,
  video_storage_path text,
  video_mime text,
  motion_storage_path text not null,
  frame_count integer not null default 0 check (frame_count >= 0),
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_studio_takes_session_take
  on public.studio_takes (session_id, take_number desc, created_at desc);

create index if not exists idx_studio_takes_user_id
  on public.studio_takes (user_id, created_at desc);

-- 4. Strict RLS (Server-mediated only; explicit deny policies avoid advisor info notices)
alter table public.studio_cast_members enable row level security;
alter table public.studio_sessions enable row level security;
alter table public.studio_takes enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'studio_cast_members'
      and policyname = 'Deny direct client access to studio_cast_members'
  ) then
    create policy "Deny direct client access to studio_cast_members"
      on public.studio_cast_members
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'studio_sessions'
      and policyname = 'Deny direct client access to studio_sessions'
  ) then
    create policy "Deny direct client access to studio_sessions"
      on public.studio_sessions
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'studio_takes'
      and policyname = 'Deny direct client access to studio_takes'
  ) then
    create policy "Deny direct client access to studio_takes"
      on public.studio_takes
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;
end $$;

-- 5. Private Storage Bucket for Studio Takes (50 MB limit; accessed strictly via signed URLs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'studio-takes',
  'studio-takes',
  false,
  52428800,
  array[
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'video/webm',
    'video/mp4',
    'application/json'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
