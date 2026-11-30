// Some hackathons pay part of each prize in kind (e.g. a year of API access).
// Their reward fields hold each place's full value, so the listing sidebar uses
// this to say how much of it is cash and what the rest is.

interface PlaceBreakdown {
  readonly cash?: number;
  readonly inKind: string;
}

interface RewardBreakdown {
  readonly cashToken: string;
  readonly inKindSummary: string;
  readonly places: Readonly<Record<number, PlaceBreakdown>>;
}

const LITE_PLAN = '1-year CoinGecko API Lite plan';
const ANALYST_PLAN = '1-year CoinGecko API Analyst plan';

const REWARD_BREAKDOWNS: Readonly<Record<string, RewardBreakdown>> = {
  'long-tail': {
    cashToken: 'USDC',
    inKindSummary: '1-year CoinGecko API plans',
    places: {
      1: { cash: 3000, inKind: LITE_PLAN },
      2: { cash: 2000, inKind: LITE_PLAN },
      3: { cash: 1250, inKind: LITE_PLAN },
      4: { inKind: ANALYST_PLAN },
      5: { inKind: ANALYST_PLAN },
    },
  },
};

const formatUsd = (amount: number) => `$${amount.toLocaleString('en-US')}`;

export function getRewardBreakdown(
  hackathonSlug: string | null | undefined,
): RewardBreakdown | undefined {
  return hackathonSlug ? REWARD_BREAKDOWNS[hackathonSlug] : undefined;
}

export function getTotalRewardNote(breakdown: RewardBreakdown): string {
  const cash = Object.values(breakdown.places).reduce(
    (sum, place) => sum + (place.cash ?? 0),
    0,
  );
  return `${formatUsd(cash)} in ${breakdown.cashToken} + ${breakdown.inKindSummary}`;
}

export function getPlaceRewardNotes(
  breakdown: RewardBreakdown,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(breakdown.places).map(([position, place]) => [
      position,
      place.cash
        ? `${formatUsd(place.cash)} ${breakdown.cashToken} + ${place.inKind}`
        : `${place.inKind}, no cash`,
    ]),
  );
}
