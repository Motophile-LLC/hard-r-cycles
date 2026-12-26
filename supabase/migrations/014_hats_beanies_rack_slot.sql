-- 014_hats_beanies_rack_slot.sql
-- Adds dedicated 'hats_beanies' rack slot and organizes newly synced Printful products.

alter table public.products
  drop constraint if exists products_rack_slot_check;

alter table public.products
  add constraint products_rack_slot_check check (
    rack_slot in (
      'rack_1_humor',
      'rack_2_definition',
      'wall_braap',
      'parts_shelf',
      'hard_r_originals',
      'hats_beanies',
      'motophile_partner',
      'episode_drops',
      'vip_secret_stash'
    )
  );

update public.products
set
  rack_slot = 'hats_beanies',
  collection = 'Hard R Headwear',
  tags = array['Printful', 'POD', 'Hard R Originals', 'Headwear'],
  sort_order = 3,
  updated_at = timezone('utc'::text, now())
where handle in (
  'hard-r-embroidered-beanie',
  'camouflage-trucker-hat',
  'hard-r-dad-hat',
  'hard-r-trucker-hat'
);

update public.products
set
  sort_order = 1,
  updated_at = timezone('utc'::text, now())
where handle = 'hard-r-hoodie';

update public.products
set
  rack_slot = 'hard_r_originals',
  department = 'PARTS',
  sort_order = 5,
  updated_at = timezone('utc'::text, now())
where handle = 'hard-r-embroidered-patch';
