import type { Metadata } from 'next';
import { LegalPageShell } from '@/components/legal/LegalPageShell';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Hard R Cycles handles browser storage, game leaderboard entries, Stripe payments, and shipping information.',
  alternates: {
    canonical: '/privacy',
  },
  openGraph: {
    title: 'Privacy Policy | Hard R Cycles',
    description:
      'How Hard R Cycles handles browser storage, game leaderboard entries, Stripe payments, and shipping information.',
    url: '/privacy',
  },
};

export default function PrivacyPage() {
  return (
    <LegalPageShell
      badge="HARD R CYCLES • PRIVACY"
      title="Privacy Policy"
      updatedAt="November 2026"
      activePath="/privacy"
    >
      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          1. Local Browser Storage
        </h2>
        <p>
          We store lightweight state locally in your browser&apos;s{' '}
          <code className="rounded bg-zinc-100 px-1 font-bold">localStorage</code> solely
          for essential functionality: remembering your 18+ entrance confirmation, saving
          your Hard R Originals shopping bag, storing your claimed shift promo codes, and
          keeping your audio mute preference. We do not sell third-party ad tracking
          profiles.
        </p>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          2. Payments &amp; Checkout Data
        </h2>
        <p>
          Direct purchases are processed exclusively by <strong>Stripe</strong>. Hard R
          Cycles never receives or stores your raw credit card number or CVV. After
          successful checkout, our webhook stores only the Stripe session reference, item
          summary, order totals, customer email, and shipping address in our row-level
          secured Postgres database so we can fulfill and ship your gear (and pass shipping
          details to Printful when fulfilling print-on-demand items).
        </p>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          3. Public Leaderboard &amp; Live Bay Presence
        </h2>
        <p>
          When you finish a shift in Flat Rate Panic, your chosen mechanic display name,
          efficiency score, and rank badge are posted to the public leaderboard. Real-time
          service bay indicators use ephemeral Supabase Realtime presence with no personal
          contact information broadcast.
        </p>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          4. Shop Wall Atlas &amp; Coarse Location Privacy
        </h2>
        <p>
          Signing the interactive <strong>Shop Wall Atlas</strong> Guest Book requires
          Google or Apple Single Sign-On. When you check in, our API reads coarse
          city/region edge headers, rounds coordinates to a 0.1-degree (~11km / ~7-mile)
          grid, and immediately discards raw IP addresses without storing them. You can
          switch your pin visibility anytime between <strong>Public</strong>,{' '}
          <strong>City Only (&ldquo;Rider from [City]&rdquo;)</strong>, or{' '}
          <strong>Hidden</strong> in the Atlas or your Garage Account settings.
        </p>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          5. In-Site Selfie Contest &amp; Public Gallery
        </h2>
        <p>
          Entering or voting in the <strong>Selfie Contest Station</strong> requires
          Google or Apple Single Sign-On. The live AR Cartoon Camera processes your
          video and cutout 100% locally in your browser—raw camera feeds are never
          uploaded to Hard R Cycles servers unless you choose to submit a finished
          selfie. Submitted composite selfies are stored in our public{' '}
          <code className="rounded bg-zinc-100 px-1 font-bold">selfies</code>{' '}
          Supabase Storage bucket and remain pending until approved by a Hard R Cycles
          administrator. Sharing your optional social media handle is voluntary and used
          only to credit your gallery card or winning channel shoutout.
        </p>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          6. Weekly Mad-Libs Skit Engine &amp; Writer Credits
        </h2>
        <p>
          Submitting fill-in-the-blank punchlines or casting votes on the{' '}
          <strong>Shop TV &amp; Mad-Libs Skit Board</strong> requires Google or Apple
          Single Sign-On. Accepted submissions may be adapted into 2D animated
          episodes on official Hard R Cycles channels with your chosen writer handle
          credited on-screen and inside the Shop TV archive.
        </p>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-base font-black uppercase text-black">
          7. Data Access &amp; Deletion
        </h2>
        <p>
          You can clear local cart and preference data at any time by clearing browser
          site storage. To request deletion or lookup of an order record, repair order
          entry, selfie submission, or skit entry, contact us via the support email
          shown on your Stripe order receipt.
        </p>
      </section>
    </LegalPageShell>
  );
}
