import { CirclePause } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import posthog from 'posthog-js';

import BsFillCircleFill from '@/components/icons/BsFillCircleFill';
import { SuperteamBadge } from '@/components/shared/SuperteamBadge';
import { VerifiedBadge } from '@/components/shared/VerifiedBadge';
import { LocalImage } from '@/components/ui/local-image';
import { PulseIcon } from '@/svg/pulse-icon';

import { ListingTabLink } from '@/features/listings/components/ListingPage/ListingTabLink';
import { RegionLabel } from '@/features/listings/components/ListingPage/RegionLabel';
import { ListingHeaderSeparator } from '@/features/listings/components/ListingPage/Separator';
import { ShareListing } from '@/features/listings/components/ListingPage/ShareListing';
import { StatusBadge } from '@/features/listings/components/ListingPage/StatusBadge';
import { ProBadge } from '@/features/pro/components/ProBadge';

import { type GrantWithApplicationCount } from '../types';

interface Props {
  grant: GrantWithApplicationCount;
  sponsor?: {
    name: string;
    logo: string;
    slug: string;
    isVerified: boolean;
  };
  title: string;
  status: string;
  region: string;
  slug: string;
  references: any;
  isPublished: boolean;
  isApproved: boolean;
  isPro?: boolean;
  isST?: boolean;
}
export const GrantsHeader = ({
  grant,
  sponsor,
  title,
  status,
  region,
  slug,
  references,
  isPublished,
  isApproved,
  isPro,
  isST,
}: Props) => {
  let statusTextColor = '';
  let statusText = '';
  let statusIcon = (
    <PulseIcon isPulsing w={4} h={4} bg={'#9AE6B4'} text="#16A34A" />
  );

  const isOpen = status === 'OPEN' && isPublished;
  if (isOpen && grant.isPaused) {
    statusTextColor = 'text-amber-700';
    statusText = 'New applications paused';
    statusIcon = (
      <>
        <CirclePause aria-hidden="true" className="h-4 w-4" />
        <span className="sr-only sm:hidden">{statusText}</span>
      </>
    );
  } else if (isOpen) {
    statusIcon = (
      <PulseIcon isPulsing w={5} h={5} bg={'#9AE6B4'} text="#16A34A" />
    );

    statusTextColor = 'text-green-600';
    statusText = 'Open';
  } else {
    statusIcon = <BsFillCircleFill className="h-3 w-3 text-slate-400" />;
    statusTextColor = 'text-slate-400';
    statusText = 'Closed';
  }

  const router = useRouter();

  return (
    <div className="w-full bg-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-start justify-start gap-5 py-10 md:flex-row md:justify-between">
        <div className="flex flex-col items-start gap-2 md:flex-row">
          <Link href={`/earn/s/${sponsor?.slug}`}>
            <img
              className="h-16 w-16 rounded-md object-cover"
              alt={sponsor?.name}
              src={sponsor?.logo}
            />
          </Link>

          <div className="flex flex-col items-start gap-1">
            <div className="flex flex-wrap items-center gap-1">
              <h1 className="mt-0.5 text-xl font-bold tracking-[-0.5px] text-slate-700">
                {title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-1 md:gap-3">
              <Link
                href={`/earn/s/${sponsor?.slug}`}
                className="group flex items-center gap-1"
                onClick={() => {
                  posthog.capture('sponsor_grant', {
                    sponsor_slug: sponsor?.slug,
                    sponsor_name: sponsor?.name,
                    grant_title: title,
                  });
                }}
              >
                <p className="text-sm font-medium whitespace-nowrap text-slate-400">
                  by{' '}
                  <span className="group-hover:underline">{sponsor?.name}</span>
                </p>
                {!!sponsor?.isVerified && <VerifiedBadge />}
              </Link>
              <ListingHeaderSeparator />
              <div className="flex items-center gap-1">
                <LocalImage
                  className="-ml-0.5"
                  alt={'grant'}
                  src={'/assets/grant-icon.svg'}
                />

                <p className="text-xs font-medium text-gray-400 md:text-sm">
                  Grant
                </p>
              </div>
              <ListingHeaderSeparator />
              <StatusBadge
                Icon={statusIcon}
                textColor={statusTextColor}
                text={statusText}
              />
              <ListingHeaderSeparator />
              {isST && (
                <>
                  <SuperteamBadge
                    containerClassName="bg-transparent p-0 mt-px"
                    iconClassName="size-4.5 text-zinc-600"
                    textClassName="hidden"
                  />
                  <ListingHeaderSeparator />
                </>
              )}
              {isPro && !isST && (
                <>
                  <Link href="/earn/pro">
                    <ProBadge
                      containerClassName="bg-transparent px-0 py-0 gap-1"
                      iconClassName="size-3 text-zinc-600"
                      textClassName="text-xs font-medium text-zinc-800"
                    />
                  </Link>
                  <ListingHeaderSeparator />
                </>
              )}
              <RegionLabel region={region} isGrant />
            </div>
          </div>
        </div>
        <div className="hidden md:block">
          <ShareListing source="grant" grant={grant} />
        </div>
      </div>
      <div className="flex h-10 w-full items-center">
        <div className="mx-auto my-auto flex h-full w-full max-w-7xl items-center justify-start gap-4 border-b border-slate-200">
          <ListingTabLink
            className="pointer-events-none hidden md:flex md:w-[22rem]"
            href={`/earn/grants/${slug}/`}
            text={isApproved ? 'Your Ongoing Grant' : 'Prizes'}
            isActive={false}
          />

          <ListingTabLink
            href={`/earn/grants/${slug}/`}
            text="Details"
            isActive={!router.asPath.split('/')[3]?.includes('references')}
          />

          {references && references?.length > 0 && (
            <ListingTabLink
              href={`/earn/grants/${slug}/references`}
              text="References"
              isActive={!!router.asPath.split('/')[3]?.includes('references')}
            />
          )}
        </div>
      </div>
    </div>
  );
};
