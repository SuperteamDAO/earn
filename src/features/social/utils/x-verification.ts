/**
 * Twitter handle utilities and validation
 */

import { tweetLinkRegex, twitterRegex, twitterUsernameRegex } from './regex';

const TWITTER_HOSTS = ['twitter.com', 'x.com'];

export const INVALID_X_STATUS_LINK_MESSAGE =
  'Invalid format. Please add a link with the format https://x.com/<your_handle>/status/<id>.';

export const X_PROFILE_IN_TWEET_FIELD_MESSAGE =
  'This looks like a profile link. Please add a link to a specific tweet: https://x.com/<your_handle>/status/<id>.';

/**
 * Normalizes a Twitter handle
 * @param handle - Raw handle that may include @
 * @returns normalized handle (lowercase, no @)
 */
export function normalizeXHandle(handle: string): string {
  if (!handle || typeof handle !== 'string') {
    return '';
  }

  return handle.replace(/^@/, '').toLowerCase().trim();
}

/**
 * Extracts Twitter handle from a URL
 * @param url - The URL to extract handle from
 * @returns normalized handle or null if invalid
 */
export function extractXHandle(url: string): string | null {
  if (!url || typeof url !== 'string') {
    return null;
  }

  try {
    // Add protocol if missing
    const urlWithProtocol = url.startsWith('http') ? url : `https://${url}`;
    const parsedUrl = new URL(urlWithProtocol);

    // Check if host is supported (www. prefix is allowed, like tweetLinkRegex)
    const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    if (!TWITTER_HOSTS.includes(hostname)) {
      return null;
    }

    // Extract handle from pathname (first segment after /)
    const pathSegments = parsedUrl.pathname.split('/').filter(Boolean);
    if (pathSegments.length === 0) {
      return null;
    }

    const handle = pathSegments[0];
    if (!handle) {
      return null;
    }

    // Validate handle format using regex
    if (!twitterUsernameRegex.test(handle)) {
      return null;
    }

    // Normalize handle
    return normalizeXHandle(handle);
  } catch {
    return null;
  }
}

/**
 * Checks if a URL contains a Twitter handle
 * @param url - URL to check
 * @returns boolean indicating if it's a Twitter URL
 */
export function isXUrl(url: string): boolean {
  return extractXHandle(url) !== null;
}

export function isXInternalStatusUrl(url: string): boolean {
  if (!url || typeof url !== 'string') {
    return false;
  }

  try {
    const trimmedUrl = url.trim();
    const urlWithProtocol = trimmedUrl.startsWith('http')
      ? trimmedUrl
      : `https://${trimmedUrl}`;
    const parsedUrl = new URL(urlWithProtocol);
    const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');

    if (hostname !== 'x.com') {
      return false;
    }

    const pathSegments = parsedUrl.pathname.split('/').filter(Boolean);
    const statusId = pathSegments[2];
    return (
      pathSegments[0]?.toLowerCase() === 'i' &&
      pathSegments[1]?.toLowerCase() === 'status' &&
      typeof statusId === 'string' &&
      /^\d+$/.test(statusId)
    );
  } catch {
    return false;
  }
}

/**
 * Validates if a handle is in the verified list
 * @param handle - Handle to check
 * @param verifiedHandles - Array of verified handles
 * @returns boolean indicating if handle is verified
 */
export function isHandleVerified(
  handle: string,
  verifiedHandles: string[],
): boolean {
  if (!handle || !Array.isArray(verifiedHandles)) {
    return false;
  }

  const normalizedHandle = normalizeXHandle(handle);
  return verifiedHandles.includes(normalizedHandle);
}

/**
 * Checks whether a URL points to a specific tweet (status), as opposed to a
 * profile or any other X page.
 */
export function isTweetLink(url: string): boolean {
  if (!url || typeof url !== 'string') {
    return false;
  }

  // No trimming: the value accepted here must be the exact value the
  // ownership check (extractXHandle) sees, or padded links could skip it.
  return tweetLinkRegex.test(url) || isXInternalStatusUrl(url);
}

/**
 * Checks whether a URL is a bare X profile link (https://x.com/<handle>),
 * with no further path such as /status/<id>.
 */
export function isXProfileUrl(url: string): boolean {
  if (!url || typeof url !== 'string') {
    return false;
  }

  return twitterRegex.test(url);
}
