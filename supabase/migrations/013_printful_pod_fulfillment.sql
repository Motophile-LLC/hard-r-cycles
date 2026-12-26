-- 013_printful_pod_fulfillment.sql
-- Adds Printful POD sync/variant columns on public.products and fulfillment/payout/tracking
-- columns on public.orders. Preserves existing RLS policies and grants.

alter table public.products
  add column if not exists printful_sync_product_id bigint,
  add column if not exists printful_variants jsonb not null default '[]'::jsonb;

create unique index if not exists idx_products_printful_sync_product_id
  on public.products (printful_sync_product_id)
  where printful_sync_product_id is not null;

alter table public.orders
  add column if not exists stripe_payment_intent_id text,
  add column if not exists stripe_payout_id text,
  add column if not exists printful_order_id bigint,
  add column if not exists printful_status text,
  add column if not exists printful_note text,
  add column if not exists printful_confirmed_at timestamptz,
  add column if not exists tracking_url text,
  add column if not exists tracking_carrier text;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.orders drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.orders
  add constraint orders_status_check
  check (status in ('paid', 'fulfilling', 'shipped', 'delivered', 'cancelled', 'refunded'));

create index if not exists idx_orders_stripe_payment_intent_id
  on public.orders (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

create index if not exists idx_orders_printful_order_id
  on public.orders (printful_order_id)
  where printful_order_id is not null;
