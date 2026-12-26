'use client';

import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Flame,
  LayoutGrid,
  MapPin,
  RotateCcw,
  Settings,
  Tv,
  UserCheck,
  UserCircle2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { pickNextAmbientCustomer } from '@/data/ambientCustomers';
import { FALLBACK_CATALOG } from '@/data/fallbackCatalog';
import {
  getDickLoiterBark,
  getWalkInGreetingBarks,
  resolveCustomerMemoryState,
} from '@/features/npc-memory/resolver';
import { trackShopEvent } from '@/lib/analytics';
import {
  ENABLE_AGE_GATE,
  ENABLE_SELFIE_STATION,
  ENABLE_SKIT_MODULE,
} from '@/lib/featureFlags';
import { getSupabaseBrowserAuthClient } from '@/lib/supabaseClient';
import { useShopStore } from '@/store/useShopStore';
import type {
  AtlasPinDot,
  CustomerMemoryRecord,
  CustomerOrderSummary,
  EpisodeKnowledgeRecord,
  SelfieBoardSummary,
  ShopProduct,
  ShopTvBoardSummary,
  UserProfile,
} from '@/types/shop';
import { withSpriteVersion } from '@/utils/spriteVersion';

export function ShopFloorHUD() {
  const hasHydrated = useShopStore((s) => s.hasHydrated);
  const viewMode = useShopStore((s) => s.viewMode);
  const isAgeVerified = useShopStore((s) => s.isAgeVerified);
  const products = useShopStore((s) => s.products);
  const onlineTechCount = useShopStore((s) => s.onlineTechCount);
  const cameraFocus = useShopStore((s) => s.cameraFocus);
  const cameraYawOffset = useShopStore((s) => s.cameraYawOffset);
  const cameraZoomDelta = useShopStore((s) => s.cameraZoomDelta);
  const activeDialogue = useShopStore((s) => s.activeDialogue);
  const openDrawer = useShopStore((s) => s.openDrawer);
  const cart = useShopStore((s) => s.cart);
  const sfxEnabled = useShopStore((s) => s.sfxEnabled);
  const authAccessToken = useShopStore((s) => s.authAccessToken);
  const userProfile = useShopStore((s) => s.userProfile);
  const customerMemory = useShopStore((s) => s.customerMemory);
  const userOrders = useShopStore((s) => s.userOrders);
  const isAdminUser = useShopStore((s) => s.isAdminUser);
  const atlasTotalPins = useShopStore((s) => s.atlasTotalPins);
  const hasSignedAtlas = useShopStore((s) => s.hasSignedAtlas);
  const atlasPromptDismissed = useShopStore((s) => s.atlasPromptDismissed);
  const selfieWinnerSummary = useShopStore((s) => s.selfieWinnerSummary);
  const shopTvSummary = useShopStore((s) => s.shopTvSummary);

  const floorTickRef = useRef(0);
  const lastCustomerIdRef = useRef<string | undefined>(undefined);
  const walkInGreetedKeyRef = useRef<string>('');

  // Sync Supabase Google/Apple SSO session + rider profile + unlocked promo rewards
  useEffect(() => {
    const authClient = getSupabaseBrowserAuthClient();
    if (!authClient) return;
    let active = true;

    const syncSession = async (token: string) => {
      if (!token) {
        if (active) useShopStore.getState().setAuthState('', null, false);
        return;
      }
      try {
        const res = await fetch('/api/profile', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!active) return;
        if (res.ok) {
          const json = (await res.json()) as {
            profile?: UserProfile;
            isAdmin?: boolean;
            customerMemory?: CustomerMemoryRecord | null;
            orders?: CustomerOrderSummary[];
            rewards?: Array<{
              id: string;
              repair_order_id: string;
              promo_code: string;
              discount_percent: number;
              redeemed: boolean;
              created_at: string;
            }>;
          };
          const store = useShopStore.getState();
          store.setAuthState(
            token,
            json.profile ?? null,
            Boolean(json.isAdmin),
            json.customerMemory ?? null,
            json.orders ?? [],
          );
          for (const rw of json.rewards ?? []) {
            if (!rw.redeemed) {
              store.addUnlockedReward({
                id: rw.id,
                repairOrderId: rw.repair_order_id,
                promoCode: rw.promo_code,
                discountPercent: rw.discount_percent,
                tierLabel: `${rw.discount_percent}% OFF Shift Reward`,
                redeemed: false,
                createdAt: rw.created_at,
              });
            }
          }
        } else {
          useShopStore.getState().setAuthState(token, null, false);
        }
      } catch {
        if (active) {
          useShopStore.getState().setAuthState(token, null, false);
        }
      }
    };

    void authClient.auth.getSession().then(({ data }) => {
      void syncSession(data.session?.access_token ?? '');
    });

    const { data: sub } = authClient.auth.onAuthStateChange((_event, session) => {
      void syncSession(session?.access_token ?? '');
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Load live Supabase catalog (with automatic fallback)
  useEffect(() => {
    let active = true;
    fetch('/api/products')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { source?: 'supabase' | 'local'; products?: ShopProduct[] } | null) => {
        if (!active) return;
        if (data?.products && data.products.length > 0) {
          useShopStore.getState().setProducts(data.products, data.source ?? 'local');
        } else {
          useShopStore.getState().setProducts(FALLBACK_CATALOG, 'local');
        }
      })
      .catch(() => {
        if (active) {
          useShopStore.getState().setProducts(FALLBACK_CATALOG, 'local');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Hydrate Shop Wall Atlas LED pin preview on floor load & SSO session changes
  useEffect(() => {
    let active = true;
    fetch('/api/atlas/pins?zoom=2', {
      headers: authAccessToken
        ? { Authorization: `Bearer ${authAccessToken}` }
        : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            boardDots?: AtlasPinDot[];
            totalVisiblePins?: number;
            myPin?: unknown;
          } | null,
        ) => {
          if (!active || !data) return;
          useShopStore
            .getState()
            .setAtlasSummary(
              data.boardDots ?? [],
              data.totalVisiblePins ?? 0,
              Boolean(data.myPin),
            );
        },
      )
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [authAccessToken]);

  // Hydrate 3D Selfie Winner Board summary on floor load
  useEffect(() => {
    if (!ENABLE_SELFIE_STATION) return;
    let active = true;
    fetch('/api/selfies?summary=1')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { boardSummary?: SelfieBoardSummary | null } | null) => {
        if (!active || !data?.boardSummary) return;
        useShopStore.getState().setSelfieWinnerSummary(data.boardSummary);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [authAccessToken]);

  // Hydrate 3D Shop TV & Episode Lore on floor load
  useEffect(() => {
    if (!ENABLE_SKIT_MODULE) return;
    let active = true;
    fetch('/api/skits?summary=1')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            episodes?: EpisodeKnowledgeRecord[];
            shopTvSummary?: ShopTvBoardSummary | null;
          } | null,
        ) => {
          if (!active || !data) return;
          useShopStore
            .getState()
            .setShopTvState(data.episodes ?? [], data.shopTvSummary ?? null);
        },
      )
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [authAccessToken]);

  // Default walk-in welcome barks when the front-door gate is disabled
  useEffect(() => {
    if (ENABLE_AGE_GATE) return;
    const store = useShopStore.getState();
    if (store.viewMode !== 'FLOOR') return;
    if (!store.overheadBarks.v && !store.overheadBarks.dick) {
      store.pushOverheadBark('v', 'Welcome in! Check the racks—ignore Dick.', 5500);
      store.pushOverheadBark('dick', "Don't touch anything expensive.", 5500);
    }
  }, []);

  // Personalized walk-in greetings from V & Dick when a signed-in rider enters
  useEffect(() => {
    if (!isAgeVerified || viewMode !== 'FLOOR') return;
    if (!userProfile && !customerMemory) {
      walkInGreetedKeyRef.current = '';
      return;
    }

    const latestOrder = userOrders[0];
    const greetKey = `${userProfile?.id ?? 'anon'}:${customerMemory?.updated_at ?? ''}:${latestOrder?.id ?? ''}:${latestOrder?.status ?? ''}:${customerMemory?.last_purchased_item ?? ''}`;
    if (walkInGreetedKeyRef.current === greetKey) return;

    const memState = resolveCustomerMemoryState(
      customerMemory,
      userProfile,
      userOrders,
    );
    const hasPersonalSignal =
      Boolean(memState.latestDeliveredItem) ||
      memState.hasActiveOpenOrder ||
      memState.tier !== 'NEWCOMER';
    if (!hasPersonalSignal && walkInGreetedKeyRef.current !== '') {
      return;
    }

    walkInGreetedKeyRef.current = greetKey;
    const barks = getWalkInGreetingBarks(memState);
    const store = useShopStore.getState();
    store.pushOverheadBark('v', barks.v, 6500);
    store.pushOverheadBark('dick', barks.dick, 6500);
  }, [isAgeVerified, viewMode, userProfile, customerMemory, userOrders]);

  // 30-second loitering banter + ambient customer chaos scheduler
  useEffect(() => {
    if (viewMode !== 'FLOOR' || !isAgeVerified) return;

    const resetIdle = () => useShopStore.getState().resetIdleSeconds();
    window.addEventListener('pointerdown', resetIdle);
    window.addEventListener('keydown', resetIdle);

    let b2Timeout: number | undefined;
    let b3Timeout: number | undefined;

    const interval = window.setInterval(() => {
      const store = useShopStore.getState();
      if (store.openDrawer || store.activeDialogue) return;

      store.incrementIdleSeconds();
      const nextIdle = store.idleSeconds + 1;
      const memState = resolveCustomerMemoryState(
        store.customerMemory,
        store.userProfile,
        store.userOrders,
      );

      if (nextIdle === memState.loiterWarningSeconds) {
        store.pushOverheadBark('dick', getDickLoiterBark(memState, false), 5000);
        b2Timeout = window.setTimeout(() => {
          useShopStore
            .getState()
            .pushOverheadBark(
              'v',
              memState.hasVipAccess
                ? "Take your time, VIP—your Secret Stash rack is unlocked whenever you're ready."
                : 'Ignore him, hon—he skipped lunch. Check the racks over here.',
              5000,
            );
        }, 2100);
        b3Timeout = window.setTimeout(() => {
          useShopStore
            .getState()
            .pushOverheadBark('scooter', 'Wait... we get lunch?!', 4200);
        }, 4200);
      } else if (nextIdle >= memState.loiterKickSeconds) {
        store.pushOverheadBark('dick', getDickLoiterBark(memState, true), 5600);
        store.resetIdleSeconds();

        if (store.authAccessToken && !memState.hasVipAccess) {
          fetch('/api/memory/loiter', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${store.authAccessToken}`,
            },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { customerMemory?: CustomerMemoryRecord | null } | null) => {
              if (data?.customerMemory) {
                useShopStore.getState().setCustomerMemory(data.customerMemory);
              }
            })
            .catch(() => undefined);
        }
      }

      // Spawn a visiting customer gag ~8s after entering, then every 30s when clear
      floorTickRef.current += 1;
      if (
        !store.activeCustomer &&
        floorTickRef.current % 30 === 8
      ) {
        const nextCustomer = pickNextAmbientCustomer(lastCustomerIdRef.current);
        lastCustomerIdRef.current = nextCustomer.id;
        store.spawnAmbientCustomer(nextCustomer, 18000);
      }
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      window.clearInterval(interval);
      if (b2Timeout) window.clearTimeout(b2Timeout);
      if (b3Timeout) window.clearTimeout(b3Timeout);
    };
  }, [viewMode, isAgeVerified]);

  if (viewMode !== 'FLOOR') return null;

  const activeCount = products.filter((p) => p.active).length || 19;
  const displayedTechCount = Math.max(3, onlineTechCount + 3);
  const cartCount = hasHydrated
    ? cart.reduce((sum, item) => sum + item.quantity, 0)
    : 0;
  const cameraAdjusted =
    Math.abs(cameraYawOffset) > 0.02 || Math.abs(cameraZoomDelta) > 0.05;
  const headerFeatureCount =
    1 + (ENABLE_SELFIE_STATION ? 1 : 0) + (ENABLE_SKIT_MODULE ? 1 : 0);
  const headerActionLayout =
    headerFeatureCount === 3
      ? 'order-3 grid w-full grid-cols-3 gap-1.5 lg:order-2 lg:ml-auto lg:flex lg:w-auto lg:items-center lg:gap-1.5'
      : headerFeatureCount === 2
        ? 'order-3 grid w-full grid-cols-2 gap-1.5 lg:order-2 lg:ml-auto lg:flex lg:w-auto lg:items-center lg:gap-1.5'
        : 'order-3 flex items-center gap-1.5 lg:order-2 lg:ml-auto';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2 sm:p-4">
      {/* Top Dealership Header + Contextual Back-Out Strip */}
      <div className="flex flex-col gap-1.5">
        <header className="flex flex-wrap items-center justify-between gap-1.5 lg:flex-nowrap lg:gap-2">
          <div className="pointer-events-auto order-1 flex shrink-0 items-center gap-2 rounded-xl border-3 border-black bg-zinc-900/95 px-2 py-1 shadow-[3px_3px_0px_#000] sm:rounded-2xl sm:px-2.5 sm:py-1.5 sm:shadow-[4px_4px_0px_#000]">
            <div className="relative h-7 w-11 shrink-0 overflow-hidden rounded-md border border-zinc-700 bg-black sm:h-8 sm:w-14">
              <Image
                src="/brand/hard-r-cycles-logo.svg"
                alt="Hard R Cycles"
                fill
                className="object-contain"
              />
            </div>
            <div className="hidden md:block">
              <p className="text-xs font-black uppercase tracking-wider text-white">
                Hard R Cycles
              </p>
              <p className="hidden text-[10px] font-bold text-amber-300 xl:block">
                Drag to orbit • Pinch or scroll to zoom • Tap Staff, Racks or Bays
              </p>
            </div>
          </div>

          <div className="pointer-events-auto order-2 flex shrink-0 items-center gap-1 sm:gap-1.5 lg:order-3">
            <button
              type="button"
              onClick={() => useShopStore.getState().setOpenDrawer('CART')}
              aria-label={`Open shopping cart with ${cartCount} items`}
              className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black bg-amber-400 px-2 py-1 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-300 sm:gap-1.5 sm:px-2.5"
            >
              <Image
                src={withSpriteVersion('/sprites/ui/icon-cart.png')}
                alt=""
                width={20}
                height={20}
                aria-hidden="true"
                className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"
              />
              <span className="hidden sm:inline">Cart</span>
              <span className="rounded-md bg-black px-1.5 py-0.5 text-[10px] text-amber-300">
                {cartCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().toggleSfx()}
              aria-label={hasHydrated && !sfxEnabled ? 'Unmute shop audio' : 'Mute shop audio'}
              title={hasHydrated && !sfxEnabled ? 'Unmute shop audio' : 'Mute shop audio'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-3 border-black bg-white text-black shadow-[3px_3px_0px_#000] hover:bg-zinc-200"
            >
              {hasHydrated && !sfxEnabled ? (
                <VolumeX className="h-4 w-4 text-red-600" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().setAccountModalOpen(true)}
              aria-label={authAccessToken ? 'Open Rider Account & Garage' : 'Sign in with Google or Apple'}
              className={`flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-3 border-black px-2 py-1 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] sm:gap-1.5 sm:px-2.5 ${
                authAccessToken
                  ? 'bg-emerald-300 hover:bg-emerald-200'
                  : 'bg-white hover:bg-amber-100'
              }`}
            >
              {authAccessToken ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-[72px] truncate sm:max-w-[96px]">
                    {userProfile?.mechanic_handle || userProfile?.display_name || 'Garage'}
                  </span>
                </>
              ) : (
                <>
                  <UserCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Sign In</span>
                </>
              )}
            </button>

            <Link
              href="/admin"
              title={isAdminUser ? 'Open Admin Console' : 'Admin Console'}
              aria-label="Open Catalog & Fulfillment Admin"
              className={`flex min-h-9 items-center justify-center gap-1 rounded-xl border-3 border-black text-black shadow-[3px_3px_0px_#000] ${
                isAdminUser
                  ? 'h-9 w-9 bg-emerald-300 text-[11px] font-black uppercase hover:bg-emerald-200 md:w-auto md:px-2.5'
                  : 'h-9 w-9 bg-white hover:bg-zinc-200'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isAdminUser ? <span className="hidden md:inline">Admin</span> : null}
            </Link>
          </div>

          <div className={`pointer-events-auto ${headerActionLayout}`}>
            <div className="hidden items-center gap-1.5 rounded-xl border-3 border-black bg-emerald-300 px-2.5 py-1.5 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] xl:flex">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-700" />
              <span>{displayedTechCount} Techs On Clock</span>
            </div>

            <button
              type="button"
              onClick={() => {
                trackShopEvent('atlas_open', { source: 'header_hud' }, authAccessToken);
                useShopStore.getState().setOpenDrawer('ATLAS');
              }}
              aria-label={`Open Shop Wall Atlas with ${atlasTotalPins} pinned riders`}
              className={`flex min-h-9 ${headerFeatureCount > 1 ? 'w-full lg:w-auto' : 'w-auto'} cursor-pointer items-center justify-center gap-1 rounded-xl border-3 border-black bg-emerald-200 px-2 py-1 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300 sm:gap-1.5 sm:px-2.5`}
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-900" aria-hidden="true" />
              <span>Atlas</span>
              <span className="rounded-md bg-black px-1.5 py-0.5 text-[10px] text-emerald-300">
                {atlasTotalPins}
              </span>
            </button>

            {ENABLE_SELFIE_STATION ? (
              <button
                type="button"
                onClick={() => {
                  trackShopEvent(
                    'selfie_station_open',
                    { source: 'header_hud' },
                    authAccessToken,
                  );
                  useShopStore.getState().openSelfieStation();
                }}
                aria-label="Open Selfie Contest Station"
                className="flex min-h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-xl border-3 border-black bg-sky-200 px-2 py-1 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-sky-300 sm:gap-1.5 sm:px-2.5 lg:w-auto"
              >
                <Camera className="h-3.5 w-3.5 shrink-0 text-sky-900" aria-hidden="true" />
                <span>Selfies</span>
                {(selfieWinnerSummary?.approvedCount ?? 0) > 0 ? (
                  <span className="rounded-md bg-black px-1.5 py-0.5 text-[10px] text-sky-300">
                    {selfieWinnerSummary?.approvedCount}
                  </span>
                ) : null}
              </button>
            ) : null}

            {ENABLE_SKIT_MODULE ? (
              <button
                type="button"
                onClick={() => {
                  trackShopEvent(
                    'skit_tv_open',
                    { source: 'header_hud', tab: 'skit' },
                    authAccessToken,
                  );
                  useShopStore.getState().openSkitTv('skit');
                }}
                aria-label="Open Shop TV & Weekly Mad-Libs Skit Board"
                className="flex min-h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-xl border-3 border-black bg-rose-300 px-2 py-1 text-[11px] font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-rose-200 sm:gap-1.5 sm:px-2.5 lg:w-auto"
              >
                <Tv className="h-3.5 w-3.5 shrink-0 text-rose-950" aria-hidden="true" />
                <span>Shop TV</span>
                {(shopTvSummary?.episodeCount ?? 0) > 0 ? (
                  <span className="rounded-md bg-black px-1.5 py-0.5 text-[10px] text-rose-300">
                    {shopTvSummary?.episodeCount}
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>
        </header>

        {cameraFocus !== 'OVERVIEW' && !openDrawer ? (
          <div className="flex justify-start sm:justify-center">
            <button
              type="button"
              onClick={() => {
                const store = useShopStore.getState();
                store.setActiveDialogue(null);
                store.setCameraFocus('OVERVIEW');
              }}
              className="pointer-events-auto inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border-3 border-black bg-amber-300 px-3 py-1.5 text-xs font-black uppercase text-black shadow-[4px_4px_0px_#000] transition-transform hover:-translate-y-0.5 hover:bg-amber-200"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Full Shop</span>
            </button>
          </div>
        ) : isAgeVerified &&
          !hasSignedAtlas &&
          !atlasPromptDismissed &&
          !openDrawer &&
          !activeDialogue &&
          cameraFocus === 'OVERVIEW' ? (
          <div className="flex justify-center">
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border-3 border-black bg-amber-100 px-3 py-1.5 text-xs font-bold text-black shadow-[4px_4px_0px_#000]">
              <MapPin className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="hidden sm:inline">
                First stop inside the door: drop your pin on the Shop Wall Guest Book!
              </span>
              <span className="sm:hidden">Sign the Shop Wall Guest Book!</span>
              <button
                type="button"
                onClick={() => {
                  trackShopEvent(
                    'atlas_open',
                    { source: 'welcome_banner' },
                    authAccessToken,
                  );
                  useShopStore.getState().setOpenDrawer('ATLAS');
                }}
                className="cursor-pointer rounded-xl border-2 border-black bg-emerald-400 px-2.5 py-1 text-[11px] font-black uppercase text-black hover:bg-emerald-300"
              >
                Sign Wall
              </button>
              <button
                type="button"
                aria-label="Dismiss Guest Book prompt"
                onClick={() => useShopStore.getState().dismissAtlasPrompt()}
                className="cursor-pointer rounded-lg border border-black bg-white p-1 text-black hover:bg-zinc-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Camera Controls + Quick-Nav HUD (Hidden while Dialogue or Drawer is open) */}
      {!activeDialogue && !openDrawer ? (
        <div className="flex flex-col items-center gap-1.5 sm:gap-2">
          {cameraAdjusted ? (
            <button
              type="button"
              onClick={() => useShopStore.getState().resetCameraOffsets()}
              aria-label="Reset camera view"
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-2.5 py-1 text-[10px] font-black uppercase text-black shadow-[3px_3px_0px_#000] sm:hidden"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset View</span>
            </button>
          ) : null}

          <div
            aria-label="Floor camera controls"
            className="pointer-events-auto hidden items-center gap-1 rounded-xl border-3 border-black bg-zinc-900/90 px-2 py-1 text-white shadow-[4px_4px_0px_#000] sm:inline-flex"
          >
            <button
              type="button"
              onClick={() => useShopStore.getState().nudgeCameraYaw(-0.26)}
              aria-label="Orbit camera left"
              title="Orbit Left"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-zinc-700"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => useShopStore.getState().nudgeCameraZoom(-0.9)}
              aria-label="Zoom camera in"
              title="Zoom In"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-zinc-700"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => useShopStore.getState().resetCameraOffsets()}
              aria-label="Reset camera orbit and zoom"
              title="Reset View"
              className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-black uppercase ${
                cameraAdjusted
                  ? 'bg-amber-300 text-black hover:bg-amber-200'
                  : 'text-zinc-400 hover:bg-zinc-700 hover:text-white'
              }`}
            >
              <RotateCcw className="mr-1 inline h-3 w-3" aria-hidden="true" />
              Cam
            </button>
            <button
              type="button"
              onClick={() => useShopStore.getState().nudgeCameraZoom(0.9)}
              aria-label="Zoom camera out"
              title="Zoom Out"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-zinc-700"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => useShopStore.getState().nudgeCameraYaw(0.26)}
              aria-label="Orbit camera right"
              title="Orbit Right"
              className="cursor-pointer rounded-lg p-1.5 hover:bg-zinc-700"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <nav
            aria-label="Shop floor navigation"
            className="pointer-events-auto mx-auto grid w-full max-w-3xl grid-cols-6 gap-1 rounded-2xl border-3 border-black bg-zinc-900/95 p-1 shadow-[5px_5px_0px_#000] sm:flex sm:w-auto sm:items-center sm:justify-center sm:gap-2 sm:border-4 sm:p-1.5 sm:shadow-[6px_6px_0px_#000]"
          >
            <button
              type="button"
              onClick={() => useShopStore.getState().setOpenDrawer('APPAREL', 'ALL')}
              className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-black bg-zinc-800 px-1 py-1.5 text-[9px] font-black uppercase text-white hover:bg-amber-300 hover:text-black sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <Image
                src={withSpriteVersion('/sprites/ui/icon-apparel.png')}
                alt=""
                width={20}
                height={20}
                aria-hidden="true"
                className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"
              />
              <span className="leading-none">
                Apparel<span className="hidden sm:inline"> ({activeCount})</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().setOpenDrawer('PARTS')}
              className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-black bg-zinc-800 px-1 py-1.5 text-[9px] font-black uppercase text-white hover:bg-amber-300 hover:text-black sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <Image
                src={withSpriteVersion('/sprites/ui/icon-parts.png')}
                alt=""
                width={20}
                height={20}
                aria-hidden="true"
                className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"
              />
              <span className="leading-none">Parts</span>
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().setOpenDrawer('SERVICE_COUNTER')}
              className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-black bg-zinc-800 px-1 py-1.5 text-[9px] font-black uppercase text-white hover:bg-amber-300 hover:text-black sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <Image
                src={withSpriteVersion('/sprites/ui/icon-service.png')}
                alt=""
                width={20}
                height={20}
                aria-hidden="true"
                className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"
              />
              <span className="leading-none">Service</span>
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().enterGameBay(3)}
              className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-black bg-emerald-400 px-1 py-1.5 text-[9px] font-black uppercase text-black hover:bg-emerald-300 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <Image
                src={withSpriteVersion('/sprites/ui/icon-bays.png')}
                alt=""
                width={20}
                height={20}
                aria-hidden="true"
                className="h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"
              />
              <span className="leading-none">Bays</span>
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().enterStuntLot()}
              className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-black bg-orange-500 px-1 py-1.5 text-[9px] font-black uppercase text-black hover:bg-orange-400 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <Flame className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="leading-none">Stunt Lot</span>
            </button>

            <button
              type="button"
              onClick={() => useShopStore.getState().setOpenDrawer('QUICK_SHOP', 'ALL')}
              className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-black bg-white px-1 py-1.5 text-[9px] font-black uppercase text-black hover:bg-amber-200 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]"
            >
              <LayoutGrid className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="leading-none">Catalog</span>
            </button>
          </nav>
        </div>
      ) : null}
    </div>
  );
}
