'use client';

import { useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';
import { useSetAtom } from 'jotai';
import { useRouter } from 'next/router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type RefCallback,
} from 'react';
import { toast } from 'sonner';

import { loginEventAtom } from '../atoms';
import { reportAuthError } from '../utils/authAnalytics';
import {
  classifyPrivyAuthError,
  getSafeRedirectPath,
} from '../utils/authErrors';
import { handleUserCreation } from '../utils/handleUserCreation';
import { type CaptchaStatus, useSignInCaptcha } from './useSignInCaptcha';
export type { CaptchaStatus } from './useSignInCaptcha';

interface PrivyAuthContextValue {
  signInRef: RefCallback<HTMLDivElement>;
  captchaStatus: CaptchaStatus;
  resetCaptcha: () => void;
  ensureFreshCaptcha: () => Promise<boolean>;
  startGoogleOAuth: (options?: { redirectTo?: string }) => Promise<void>;
}

const OAUTH_REDIRECT_STORAGE_KEY = 'earn:oauth_redirect_to';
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

  const { widget, signInRef, captchaStatus, resetCaptcha, ensureFreshCaptcha } =
    useSignInCaptcha(ready && !authenticated);

  // Keep the global initializing flag used by @/lib/api's request interceptor.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (
        window as unknown as { __privyInitializing?: boolean }
      ).__privyInitializing = !ready;
    }
  }, [ready]);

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
      reportAuthError(classified, {
        method: 'google',
        stage: 'callback',
        captcha_status: captchaStatus,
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
      if (!(await ensureFreshCaptcha())) return;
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
      signInRef,
      captchaStatus,
      resetCaptcha,
      ensureFreshCaptcha,
      startGoogleOAuth,
    }),
    [
      signInRef,
      captchaStatus,
      resetCaptcha,
      ensureFreshCaptcha,
      startGoogleOAuth,
    ],
  );

  return (
    <PrivyAuthContext.Provider value={value}>
      {widget}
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
