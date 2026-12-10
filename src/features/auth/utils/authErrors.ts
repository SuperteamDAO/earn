export type AuthMethod = 'google' | 'email';

export interface ClassifiedAuthError {
  code: string;
  isCaptchaError: boolean;
  userMessage: string;
  rawMessage: string;
}

const CAPTCHA_ERROR_CODES = new Set(['captcha_failure', 'captcha_timeout']);

export function classifyPrivyAuthError(
  error: unknown,
  method: AuthMethod,
): ClassifiedAuthError {
  let code = 'unknown_auth_error';
  let rawMessage = '';
  let errorType = '';

  if (typeof error === 'string') {
    code = error;
    rawMessage = error;
  } else if (error && typeof error === 'object') {
    const errObj = error as {
      privyErrorCode?: unknown;
      code?: unknown;
      type?: unknown;
      message?: unknown;
    };
    if (typeof errObj.privyErrorCode === 'string' && errObj.privyErrorCode) {
      code = errObj.privyErrorCode;
    } else if (typeof errObj.code === 'string' && errObj.code) {
      code = errObj.code;
    }
    if (typeof errObj.type === 'string') {
      errorType = errObj.type;
    }
    if (typeof errObj.message === 'string') {
      rawMessage = errObj.message;
    }
  }

  const normalizedMsg = rawMessage.toLowerCase();

  const isCaptchaError =
    CAPTCHA_ERROR_CODES.has(code) ||
    errorType === 'Captcha' ||
    normalizedMsg.includes('captcha') ||
    normalizedMsg.includes('turnstile');

  if (isCaptchaError) {
    return {
      code: code === 'captcha_timeout' ? 'captcha_timeout' : 'captcha_failure',
      isCaptchaError: true,
      userMessage:
        "Security check couldn't complete. Please disable ad blockers or VPN if active, then try again.",
      rawMessage,
    };
  }

  if (normalizedMsg.includes('in-app browser')) {
    return {
      code: 'in_app_browser',
      isCaptchaError: false,
      userMessage:
        "Google sign-in isn't supported in this in-app browser. Open this page in Chrome or Safari, or use Email sign-in.",
      rawMessage,
    };
  }

  if (code === 'disallowed_plus_email') {
    return {
      code,
      isCaptchaError: false,
      userMessage:
        'Email addresses with "+" aliases are not supported. Please use your base email address.',
      rawMessage,
    };
  }

  if (code === 'too_many_requests') {
    return {
      code,
      isCaptchaError: false,
      userMessage: 'Too many attempts. Please wait a minute and try again.',
      rawMessage,
    };
  }

  if (code === 'oauth_user_denied' || code === 'exited_auth_flow') {
    return {
      code,
      isCaptchaError: false,
      userMessage: 'Google sign-in was cancelled. Please try again.',
      rawMessage,
    };
  }

  return {
    code,
    isCaptchaError: false,
    userMessage:
      method === 'google'
        ? 'Google sign-in failed. Please try again.'
        : 'Unable to send verification code. Please try again.',
    rawMessage,
  };
}

export function getSafeRedirectPath(
  path: string | null | undefined,
): string | null {
  if (!path) return null;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }
  return trimmed;
}
