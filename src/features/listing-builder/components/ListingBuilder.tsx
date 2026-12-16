import { usePrivy } from '@privy-io/react-auth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/router';
import { useEffect } from 'react';

import { ErrorSection } from '@/components/shared/ErrorSection';
import { Default } from '@/layouts/Default';
import { Meta } from '@/layouts/Meta';
import { useUser } from '@/store/user';

import { Login } from '@/features/auth/components/Login';
import { Header } from '@/features/navbar/components/Header';
import { DashboardUserLoadError } from '@/features/sponsor-dashboard/components/DashboardUserLoadError';
import { ListingLoadErrorState } from '@/features/sponsor-dashboard/components/ListingLoadErrorState';
import { useAutoSwitchSponsor } from '@/features/sponsor-dashboard/hooks/use-auto-switch-sponsor';
import { activeHackathonsQuery } from '@/features/sponsor-dashboard/queries/active-hackathons';
import { sponsorDashboardListingQuery } from '@/features/sponsor-dashboard/queries/listing';
import { getBlockingListingError } from '@/features/sponsor-dashboard/utils/listingLoadError';

import { AUTO_GENERATE_STORAGE_KEY } from '../constants';
import { ListingBuilderProvider } from './ListingBuilderProvider';
import { ListingBuilderSkeleton } from './ListingBuilderSkeleton';

interface ListingBuilderLayout {
  route: 'new' | 'edit' | 'duplicate';
  slug?: string;
}

export function ListingBuilder({ route, slug }: ListingBuilderLayout) {
  const {
    user,
    isLoading: isUserLoading,
    error: userError,
    isFetching: isUserFetching,
    refetchUser,
  } = useUser();
  const { authenticated, ready } = usePrivy();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: hackathons, isLoading: isHackathonLoading } = useQuery({
    ...activeHackathonsQuery(),
    enabled: !!user,
  });

  const {
    data: listing,
    isLoading: isListingLoading,
    error: listingError,
    isFetching: isListingFetching,
    refetch: refetchListing,
  } = useQuery({
    ...sponsorDashboardListingQuery(slug || ''),
    // Always refresh the edit form from the server so deadline edits do not
    // reopen from stale React Query cache.
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const { isSwitching: isSwitchingSponsor, switchSponsor } =
    useAutoSwitchSponsor({ error: listingError });

  const blockingListingError = getBlockingListingError(listingError, !!listing);

  useEffect(() => {
    const handleRouteComplete = () => {
      queryClient.invalidateQueries({
        queryKey: ['sponsor-dashboard-listing', slug],
      });
    };

    router.events.on('routeChangeComplete', handleRouteComplete);

    return () => {
      router.events.off('routeChangeComplete', handleRouteComplete);
    };
  }, [router.events, queryClient, slug]);

  useEffect(() => {
    localStorage.removeItem(AUTO_GENERATE_STORAGE_KEY);
  }, []);

  if (ready && !authenticated) {
    return <Login isOpen={true} onClose={() => {}} />;
  }

  const showContent = user?.currentSponsor?.id || user?.role === 'GOD';

  const builderMeta = (
    <Meta
      title="Superteam Earn | Work to Earn in Crypto"
      description="Explore the latest bounties on Superteam Earn, offering opportunities in the crypto space across Design, Development, and Content."
      noIndex
    />
  );

  if (ready && authenticated && !isUserLoading && !user && userError) {
    return (
      <Default meta={builderMeta}>
        <Header />
        <DashboardUserLoadError
          onRetry={() => void refetchUser()}
          isRetrying={isUserFetching}
        />
      </Default>
    );
  }

  if (
    !user ||
    !authenticated ||
    !showContent ||
    !ready ||
    isListingLoading ||
    isHackathonLoading ||
    isSwitchingSponsor
  ) {
    return <ListingBuilderSkeleton />;
  }

  if (route !== 'new' && blockingListingError) {
    return (
      <Default meta={builderMeta}>
        <Header />
        <ListingLoadErrorState
          error={blockingListingError}
          backHref="/earn/dashboard/listings"
          onRetry={() => void refetchListing()}
          isRetrying={isListingFetching}
          onSwitchSponsor={switchSponsor}
        />
      </Default>
    );
  }

  if (route !== 'new' && (!slug || !listing)) {
    return (
      <Default meta={builderMeta}>
        <Header />
        <ErrorSection message="Sorry! The bounty you are looking for is not available." />
      </Default>
    );
  }

  return (
    <ListingBuilderProvider
      listing={
        route === 'duplicate'
          ? {
              ...listing,
              title: listing?.title + ' (copy)',
              slug: '',
              isPublished: false,
              publishedAt: undefined,
              id: undefined,
              deadline: undefined,
              status: 'OPEN',
            }
          : listing
      }
      isEditing={!!listing?.publishedAt}
      hackathons={
        listing?.type === 'hackathon'
          ? ([
              listing?.Hackathon,
              ...(hackathons
                ? hackathons.filter((s) => s.slug !== listing?.Hackathon?.slug)
                : []),
            ] as any)
          : hackathons
      }
    />
  );
}
