import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { useUpdateUser, useUser } from '@/store/user';

import { getSponsorMismatchId } from '../utils/listingLoadError';

interface UseAutoSwitchSponsorOptions {
  error: unknown;
}

// One automatic switch per sponsor per tab inside this window. Two tabs on
// listings of different sponsors would otherwise keep switching the shared
// currentSponsorId back and forth, each reloading.
const AUTO_SWITCH_STORAGE_KEY = 'sponsor-dashboard:last-auto-switch';
const AUTO_SWITCH_COOLDOWN_MS = 60_000;

const readLastSwitch = (): unknown => {
  const raw = window.sessionStorage.getItem(AUTO_SWITCH_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

// Storage that can't be read or written fails closed (manual switch only),
// so a blocked sessionStorage can never turn into a reload loop.
const canAutoSwitchTo = (sponsorId: string): boolean => {
  try {
    const last = readLastSwitch() as { sponsorId?: unknown; at?: unknown };
    return !(
      last?.sponsorId === sponsorId &&
      typeof last.at === 'number' &&
      Date.now() - last.at < AUTO_SWITCH_COOLDOWN_MS
    );
  } catch {
    return false;
  }
};

const recordSwitchAttempt = (sponsorId: string): boolean => {
  try {
    window.sessionStorage.setItem(
      AUTO_SWITCH_STORAGE_KEY,
      JSON.stringify({ sponsorId, at: Date.now() }),
    );
    return true;
  } catch {
    return false;
  }
};

export function useAutoSwitchSponsor({ error }: UseAutoSwitchSponsorOptions) {
  const { user } = useUser();
  const { mutateAsync: updateUser } = useUpdateUser();
  const [isSwitching, setIsSwitching] = useState(false);
  const [isAutoSwitchUnavailable, setIsAutoSwitchUnavailable] = useState(false);

  // The server only sends a sponsorId it has checked the user can access.
  // It is the source of truth even when this tab's cached user already shows
  // that sponsor (another tab may have switched it since).
  const targetSponsorId = getSponsorMismatchId(error);
  const isKnownSponsor =
    !!targetSponsorId &&
    !!user &&
    (user.role === 'GOD' ||
      (user.UserSponsors ?? []).some(
        (membership) => membership.sponsorId === targetSponsorId,
      ));
  const willAutoSwitch =
    !!targetSponsorId &&
    isKnownSponsor &&
    !isAutoSwitchUnavailable &&
    canAutoSwitchTo(targetSponsorId);

  const switchSponsor = useCallback(
    async (sponsorId: string) => {
      setIsSwitching(true);
      toast.loading('Incorrect sponsor, switching to correct one', {
        id: 'sponsor-switch',
      });

      try {
        await updateUser({ currentSponsorId: sponsorId });
        toast.success('Switched to the correct sponsor', {
          id: 'sponsor-switch',
        });
        window.location.reload();
      } catch (switchError) {
        toast.error('Failed to switch sponsor', { id: 'sponsor-switch' });
        console.error('Failed to auto-switch sponsor:', switchError);
        setIsSwitching(false);
      }
    },
    [updateUser],
  );

  // Syncs the server's currentSponsorId with the listing being opened.
  useEffect(() => {
    if (!targetSponsorId || !willAutoSwitch || isSwitching) return;
    // Re-read storage: a duplicate effect run must not switch twice.
    if (!canAutoSwitchTo(targetSponsorId)) return;
    if (!recordSwitchAttempt(targetSponsorId)) {
      setIsAutoSwitchUnavailable(true);
      return;
    }
    void switchSponsor(targetSponsorId);
  }, [targetSponsorId, willAutoSwitch, isSwitching, switchSponsor]);

  return {
    isSwitching: isSwitching || willAutoSwitch,
    // Manual fallback, e.g. after an automatic switch was already tried.
    switchSponsor: targetSponsorId
      ? () => {
          recordSwitchAttempt(targetSponsorId);
          void switchSponsor(targetSponsorId);
        }
      : undefined,
  };
}
