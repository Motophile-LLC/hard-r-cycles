# Hard R Cycles — Cleanup & Fix Checklist

## Part A: Blender 3D Scenes, Scaling, Textures & Rigging (Blender MCP + Qwen3-VL Loop)

### Pass 1: Prop Scaling & Bay Staging (`hardr_shop_master.blend`)
- [x] Audit and fix real-world scale on all recent GLB additions — specifically the **clothes rack**, **oil drums**, and other new shop props — relative to the motorcycles, lifts, and characters. Apply scale (`Ctrl+A`) and ground every prop cleanly at `Z = 0`. *(Scaled apparel racks to 1.62m, oil drum stack to 0.94m, arcade to 1.74m, tool chest to 1.06m, stools to 0.62m; applied scale; removed 3 stray unparented Icospheres; restored 18 overwritten materials from pre_wire backup.)*
- [x] Place the 3 new rigged tech characters into the 3 shop bays, grounded at `Z = 0` with no floor/lift clipping. *(Staged `bay_tech_dale`, `bay_tech_johnny`, `bay_tech_walt` in `Bay_Techs_Video` collection, hidden during web `hardr_shop.glb` export.)*
- [x] Set up clean, static/minimal idle poses (consistent movement) for the 3 bay techs for tech-to-tech and across-shop video shoots. *(Created 96-frame looping `BayTech_Idle_{dale,johnny,walt}` actions.)*

### Pass 2: Floor & Ground Texture Tiling (Shop, Stunt Lot & Both Tracks)
- [x] **Shop floors (`hardr_shop_master.blend`):** Fix floor textures that are tiled way too small (and audit all other floor/surface textures for tiny repeating grids) by adjusting `Mapping` node scale / UV scale to realistic proportions. *(Re-UV'd concrete floor/slab at 4.5m tiles and walls at 2.8m×2.0m tiles, switched to `TexCoord.UV` scale `(1,1,1)` with organic noise variation.)*
- [x] **Stunt Lot & Both Tracks (Nashville GP + Dirt Track):** Replace or overhaul the tiled-floor look on all outdoor ground surfaces — increase UV/texture scale and blend procedural noise/roughness variation so asphalt, concrete, and dirt read as natural ground instead of repeating tiles. *(Replaced bordered/circled/boulder TRELLIS ground textures with seamless procedural `stunt_worn_asphalt_clean.png`, `gp_race_asphalt_clean.png`, `dirt_packed_clay_clean.png`, and `dirt_infield_grass_clean.png` + 16m–22m UVs and macro noise variation. Restored burnout decal/ring materials & scaled drift car to ~4.25m.)*
- [x] Normalize overly glossy/metallic PBR materials on imported GLBs to match the unified cartoon EEVEE look, and balance overhead bay lighting + Ambient Occlusion.
- [x] Verify `9:16` (`1080x1920`) camera framing across the 3 bays so no foreground props block shots. *(Inspected `shop_social_9x16.png`, `shop_bays_9x16.png`, `shop_racks_drums_9x16.png`, and `shop_bay_overview_wide.png`.)*

### Pass 3: Motorcycle Anchor Rigging & Sidecar Fix
- [x] Add standardized named rig anchors (`Empty` objects or bones parented to each bike's root/chassis) on all motorcycles:
  - `ANCHOR_BAR_L` / `ANCHOR_BAR_R` (handlebars for hand placement)
  - `ANCHOR_PEG_L` / `ANCHOR_PEG_R` (footpegs for foot placement)
  - `ANCHOR_SEAT_FRONT` (primary seated position + standing-on-seat stunt base)
  - `ANCHOR_SEAT_BACK` (rear seat for passenger / stunt placement)
  - `ANCHOR_TANK` (fuel tank target for foot or hand placement during stunts)
  *(Applied across all 20 `.glb` bikes via `rig_motorcycle_anchors.py` and verified visually on 5 diverse bikes. Note: `led_sled_yellow.glb` still has its known Tripo double-ended placeholder artifact awaiting Pro regen.)*
- [x] **Sidecar Fix:** Correct sidecar motorcycle rigging and seat anchor so the rider sits squarely on the motorcycle seat (not clipped between the bike and sidecar). *(Computed motorcycle centerline X ignoring sidecar hack on `harley_blue_sidecar.glb` and verified visually.)*

### Pass 4: Character-to-Bike Binding & Riding / Wheelie Poses
- [x] Tie character **hands**, **feet**, and **butt (pelvis/hips)** to the matching bike anchors using constraints / IK targets so attachments stay locked during movement. *(Live zero-allocation analytical 2-bone IK in `CharacterModel3D.tsx` + `BikeAnchorsContext` in `MotorcycleModel3D.tsx`, plus reusable `rider_bike_rig_master.blend` with Blender `COPY_LOCATION` / `IK` constraints.)*
- [x] **Standard Riding Pose:** Ensure the character's butt stays firmly planted on `ANCHOR_SEAT_FRONT` (no floating or drifting) with natural spine/hip lean matching bike banking. *(Includes dynamic weight-shifting across the seat during cornering and powerslide drifts.)*
- [x] **Wheelie & Stunt Poses:** Build reusable poses/actions driven by the bike anchors:
  - **Seated Wheelie:** Butt planted on `ANCHOR_SEAT_FRONT`, hands locked to handlebars, feet on pegs, torso leaned back to counterbalance.
  - **Standing-on-Seat Wheelie:** Feet anchored to `ANCHOR_SEAT_FRONT` / `ANCHOR_SEAT_BACK` (or one foot on `ANCHOR_TANK`), hands locked to handlebars, knees bent and balanced.

### Pass 5: Missing Bike Selection Icons (Render Pipeline)
- [x] Set up a consistent studio/orthographic camera in Blender to batch-render clean, transparent PNG icons for each bike (for the Back Lot and Track selection UI). *(Rendered all 20 transparent `512x320` RGBA icons to `public/sprites/bikes/icons/<bike-id>.png`.)*

### Do Not Touch
- [x] Did not change overall shop wall dimensions, bay count, or existing camera names.
- [x] Did not call `bpy.ops.wm.read_factory_settings()` or reset the scene.

---

## Part B: Web & Game UI Fixes (HardRCycles.com / Flat Rate Panic — Code Pass)

- [x] **Flat Rate Panic — Test Ride Bug:** Fix the test ride feature so it runs the test ride flow instead of skipping straight to the next bike. *(Removed accidental character/progress wipe in `advanceToNextJob()`, guarded `tick()` during `pendingRideOutLaunch`, incremented `jobCompleteTimer`, called `stopImmediatePropagation()` in `TestFireMiniGame.tsx`, and replaced Space-to-skip with `[N]` after 1.0s on `job_complete`.)*
- [x] **Back Lot & Tracks — Bike Selector UI:** Shrink the bike cards and stat blocks so more bikes fit on screen at once, and wire in the new rendered bike PNG icons from Pass 5. *(Compact `grid-cols-2 sm:grid-cols-3 md:grid-cols-4` layout with rendered PNG thumbnails and `2x2` micro stat bars in `StuntGarageDrawer.tsx`.)*
- [x] **Fullscreen Prompt:** Add an automatic prompt (or one-click overlay) on the website/game asking the user to switch into fullscreen mode. *(Added `FullscreenPrompt.tsx` mounted in `src/app/page.tsx` with iOS Add-to-Home-Screen fallback.)*

---

## Part C: Site Change List — Sections 1, 2 & 3 (`2026-12-25`)

Verified with `npx tsc --noEmit` (exit 0), `npx eslint` (exit 0), and `npm run build` (exit 0, `46/46` routes).

### Section 1 — The Shop
- [x] **White / Untextured Materials Fixed:** Restored all 30 white `Mat_DP_*`, `Mat_H2_*`, `Mat_H3_*`, and `Mat_Hero_*` materials via `SHOP_WHITE_MATERIAL_COLORS` in `ShopCustomProps3D.tsx`, applied in `MasterShopModel.tsx` and `ShopBayEnvironment.tsx`.
- [x] **Motorcycles on Lifts:** Hid placeholder `bike_01–03_*` nodes and mounted modeled Tripo HD `<MotorcycleModel3D>` bikes on all 3 hydraulic lifts.
- [x] **Shop Stool & Creeper Removed:** Hid duplicate/broken `trellis_bay_stool_*` and all `dp_creeper_*` meshes; mounted custom cel-shaded `ShopRollingStool3D` props.
- [x] **Helmet Rack / Display Redesigned:** Hid old `dp_helmet_*` nodes and mounted custom `HelmetDisplayRack3D`.
- [x] **Static Filming-Friendly Staging:** Added `staticPose` in `CharacterModel3D.tsx` (freezes breathing/bobbing/hopping for GLBs & billboards), removed the `4500ms` ambient NPC rotation loop in `useLiveBayPresence.ts` (default `'IDLE'`), and staged `['tech_dale', 'tech_johnny', 'tech_walt']` statically beside lifts.
- [x] **New / Upgraded 3D Assets:** Added `VtwinEngineStand3D` (`[-2.5, 0, 2.12]`), `AirCompressor3D` (`[2.91, 0, -1.4]`), `OilDrainPan3D`, and `LiftLoadingRamp3D` on all 3 lifts; upgraded `ShopWallAtlas3D.tsx` (`1024×680` canvas, shadowbox, brass brackets, gooseneck lamps, chalk ledge, static push-pins) and `ShopTvProp3D.tsx` (`1024×768` scanlines/vignette, X-braced AV cart, chrome handle, coiled cord, amp, VCR + VHS stack, stepped CRT housing, rotary dials, steady ON-AIR LED).

### Section 2 — The Stunt Lot
- [x] **White / Untextured Materials Fixed:** Restored all 31 untextured white-exported `Mat_Stunt_*` materials (`STUNT_ENV_MATERIAL_COLORS` in `StuntLotScene.tsx`).
- [x] **Shipping Container Standardized:** Hid duplicate `trellis_prop_shipping_container` (`HIDDEN_ENV_PROP_PREFIXES`) and standardized on the full-scale 20ft Blender `prop_shipping_container` (`6.07 × 2.59 × 2.49`).
- [x] **Barrels, Pallets & Dumpster Physics Attachment:** Hid baked static duplicates (`trellis_prop_oil_drum*`, `trellis_prop_wood_pallet*`, `trellis_prop_traffic_cone*`, `trellis_prop_quarter_pipe`, `trellis_prop_dumpster`, `prop_*`); attached `ClonedEnvTrellisProp` oil drums (top barrel `Y = 0.85`), preferred wood pallets (`PALLET_TRELLIS_SCALE = [1.15, 0.55, 1.0]`), and dumpster directly to their Rapier `RigidBody`s; tightened static `CuboidCollider` bounds for bleachers, drift car, and shop truck.

### Section 3 — Flat Rate Panic (Game) & `TestFireMiniGame`
- [x] **Character-to-Name Mapping Fixed:** Added `ShopBuddyId` (`'dynabro' | CharacterModelId`), `getServiceWriterCharacterId`, `getShopBuddyMeta`, and `pickNextShopBuddyId` in `src/data/modelRegistry.ts`; updated `useGameStore.ts`, `ShopBuddyNPC.tsx` (`DynaBroSpriteBuddy` for `'dynabro'`), `ServiceWriterNPC.tsx` (swaps to `'dick'` when player is `'v'`), `GameHUD.tsx`, and `TutorialWalkthrough.tsx`.
- [x] **Scene & Character Placement Realigned:** Normalized standing GLB scale & grounding (`standingScale` / `standingOffsetY` in `CharacterModel3D.tsx`), aligned counter stand to `[-5.17, 0, -0.9]`, lowered desktop buddy bubble to `Y = 2.22`, hid duplicate trellis tool cabinet/stool meshes in `ShopBayEnvironment.tsx`, repositioned/scaled `ToolChest.tsx` to `[-1.92, 0, -1.04]` (`rotY = 0.28`, pickups `Y = 1.22`), realigned `MechanicBillboard.tsx` `FOCUS_STAND_POSITIONS` (`Z ≈ -0.96..-0.98`), and tightened `HOTSPOT_POSITIONS` & `CameraRig.tsx` presets.
- [x] **Ride-Out Pathing Fixed (No Wall Clipping):** Added `sampleCubicBezier2D` in `MotorcycleMesh.tsx`, rerouted `roll_on`, `roll_off_next`, and `ride_out` (`maxWorldX ≈ 2.19`, ≥1.50m clear of right wall at `X = 3.69`) down the open `+Z` aisle, set `rotation.order = 'YZX'` for clean wheelie pitch along any yaw, and updated `CameraRig.tsx` tracking cameras.
- [x] **`TestFireMiniGame.tsx` Crash Fix:** Added `hitsRef = useRef(0)` and moved `finish('perfect')` outside the `setHits` state updater to fix the React render-phase `setState` error in `GameHUD`.

### Follow-Up Pass — Unlit White Material Fix, Upright Oil Caddy Removal & 4 New Prop Tripo Sheets (`2026-12-25`)
- [x] **Root-Cause White Material Fix (`KHR_materials_unlit` / `MeshBasicMaterial`):** Added `MeshBasicMaterial` conversion and `materialColorOverrides` support in `src/utils/celShader.ts` (preserving emissive glow materials); tuned `STUNT_ENV_MATERIAL_COLORS` and added `TRACK_ENV_MATERIAL_COLORS` (covering all 31 `Mat_Stunt_*`, 6 `Mat_FT_*`, and 14 `Mat_LS_*` white unlit materials) in `src/features/stunt-lot/StuntLotScene.tsx`.
- [x] **Upright Oil Caddy Removed:** Added `'dp_oil_caddy_'` to `HIDDEN_SHOP_PREFIXES` (`MasterShopModel.tsx`) and `HIDDEN_NODE_PREFIXES` (`ShopBayEnvironment.tsx`) while keeping low-profile motorcycle floor `OilDrainPan3D` props under lifts.
- [x] **4 New 2D Cartoon 4-View Prop Sheets & 16 `1024×1024` Tripo Multiview Crops:** Saved `clothing_rack_sheet.png`, `vtwin_engine_stand_sheet.png` (regenerated longitudinal Harley V-Twin), `shop_tv_stand_sheet.png`, and high-detail `wall_atlas_sheet.png` in `blender/imports/prop_concept_sheets/` and sliced isolated `front`/`back`/`left`/`right` crops into `blender/imports/tripo_multiview_crops/`.
- [x] **4 Tripo HD Shop Props Normalized & Wired Live (`public/models/props/*.glb`):** Generated on Tripo Studio MCP (`HD v3.1`, `pbr: false`, `2K`), dequantized, rotated/scaled/grounded in `blender/scripts/normalize_shop_props.py` (uncompressed GLBs, zero Meshopt), and wired into `ShopCustomProps3D.tsx` (`VtwinEngineStand3D`, `ClothingRackProp3D`), `ShopTvProp3D.tsx`, `ShopWallAtlas3D.tsx` (with live push-pins on map face `Z = 0.27`), `MasterShopModel.tsx`, and `ShopBayEnvironment.tsx`.
- [x] **Shop Concrete Floor Texture Fixed (`shop_concrete_floor`):** Replaced the corrupted AI-generated floor texture (which had a teal car, garage door, and red tank baked along its top edge) with a clean, seamless `1024×1024` top-down cel-shaded comic concrete texture in `blender/textures/shop_concrete_floor.png`, patched in-place inside `public/models/hardr_shop.glb`, and synced/repacked into `blender/hardr_shop_master.blend`.
- [x] **Bay Techs Staged at Dedicated Lifts w/ Unique Static Poses (`2026-12-25`):** Fixed `SkinnedMesh` bind-pose double-offset grounding bug in `CharacterModel3D.tsx`, added 3 static filming poses (`stance_crossed_arms`, `stance_hands_on_hips`, `stance_wrench_ready`) in `modelRegistry.ts` / `CharacterModel3D.tsx` / `MasterShopModel.tsx`, and staged all three 78-bone rigged bay tech armatures at true human height (`1.80–1.86 m`, grounded `Z = 0.000 m`) beside their dedicated lifts in `blender/hardr_shop_master.blend` via `blender/scripts/stage_bay_techs_video.py`.
- [x] **Concrete Jersey Barrier Divider (`concrete_divider.glb`, `2026-12-25`):** Generated 2D 4-view sheet via Tripo International `banana_pro` (15 credits), modeled on Tripo Studio MCP (`HD v3.1`, `pbr: false`, `2K`, `18,550` tris), normalized uncompressed to `public/models/props/concrete_divider.glb` (`2.80×1.17×0.84 m`, grounded `Y = 0`), hid old `env_jersey_*` meshes, and mounted `StuntLotConcreteDividers` at all 12 Stunt Lot spots facing inward.
- [x] **Stunt Lot Chain-Link Fence Alpha Cutout Fix (`2026-12-25`):** Keyed out the solid cyan/teal background inside the diamond openings of `blender/textures/stunt_chainlink_fence.png` (`58.1%` transparent, preserving the original hand-drawn cartoon wire ink work with cyan despill), patched `public/models/environments/stunt_lot_env.glb` in-place (`alphaMode: "MASK"`, `alphaCutoff: 0.45`, `doubleSided: true`, validated byte-for-byte), synced/repacked `blender/stunt_lot_master.blend` (Alpha → Principled BSDF Alpha, verified in EEVEE render), and updated `StuntLotScene.tsx` to match `m.name.toLowerCase().includes('chainlink')` (catching `Mat_Trellis_stunt_chainlink_fence_Toon`) with `alphaTest = 0.45`, `DoubleSide`, and `castShadow = false`.
