import { queryOptions } from '@tanstack/react-query';

import { type SubmissionWithUser } from '@/interface/submission';
import { api } from '@/lib/api';

import { shouldRetryDashboardQuery } from '../utils/listingLoadError';

const fetchSubmissions = async (
  slug: string,
  isHackathon?: boolean,
  expectedSponsorId?: string,
): Promise<SubmissionWithUser[]> => {
  const { data } = await api.get(`/api/sponsor-dashboard/${slug}/submissions`, {
    params: { isHackathon, expectedSponsorId },
  });
  return data;
};

export const submissionsQuery = (
  slug: string,
  isHackathon?: boolean,
  expectedSponsorId?: string,
) =>
  queryOptions({
    queryKey: ['sponsor-submissions', slug],
    queryFn: () => fetchSubmissions(slug, isHackathon, expectedSponsorId),
    enabled: !!slug,
    retry: shouldRetryDashboardQuery,
  });
