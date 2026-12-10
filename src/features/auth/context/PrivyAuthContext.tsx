'use client';

import { Captcha, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';
import { useSetAtom } from 'jotai';
import { useRouter } from 'next/router';
import posthog from 'posthog-js';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';

import { loginEventAtom } from '../atoms';
import {
  classifyPrivyAuthError,
  getSafeRedirectPath,
} from '../utils/authErrors';
import { handleUserCreation } from '../utils/handleUserCreation';

export type CaptchaStatus = 'idle' | 'verified' | 'error' | 'unsupported';

interface PrivyAuthContextValue {
  captchaStatus: CaptchaStatus;
  resetCaptcha: () => void;
  ensureFreshCaptcha: () => Promise<void>;
  startGoogleOAuth: (options?: { redirectTo?: string }) => Promise<void>;
}

const OAUTH_REDIRECT_STORAGE_KEY = 'earn:oauth_redirect_to';
const MAX_CAPTCHA_AUTO_RETRIES = 2;
const REMOUNT_PROPAGATION_DELAY_MS = 50;

const PrivyAuthContext = createContext<PrivyAuthContextValue | null>(null);

function saveOAuthRedirect(redirectTo?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const safePath = getSafeRedirectPath(redirectTo);
    if (safePath) {
      window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, safePath);
    } else {
      window.sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures in restricted/private contexts.
  }
}

function consumeOAuthRedirect(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY);
    window.sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY);
    return getSafeRedirectPath(stored);
  } catch {
    return null;
  }
}

function clearOAuthRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY);
  } catch {
    // Ignore storage failures in restricted/private contexts.
  }
}

export function PrivyAuthProvider({ children }: { children: ReactNode }) {
  const { ready, authenticated } = usePrivy();
  const router = useRouter();
  const setLoginEvent = useSetAtom(loginEventAtom);

  const [captchaKey, setCaptchaKey] = useState(0);
  const [isRemountingCaptcha, setIsRemountingCaptcha] = useState(false);
  const [captchaStatus, setCaptchaStatus] = useState<CaptchaStatus>('idle');

  const captchaStatusRef = useRef<CaptchaStatus>('idle');
  const isRemountingRef = useRef(false);
  const shouldRenderCaptchaRef = useRef(false);
  const autoRetriesRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remountWaitersRef = useRef<Array<() => void>>([]);

  const shouldRenderCaptcha = ready && !authenticated;
  shouldRenderCaptchaRef.current = shouldRenderCaptcha;
  captchaStatusRef.current = captchaStatus;
  isRemountingRef.current = isRemountingCaptcha;

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const resetCaptcha = useCallback(() => {
    clearRetryTimer();
    autoRetriesRef.current = 0;
    captchaStatusRef.current = 'idle';
    setCaptchaStatus('idle');
    if (!shouldRenderCaptchaRef.current) return;
    isRemountingRef.current = true;
    setIsRemountingCaptcha(true);
  }, [clearRetryTimer]);

  const ensureFreshCaptcha = useCallback(async () => {
    if (!shouldRenderCaptchaRef.current) return;
    if (captchaStatusRef.current !== 'error' && !isRemountingRef.current) {
      return;
    }

    await new Promise<void>((resolve) => {
      remountWaitersRef.current.push(resolve);
      if (!isRemountingRef.current) {
        resetCaptcha();
      }
    });
  }, [resetCaptcha]);

  // Two-phase remount: unmount the old <Captcha /> cleanly so Privy's
  // CaptchaProvider runs remove() (clearing spent tokens/errors) before the
  // fresh widget attaches to the singleton ref.
  useEffect(() => {
    if (!isRemountingCaptcha) return;
    setCaptchaKey((k) => k + 1);
    setIsRemountingCaptcha(false);
  }, [isRemountingCaptcha]);

  useEffect(() => {
    if (isRemountingCaptcha || remountWaitersRef.current.length === 0) return;
    const timer = setTimeout(() => {
      const waiters = remountWaitersRef.current.splice(0);
      waiters.forEach((resolve) => resolve());
    }, REMOUNT_PROPAGATION_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isRemountingCaptcha, captchaKey]);

  // Clear timers and flush waiters when authenticated or unmounted.
  useEffect(() => {
    if (authenticated) {
      clearRetryTimer();
      autoRetriesRef.current = 0;
      setCaptchaStatus('idle');
      const waiters = remountWaitersRef.current.splice(0);
      waiters.forEach((resolve) => resolve());
    }
  }, [authenticated, clearRetryTimer]);

  useEffect(() => {
    return () => {
      clearRetryTimer();
      const waiters = remountWaitersRef.current.splice(0);
      waiters.forEach((resolve) => resolve());
    };
  }, [clearRetryTimer]);

  // Keep the global initializing flag used by @/lib/api's request interceptor.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (
        window as unknown as { __privyInitializing?: boolean }
      ).__privyInitializing = !ready;
    }
  }, [ready]);

  const handleCaptchaSuccess = useCallback(() => {
    clearRetryTimer();
    autoRetriesRef.current = 0;
    captchaStatusRef.current = 'verified';
    setCaptchaStatus('verified');
  }, [clearRetryTimer]);

  const handleCaptchaExpire = useCallback(() => {
    captchaStatusRef.current = 'idle';
    setCaptchaStatus('idle');
  }, []);

  const handleCaptchaError = useCallback(
    (errorCode?: string) => {
      const attempt = autoRetriesRef.current;
      posthog.capture('auth_captcha_error', {
        error_code: String(errorCode ?? 'unknown'),
        retry_attempt: attempt,
      });

      captchaStatusRef.current = 'error';
      setCaptchaStatus('error');

      if (attempt < MAX_CAPTCHA_AUTO_RETRIES) {
        const nextAttempt = attempt + 1;
        autoRetriesRef.current = nextAttempt;
        clearRetryTimer();
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (!shouldRenderCaptchaRef.current) return;
          captchaStatusRef.current = 'idle';
          setCaptchaStatus('idle');
          isRemountingRef.current = true;
          setIsRemountingCaptcha(true);
        }, nextAttempt * 1500);
      }
    },
    [clearRetryTimer],
  );

  const handleCaptchaUnsupported = useCallback(() => {
    posthog.capture('auth_captcha_unsupported');
    captchaStatusRef.current = 'unsupported';
    setCaptchaStatus('unsupported');
  }, []);

  const { initOAuth } = useLoginWithOAuth({
    onComplete: async ({ user, wasAlreadyAuthenticated }) => {
      await handleUserCreation(user.google?.email || '');

      const savedRedirect = consumeOAuthRedirect();
      if (savedRedirect) {
        router.push(savedRedirect);
      } else {
        const url = new URL(window.location.origin + router.asPath);
        const privyParams = [
          'privy_oauth_state',
          'privy_oauth_provider',
          'privy_oauth_code',
        ];
        const hadPrivyParams = privyParams.some((param) =>
          url.searchParams.has(param),
        );
        if (hadPrivyParams) {
          privyParams.forEach((param) => url.searchParams.delete(param));
          router.replace(url.pathname + url.search + url.hash);
        }
      }

      if (!wasAlreadyAuthenticated) {
        setLoginEvent('fresh_login');
      }
    },
    onError: (error) => {
      const classified = classifyPrivyAuthError(error, 'google');
      console.error('Google OAuth callback failed:', error);
      posthog.capture('auth_error', {
        method: 'google',
        stage: 'callback',
        error_code: classified.code,
        raw_message: classified.rawMessage,
        captcha_status: captchaStatusRef.current,
      });
      if (classified.isCaptchaError) {
        resetCaptcha();
      }
      toast.error(classified.userMessage);
    },
  });

  // Always point to the latest initOAuth closure so callers awaiting
  // ensureFreshCaptcha() invoke initOAuth bound to the remounted Captcha state.
  const initOAuthRef = useRef(initOAuth);
  initOAuthRef.current = initOAuth;

  const startGoogleOAuth = useCallback(
    async (options?: { redirectTo?: string }) => {
      await ensureFreshCaptcha();
      saveOAuthRedirect(options?.redirectTo);
      try {
        await initOAuthRef.current({ provider: 'google' });
      } catch (error) {
        clearOAuthRedirect();
        resetCaptcha();
        throw error;
      }
      // A successful redirect unloads this page. If execution continues (e.g.,
      // browser blocked navigation), reset the spent Turnstile token so retries work.
      clearOAuthRedirect();
      resetCaptcha();
    },
    [ensureFreshCaptcha, resetCaptcha],
  );

  const value = useMemo<PrivyAuthContextValue>(
    () => ({
      captchaStatus,
      resetCaptcha,
      ensureFreshCaptcha,
      startGoogleOAuth,
    }),
    [captchaStatus, resetCaptcha, ensureFreshCaptcha, startGoogleOAuth],
  );

  return (
    <PrivyAuthContext.Provider value={value}>
      {shouldRenderCaptcha && !isRemountingCaptcha && (
        <Captcha
          key={captchaKey}
          delayedExecution={false}
          onSuccess={handleCaptchaSuccess}
          onExpire={handleCaptchaExpire}
          onError={handleCaptchaError}
          onUnsupported={handleCaptchaUnsupported}
        />
      )}
      {children}
    </PrivyAuthContext.Provider>
  );
}

export function usePrivyAuth(): PrivyAuthContextValue {
  const ctx = useContext(PrivyAuthContext);
  if (!ctx) {
    throw new Error('usePrivyAuth must be used within PrivyAuthProvider');
  }
  return ctx;
}
