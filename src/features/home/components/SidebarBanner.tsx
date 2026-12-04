import Link from 'next/link';
import posthog from 'posthog-js';

import { LocalImage } from '@/components/ui/local-image';
import { cn } from '@/utils/cn';

import { LONG_TAIL } from '@/features/hackathon/constants/longTail';

interface SidebarPosterProps {
  className?: string;
}

export function SidebarBanner({ className }: SidebarPosterProps) {
  return (
    <div className="mt-5 w-full">
      <LongTailSidebarBanner className={className} />
    </div>
  );
}

function LongTailSidebarBanner({ className }: SidebarPosterProps) {
  return (
    <Link
      href={LONG_TAIL.href}
      className="group block rounded-lg focus-visible:ring-2 focus-visible:ring-[#0D1217] focus-visible:ring-offset-2"
      prefetch={false}
      onClick={() => {
        posthog.capture('long_tail_sidebar_banner');
      }}
    >
      <div
        className={cn(
          'relative flex h-fit w-full flex-col items-center rounded-lg border border-[#EFF2F5] p-2',
          className,
        )}
        style={{ backgroundColor: LONG_TAIL.paper }}
      >
        <div
          className="flex w-full items-center justify-center overflow-hidden rounded-md px-10 pt-6 pb-3"
          style={{
            backgroundImage: LONG_TAIL.gridBackground,
            backgroundSize: '32px 32px',
          }}
        >
          <LocalImage
            src={LONG_TAIL.cubes}
            alt="A Coingecko cube and a Solana cube"
            className="w-full max-w-[13rem] object-contain"
          />
        </div>

        <div className="relative z-10 flex h-full w-full flex-col px-4 pt-2 pb-5 text-black">
          <h2 className="mt-2 text-lg leading-[120%] font-semibold text-slate-800">
            Are you a dev? We have prizes worth $125,000+ for you
          </h2>
          <p className="mt-3 text-sm leading-[130%] text-slate-600 md:text-base">
            Build on Solana with Coingecko API data at the Long Tail hackathon.
            Five tracks, 25 winners. Submissions close {LONG_TAIL.deadlineLabel}
            .
          </p>

          <span
            className="mt-4 inline-flex min-h-10 items-center justify-center rounded-md px-4 text-base font-semibold text-[#0D1217] transition-[filter] group-hover:brightness-95 group-focus-visible:brightness-95"
            style={{ backgroundColor: LONG_TAIL.green }}
          >
            View Tracks
          </span>
        </div>
      </div>
    </Link>
  );
}
