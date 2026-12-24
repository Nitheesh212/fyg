import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';

interface DiscSleeveShowcaseProps {
  title: string;
  cover: string;
  accentHex: string;
}

/**
 * Collector's edition disc sleeve showcase for the dedicated game page.
 * Displays the unmodified square front cover artwork with a circular optical
 * disc sliding smoothly out from the right edge of the sleeve.
 */
export function DiscSleeveShowcase({
  title,
  cover,
  accentHex,
}: DiscSleeveShowcaseProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pulled, setPulled] = useState(false);

  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        onClick={() => setPulled((prev) => !prev)}
        onMouseEnter={() => setPulled(true)}
        onMouseLeave={() => setPulled(false)}
        aria-label={
          pulled
            ? `Slide ${title} disc back into sleeve`
            : `Pull ${title} disc out of sleeve`
        }
        className="group relative w-full cursor-pointer select-none focus-visible:outline-none"
      >
        {/* Right-side ambient tinted shadow glow beneath the disc */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-4 left-4 right-0 -z-10 h-16 rounded-full blur-3xl"
          animate={{
            backgroundColor: accentHex,
            opacity: pulled ? 0.28 : 0.16,
          }}
          transition={{ duration: 0.6 }}
        />

        {/* Container gives room for the disc to emerge smoothly on the right */}
        <div className="relative aspect-[1.28/1] w-full max-w-[540px]">
          {/* Emerging Circular Optical Disc */}
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              x: pulled ? '46%' : '30%',
              rotate: prefersReducedMotion ? 0 : pulled ? 24 : 0,
            }}
            transition={
              prefersReducedMotion
                ? { duration: 0.2 }
                : { type: 'spring', stiffness: 160, damping: 24, mass: 0.9 }
            }
            className="absolute left-0 top-[2%] z-0 aspect-square h-[96%] rounded-full"
            style={{
              background:
                'radial-gradient(circle at center, #080809 0 10.5%, rgba(255,255,255,0.22) 10.8% 11.4%, #222327 11.7% 17.5%, rgba(255,255,255,0.14) 17.8% 18.4%, transparent 18.8%)',
              boxShadow:
                '0 28px 64px -16px rgba(0,0,0,0.96), inset 0 0 0 1px rgba(255,255,255,0.14)',
            }}
          >
            {/* Game artwork masked cleanly onto the disc face */}
            <div className="relative h-full w-full overflow-hidden rounded-full bg-[#121216]">
              <img
                src={cover}
                alt=""
                draggable={false}
                className="h-full w-full object-cover opacity-90"
              />

              {/* Restrained satin metallic sheen — dark luxury, not garish rainbow */}
              <div
                className="pointer-events-none absolute inset-0 rounded-full mix-blend-screen"
                style={{
                  background:
                    'conic-gradient(from 25deg, rgba(255,255,255,0.0) 0deg, rgba(234,232,227,0.24) 36deg, rgba(255,255,255,0.0) 82deg, rgba(255,255,255,0.0) 175deg, rgba(234,232,227,0.2) 216deg, rgba(255,255,255,0.0) 265deg)',
                }}
              />

              {/* Subtle concentric groove vignette */}
              <div
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at center, transparent 48%, rgba(0,0,0,0.28) 100%)',
                }}
              />

              {/* Translucent polycarbonate inner ring & dark spindle hole */}
              <div
                className="absolute left-1/2 top-1/2 h-[27%] w-[27%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-[#141418]/70 backdrop-blur-sm"
                style={{
                  boxShadow:
                    'inset 0 0 10px rgba(0,0,0,0.6), 0 0 0 1px rgba(0,0,0,0.45)',
                }}
              >
                <div className="absolute left-1/2 top-1/2 h-[44%] w-[44%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-[#080809]" />
              </div>
            </div>
          </motion.div>

          {/* Front Square Disc Sleeve — pure unmodified original cover artwork */}
          <div className="relative z-10 aspect-square h-full overflow-hidden bg-[#111114] shadow-[0_38px_80px_-18px_rgba(0,0,0,0.98),12px_0_32px_-12px_rgba(0,0,0,0.9)]">
            <img
              src={cover}
              alt={`${title} disc cover artwork`}
              draggable={false}
              className="h-full w-full object-cover"
            />
            {/* Ultra-subtle left sleeve fold shading to evoke matte physical stock */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/45 via-white/[0.04] to-transparent"
            />
            {/* Right opening slit shadow hinting the disc slides cleanly out */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-1.5 bg-gradient-to-l from-black/55 to-transparent"
            />
          </div>
        </div>
      </button>

      <span className="mt-4 font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
        {pulled ? 'Click to rest disc in sleeve' : 'Hover or click to pull disc'}
      </span>
    </div>
  );
}
