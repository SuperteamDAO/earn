import posthog from 'posthog-js';

import type { AuthMethod, ClassifiedAuthError } from './authErrors';

const STORAGE_KEY = 'earn:captcha_errors';
const reported = new Set<string>();
let sessionId: string | undefined;

function firstFailure(key: string) {
  // Fall back to in-memory deduplication when storage is blocked.
  try {
    const session = posthog.get_session_id();
    if (sessionId !== session) {
      sessionId = session;
      reported.clear();
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
      if (saved?.session === session && Array.isArray(saved.keys)) {
        for (const item of saved.keys) reported.add(item);
      }
    }
  } catch {
    // Analytics and browser storage must never interrupt sign-in.
  }
  if (reported.has(key)) return false;
  reported.add(key);
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ session: sessionId, keys: [...reported] }),
    );
  } catch {
    // The in-memory set still covers this page.
  }
  return true;
}

export function reportCaptchaFailure(
  event: 'auth_captcha_error' | 'auth_captcha_unsupported',
  attempt: number,
  errorCode?: string,
) {
  const code = String(errorCode ?? 'unknown');
  if (!firstFailure(event + ':' + code)) return;
  posthog.capture(event, {
    retry_attempt: attempt,
    ...(event === 'auth_captcha_error' && { error_code: code }),
  });
}

export function reportAuthError(
  error: ClassifiedAuthError,
  context: {
    method: AuthMethod;
    stage: 'init' | 'callback' | 'send_code' | 'verify_code';
    captcha_status?: string;
  },
) {
  if (error.isCaptchaError && !firstFailure('auth_error:' + error.code)) return;
  posthog.capture('auth_error', {
    ...context,
    error_code: error.code,
    raw_message: error.rawMessage,
  });
}
