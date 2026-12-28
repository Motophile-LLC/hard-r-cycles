# Hard R Cycles & Hard R Toons — Social Launch Kit

**Last Updated:** `2026-12-28`
**Strategy (Locked):** **One `@HardRCycles` account per platform.** Separate character accounts for Dick, V, and Scooter were retired on `2026-12-27` to keep management simple and avoid splitting early reach — characters post in-character directly from `@HardRCycles`.

## Status Tracker
- **Domain Email Forwarding (`hardrcycles.com` via ImprovMX):** ✅ Active (`info@`, `dick@`, `v@`, `scooter@hardrcycles.com` → `farah@motophileusa.com`)
- **Content360 Scheduler & API (`app.content360.io`):** ✅ Connected & API-verified (`YouTube`: `232265`, `Facebook Page`: `232272`, `Instagram`: `232273`, `TikTok`: `232271` — strictly allowlisted; all 5 Motophile LLC IDs `157137, 157140, 157145, 157155, 232250` hard-blocked).
  - Local video/image CLI: `D:\HardRToons\tools\publish-content360.mjs` (defaults to `--mode draft`)
  - Site admin dispatch: `/api/admin/social-dispatch` (`src/lib/content360.ts`)
  - Outgoing webhook callback: `https://hardrcycles.com/api/webhooks/content360` (set `CONTENT360_WEBHOOK_SECRET` in Content360 & Vercel/env)
- **YouTube (`@HardRCycles`):** ✅ Live (`https://www.youtube.com/@HardRCycles` / `UCqS8Bs7xSWCaNtj66Dj3hXA` — avatar, virtual-shop description, and all 5 links live: Website, Instagram, TikTok, Lemon8, Facebook; **1st Short live**; new matching `2560×1440` banner generated at `hard_r_cycles_youtube_banner.png` — manual upload needed in YouTube Studio)
- **Facebook Page (`Hard R Cycles`):** ✅ Live & Linked to `@hardrcycles` IG (`https://www.facebook.com/profile.php?id=61598280504643` — avatar, custom site-matched shop cover banner, virtual-shop bio, **Learn more** CTA → `hardrcycles.com`, `info@hardrcycles.com`, YouTube/Instagram/TikTok/Lemon8 links, pinned 4-panel **v2** welcome post, and **1st Reel live**)
- **Instagram (`@hardrcycles`):** ✅ Live & Linked to `Hard R Cycles` FB Page (`https://www.instagram.com/hardrcycles/` — **Business** account, category **Motorcycle Repair Shop**, avatar, name & virtual-shop bio live; **1st Reel live**; mobile app needed for clickable bio links)
- **TikTok (`@hard.r.cycles`):** ✅ Live (`https://www.tiktok.com/@hard.r.cycles` — avatar, name & virtual-shop bio live; **1st video live**; old posts private, cleanup + links in mobile app)
- **Lemon8 (`@hard.r.cycles`):** 🟡 Created / Mobile App Setup Needed (`https://www.lemon8-app.com/@hard.r.cycles` — website `hardrcycles.com/`, Instagram `hardrcycles`, and YouTube `hardrcycles` already linked; default avatar, empty bio & missing TikTok/Facebook links; desktop web is view-only)
- **X / Twitter (`@hardrcycles`):** ⬜ Pending

---

## Cross-Platform Link Matrix
| Platform | Canonical URL | `hardrcycles.com` | YouTube | Facebook | Instagram | TikTok | Lemon8 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **YouTube** | `https://www.youtube.com/@HardRCycles` | ✅ | — | ✅ | ✅ | ✅ | ✅ |
| **Facebook** | `https://www.facebook.com/profile.php?id=61598280504643` | ✅ | ✅ | — | ✅ | ✅ | ✅ |
| **Instagram** | `https://www.instagram.com/hardrcycles` | 📱 App only | 📱 App only | 📱 App only | — | 📱 App only | 📱 App only |
| **TikTok** | `https://www.tiktok.com/@hard.r.cycles` | 📱 App only | 📱 App only | 📱 App only | 📱 App only | — | 📱 App only |
| **Lemon8** | `https://www.lemon8-app.com/@hard.r.cycles` | ✅ | ✅ | 📱 App only | ✅ | 📱 App only | — |

---

## Published Content Log
| Date | Asset | YouTube | Facebook | Instagram | TikTok | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `2026-12-27` | `HardRCycles_Launch_Reel_9x16.mp4` (`20.5s`, real gameplay) | ✅ [Short](https://www.youtube.com/watch?v=N3kR1fh3-Ww) | ✅ [Reel](https://facebook.com/2486190022189497) | ✅ [Reel](https://www.instagram.com/p/DheJwxih-4v/) | ✅ [`@hard.r.cycles`](https://www.tiktok.com/@hard.r.cycles) | Published via Content360 (0 Motophile accounts targeted) |
| `2026-12-27` | `hard_r_cycles_welcome_post_v2.png` (4-panel real renders) | — | ✅ [Pinned Post](https://www.facebook.com/permalink.php?story_fbid=pfbid0p3XWUXsxK4GHaiKwzUBhWtk96SFG6cexbMiiSii9v9jEuMoicpvzcJDwKzFrexXHl&id=61598280504643) | — | — | Pinned to Featured on FB Page (old v1 trashed) |

---

## 1. Hard R Cycles (Shop / Main Brand)
- **Email:** `info@hardrcycles.com`
- **Display Name:** `Hard R Cycles`
- **Primary Handle:** `@hardrcycles` *(TikTok currently uses repurposed handle `@hard.r.cycles` — optional rename later if `@hardrcycles` is free after cooldown)*
- **Fallback Handles:** `@hardrcycleshop` / `@hardrtoons` / `@hardrcyclesofficial`
- **Category (FB/IG):** `Motorcycle Repair Shop` (or `Motorcycle Shop` / `Entertainment Website`)
- **Website:** `https://hardrcycles.com`
- **Bio — Instagram / X / Facebook (135/150 chars):**
  `Come to our virtual motorcycle shop! Work on bikes, hit the stunt lot & race on 2 tracks — plus Hard R Toons & merch at hardrcycles.com`
- **Bio — TikTok (75/80 chars):**
  `Wrench, stunt & race bikes on 2 tracks in our virtual shop! hardrcycles.com`
- **Description — YouTube (246/1000 chars):**
  `Welcome to the Hard R Cycles virtual motorcycle shop! Come work on bikes, tear up the stunt lot, and race on 2 different tracks (Dirt Track & Nashville GP) — plus Hard R Toons garage chaos with Dick, V & Scooter and shop merch at hardrcycles.com.`
- **Assets:**
  - Square Avatar (`1000×1000`): `d:\HardRCyclessite\planning\brand\hard_r_cycles_avatar_square.png`
  - Facebook Cover (`1640×624`): `d:\HardRCyclessite\planning\brand\hard_r_cycles_facebook_cover.png`
  - YouTube Banner (`2560×1440`): `d:\HardRCyclessite\planning\brand\hard_r_cycles_youtube_banner.png`

---

## Retired Character Accounts & Reusable Character Assets
Separate social accounts for Dick, V, and Scooter were **retired on `2026-12-27`** in favor of a single `@HardRCycles` brand account per platform. Keep these pre-rendered square character avatars for video thumbnails, story stickers, and in-feed art:
- **Dick (Master Mechanic):** `d:\HardRCyclessite\planning\brand\dick_avatar_square.png` (`1000×1000`, warm shop gold)
- **V (Service Counter / Shop Boss):** `d:\HardRCyclessite\planning\brand\v_avatar_square.png` (`1000×1000`, deep crimson)
- **Scooter (Apprentice):** `d:\HardRCyclessite\planning\brand\scooter_avatar_square.png` (`1000×1000`, shop teal)
