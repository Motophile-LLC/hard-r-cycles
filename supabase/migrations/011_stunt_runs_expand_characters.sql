-- 011_stunt_runs_expand_characters.sql
-- Allow tiered technician roster & future modeled rider slugs in public.stunt_runs

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.stunt_runs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%character_id%'
  loop
    execute format('alter table public.stunt_runs drop constraint %I', c_name);
  end loop;
end $$;

alter table public.stunt_runs
  add constraint stunt_runs_character_id_slug_check
  check (char_length(character_id) between 1 and 32 and character_id ~ '^[a-z0-9_-]+$');
