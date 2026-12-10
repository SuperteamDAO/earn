import { type PrivyClientConfig, PrivyProvider } from '@privy-io/react-auth';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type Session } from 'next-auth';
import { SessionProvider } from 'next-auth/react';
import { useMemo, useState } from 'react';

import { ExternalLinkDialogProvider } from '@/components/shared/ExternalLinkDialogProvider';

import { PrivyAuthProvider } from '@/features/auth/context/PrivyAuthContext';

// Privy's runtime supports `config.headless` (untyped in PrivyClientConfig) to
// suppress its internal root <Captcha /> so PrivyAuthProvider owns the single
// root <Captcha /> instance and can cleanly remount it after consumed/errored
// Turnstile tokens.
type PrivyHeadlessConfig = PrivyClientConfig & { headless?: boolean };

export default function Providers({
  children,
  session,
}: {
  children: React.ReactNode;
  session?: Session | null;
}) {
  // A short staleTime stops every mount, focus and SSR-hydrated query from
  // refetching immediately; mutations still invalidate explicitly.
  const [queryClient] = useState(
    () =>
      new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } }),
  );

  const privyConfig = useMemo<PrivyHeadlessConfig>(
    () => ({
      headless: true,
      loginMethods: ['email', 'google'],
      solana: {
        rpcs: {
          'solana:mainnet': {
            rpc: createSolanaRpc(`https://${process.env.NEXT_PUBLIC_RPC_URL}`),
            rpcSubscriptions: createSolanaRpcSubscriptions(
              `${process.env.NEXT_PUBLIC_RPC_WS_URL}`,
            ),
          },
        },
      },
    }),
    [],
  );

  return (
    <SessionProvider session={session}>
      <PrivyProvider
        config={privyConfig}
        appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID!}
      >
        <QueryClientProvider client={queryClient}>
          <ExternalLinkDialogProvider>
            <PrivyAuthProvider>{children}</PrivyAuthProvider>
          </ExternalLinkDialogProvider>
        </QueryClientProvider>
      </PrivyProvider>
    </SessionProvider>
  );
}
