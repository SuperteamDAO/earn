import Link from 'next/link';
import posthog from 'posthog-js';

import { LocalImage } from '@/components/ui/local-image';

import { LONG_TAIL } from '@/features/hackathon/constants/longTail';

export function HomeLongTailHackathonBanner() {
  return (
    <Link
      href={LONG_TAIL.href}
      className="group relative mx-auto flex h-full min-h-64 w-full flex-col overflow-hidden rounded-lg border border-[#EFF2F5] p-5 text-[#0D1217] focus-visible:ring-2 focus-visible:ring-[#0D1217] focus-visible:ring-offset-2 md:p-10"
      style={{
        backgroundColor: LONG_TAIL.paper,
        backgroundImage: LONG_TAIL.gridBackground,
        backgroundSize: '40px 40px',
      }}
      prefetch={false}
      onClick={() => {
        posthog.capture('long_tail_hackathon_banner');
      }}
    >
      <LocalImage
        src={LONG_TAIL.cubes}
        alt=""
        loading="eager"
        className="pointer-events-none absolute -right-6 -bottom-4 w-36 opacity-90 min-[480px]:w-44 md:top-1/2 md:right-6 md:bottom-auto md:w-[15.5rem] md:-translate-y-1/2 md:opacity-100 lg:right-10"
      />

      <div className="relative z-10 flex items-center gap-2">
        <LocalImage
          src={LONG_TAIL.coingeckoApiLogo}
          alt="Coingecko API"
          loading="eager"
          className="h-4 w-auto md:h-5"
        />
        <span className="text-sm text-[#64748B]" aria-hidden="true">
          ×
        </span>
        <span className="sr-only">and</span>
        <LocalImage
          src={LONG_TAIL.superteamLogo}
          alt="Superteam"
          loading="eager"
          className="h-3 w-auto md:h-[0.9rem]"
        />
      </div>

      <h1 className="relative z-10 mt-4 max-w-[19rem] text-2xl leading-[120%] font-bold md:max-w-[24rem] md:text-[28px]">
        Long Tail: build on Solana with Coingecko data
      </h1>
      <p className="relative z-10 mt-2.5 max-w-[14rem] text-sm leading-[130%] text-[#475569] min-[480px]:max-w-[19rem] md:mt-3 md:max-w-[24rem] md:text-lg">
        $100K+ in prizes across four tracks. Submissions close{' '}
        {LONG_TAIL.deadlineLabel}.
      </p>
      <div className="relative z-10 mt-auto flex pt-4">
        <span
          className="ph-no-capture inline-flex min-h-10 items-center justify-center rounded-md px-6 py-3 text-sm font-semibold text-[#0D1217] transition-[filter] group-hover:brightness-95 group-focus-visible:brightness-95 md:px-9"
          style={{ backgroundColor: LONG_TAIL.green }}
        >
          View Tracks
        </span>
      </div>
    </Link>
  );
}
