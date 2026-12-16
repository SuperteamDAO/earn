import Link from 'next/link';

import AiOutlineWarning from '@/components/icons/AiOutlineWarning';
import { Button } from '@/components/ui/button';

import { type ListingLoadError } from '../utils/listingLoadError';

interface ListingLoadErrorStateProps {
  readonly error: ListingLoadError;
  readonly resource?: 'listing' | 'submissions';
  readonly backHref: string;
  readonly onRetry: () => void;
  readonly isRetrying: boolean;
  readonly onSwitchSponsor?: () => void;
}

const getCopy = (
  error: ListingLoadError,
  resource: 'listing' | 'submissions',
): { title: string; message: string } => {
  switch (error.type) {
    case 'sponsor-mismatch':
      return {
        title: 'This listing belongs to another sponsor profile',
        message:
          'Your active sponsor profile may have been changed in another tab. Switch to view this listing.',
      };
    case 'sponsor-changed':
      return {
        title: 'Your active sponsor changed',
        message:
          'Reload this page to check the sponsor profile for this listing.',
      };
    case 'access-denied':
      return {
        title: 'This listing does not belong to you',
        message:
          'It is not part of your current sponsor profile. Go back to your listings or switch sponsor profiles from the sidebar.',
      };
    case 'not-found':
      return {
        title: 'Listing not found',
        message: 'This listing may have been deleted or its link changed.',
      };
    case 'rate-limited':
      return {
        title: 'Too many requests',
        message:
          'Too many dashboard requests were made in a short time. Wait a minute, then try again.',
      };
    case 'unavailable':
      return {
        title: `Couldn't load ${resource === 'submissions' ? 'submissions' : 'this listing'}`,
        message:
          'This is usually temporary, for example when many dashboard tabs open at once. Wait a moment, then try again.',
      };
  }
};

export function ListingLoadErrorState({
  error,
  resource = 'listing',
  backHref,
  onRetry,
  isRetrying,
  onSwitchSponsor,
}: ListingLoadErrorStateProps) {
  const { title, message } = getCopy(error, resource);
  const canRetry =
    error.type === 'rate-limited' || error.type === 'unavailable';
  const canSwitch = error.type === 'sponsor-mismatch' && !!onSwitchSponsor;

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center px-4">
      <div className="flex max-w-md flex-col items-center text-center">
        <AiOutlineWarning size={64} className="text-slate-400" />
        <p className="mt-3 text-lg font-semibold text-slate-600">{title}</p>
        <p className="mt-1 text-sm text-slate-500">{message}</p>
        <div className="mt-5 flex items-center gap-3">
          {error.type === 'sponsor-changed' && (
            <Button onClick={() => window.location.reload()}>
              Reload page
            </Button>
          )}
          {canRetry && (
            <Button onClick={onRetry} disabled={isRetrying}>
              {isRetrying ? 'Retrying…' : 'Try again'}
            </Button>
          )}
          {canSwitch && (
            <Button onClick={onSwitchSponsor}>Switch sponsor profile</Button>
          )}
          <Button asChild variant="outline" className="text-slate-500">
            <Link href={backHref}>Back to listings</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
