import { useLoginWithEmail, usePrivy } from '@privy-io/react-auth';
import { useSetAtom } from 'jotai';
import { useRouter } from 'next/router';
import posthog from 'posthog-js';
import React, { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { cn } from '@/utils/cn';

import { loginEventAtom } from '../atoms';
import { usePrivyAuth } from '../context/PrivyAuthContext';
import { classifyPrivyAuthError } from '../utils/authErrors';
import { checkEmailValidity, validateEmailRegex } from '../utils/email';
import { handleUserCreation } from '../utils/handleUserCreation';

interface LoginProps {
  redirectTo?: string;
  onSuccess?: () => void;
}

export const EmailSignIn = ({ redirectTo, onSuccess }: LoginProps) => {
  const [email, setEmail] = useState('');
  const [isEmailValid, setIsEmailValid] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [emailError, setEmailError] = useState('');

  const router = useRouter();
  const setLoginEvent = useSetAtom(loginEventAtom);
  const { ready } = usePrivy();
  const { captchaStatus, ensureFreshCaptcha, resetCaptcha } = usePrivyAuth();

  const { state, sendCode, loginWithCode } = useLoginWithEmail({
    onComplete: async ({ user, wasAlreadyAuthenticated }) => {
      onSuccess?.();
      await handleUserCreation(user.email?.address || '');
      const url = new URL(redirectTo || router.asPath, window.location.origin);
      if (redirectTo) url.searchParams.set('originUrl', router.asPath);
      router.push(url.toString());
      if (!wasAlreadyAuthenticated) {
        setLoginEvent('fresh_login');
      }
    },
  });

  // Always point to the latest sendCode closure so awaiting ensureFreshCaptcha()
  // invokes sendCode bound to the remounted Captcha state.
  const sendCodeRef = useRef(sendCode);
  sendCodeRef.current = sendCode;

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const emailInput = e.target.value.trim();
    setEmail(emailInput);
    setIsEmailValid(validateEmailRegex(emailInput));
    setEmailError('');
  };

  const handleEmailSignIn = async () => {
    if (!ready || isLoading) return;

    setIsLoading(true);
    setHasAttemptedSubmit(true);
    setEmailError('');

    if (!isEmailValid) {
      setIsLoading(false);
      setEmailError('Please enter a valid email address.');
      return;
    }

    let isValidEmail = false;
    try {
      isValidEmail = await checkEmailValidity(email);
    } catch (error) {
      setIsLoading(false);
      console.error('Error during email validation:', error);
      setEmailError(
        'An error occurred while validating your email. Please try again later.',
      );
      return;
    }

    if (!isValidEmail) {
      setIsLoading(false);
      setEmailError(
        'This email address appears to be invalid or needs to be whitelisted. Please check and try again.',
      );
      return;
    }

    posthog.capture('email OTP_auth');
    localStorage.setItem('emailForSignIn', email);

    try {
      await ensureFreshCaptcha();
      await sendCodeRef.current({ email });
      setIsLoading(false);
    } catch (error) {
      const classified = classifyPrivyAuthError(error, 'email');
      console.error('Failed to send email OTP:', error);
      posthog.capture('auth_error', {
        method: 'email',
        stage: 'send_code',
        error_code: classified.code,
        raw_message: classified.rawMessage,
        captcha_status: captchaStatus,
      });
      setIsLoading(false);
      setEmailError(classified.userMessage);
    } finally {
      // Turnstile tokens are single-use and consumed by sendCode (loginWithCode
      // does not use captcha). Remount immediately so retries or switching to
      // Google never submit a spent or errored token.
      resetCaptcha();
    }
  };

  const handleVerifyOTP = async (value: string) => {
    setIsLoading(true);
    try {
      await loginWithCode({ code: value });
    } catch (error) {
      const classified = classifyPrivyAuthError(error, 'email');
      posthog.capture('auth_error', {
        method: 'email',
        stage: 'verify_code',
        error_code: classified.code,
        raw_message: classified.rawMessage,
      });
      setEmailError(
        classified.code === 'too_many_requests'
          ? classified.userMessage
          : 'Invalid code. Please try again.',
      );
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleEmailSignIn();
    }
  };

  const isError = hasAttemptedSubmit && !isEmailValid;
  const showOTPInput = state.status === 'awaiting-code-input';

  if (showOTPInput) {
    return (
      <div className="mb-20 flex flex-col items-center gap-4">
        <h1 className="text-center text-lg font-medium text-slate-500">
          Enter OTP
        </h1>
        <InputOTP
          maxLength={6}
          onComplete={handleVerifyOTP}
          autoFocus
          inputMode="numeric"
        >
          <InputOTPGroup>
            <InputOTPSlot index={0} className="border-gray-400" />
            <InputOTPSlot index={1} className="border-gray-400" />
            <InputOTPSlot index={2} className="border-gray-400" />
            <InputOTPSlot index={3} className="border-gray-400" />
            <InputOTPSlot index={4} className="border-gray-400" />
            <InputOTPSlot index={5} className="border-gray-400" />
          </InputOTPGroup>
        </InputOTP>
        <p className="text-center text-xs text-slate-400">
          We just sent an OTP on your email <b>{email}</b>
        </p>
        {emailError && (
          <p className="mt-2 text-center text-xs leading-[0.9rem] text-red-500">
            {emailError}
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <div
        className={cn(
          'relative',
          isError && 'has-[input:invalid]:ring-red-500',
        )}
      >
        <Input
          className="h-12 border-slate-300 text-lg"
          onChange={handleEmailChange}
          onKeyDown={handleKeyDown}
          placeholder="Enter Your Email Address"
          value={email}
        />
      </div>
      <Button
        className="ph-no-capture mt-3 h-12 w-full font-medium"
        disabled={!ready || isLoading}
        onClick={handleEmailSignIn}
      >
        {isLoading ? <span>Loading...</span> : <span>Continue with Email</span>}
      </Button>
      {emailError && (
        <p className="mt-2 text-center text-xs leading-[0.9rem] text-red-500">
          {emailError}
        </p>
      )}
    </>
  );
};
