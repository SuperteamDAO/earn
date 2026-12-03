import { createHash } from 'crypto';

/**
 * The announced result of a listing as a canonical record with a SHA-256 hash:
 * which submission won which position and for how much. Stored when the
 * sponsor announces, so the result can later be checked against the reward
 * payments without trusting a later copy of the database.
 *
 * Only ids, positions and amounts go in: no names, emails or wallet details.
 */
export const WINNERS_RECORD_VERSION = 'earn-winners-record-v1';

export type WinnersRecord = {
  version: typeof WINNERS_RECORD_VERSION;
  listingId: string;
  token: string | null;
  announcedAt: string;
  winners: Array<{
    submissionId: string;
    userId: string;
    position: number | null;
    reward: number | null;
  }>;
};

/** JSON with object keys sorted at every level, so equal records hash equally. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function buildWinnersRecord(input: {
  listingId: string;
  token: string | null | undefined;
  announcedAt: string;
  rewards: Record<string, number> | null | undefined;
  winners: Array<{ id: string; userId: string; winnerPosition: number | null }>;
}): { record: WinnersRecord; hash: string } {
  // Every winner goes in, including one without a numeric position (only
  // reachable through a direct API call), so the hash commits to the full set.
  const winners = input.winners
    .map((w) => ({
      submissionId: w.id,
      userId: w.userId,
      position: typeof w.winnerPosition === 'number' ? w.winnerPosition : null,
      reward:
        typeof w.winnerPosition === 'number'
          ? (input.rewards?.[String(w.winnerPosition)] ?? null)
          : null,
    }))
    .sort(
      (a, b) =>
        (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
        a.submissionId.localeCompare(b.submissionId),
    );

  const record: WinnersRecord = {
    version: WINNERS_RECORD_VERSION,
    listingId: input.listingId,
    token: input.token ?? null,
    announcedAt: input.announcedAt,
    winners,
  };
  const hash = createHash('sha256').update(canonicalJson(record)).digest('hex');
  return { record, hash };
}
