import { memo } from 'react';
import { Link } from 'react-router-dom';

/**
 * Quiet three-step physical-media walkthrough above the footer, echoing FYG's
 * sleeve-and-disc mark so newcomers grasp the full loop at a glance.
 */
export const HowItWorksSection = memo(function HowItWorksSection() {
  return (
    <section
      aria-label="How FYG works"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 340px' }}
      className="border-t border-[#eae8e3]/[0.07] bg-[#0a0a0d] py-16 md:py-20"
    >
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              How FYG works
            </p>
            <h2 className="mt-2 font-serif text-[clamp(1.85rem,3vw,2.5rem)] leading-[1.05] tracking-[-0.02em] text-[#eae8e3]">
              Built around the ritual of a physical shelf.
            </h2>
          </div>
          <Link
            to="/collections?tab=archive"
            className="text-[12px] text-[#8e8d8a] underline decoration-[#eae8e3]/25 underline-offset-4 transition-colors hover:text-[#eae8e3]"
          >
            Explore the archive →
          </Link>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
          {/* Step 01 — Sleeve + Disc */}
          <div className="space-y-4">
            <div aria-hidden="true" className="relative inline-flex h-14 items-center">
              <div className="relative z-10 h-14 w-14 border border-[#eae8e3]/28 bg-[#0b0b0e]" />
              <svg
                width="48"
                height="48"
                viewBox="0 0 48 48"
                fill="none"
                className="-ml-5 text-[#eae8e3]/45"
              >
                <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="1" fill="#101014" />
                <circle cx="24" cy="24" r="14" stroke="currentColor" strokeOpacity="0.2" strokeWidth="0.75" />
                <circle cx="24" cy="24" r="5" fill="#0a0a0d" stroke="currentColor" strokeOpacity="0.5" strokeWidth="0.9" />
              </svg>
            </div>
            <div>
              <h3 className="font-serif text-[23px] leading-snug text-[#eae8e3]">
                01. Add a game
              </h3>
              <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-[#8e8d8a]">
                Mark titles as Currently Playing, Played, Completed, or Want to Play — synced privately to your account.
              </p>
            </div>
          </div>

          {/* Step 02 — Taste Map threads */}
          <div className="space-y-4">
            <div aria-hidden="true" className="flex h-14 items-center">
              <svg width="96" height="52" viewBox="0 0 96 52" fill="none" className="text-[#eae8e3]/55">
                <rect x="2" y="12" width="26" height="26" stroke="currentColor" strokeWidth="1" fill="#0b0b0e" />
                <path d="M28 25 C 48 25, 44 12, 66 12" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1" />
                <path d="M28 25 C 48 25, 44 38, 66 38" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1" />
                <rect x="66" y="3" width="18" height="18" stroke="currentColor" strokeOpacity="0.85" strokeWidth="1" fill="#0b0b0e" />
                <rect x="66" y="29" width="18" height="18" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1" fill="#0b0b0e" />
              </svg>
            </div>
            <div>
              <h3 className="font-serif text-[23px] leading-snug text-[#eae8e3]">
                02. Follow the threads
              </h3>
              <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-[#8e8d8a]">
                Your Taste Map pulls live recommendations from real genres, tags, and story traits across your shelf.
              </p>
            </div>
          </div>

          {/* Step 03 — Live price tag */}
          <div className="space-y-4">
            <div aria-hidden="true" className="flex h-14 items-end gap-2.5">
              <div className="flex h-14 w-14 items-center justify-center border border-[#eae8e3]/28 bg-[#0b0b0e] font-mono text-[11px] tracking-[0.04em] text-[#eae8e3]">
                -75%
              </div>
              <div className="h-11 w-11 border border-[#eae8e3]/14 bg-[#0e0e12]" />
            </div>
            <div>
              <h3 className="font-serif text-[23px] leading-snug text-[#eae8e3]">
                03. Track live prices
              </h3>
              <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-[#8e8d8a]">
                Every game in your Wishlist automatically shows up on Deals when PC storefronts drop the price.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
