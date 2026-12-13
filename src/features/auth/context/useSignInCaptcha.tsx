import { Captcha } from '@privy-io/react-auth';
import {
  type RefCallback,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { reportCaptchaFailure } from '../utils/authAnalytics';

export type CaptchaStatus = 'idle' | 'verified' | 'error' | 'unsupported';

type Challenge = {
  status: CaptchaStatus | 'refreshing';
  attempt: number;
};

const MAX_AUTO_RETRIES = 2;
const REMOUNT_PROPAGATION_DELAY_MS = 50;

export function useSignInCaptcha(enabled: boolean) {
  const forms = useRef(0);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const current = useRef<Challenge | null>(null);
  const waiters = useRef<Array<(mounted: boolean) => void>>([]);

  const transition = useCallback((next: Challenge | null) => {
    current.current = next;
    setChallenge(next);
  }, []);

  const settle = useCallback((mounted: boolean) => {
    for (const resolve of waiters.current.splice(0)) resolve(mounted);
  }, []);

  // Dialogs and standalone sign-in forms share Privy's single widget.
  const signInRef = useCallback<RefCallback<HTMLDivElement>>(
    (node) => {
      if (!node || !enabled) return;
      if (++forms.current === 1) transition({ status: 'idle', attempt: 0 });
      return () => {
        if (--forms.current === 0) {
          transition(null);
          settle(false);
        }
      };
    },
    [enabled, settle, transition],
  );

  const resetCaptcha = useCallback(() => {
    const status = current.current?.status;
    if (status === 'verified' || status === 'idle') {
      transition({ status: 'refreshing', attempt: 0 });
    }
  }, [transition]);

  const ensureFreshCaptcha = useCallback(async () => {
    const active = current.current;
    if (!active) return false;
    if (active.status === 'idle' || active.status === 'verified') return true;
    // A submission is an explicit retry, including after the automatic limit.
    const mounted = await new Promise<boolean>((resolve) => {
      waiters.current.push(resolve);
      if (active.status !== 'refreshing') {
        transition({ status: 'refreshing', attempt: 0 });
      }
    });
    if (
      mounted &&
      (current.current?.status === 'error' ||
        current.current?.status === 'unsupported')
    ) {
      throw new Error('Captcha failed');
    }
    return mounted;
  }, [transition]);

  useEffect(() => {
    if (!challenge) return;
    const { status, attempt } = challenge;
    // Unmount on failure to stop Turnstile's built-in retries. Privy clears
    // its shared token/error on unmount, before a new widget attaches.
    if (
      status === 'refreshing' ||
      (status === 'error' && attempt < MAX_AUTO_RETRIES)
    ) {
      const next = status === 'error' ? attempt + 1 : 0;
      const timer = setTimeout(() => {
        if (current.current === challenge) {
          transition({ status: 'idle', attempt: next });
        }
      }, next * 1500);
      return () => clearTimeout(timer);
    }
    if (waiters.current.length === 0) return;
    const timer = setTimeout(() => settle(true), REMOUNT_PROPAGATION_DELAY_MS);
    return () => clearTimeout(timer);
  }, [challenge, settle, transition]);

  const status = challenge?.status ?? 'idle';
  const captchaStatus: CaptchaStatus =
    status === 'refreshing' ? 'idle' : status;

  return {
    signInRef,
    captchaStatus,
    resetCaptcha,
    ensureFreshCaptcha,
    widget:
      enabled && challenge && (status === 'idle' || status === 'verified') ? (
        <Captcha
          delayedExecution={false}
          onSuccess={() => {
            if (current.current === challenge) {
              transition({ ...challenge, status: 'verified' });
            }
          }}
          onExpire={() => {
            if (current.current === challenge) {
              transition({ ...challenge, status: 'idle' });
            }
          }}
          onError={(code) => {
            if (current.current !== challenge) return;
            transition({ ...challenge, status: 'error' });
            reportCaptchaFailure('auth_captcha_error', challenge.attempt, code);
          }}
          onUnsupported={() => {
            if (current.current !== challenge) return;
            transition({ ...challenge, status: 'unsupported' });
            reportCaptchaFailure('auth_captcha_unsupported', challenge.attempt);
          }}
        />
      ) : null,
  };
}
