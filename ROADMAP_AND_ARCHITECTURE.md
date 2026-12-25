# Hard R Cycles — Architecture, Multiplayer & Paid Roadmap

**Last Updated:** `2026-12-25`
**Workspace:** `D:\HardRCyclessite` (Next.js 16.4.6 / React 19.3 / React Three Fiber 9.8 / Rapier 2.2 / Supabase / Stripe)
**Blender Pipeline:** Blender `5.3.1` (`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`)

---

## 1. 3D Worlds & Blender Master Pipeline

All playable environments share Hard R Cycles' locked flat-2D adult cartoon cel-shaded aesthetic (dual-branch `Cel_Output` / `GLTF_Principled` materials in Blender + `Grease Pencil Line Art` + `applyHardRCelMaterial` in Three.js).

- **Official Brand Logo Lock (`public/brand/hard-r-cycles-logo.png`):** The **Black & White Stencil Rectangle** logo is the single unified default logo across the 3D shop (hanging sign, checkout counter, apparel rack tees, all 8 hat-wall caps, oil drums, fridge, entry glass doors, welcome mat), Stunt Lot props/monument, and website merch image fallbacks (`src/app/api/products/route.ts`, `src/components/shop/ShopDrawer.tsx`).

| Arena ID | Label | Master `.blend` | Runtime `.glb` | Key Specs |
| :--- | :--- | :--- | :--- | :--- |
| `shop` | Hard R Cycles Shop Interior | `blender/hardr_shop_master.blend` | `public/models/hardr_shop.glb` (`5.27 MB`) | Hero Passes #1–#3 + Unified Logo + **2026-12-25 Change List Complete**: 30 white `Mat_*` materials restored, Tripo HD `<MotorcycleModel3D>` bikes & `LiftLoadingRamp3D` on all 3 lifts, creeper removed, custom `VtwinEngineStand3D`, `AirCompressor3D`, `ShopRollingStool3D`, `HelmetDisplayRack3D`, `OilDrainPan3D`, upgraded `ShopWallAtlas3D` (`1024×680`) & `ShopTvProp3D` (`1024×768`), and filming-friendly `staticPose` staging (`tech_dale`, `tech_johnny`, `tech_walt`). |
| `stunt_lot` | Back Stunt Lot | `blender/stunt_lot_master.blend` | `public/models/environments/stunt_lot_env.glb` (`2.91 MB`) + `stunt_lot_props.glb` (`551 KB`) | **2026-12-25 Change List Complete**: 31 white `Mat_Stunt_*` materials restored (`STUNT_ENV_MATERIAL_COLORS`), baked prop duplicates hidden (`HIDDEN_ENV_PROP_PREFIXES`), full-scale 20ft Blender `prop_shipping_container` (`6.07 × 2.59 × 2.49`), `ClonedEnvTrellisProp` oil drums/pallets/dumpster attached directly to Rapier `RigidBody`s, tightened colliders, plus Hero Ford Ranger Tremor, Burnout Pit, Kickers/Quarter-Pipe & Ty `#261` Memorial Monument. |
| `flat_track` | 1/4-Mile Dirt Track | `blender/flat_track_master.blend` | `public/models/environments/flat_track_env.glb` (`729 KB`, `4,412` tris) | **Hero Detail Pass #1 complete:** `402 m` pole-line clay oval w/ `4°–14°` progressive banking, moisture groove + loose cushion clay texture, UV-mapped sponsor outer retaining wall (official logo + `#261 SEND IT` + `V-TWIN DIRT OVAL`), gantry w/ 4 glowing start lights & twin official logos, chalked 2-row grid, upgraded Race Control tower, grandstand valance & aisles, infield vintage scoreboard, paddock canopy camp, tire stacks & corner pennants. |
| `laguna_seca` | Nashville GP (2.2 mi) | `blender/laguna_seca_master.blend` | `public/models/environments/laguna_seca_env.glb` (`2.43 MB`, `26,324` tris) | **Widened +30.4% (`17.6 m` tarmac, `±9.35 m` containment) & Hero Detail Pass #1 complete:** 1:1 Laguna Seca layout & `52 m` climb, inner+outer corner curbs, `23.2 m` gantry w/ twin official logos & 5 glowing start lights, 8 tilted staggered grid boxes, `300/200/100` brake boards, corner chevron walls, 10 sponsor billboards, marshal booths, tire stacks, and **real-scale Cartoon Nashville** skyline (zero copied bridges). |

### 3D Bikes & Rigged Character Models
- **Bikes (`public/models/bikes/*.glb`):** All **20 Tripo HD motorcycles** (`track_bagger`, `bigwheel_bagger`, `club_dyna`, both `#261` tribute bikes, and all 15 photo bikes) are live with named rig anchors (`ANCHOR_BAR_*`, `ANCHOR_PEG_*`, `ANCHOR_SEAT_*`, `ANCHOR_TANK`) and 20 transparent `512×320` selection icons (`public/sprites/bikes/icons/`).
- **Rigged 3D Characters (`public/models/characters/*.glb`):** All **7 rigged characters** (`dick`, `scooter`, `v`, `ty`, `tech_dale`, `tech_johnny`, `tech_walt`) are live (`glbReady: true`) with grounded standing GLB normalization (`standingScale` / `standingOffsetY` in `CharacterModel3D.tsx`), `staticPose` filming support, and analytical 2-bone IK riding/wheelie poses.

### Blender ↔ Three.js Coordinate Contract (`export_yup=True`)
- `Three.x = Blender.x`
- `Three.y = Blender.z`
- `Three.z = -Blender.y`
- Forward vector in `StuntBikeController`: `(sin(yaw), cos(yaw))` → `spawnYaw = Math.atan2(blenderTx, -blenderTy)`.
- **Build & Texture Note:** Blender's bundled Python has no PIL; comic SVG→PNG textures are generated with Node + `sharp` (`blender/scripts/generate_*.mjs`).

---

## 2. Mobile-First Gameplay, Physics & Social Clip Pipeline

### Physics (`src/features/stunt-lot/StuntBikeController.tsx` & `StuntLotScene.tsx`)
- **Frictionless Capsule Collider:** `CapsuleCollider` (`args={[0.38, 0.48]}`, `position={[0, 0.86, 0]}`, `friction={0}`) with `linearDamping={0.08}` glides smoothly over sloped hills, banked turns, curbs, and stunt ramps without flat-bottom corner snagging or static Coulomb friction lock.
- **Filtered Track Trimesh Colliders:** `TrackArenaEnvironment` builds `TrimeshCollider`s (`friction={0}`) strictly for drivable surfaces and containment walls (`track_surface`, `track_asphalt`, `gravel`, `rumble_curbs`, `pit_lane`, `inner_apron`, `infield_floor`, `monterey_hills`, `outer_wall`, `barrier_armco`, `airfence`) — `24` colliders on Dirt Track, `7` on Nashville GP.
- **Velocity Decomposition & Surface Alignment:** Downward Rapier raycasts (`hitNorm` flipped upward if inverted) drive slope/bank visual alignment and clean forward/lateral velocity decomposition (`curFwd`/`curRight`) with exponential lateral damping.
- **Arena Tuning (`src/data/modelRegistry.ts`):**
  - `stunt_lot`: `baseTopSpeedMps: 26.5`, `baseAccelRate: 30.0`
  - `flat_track`: `baseTopSpeedMps: 34.0`, `baseAccelRate: 35.0`
  - `laguna_seca`: `baseTopSpeedMps: 58.0`, `baseAccelRate: 46.0`
- **V-Twin Low-End Punch & Speed-Sensitive Steering:** `1.48x` launch torque multiplier, smoothed steering interpolation (`smoothedSteerRef`), high-speed turn damping above `24 m/s`, and `y < -10` fall/OOB auto-respawn.
- **Track Containment, Anti-Under-Track & Arcade Turn Assist (`trackCenterlines.ts`):** Strictly active on `flat_track` (analytic stadium oval) and `laguna_seca` (318 exact cleaned centerline stations) — `stunt_lot` stays 100% open 360° free roam. Soft edge cushion (`1.5 m`) + hard lateral rail clamp (zeroing outward velocity, preserving `95%` forward speed), vertical floor rescue (`posY >= surfaceY`) preventing riders from ever falling beneath elevated track ribbons, forgiving **Track Turn Assist** (lookahead heading blend, Garage toggle ON by default), and anti-wrong-way yaw guard (`±68°` Dirt Track / `±58°` Nashville GP) + reverse cap (`-1.2 m/s`).
- **Wheelie & Drift Tuning:**
  - **Slow-Crawl Wheelies:** Crawl smoothly at `3.8 m/s` (~8.5 MPH), cap at ~29.5 MPH in Stunt Lot, feather **Brake** down to `0 MPH` without dropping the wheelie, hold a 12-o'clock balance point for up to `4.5 s` after releasing brake, boosted low-speed steer authority (`0.45`), and trick callouts (`SLOW WHEELIE ... FT` / `BALANCE POINT HOLD!` / `TREMOR DRIFT ORBIT 2X!`).
  - **Slower Stunt Lot Powerslides:** ~23.5 MPH Drift-only / ~33.5 MPH Drift+Gas with smooth entry bleed-off and brake-to-tighten down to ~10 MPH (`4.5 m/s`), while Dirt Track & Nashville GP stay brisker (`82%` / `66%`).
- **Visual Tire Effects:**
  - `BurnoutSmokeTrail`: `64`-instance billowing comic puffs.
  - `SkidMarkTrail`: `150`-instance slope-aligned ground marks (`#121215` rubber on asphalt/tarmac, `#4a2e19` clay ruts on Dirt Track) persisting `5.5s` and tapering over `2.0s`.

### Controls, HUD & Social Clips
- **Mobile Touch Layout (`StuntLotHUD.tsx`, shown on `useCoarsePointer()` or Garage override):**
  - **Left Thumb:** Dedicated widened Left/Right **Analog Steering Slider** (`◀ STEER ▶`) with pointer capture.
  - **Right Thumb:** Tap-to-toggle **`Wheelie`** (auto-cruises at wheelie speed; tap again, Brake, or Drift to drop) + all-in-one **`Drift`** (auto-accelerates forward cleanly while sliding) above **`Brake`** + oversized **`Gas`**.
  - **Center (airborne):** `Whip`, `Super`, `Flip`.
- **Desktop Keyboard:** `W/S` Gas/Brake, `A/D` Steer, `Shift/Q` Wheelie Toggle, `Space` Drift, `Ctrl/E` Stoppie, `J/K/L` Air Tricks, `C` Camera (`Chase` / `Close` / `Clip`), `P` Drop Portable Cam, `G` Garage, `R` Reset.
- **Roll-Out Garage (`StuntGarageDrawer.tsx`):** Track picker, modular bike grid (`BIKE_MODEL_LIST` with `TQ / WHL / DRFT / SPD` bars + `category` / `status`), tiered Rider picker (`Scooter` starter free, `Big Dale` / `10mm Johnny` / `Wrenchin' Walt` career unlocks via *Flat Rate Panic*, `V` & `Dick` VIP Supporter / Admin unlocks), `Free Ride` / `2-Min Jam`, `Auto-Gas`, `Track Turn Assist`, `On-Screen Touch Pad` toggle, and Live Multiplayer / Crew Room controls.
- **Compact Landscape HUD & Fullscreen PWA (`StuntLotHUD.tsx`, `src/app/manifest.ts`, `layout.tsx`, `globals.css`):** On short landscape phones (`max-height: 520px`), the HUD collapses into a slim single-row translucent bar (`Shop`, `Garage`, live dot, lap/score + `MPH`, `Rec`, `Fullscreen`, and `•••` Tools popover) with tighter translucent touch pads and `--target-size: 32px`. Standalone PWA manifest + `appleWebApp` metadata support bar-free Home Screen launches alongside the one-tap Fullscreen API toggle.
- **Stunt Camera Modules, Portable Tripod & Director Mode (`stuntCameraModules.ts`, `StuntCameraModulesLayer.tsx`, `StuntLotHUD.tsx`, `useStuntStore.ts`):** 5 curated spots (`tremor_drift`, `burnout_pit`, `container_gap`, `wheelie_strip` dolly rail, `quarter_pipe` `#261`) + portable `custom_tripod` (`[P]`). 3D panning cartoon tripods with amber/green/red status LEDs track active riders. `Spots` popover offers `Auto` / `9:16 Reels` / `16:9 Wide` framing, `View` / `Go & Film` buttons, contextual zone pill (`Lock Cam` / `Film 10s`), always-visible **`Back to Bike`** exit pill when locked onto a spot, **auto-return to chase follow-cam after clip stop/download** (unless filming a friend in Director Mode), and **Multiplayer Director Mode** to film live friends from any tripod.
- **Procedural Web Audio & Clip Sound Mixing (`stuntAudioEngine.ts`, `stuntClipRecorder.ts`):** Synthesizes lopey V-twin engine note, surface-aware tire screech / dirt roost, landing thuds, wipeout crashes, combo chimes, and `3–2–1–GO!` tones with a mute toggle and live `MediaStreamAudioDestinationNode` audio mixed directly into recorded 10s clips.
- **Client-Side 10s Clip Recorder (`stuntClipRecorder.ts`):** Composites WebGL canvas (`canvasCaptureBridge.ts`) + comic Hard R Cycles branding & live stats at 30 FPS (`720×1280` vertical in portrait, `1280×720` landscape) via `MediaRecorder` (`$0` server cost), triggering Web Share API on mobile or file download fallback.
- **LAN Phone Dev Support (`next.config.ts`):** `allowedDevOrigins: ["192.168.1.74", "192.168.1.*", "*.trycloudflare.com"]` unblocks `/_next/static/chunks/*.js` over Wi-Fi/tunnels.

---

## 3. Live Multiplayer & Joinable Races

Powered by **Supabase Realtime (Presence + `10 Hz` Broadcast)** using existing `@supabase/supabase-js` (`src/lib/supabaseClient.ts`) — zero extra game servers, zero Postgres writes, with automatic same-browser `BroadcastChannel` fallback when env vars are absent.

### Channels & Rooms (`src/features/stunt-lot/stuntMultiplayer.ts`)
- **Public Arena Lobby:** `hardr:stunt:<arenaId>:public`
- **Private Crew Room:** `hardr:stunt:<arenaId>:crew-<CODE>` (2–8 alphanumeric chars)
- **Shareable Invite Deep-Links (`ShopDeepLinkRouter.tsx`):** `/?dept=stunt&arena=<arenaId>&room=<CODE>&bike=<bikeId>&rider=<characterId>`
- **Ghosted Remote Riders (`RemoteRidersLayer.tsx`):** Full 3D animated seated riders (`dick_rider.glb`, `v_rider.glb`, `scooter_rider.glb` at `scale={1}`), smooth 60 FPS exponential + shortest-angle yaw interpolation, spinning wheels, fork steering, skeletal lean/wheelie/air/bail poses, `24`-instance tire smoke, and WebGL comic billboard nametags (visible in Photos, Clips, and **Multiplayer Director Mode**). Pass-through outside `<Physics>` to avoid cellular lag collisions. Cap: `10` visible remote riders per room.

### Joinable Race Flow (`StuntRaceOverlay.tsx`)
1. Tap **`Race`** in top bar → pick Track (`1/4-Mi Oval` or `Nashville GP`) and Laps (`1`, `3`, `5`) → **`Open Race Lobby`**.
2. Host re-announces `race_lobby` every `1.5s`; other riders see **`RACE OPEN • JOIN`**.
3. Host taps **`Start Race (3-2-1)`** → deterministic `gridOrder` broadcast via `race_go` → all joined racers snap onto a **2-wide staggered starting grid** behind Start/Finish, locked during the synchronized **`3–2–1–GO!`** countdown.
4. Lap progress piggybacks onto existing `10 Hz` `pose` packets (zero extra network load). Live **`POS X/Y • LAP Z/N`** pill updates continuously.
5. Crossing the final lap broadcasts `race_finish`, displays the **Checkered Flag Podium Card**, and offers **`Race Again`** or **`Free Ride`**.

---

## 4. Paid Premium Features Roadmap (Future Phases)

### A. Custom Bike Builder *(Planned Paid Feature)*
A modular in-browser garage where riders assemble and paint their own signature Hard R Cycles motorcycle, save it to their account, ride it across all arenas, share clips with it, and show it off live in multiplayer lobbies and races.

- **Modular Hardpoint Swapper (Built on Blender / Tripo GLB Hardpoints):**
  - Chassis / Platform (`Bagged Touring`, `Club-Style Dyna`, `Flat Track Tracker`, `Hardtail Vintage`, `Sidecar`).
  - Bodywork & Parts: Fuel tanks, fairings (`FXRT` / quarter / batwing / shark), handlebars (`T-bars` / apes / tracker bars), exhausts (`2-into-1` / dual staggered / shotgun), wheels/spokes & whitewall tires, stretched/cut saddlebags, sissy bars/crash bars/scrape guards.
  - Visual Styling: Cel-shaded flat color palettes, accent swooshes, number plates (e.g., `261`), decals, and ink-outline thickness presets.
- **Multiplayer Sync Strategy:** Broadcast a compact JSON config ID / compressed part-code hash inside Presence metadata (so rooms never send large geometry payloads; each client assembles the cached modular parts locally).

### B. Avatar / Rider Creator *(Planned Paid Feature)*
A modular cartoon rider builder matching the Hard R Cycles flat-2D cel-shaded style so players aren't locked to `Dick`, `V`, or `Scooter`.

- **Modular Slots:**
  - Body & pose rig preset (shared skeleton across all bikes & air tricks).
  - Head: Hair/ponytail/beards, skin tones, shades/goggles, helmets (half-shell, open-face, full-face stunt helmet).
  - Apparel: Cuts/vests, leather jackets, flannels, work shirts, tees (**cross-linked to real physical Hard R Cycles merch drops** — buy a real shirt, unlock the digital tee for your rider!).
  - Details: Sleeve tattoos, gloves, riding boots, patches.
- **Integration Points:** Same `CharacterModel3D` rig renders in the Stunt Lot, Dirt Track, Nashville GP, multiplayer rooms, Action Photos, 10s Social Clips, and *Flat Rate Panic* / HardRCam. Current shop-derived seated riders (`dick_rider.glb`, `v_rider.glb`, `scooter_rider.glb`) already plug into these exact GLB slots (see Section 1) and can be drop-in replaced with zero code changes.

### C. Monetization, Data Schema & Security Architecture
Leverages existing **Stripe Checkout + Webhook** (`src/app/api/checkout`, `src/app/api/webhooks/stripe`) and **Supabase Postgres with strict RLS**:

- **Proposed Future Tables (do NOT deploy until Phase begins):**
  - `public.user_entitlements` (`user_id`, `feature_key` e.g. `'bike_builder'` | `'avatar_creator'` | `'merch_tee_<slug>'`, `stripe_session_id`, `granted_at`) — server-written exclusively by Stripe webhook (`service_role`); client read-only (`TO authenticated USING ((select auth.uid()) = user_id)`).
  - `public.custom_bikes` (`id`, `user_id`, `name`, `base_model_id`, `config_json`, `is_active`, `created_at`, `updated_at`) — RLS owner-only writes, public read of active shared builds.
  - `public.custom_avatars` (`id`, `user_id`, `display_handle`, `config_json`, `is_active`, `created_at`, `updated_at`) — RLS owner-only writes, public read for multiplayer sync.
- **Security Rules:**
  - Never unlock paid features solely from client state or `user_metadata`; gate all saves/exports server-side against `user_entitlements`.
  - Use explicit `TO authenticated` / `TO anon` RLS clauses (never deprecated `auth.role()`).
  - Keep free base bikes (`Club Dyna`, `Track Bagger`, `Big-Wheel Bagger`, future default Burgundy `#261`) and starter/earnable techs (`Scooter` free from day one; `Big Dale`, `10mm Johnny`, `Wrenchin' Walt` unlocked through *Flat Rate Panic* milestones; `V` & `Dick` gated behind VIP Supporter via `hasVipAccess` / Admin) unlocked cleanly alongside future paid builders. `public.stunt_runs.character_id` widened via migration `011_stunt_runs_expand_characters.sql`.

---

## 5. Planned Production Milestones

1. **Phase 1 — COMPLETE (`2026-12-25`):**
   - Shop Hero Passes #1–#3, Stunt Lot Hero Passes #1–#2, Unified Official Logo (3D + web), Dirt Track rename, Stunt Camera Modules / Director Mode, procedural Web Audio clip mixing, and **Site Change List Sections 1–3** (Shop custom props/materials/static staging, Stunt Lot white materials/container/physics GLB attachments, Flat Rate Panic `ShopBuddyId` mapping/placement/aisle ride-out pathing, and `TestFireMiniGame` `hitsRef` crash fix). Verified clean (`tsc`, `eslint`, `next build`: `46/46` routes).
2. **Phase 2 — Tripo Studio Pro Wave — COMPLETE (`2026-12-25`):**
   - All **20 Tripo HD `.glb` motorcycles** and all **7 rigged 3D characters** (`dick`, `scooter`, `v`, `ty`, `tech_dale`, `tech_johnny`, `tech_walt`, `glbReady: true`) are exported, rigged, and live in `public/models/` with grounded standing normalization and 2-bone IK. *(Optional follow-up: `led_sled_yellow` regen and `public/models/tools/*.glb` hand tools.)*
3. **Phase 3 — Remaining Site Review & Tracks Polish:**
   - Complete Section 4 website review items, Trackside Camera Modules for **1/4-Mile Dirt Track** and **Nashville GP**, and *Flat Rate Panic* tool `.glb` drop-ins.
4. **Phase 4 — Paid Builders Launch:**
   - Deploy Stripe Checkout/Webhook entitlement gating + Supabase RLS schema (`user_entitlements`, `custom_bikes`, `custom_avatars`) and launch modular **Custom Bike Builder** and **Avatar / Rider Creator** (Section 4).
