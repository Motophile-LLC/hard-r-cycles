-- 008_skit_madlibs.sql
-- Phase 2 Wave 5: Weekly Community Mad-Libs Skit Engine, HardRToons Sync & Official Social Dispatch Queue

-- 1. Weekly Mad-Libs Skit Contests
create table if not exists public.skit_contests (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  episode_code text unique not null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  premise text not null check (char_length(btrim(premise)) between 10 and 400),
  template_beats jsonb not null default '[]'::jsonb,
  character_appearances text[] not null default '{}',
  merch_drop_sku text,
  submission_closes_at timestamptz not null,
  voting_closes_at timestamptz not null,
  status text not null default 'submitting' check (status in ('submitting', 'voting', 'locked', 'published')),
  exported_manifest jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint skit_contests_window_check check (voting_closes_at > submission_closes_at)
);

create index if not exists idx_skit_contests_open
  on public.skit_contests (voting_closes_at desc)
  where status in ('submitting', 'voting');

-- 2. Ordered Mad-Libs Fill-in Blanks
create table if not exists public.skit_blanks (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.skit_contests(id) on delete cascade,
  sort_order smallint not null default 1,
  blank_key text not null check (blank_key ~ '^[A-Z][A-Z0-9_]{1,31}$'),
  prompt_label text not null check (char_length(btrim(prompt_label)) between 3 and 120),
  placeholder_example text not null default '',
  max_chars smallint not null default 48 check (max_chars between 8 and 120),
  winning_submission_id uuid,
  unique (contest_id, blank_key)
);

create index if not exists idx_skit_blanks_contest_order
  on public.skit_blanks (contest_id, sort_order);

-- 3. Community Blank Submissions (SSO-only, Veo 3.1 policy-scrubbed)
create table if not exists public.skit_submissions (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.skit_contests(id) on delete cascade,
  blank_id uuid not null references public.skit_blanks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  writer_handle text not null default 'Rider' check (char_length(btrim(writer_handle)) <= 48),
  entry_text text not null check (char_length(btrim(entry_text)) between 1 and 120),
  moderation_status text not null default 'approved' check (moderation_status in ('approved', 'flagged', 'rejected')),
  moderation_reason text not null default '' check (char_length(moderation_reason) <= 200),
  vote_count integer not null default 0 check (vote_count >= 0),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Safely link skit_blanks.winning_submission_id now that skit_submissions exists
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.skit_blanks'::regclass
      and conname = 'skit_blanks_winning_submission_id_fkey'
  ) then
    alter table public.skit_blanks
      add constraint skit_blanks_winning_submission_id_fkey
      foreign key (winning_submission_id)
      references public.skit_submissions(id)
      on delete set null;
  end if;
end $$;

create index if not exists idx_skit_blanks_winner_id
  on public.skit_blanks (winning_submission_id);

-- Max 1 active submission per SSO user per blank (resubmittable if rejected)
create unique index if not exists uq_skit_submissions_active
  on public.skit_submissions (blank_id, user_id)
  where moderation_status <> 'rejected';

create index if not exists idx_skit_submissions_contest
  on public.skit_submissions (contest_id, created_at desc);

create index if not exists idx_skit_submissions_blank
  on public.skit_submissions (blank_id);

create index if not exists idx_skit_submissions_user
  on public.skit_submissions (user_id, created_at desc);

create index if not exists idx_skit_submissions_blank_approved
  on public.skit_submissions (blank_id, vote_count desc, created_at asc)
  where moderation_status = 'approved';

-- 4. SSO Vote Ledger (Strictly 1 vote per SSO user per blank)
create table if not exists public.skit_votes (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.skit_contests(id) on delete cascade,
  blank_id uuid not null references public.skit_blanks(id) on delete cascade,
  submission_id uuid not null references public.skit_submissions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (blank_id, user_id)
);

create index if not exists idx_skit_votes_contest_user
  on public.skit_votes (contest_id, user_id);

create index if not exists idx_skit_votes_submission
  on public.skit_votes (submission_id);

create index if not exists idx_skit_votes_user
  on public.skit_votes (user_id);

-- Atomic vote_count trigger on skit_submissions
create or replace function public.sync_skit_submission_vote_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.skit_submissions
    set vote_count = vote_count + 1,
        updated_at = timezone('utc'::text, now())
    where id = new.submission_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.skit_submissions
    set vote_count = greatest(0, vote_count - 1),
        updated_at = timezone('utc'::text, now())
    where id = old.submission_id;
    return old;
  elsif tg_op = 'UPDATE' and old.submission_id is distinct from new.submission_id then
    update public.skit_submissions
    set vote_count = greatest(0, vote_count - 1),
        updated_at = timezone('utc'::text, now())
    where id = old.submission_id;

    update public.skit_submissions
    set vote_count = vote_count + 1,
        updated_at = timezone('utc'::text, now())
    where id = new.submission_id;
    return new;
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_skit_submission_vote_count() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_sync_skit_submission_vote_count'
      and tgrelid = 'public.skit_votes'::regclass
  ) then
    create trigger trg_sync_skit_submission_vote_count
      after insert or delete or update of submission_id on public.skit_votes
      for each row
      execute function public.sync_skit_submission_vote_count();
  end if;
end $$;

-- 5. Official-API Social Dispatch Queue (Server-mediated only)
create table if not exists public.social_dispatch_queue (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('episode_drop', 'selfie_winner', 'manual')),
  source_id text,
  channel_handle text not null check (channel_handle in ('hardrcycles', 'dick', 'v', 'scooter')),
  platform text not null check (platform in ('youtube', 'instagram', 'tiktok', 'x', 'multi_scheduler')),
  caption text not null check (char_length(btrim(caption)) between 3 and 2200),
  deep_link_url text not null check (deep_link_url ~* '^https?://'),
  media_url text check (media_url is null or media_url ~* '^https?://'),
  scheduled_for timestamptz not null default timezone('utc'::text, now()),
  status text not null default 'draft' check (status in ('draft', 'dry_run_ok', 'queued', 'published', 'failed')),
  external_post_id text,
  provider_response jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_social_dispatch_created
  on public.social_dispatch_queue (created_at desc);

create index if not exists idx_social_dispatch_created_by
  on public.social_dispatch_queue (created_by);

-- 6. Strict RLS Policies & Explicit Grants
grant select on public.skit_contests to anon, authenticated;
alter table public.skit_contests enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'skit_contests'
      and policyname = 'Public can read skit contests'
  ) then
    create policy "Public can read skit contests"
      on public.skit_contests
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

grant select on public.skit_blanks to anon, authenticated;
alter table public.skit_blanks enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'skit_blanks'
      and policyname = 'Public can read skit blanks'
  ) then
    create policy "Public can read skit blanks"
      on public.skit_blanks
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

grant select on public.skit_submissions to anon, authenticated;
alter table public.skit_submissions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'skit_submissions'
      and policyname = 'Anon can read approved skit submissions'
  ) then
    create policy "Anon can read approved skit submissions"
      on public.skit_submissions
      for select
      to anon
      using (moderation_status = 'approved');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'skit_submissions'
      and policyname = 'Authenticated can read approved or own skit submissions'
  ) then
    create policy "Authenticated can read approved or own skit submissions"
      on public.skit_submissions
      for select
      to authenticated
      using (moderation_status = 'approved' or (select auth.uid()) = user_id);
  end if;
end $$;

grant select on public.skit_votes to authenticated;
alter table public.skit_votes enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'skit_votes'
      and policyname = 'Users can read own skit votes'
  ) then
    create policy "Users can read own skit votes"
      on public.skit_votes
      for select
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;

alter table public.social_dispatch_queue enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'social_dispatch_queue'
      and policyname = 'Deny direct client access to social_dispatch_queue'
  ) then
    create policy "Deny direct client access to social_dispatch_queue"
      on public.social_dispatch_queue
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;
end $$;

-- 7. Idempotent Seeds: Active Mad-Libs Skit Contest (ep_2026_004) + First Published Episode (ep_2026_003)
do $$
declare
  v_contest_id uuid;
begin
  if not exists (select 1 from public.skit_contests) then
    insert into public.skit_contests (
      slug,
      episode_code,
      title,
      premise,
      template_beats,
      character_appearances,
      merch_drop_sku,
      submission_closes_at,
      voting_closes_at,
      status
    )
    values (
      'blinker-fluid-prank',
      'ep_2026_004',
      'Scooter Buys Premium Blinker Fluid',
      'Dick sends Scooter across the shop to fetch a fake upgrade for a customer bike, Scooter panics at the parts shelf, and V drops the final verdict.',
      '[
        {
          "beat_id": 1,
          "duration_sec": 8,
          "speaker": "Dick",
          "scene": "Assets\\BG_03_Service_Counter.jpeg",
          "subject": "Assets\\Dick_Color_Sheet.jpeg",
          "prompt_template": "Waist-up Medium Shot, flat unblended cel colors, heavy black ink linework on face, no soft skin shading. The heavy-set master mechanic in his muted olive-grey backwards snapback cap leans over the counter and barks immediately at the start of the clip: \"Scooter! Go grab the [ABSURD_TOOL] for this customer''s [BIKE_PART] before I dock your bubblegum money!\" SFX: Brass service bell ding. Ambient noise: Garage compressor hum."
        },
        {
          "beat_id": 2,
          "duration_sec": 8,
          "speaker": "Scooter",
          "scene": "Assets\\BG_02_Interior_Bay.jpeg",
          "subject": "Assets\\Apprentice_Color_Sheet.jpeg",
          "prompt_template": "Waist-up Medium Shot, flat unblended cel colors, heavy black ink linework on face, no soft skin shading. The wide-eyed shop apprentice frantically digs through the parts shelf holding a clipboard, yelling immediately: \"Uh, wait—I swear we stocked that right next to the [SHOP_EXCUSE]!\" SFX: Metallic socket clatter. Ambient noise: Shop fluorescent buzz."
        },
        {
          "beat_id": 3,
          "duration_sec": 8,
          "speaker": "None",
          "scene": "Assets\\BG_02_Interior_Bay.jpeg",
          "subject": "Assets\\Bike_Track_Bagger.jpeg",
          "prompt_template": "Rear three-quarter Medium Shot showing the full silhouette of the dark matte Track Bagger on the lift with flat cel-shaded color blocks, bold hand-drawn black ink contour lines, and zero photorealistic chrome textures. The apprentice pops his head around the saddlebag squinting at the [BIKE_PART] in total confusion. SFX: Air hose hiss. Ambient noise: Low garage hum."
        },
        {
          "beat_id": 4,
          "duration_sec": 8,
          "speaker": "V",
          "scene": "Assets\\BG_03_Service_Counter.jpeg",
          "subject": "Assets\\Customer_Color_Sheet.jpeg",
          "prompt_template": "Waist-up Medium Shot, flat unblended cel colors, heavy black ink linework on face, no soft skin shading. The sharp-tongued apparel boss leans against the showroom rack smirking immediately at the start of the clip: \"[DICK_PUNCHLINE]\" SFX: Dry rimshot. Ambient noise: Shop radio playing faintly."
        }
      ]'::jsonb,
      array['Dick', 'Scooter', 'V'],
      'episode-004-viscosity-tee',
      timezone('utc'::text, now()) + interval '4 days',
      timezone('utc'::text, now()) + interval '7 days',
      'submitting'
    )
    returning id into v_contest_id;

    insert into public.skit_blanks (contest_id, sort_order, blank_key, prompt_label, placeholder_example, max_chars)
    values
      (v_contest_id, 1, 'ABSURD_TOOL', 'Fake tool or snake-oil bottle Dick invents', 'synthetic blinker fluid', 44),
      (v_contest_id, 2, 'BIKE_PART', 'Motorcycle part Scooter keeps messing up', 'muffler bearing', 36),
      (v_contest_id, 3, 'SHOP_EXCUSE', 'Ridiculous thing Scooter blames', 'missing 10mm socket jar', 48),
      (v_contest_id, 4, 'DICK_PUNCHLINE', 'V''s savage closing roast line', 'Check the viscosity, kid — and put down the wrench.', 96);
  end if;
end $$;

insert into public.episode_knowledge (
  episode_id,
  slug,
  title,
  character_appearances,
  summary,
  catchphrases,
  keywords,
  associated_sku,
  winning_writers,
  video_url
)
select
  'ep_2026_003',
  'dyna-chicken-strips',
  'Dyna-Bro Rocking Chair Lean',
  array['Dick', 'Scooter', 'DynaBro'],
  'Dyna Bro brags about dragging pegs up the canyon until Dick inspects his flat-worn rear tire and untouched chicken strips.',
  array[
    'I have seen rocking chairs with more side lean than that.',
    'Bro, I was dragging pegs up the canyon all weekend.'
  ],
  array['dyna', 'chicken strips', 'rocking chair', 'canyon', 'side lean', 'tire', 'dynabro', 'episode 3'],
  null,
  array['@HardRCrew'],
  null
where not exists (select 1 from public.episode_knowledge where episode_id = 'ep_2026_003');
