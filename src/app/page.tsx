import Link from 'next/link';
import { Suspense } from 'react';
import { UnifiedShopCanvasWrapper } from '@/components/canvas/UnifiedShopCanvasWrapper';
import { TestFireMiniGame } from '@/components/minigames/TestFireMiniGame';
import { TorqueMiniGame } from '@/components/minigames/TorqueMiniGame';
import { WiringMiniGame } from '@/components/minigames/WiringMiniGame';
import { AccountModal } from '@/components/shop/AccountModal';
import { FlatRateMasterModal } from '@/components/shop/FlatRateMasterModal';
import { FrontDoorGateModal } from '@/components/shop/FrontDoorGateModal';
import { ServiceCounterModal } from '@/components/shop/ServiceCounterModal';
import { ShopDeepLinkRouter } from '@/components/shop/ShopDeepLinkRouter';
import { ShopDrawer } from '@/components/shop/ShopDrawer';
import { ShopFloorHUD } from '@/components/shop/ShopFloorHUD';
import { StaffDialogueBox } from '@/components/shop/StaffDialogueBox';
import { ClockInModal } from '@/components/ui/ClockInModal';
import { ExtraBoltDialog } from '@/components/ui/ExtraBoltDialog';
import { FullscreenPrompt } from '@/components/ui/FullscreenPrompt';
import { GameHUD } from '@/components/ui/GameHUD';
import { RepairOrderModal } from '@/components/ui/RepairOrderModal';
import { TutorialWalkthrough } from '@/components/ui/TutorialWalkthrough';
import { ShopWallAtlasModal } from '@/features/atlas/ShopWallAtlasModal';
import { RoastCardModal } from '@/features/roast-card/RoastCardModal';
import { SelfieContestModal } from '@/features/selfie-contest/SelfieContestModal';
import { ShopTvSkitModal } from '@/features/skit-madlibs/ShopTvSkitModal';
import { StuntLotHUD } from '@/features/stunt-lot/StuntLotHUD';
import { loadPublicCatalogProducts } from '@/lib/catalogServer';
import {
  ENABLE_AGE_GATE,
  ENABLE_SELFIE_STATION,
  ENABLE_SKIT_MODULE,
} from '@/lib/featureFlags';
import { buildHomeJsonLd, safeJsonLd } from '@/lib/seo';

export const revalidate = 300;

export default async function HomePage() {
  const products = await loadPublicCatalogProducts();
  const homeJsonLd = buildHomeJsonLd(products);

  return (
    <main className="relative h-dvh w-dvw overflow-hidden bg-stone-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(homeJsonLd) }}
      />

      <section
        className="sr-only"
        aria-label="Hard R Cycles Virtual Motorcycle Shop Overview"
      >
        <h1>
          Hard R Cycles — Interactive 3D Virtual Motorcycle Shop, Biker Apparel
          &amp; Racing Arcade
        </h1>
        <p>
          Walk onto the living 3D cartoon Hard R Cycles dealership floor with V,
          Dick, and Scooter. Browse Hard R Originals direct merch and USA-made
          MotophileUSA biker tees, hoodies, hats, beanies, and shop parts. Clock
          into the Flat Rate Panic service bays to earn real discount codes,
          tear up the Back Stunt Lot, and race both the Flat Track and Laguna
          Seca circuits right in your browser.
        </p>
        <nav aria-label="Shop & site directory">
          <ul>
            <li>
              <Link href="/shop">Full Merch &amp; Parts Catalog</Link>
            </li>
            <li>
              <Link href="/shop?rack=hard_r_originals">Hard R Originals</Link>
            </li>
            <li>
              <Link href="/shop?rack=hats_beanies">Hats &amp; Beanies</Link>
            </li>
            <li>
              <Link href="/shop?rack=rack_1_humor">Shop Humor Tees</Link>
            </li>
            <li>
              <Link href="/shop?rack=rack_2_definition">
                Definition Series
              </Link>
            </li>
            <li>
              <Link href="/shop?rack=wall_braap">
                Talkin&apos; Braap Podcast Gear
              </Link>
            </li>
            <li>
              <Link href="/about">About Hard R Cycles &amp; FAQ</Link>
            </li>
            <li>
              <Link href="/shipping-returns">Shipping &amp; Returns</Link>
            </li>
            <li>
              <Link href="/terms">Terms of Service</Link>
            </li>
            <li>
              <Link href="/privacy">Privacy Policy</Link>
            </li>
          </ul>
          {products.length > 0 ? (
            <ul>
              {products.slice(0, 12).map((product) => (
                <li key={product.id}>
                  <Link href={`/shop/${encodeURIComponent(product.handle)}`}>
                    {product.title} — {product.collection}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </nav>
      </section>

      <UnifiedShopCanvasWrapper />

      {/* Storefront / Dealership Floor Overlays */}
      <ShopFloorHUD />
      <StaffDialogueBox />
      <ShopDrawer />
      <ServiceCounterModal />
      <FlatRateMasterModal />
      <ShopWallAtlasModal />
      {ENABLE_SELFIE_STATION ? <SelfieContestModal /> : null}
      {ENABLE_SKIT_MODULE ? <ShopTvSkitModal /> : null}
      <AccountModal />
      <RoastCardModal />
      {ENABLE_AGE_GATE ? <FrontDoorGateModal /> : null}
      <Suspense fallback={null}>
        <ShopDeepLinkRouter />
      </Suspense>

      {/* Flat Rate Panic Service Bay Overlays */}
      <GameHUD />
      <TutorialWalkthrough />
      <TorqueMiniGame />
      <TestFireMiniGame />
      <WiringMiniGame />
      <ClockInModal />
      <ExtraBoltDialog />
      <RepairOrderModal />
      {/* Back Stunt Lot Arcade Overlays */}
      <StuntLotHUD />

      {/* Automatic Fullscreen Prompt */}
      <FullscreenPrompt />
    </main>
  );
}
