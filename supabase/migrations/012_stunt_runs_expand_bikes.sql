-- 012_stunt_runs_expand_bikes.sql
-- Allow all modeled bike slugs (including #261 tribute bikes & photo bikes) in public.stunt_runs

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.stunt_runs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%bike_id%'
  loop
    execute format('alter table public.stunt_runs drop constraint %I', c_name);
  end loop;
end $$;

alter table public.stunt_runs
  add constraint stunt_runs_bike_id_slug_check
  check (char_length(bike_id) between 1 and 48 and bike_id ~ '^[a-z0-9_-]+$');
