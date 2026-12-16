import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { cleanRewards } from '@/utils/rank';

import { BONUS_REWARD_POSITION } from '@/features/listing-builder/constants';

import { sponsorDashboardListingQuery } from '../queries/listing';
import { submissionsQuery } from '../queries/submissions';
import { getBlockingListingError } from '../utils/listingLoadError';
import { useAutoSwitchSponsor } from './use-auto-switch-sponsor';

export function useListingSubmissions(slug: string, isHackathon = false) {
  const listing = useQuery(sponsorDashboardListingQuery(slug));
  const { isSwitching, switchSponsor } = useAutoSwitchSponsor({
    error: listing.error,
  });
  const listingError = getBlockingListingError(listing.error, !!listing.data);

  // Only request submissions once the server has confirmed the listing's
  // sponsor. Pass that sponsor as a precondition in case another tab switches.
  const submissionList = useQuery({
    ...submissionsQuery(slug, isHackathon, listing.data?.sponsorId),
    enabled: !!listing.data && !listingError,
  });
  const error =
    listingError ??
    getBlockingListingError(submissionList.error, !!submissionList.data);
  const failedQuery = listingError ? listing : submissionList;

  const bounty = listingError ? undefined : listing.data;
  const submissions = error ? undefined : submissionList.data;
  const remainings = useMemo(() => {
    if (!bounty) return null;

    const podiumWinnersSelected = submissions?.filter(
      (submission) =>
        submission.isWinner &&
        submission.winnerPosition !== BONUS_REWARD_POSITION,
    ).length;

    const bonusWinnerSelected = submissions?.filter(
      (sub) => sub.isWinner && sub.winnerPosition === BONUS_REWARD_POSITION,
    ).length;

    const rewardsLength = cleanRewards(bounty.rewards, true).length;
    return {
      podiums: rewardsLength - (podiumWinnersSelected || 0),
      bonus:
        (bounty?.rewards?.[BONUS_REWARD_POSITION]
          ? bounty.maxBonusSpots || 0
          : 0) - (bonusWinnerSelected || 0),
    };
  }, [bounty, submissions]);

  return {
    bounty,
    submissions,
    remainings,
    isLoading:
      isSwitching ||
      (!error && (listing.isPending || submissionList.isPending)),
    failure: error
      ? {
          error,
          resource: listingError
            ? ('listing' as const)
            : ('submissions' as const),
          isRetrying: failedQuery.isFetching,
          onRetry: () => void failedQuery.refetch(),
          onSwitchSponsor: switchSponsor,
        }
      : null,
  };
}
