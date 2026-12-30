# Hard R Cycles — Tripo 3D Asset Queue (Quick-Access Master List)

**Last Updated:** `2026-12-25`

Single checkbox-driven queue right at the repo root so you can see everything waiting for **Tripo Studio Pro** (or custom Blender modeling) in one place.

**Companion Docs:**
- Detailed photo tracker & 2D sheet inventory: [TRIPO_3D_ASSET_CHECKLIST.md](blender/imports/TRIPO_3D_ASSET_CHECKLIST.md)
- Already-generated Tripo URLs & mesh counts: [TRIPO_PENDING_EXPORTS.md](blender/imports/TRIPO_PENDING_EXPORTS.md)
- Project handoff & live build state: [PROJECT_STATE_AND_HANDOFF.md](PROJECT_STATE_AND_HANDOFF.md)

**Locked Tripo Pro Settings (ZERO Raw Photos into Tripo):**
- Input: Clean flat 2D cel-shaded cartoon views (`#F3EFE6` warm cream background, `1024x1024` crops). Include **Left + Right + Front + Rear** on bikes so Tripo does not mirror exhausts/intakes onto the primary side.
- Generation: **Multiview**, **`HD Model / H3.5`**, **`PBR: OFF`**, **`2K Texture`**, export **`.glb`**.

---

## Wave 1 — Already Generated in Tripo (Export `.glb` After the 23rd)

These 4 staff characters are already generated and waiting in Tripo Studio Assets (direct workspace links in [TRIPO_PENDING_EXPORTS.md](blender/imports/TRIPO_PENDING_EXPORTS.md)):

- [x] **Dick** (crossed arms) → `blender/imports/dick.glb` → standing shop NPC (`CHARACTER_MODELS.dick.glbReady = true`)
- [x] **Dick** (A-pose 4-view sheet + `1024×1024` crops + **78-bone rigged GLB**) → `blender/imports/dick_rigged.glb` (HD v3.1, PBR OFF, 2K, 19,620 tris)
- [x] **Scooter** → `blender/imports/scooter.glb` → standing shop NPC (`CHARACTER_MODELS.scooter.glbReady = true`)
- [x] **Scooter** (A-pose 4-view sheet + `1024×1024` crops + **78-bone rigged GLB**) → `blender/imports/scooter_rigged.glb` (HD v3.1, PBR OFF, 2K, 19,428 tris)
- [x] **V** → `blender/imports/v.glb` → standing shop NPC (`CHARACTER_MODELS.v.glbReady = true`)
- [x] **V** (A-pose 4-view sheet + `1024×1024` crops + **78-bone rigged GLB**) → `blender/imports/v_rigged.glb` (HD v3.1, PBR OFF, 2K, 19,908 tris)

---

## Wave 2 — Tribute Rider & All 18 Motorcycles (Multiview Tripo)

### A. Back Stunt Lot Tribute Rider: Ty (`@sender261`) — Sheets 6/6 Done
Folder: `blender/imports/tribute_rider/concept_sheets/`
- [x] **Ty** (`ty_character_sheet.png` + `ty_character_sheet_back_sides.png`) → `1024×1024` crops + **78-bone rigged GLB** → `blender/imports/ty_rigged.glb` (HD v3.1, PBR OFF, 2K, 20,070 tris)
- [x] **Burgundy `#261` Default Player Bike** (`bike_red_261_default_sheet.png` + `_lfr.png`) → `blender/imports/bike_red_261_default.glb` (HD v3.1, PBR OFF, 2K, 19,570 tris)
- [x] **Teal-Blue `#261` Permanent #1 Pace-Setter Bike** (`bike_blue_261_pacesetter_sheet.png` + `_lfr.png`) → `blender/imports/bike_blue_261_pacesetter.glb` (HD v3.1, PBR OFF, 2K, 19,106 tris)

### B. Original 3 Shop & Game Bikes (Drop-in replacements for current placeholder `.glb`s)
Target folder: `public/models/bikes/` (`BIKE_MODELS` in `src/data/modelRegistry.ts`)
- [x] **Track Bagger** (`track_bagger.glb`) — *normalized Tripo HD v3.1, PBR OFF, 2K, 19,540 tris*
- [x] **Big-Wheel Bagger** (`bigwheel_bagger.glb`) — *normalized Tripo HD v3.1, PBR OFF, 2K, 19,666 tris*
- [x] **Club-Style Dyna** (`club_dyna.glb`) — *normalized Tripo HD v3.1, PBR OFF, 2K, 19,698 tris*

> **Ready-to-Upload `1024×1024` Tripo Multiview Crops:** All **24** full 4-view assets (**20/20 motorcycles + 3 branded bay techs + Ty unhelmeted = 96 PNGs**) are pre-sliced into isolated `front.png`, `left.png`, `right.png`, `back.png` folders inside `blender/imports/tripo_multiview_crops/` via `blender/scripts/slice_tripo_multiview.mjs`.

### C. 15 Real-Life Photo Motorcycles — Sheets 15/15 Done
Folder: `blender/imports/bike_concept_sheets/` (slice into `1024x1024` Multiview crops before generating)
- [x] `sportster_flattrack` (2x2 4-view, `#13` plate) → `public/models/bikes/sportster_flattrack.glb` (19,842 tris)
- [x] `knucklehead_red_patina` (2x2 4-view) → `public/models/bikes/knucklehead_red_patina.glb` (19,534 tris)
- [x] `knucklehead_maroon_patina` (2x2 4-view) → `public/models/bikes/knucklehead_maroon_patina.glb` (19,152 tris)
- [x] `indian_red_patina` (2x2 4-view, cream primary left) → `public/models/bikes/indian_red_patina.glb` (19,634 tris)
- [x] `harley_green_patina` (2x2 4-view) → `public/models/bikes/harley_green_patina.glb` (19,776 tris)
- [x] `harley_blue_patina` (2x2 4-view) → `public/models/bikes/harley_blue_patina.glb` (19,788 tris)
- [x] `harley_blue_sidecar` (2x2 4-view, sidecar right) → `public/models/bikes/harley_blue_sidecar.glb` (19,718 tris)
- [x] `fxdr_114_black_orange` (`_sheet` + `_lfr`) → `public/models/bikes/fxdr_114_black_orange.glb` (19,500 tris)
- [x] `low_rider_st_black` (`_sheet` + `_lfr`) → `public/models/bikes/low_rider_st_black.glb` (19,710 tris)
- [x] `electra_glide_police_black` (`_sheet` + `_lfr`) → `public/models/bikes/electra_glide_police_black.glb` (19,674 tris)
- [x] `road_glide_st_fast_johnnie` (`_sheet` + `_lfr`) → `public/models/bikes/road_glide_st_fast_johnnie.glb` (19,792 tris)
- [x] `led_sled_yellow` (`_sheet` + `_lfr`) → `public/models/bikes/led_sled_yellow.glb` (19,650 tris)
- [x] `sportster_spokes` (`_sheet` + `_lfr`) → `public/models/bikes/sportster_spokes.glb` (19,500 tris)
- [x] `xr1200_tracker_97` (`_sheet` + `_lfr`) → `public/models/bikes/xr1200_tracker_97.glb` (19,290 tris)
- [x] `fxrt_touring_black` (2x2 4-view, FXRT Sport Glide / FXR-Touring black & gold) → `public/models/bikes/fxrt_touring_black.glb` (19,692 tris)
- [x] `confederate_p51_combat_fighter` (2x2 4-view + 3q hero sheet; normalized & anchor-rigged **LIVE**) → `public/models/bikes/confederate_p51_combat_fighter.glb` (`19,999` tris, `2.07 MB`, icon `/sprites/bikes/icons/confederate-p51-combat-fighter.png`)

---

## Wave 3 — *Flat Rate Panic* 3D Tools & Game Props (Tripo OR Blender)

*Phase 1 procedural cel-shaded 3D stand-ins are already live in `ToolModel3D.tsx` and `SocketHunt3D.tsx`.* Drop finished `.glb`s into `public/models/tools/` and flip the flag in [src/data/modelRegistry.ts](src/data/modelRegistry.ts).

| Done | Tool / Prop | Reference Sprite | Drop-In Target Path | Registry Flag (`src/data/modelRegistry.ts`) |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **Click Torque Wrench** | `public/sprites/props/tools/torque_wrench.png` | `public/models/tools/torque_wrench.glb` | `TOOL_MODELS.torque_wrench.glbReady` |
| [ ] | **1/2" Air Impact Gun** | `public/sprites/props/tools/impact_gun.png` | `public/models/tools/impact_gun.glb` | `TOOL_MODELS.impact_gun.glbReady` |
| [ ] | **Propane Torch** | `public/sprites/props/tools/propane_torch.png` | `public/models/tools/propane_torch.glb` | `TOOL_MODELS.propane_torch.glbReady` |
| [ ] | **EZ-Out Extractor** | `public/sprites/props/tools/ez_out.png` | `public/models/tools/ez_out.glb` | `TOOL_MODELS.ez_out.glbReady` |
| [ ] | **Shop Multimeter** | `public/sprites/props/tools/multimeter.png` | `public/models/tools/multimeter.glb` | `TOOL_MODELS.multimeter.glbReady` |
| [ ] | **Brake Kleen Can** | `public/sprites/props/tools/brake_cleaner.png` | `public/models/tools/brake_cleaner.glb` | `TOOL_MODELS.brake_cleaner.glbReady` |
| [ ] | **Runaway 10mm Socket** | *(simple 6-pt chrome hex socket)* | `public/models/tools/10mm_socket.glb` | `SOCKET_10MM_READY` |

**Quick Export Rules for Tools:**
- **Origin / Pivot:** Put the object origin at the **grip handle** so tools snap cleanly to the tool chest and pivot naturally at bike hotspots.
- **Optional `tip_anchor` Empty:** Add a Blender Empty named `tip_anchor` at the nozzle/chuck/socket/probe tip so torch flames, Brake Kleen spray mist, and multimeter sparks automatically spawn from the exact tip.
- **Style & Budget:** Slightly chunky cartoon thickness (~1.25× real-world), clean solid color blocks (no noisy photo roughness maps) so `applyHardRCelMaterial` outlines them crisply, ~1k–4k tris per tool.

**Optional Phase 2 Slapstick Props:**
- [ ] `snapped_bolt_head.glb` (for flying Rapier physics bolt snaps on over-torque fails)
- [ ] `wiring_harness_spaghetti.glb` (cursed handlebar wire-nut bundle)
- [ ] `oil_filter_wrench.glb`
- [ ] `greasy_shop_rag.glb`

---

## Wave 4 — Unlockable Bay Techs & Cast Characters

### A. Unlockable *Flat Rate Panic* Bay Technicians — **4-View Tripo Sheets 3/3 DONE!**
Folder: `blender/imports/character_concept_sheets/` (matching `Dick`/`V`/`Apprentice` linework, `#F3EFE6` cream bg, neutral A-pose `FRONT`/`LEFT`/`RIGHT`/`BACK`, wearing branded dark-charcoal **Hard R Cycles** mechanic uniform button-ups w/ official B&W Stencil Rectangle logo on right chest & upper back + stitched `DALE`/`JOHNNY`/`WALT` name patches — ready to slice `1024x1024` for Tripo Multiview)
- [x] **Big Dale** (`tech_dale_sheet.png`) → **78-bone rigged GLB** `blender/imports/tech_dale_rigged.glb` (HD v3.1, PBR OFF, 2K, 20,030 tris) — *ready to drop into `public/models/characters/tech_dale.glb`; portrait live at `public/sprites/portraits/tech-dale.png`*
- [x] **10mm Johnny** (`tech_johnny_sheet.png`) → **78-bone rigged GLB** `blender/imports/tech_johnny_rigged.glb` (HD v3.1, PBR OFF, 2K, 20,020 tris) — *ready to drop into `public/models/characters/tech_johnny.glb`; portrait live at `public/sprites/portraits/tech-johnny.png`*
- [x] **Wrenchin' Walt** (`tech_walt_sheet.png`) → **78-bone rigged GLB** `blender/imports/tech_walt_rigged.glb` (HD v3.1, PBR OFF, 2K, 19,676 tris) — *ready to drop into `public/models/characters/tech_walt.glb`; portrait live at `public/sprites/portraits/tech-walt.png`*

### B. Cast Characters (2D Sheets Ready in `D:\HardRToons\Assets\`)

- [ ] **Customer 01** (`Customer_Color_Sheet.jpeg`)
- [ ] **Customer 02** (`Customer_02_Color_Sheet.jpeg`)
- [ ] **Customer 03** (`Customer_03_Color_Sheet.jpeg`)
- [ ] **Dyna-Bro** (`DynaBro_Color_Sheet.jpeg`)
- [ ] *(Optional)* **Apprentice** (`Apprentice_Color_Sheet.jpeg`)

---

## Wave 5 — Shop & Stunt Lot Props (Live Custom 3D + Optional Tripo Upgrades)

Custom cel-shaded 3D props in `ShopCustomProps3D.tsx` / `ShopTvProp3D.tsx` / `ShopWallAtlas3D.tsx` and Trellis physics-attached props in `StuntLotScene.tsx` are now live as of `2026-12-25`. Optional Tripo photo upgrades remain unchecked below:

- [x] **V-Twin motor on an engine stand** — **LIVE in `public/models/props/vtwin_engine_stand.glb`** (`1.42×1.32×1.02 m`, `18,868` tris, normalized uncompressed GLB via `normalize_shop_props.py`, model `01a2ae62-809a-7a2a-8fc0-a21627b53982`).
- [ ] **Tire changer / wheel balancer** or **parts washer tank**
- [x] **Vertical shop air compressor** — **LIVE in `public/models/props/air_compressor.glb`** (`0.77×1.66×0.53 m`, `18,876` tris, `4.03 MB` normalized uncompressed GLB wired into `AirCompressor3D`, `banana_pro` task `c81bba9a-671a-440a-8dad-29d9f2304d48` [15 cr], `image_to_multiview` task `576c2a8f-be41-4f64-a834-5695d5f3e5a8` [10 cr], Tripo `v3.1-20260211` `multiview_to_model` task `e626d08a-5062-4319-929d-67f57197fd67` [40 cr]; sheet: `blender/imports/prop_concept_sheets/air_compressor_sheet.png`, crops: `blender/imports/tripo_multiview_crops/air_compressor/`).
- [x] **Low-profile motorcycle oil drain pan** *(upright automotive oil caddy `dp_oil_caddy_*` removed `2026-12-25`)* — *Live via `OilDrainPan3D` (`MasterShopModel.tsx`).*
- [x] **Rolling shop stool** *(creeper removed per motorcycle-shop rule)* — *Live via `ShopRollingStool3D` (`MasterShopModel.tsx`).*
- [ ] **Pedestal shop fan** & **shop barstools / counter stools**
- [x] **Vintage shop CRT TV & stand** — **LIVE in `public/models/props/shop_tv_stand.glb`** (`1.48×1.88×1.05 m`, `17,588` tris, normalized uncompressed GLB, model `01a2ae61-875f-79c8-955d-0c8b2c8082a1`).
- [x] **Wall Atlas centerpiece** — **LIVE in `public/models/props/wall_atlas.glb`** (`2.56×1.84×0.84 m`, back flush `Z = 0`, `17,844` tris, normalized uncompressed GLB + live push-pins, model `01a2ae61-945e-7e49-bccb-73b7c78ee856`).
- [x] **Rolling clothing / apparel racks** — **LIVE in `public/models/props/clothing_rack.glb`** (`1.81×1.68×0.77 m`, `19,022` tris, normalized uncompressed GLB replacing old racks, model `01a2ae61-326d-700e-9e00-600c9090a80a`).
- [x] **Hydraulic lift loading ramps** — *Live via `LiftLoadingRamp3D` on all 3 lifts (`MasterShopModel.tsx`).*
- [ ] **Counter close-up props** (coffee mug, aluminum clipboard, diagnostic scanner, spray cans)
- [x] **Helmet display rack & helmets** — *Live via `HelmetDisplayRack3D` (`MasterShopModel.tsx` / `ShopBayEnvironment.tsx`).*
- [ ] **Leather riding jacket / vest** & **boots / gloves / goggles** display
- [ ] **Shop pickup truck or motorcycle trailer** (SW Stunt Lot corner placeholder upgrade)
- [x] **Stunt Lot oil drums, wood pallets & steel dumpster** — *Live via `ClonedEnvTrellisProp` attached to Rapier `RigidBody`s in `StuntLotScene.tsx` (duplicates hidden).*
- [x] **Concrete Jersey barrier divider** — **LIVE in `public/models/props/concrete_divider.glb`** (`2.80×1.17×0.84 m`, `18,550` tris, normalized uncompressed GLB, 2D sheet via Tripo `banana_pro` 15 credits, 3D model `01a2ae88-db11-74be-b494-a5e50998af03` via Tripo Studio `HD v3.1`, wired into all 12 Stunt Lot spots replacing `env_jersey_*`).
- [ ] **Retro upright arcade cabinet** (*Flat Rate Panic* inside the bay)

### Track Foliage / Forest Kit (GPU-Instanced across All 3 Arenas via `TrackForestLayer.tsx`)
Sheets: `blender/imports/prop_concept_sheets/tree_*_sheet.png` | Crops: `blender/imports/tripo_multiview_crops/tree_*/` | Placements: `src/features/stunt-lot/trackForestData.ts` (`402` Nashville GP, `220` 1/4-Mile Dirt Track, `85` Back Stunt Lot)
- [x] **Tennessee White Oak** — **LIVE in `public/models/props/tree_tennessee_oak.glb`** (`12.75×10.50×12.84 m`, `4,436` tris, `482,632` B, Tripo Studio `HD v3.1` PBR OFF 2K, model `01a2bafa-174a-7dec-bdc6-f213ea0b85f2`)
- [x] **Tall Southern Pine** — **LIVE in `public/models/props/tree_southern_pine.glb`** (`8.29×13.50×8.50 m`, `4,464` tris, `476,272` B, Tripo Studio `HD v3.1` PBR OFF 2K, model `01a2bafa-ed50-7e6c-a891-17d75bdee13d`)
- [x] **Golden-Hour Autumn Maple** — **LIVE in `public/models/props/tree_autumn_maple.glb`** (`9.79×9.00×10.80 m`, `4,404` tris, `492,648` B, Tripo Studio `HD v3.1` PBR OFF 2K, model `01a2bafb-3098-7ecd-aaae-87ca570d7cdf`)
- [x] **Low Understory Shrub / Woodland Bush** — **LIVE in `public/models/props/tree_understory_bush.glb`** (`5.54×2.60×5.51 m`, `2,990` tris, `359,348` B, Tripo Studio `HD v3.1` PBR OFF 2K, model `01a2bafb-4391-707a-b8b9-ba98545fb250`)
