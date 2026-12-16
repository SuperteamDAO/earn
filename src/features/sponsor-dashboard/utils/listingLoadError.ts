// Codes the sponsor-dashboard listing API sends with its own 403s. A 403
// without one of these codes did not come from the ownership check (for
// example a Vercel firewall deny), so it must not be shown as one.
export const LISTING_ACCESS_ERROR_CODE = {
  sponsorMismatch: 'SPONSOR_MISMATCH',
  accessDenied: 'LISTING_ACCESS_DENIED',
} as const;

export type ListingLoadError =
  | { readonly type: 'sponsor-mismatch'; readonly sponsorId: string }
  | { readonly type: 'sponsor-changed' }
  | { readonly type: 'access-denied' }
  | { readonly type: 'not-found' }
  | { readonly type: 'rate-limited' }
  | { readonly type: 'unavailable' };

interface ErrorResponseShape {
  readonly status?: unknown;
  readonly data?: unknown;
}

const getResponse = (error: unknown): ErrorResponseShape | null => {
  if (typeof error !== 'object' || error === null) return null;
  const response = (error as { response?: unknown }).response;
  if (typeof response !== 'object' || response === null) return null;
  return response as ErrorResponseShape;
};

const getBodyField = (data: unknown, field: string): unknown => {
  if (typeof data !== 'object' || data === null) return undefined;
  return (data as Record<string, unknown>)[field];
};

/**
 * Sponsor id the server says the user may switch to for this resource, or
 * null. Only the API adds `sponsorId`, and only for sponsors the user can
 * access, so an edge 403 never matches.
 */
export const getSponsorMismatchId = (error: unknown): string | null => {
  const response = getResponse(error);
  if (response?.status !== 403) return null;
  const sponsorId = getBodyField(response.data, 'sponsorId');
  return typeof sponsorId === 'string' && sponsorId ? sponsorId : null;
};

export const getListingLoadError = (
  error: unknown,
): ListingLoadError | null => {
  if (!error) return null;

  const response = getResponse(error);
  if (!response) return { type: 'unavailable' };

  const sponsorId = getSponsorMismatchId(error);
  if (sponsorId) return { type: 'sponsor-mismatch', sponsorId };

  switch (response.status) {
    case 403:
      return getBodyField(response.data, 'code') ===
        LISTING_ACCESS_ERROR_CODE.accessDenied
        ? { type: 'access-denied' }
        : { type: 'unavailable' };
    case 404:
      return { type: 'not-found' };
    case 409:
      return getBodyField(response.data, 'code') === 'SPONSOR_CHANGED'
        ? { type: 'sponsor-changed' }
        : { type: 'unavailable' };
    case 429:
      return { type: 'rate-limited' };
    default:
      return { type: 'unavailable' };
  }
};

// Keep cached data during transient refresh failures only. An explicit
// refusal or sponsor change must hide stale data and actions immediately.
export const getBlockingListingError = (error: unknown, hasData: boolean) => {
  const failure = getListingLoadError(error);
  if (
    hasData &&
    (failure?.type === 'unavailable' || failure?.type === 'rate-limited')
  )
    return null;
  return failure;
};

const NON_RETRYABLE_STATUSES = new Set([401, 403, 404, 409, 429]);

/**
 * Retry other failures a few times, but not auth, ownership, missing or
 * rate-limit answers: they will not change, and retrying a deny only extends it.
 */
export const shouldRetryDashboardQuery = (
  failureCount: number,
  error: unknown,
): boolean => {
  const status = getResponse(error)?.status;
  if (typeof status === 'number' && NON_RETRYABLE_STATUSES.has(status)) {
    return false;
  }
  return failureCount < 3;
};
