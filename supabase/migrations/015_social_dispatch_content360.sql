-- 015_social_dispatch_content360.sql
-- Adds 'facebook' platform support and external_post_id lookup index for Content360 webhooks.

alter table public.social_dispatch_queue
  drop constraint if exists social_dispatch_queue_platform_check;

alter table public.social_dispatch_queue
  add constraint social_dispatch_queue_platform_check check (
    platform in ('youtube', 'facebook', 'instagram', 'tiktok', 'x', 'multi_scheduler')
  );

create index if not exists idx_social_dispatch_external_post_id
  on public.social_dispatch_queue (external_post_id)
  where external_post_id is not null;
