import AiOutlineWarning from '@/components/icons/AiOutlineWarning';
import { Button } from '@/components/ui/button';

interface DashboardUserLoadErrorProps {
  readonly onRetry: () => void;
  readonly isRetrying: boolean;
}

// Shown when /api/user/ fails (for example a firewall rate-limit deny), which
// would otherwise leave the dashboard blank with no way to recover.
export function DashboardUserLoadError({
  onRetry,
  isRetrying,
}: DashboardUserLoadErrorProps) {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center px-4">
      <div className="flex max-w-md flex-col items-center text-center">
        <AiOutlineWarning size={64} className="text-slate-400" />
        <p className="mt-3 text-lg font-semibold text-slate-600">
          Couldn&apos;t load your account
        </p>
        <p className="mt-1 text-sm text-slate-500">
          This is usually temporary, for example when many dashboard tabs open
          at once. Wait a moment, then try again.
        </p>
        <Button className="mt-5" onClick={onRetry} disabled={isRetrying}>
          {isRetrying ? 'Retrying…' : 'Try again'}
        </Button>
      </div>
    </div>
  );
}
