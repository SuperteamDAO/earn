import { usePrivy } from '@privy-io/react-auth';
import Link from 'next/link';
import posthog from 'posthog-js';
import { type Dispatch, type SetStateAction, useState } from 'react';
import { toast } from 'sonner';

import MdOutlineEmail from '@/components/icons/MdOutlineEmail';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-tooltip';
import { TERMS_OF_USE } from '@/constants/TERMS_OF_USE';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { GoogleIcon } from '@/svg/google';

import { usePrivyAuth } from '../context/PrivyAuthContext';
import { reportAuthError } from '../utils/authAnalytics';
import { classifyPrivyAuthError } from '../utils/authErrors';
import { EmailSignIn } from './EmailSignIn';

interface SigninProps {
  loginStep: number;
  setLoginStep: Dispatch<SetStateAction<number>>;
  redirectTo?: string;
  onSuccess?: () => void;
}

export const SignIn = ({
  loginStep,
  setLoginStep,
  redirectTo,
  onSuccess,
}: SigninProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const isMD = useBreakpoint('md');
  const { ready } = usePrivy();
  const { startGoogleOAuth, captchaStatus, signInRef } = usePrivyAuth();

  const handleGmailSignIn = async () => {
    posthog.capture('google_auth');
    setIsLoading(true);
    try {
      await startGoogleOAuth({ redirectTo });
      // A successful redirect unloads this page. If the browser refuses the
      // navigation, restore the button instead of leaving it stuck forever.
      setIsLoading(false);
    } catch (error) {
      const classified = classifyPrivyAuthError(error, 'google');
      console.error('Failed to start Google sign-in:', error);
      reportAuthError(classified, {
        method: 'google',
        stage: 'init',
        captcha_status: captchaStatus,
      });
      setIsLoading(false);
      toast.error(classified.userMessage);
    }
  };

  return (
    <div ref={signInRef}>
      <div className="px-6">
        <div>
          <div
            className={`transform transition-all duration-200 ${
              loginStep === 0
                ? 'translate-y-0 opacity-100'
                : 'translate-y-5 opacity-0'
            }`}
          >
            {loginStep === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 text-center text-slate-500">
                <Button
                  className="ph-no-capture h-12 w-full font-medium"
                  size="lg"
                  onClick={handleGmailSignIn}
                  disabled={!ready || isLoading}
                >
                  <GoogleIcon />
                  {isLoading ? (
                    <span>Connecting...</span>
                  ) : (
                    <span>Continue with Google</span>
                  )}
                </Button>

                <div className="my-3 flex w-full items-center gap-4">
                  <div className="h-px flex-1 bg-slate-300" />
                  <span className="text-sm text-slate-400">OR</span>
                  <div className="h-px flex-1 bg-slate-300" />
                </div>

                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 w-full bg-white font-medium text-slate-500 hover:bg-slate-100 active:bg-slate-200"
                  onClick={() => setLoginStep(1)}
                >
                  <MdOutlineEmail className="mr-2" />
                  <span>Continue with Email</span>
                </Button>
              </div>
            )}
          </div>

          <div
            className={`transform transition-all duration-200 ${
              loginStep === 1
                ? 'translate-y-0 opacity-100'
                : 'translate-y-5 opacity-0'
            }`}
          >
            {loginStep === 1 && (
              <EmailSignIn redirectTo={redirectTo} onSuccess={onSuccess} />
            )}
          </div>
        </div>

        <p className="mt-4 mb-2 text-center text-xs text-slate-500">
          By using this website, you agree to our{' '}
          <Link
            href={TERMS_OF_USE}
            className="font-semibold hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            Terms of Use
          </Link>{' '}
          and our{' '}
          <Link
            href={`https://superteam.fun/earn/privacy-policy.pdf`}
            className="font-semibold hover:underline"
            target="_blank"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </div>

      <div className="rounded-b-md bg-slate-100 py-[7px]">
        <p className="text-center text-xs text-slate-400">
          Need help? Reach out to us at{' '}
          {isMD ? (
            <CopyButton
              text="support@superteam.fun"
              contentProps={{
                className: 'px-1.5 py-0.5 text-[0.6875rem]',
              }}
            >
              <p className="underline hover:text-slate-500">
                support@superteam.fun
              </p>
            </CopyButton>
          ) : (
            <a
              href="mailto:support@superteam.fun"
              className="underline hover:text-slate-500"
              target="_blank"
            >
              support@superteam.fun
            </a>
          )}
        </p>
      </div>
    </div>
  );
};
