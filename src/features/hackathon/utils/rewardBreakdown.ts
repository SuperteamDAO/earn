// Some hackathons pay part of each prize in kind (e.g. a year of API access).
// Their reward fields hold each place's full value, so the listing sidebar uses
// this to say how much of it is cash and what the rest is.

interface PlaceBreakdown {
  readonly cash: number;
  readonly inKind: string;
  readonly inKindValue: number;
}

interface RewardBreakdown {
  readonly cashToken: string;
  readonly footnote: string;
  readonly places: Readonly<Record<string, PlaceBreakdown>>;
}

export interface PlaceRewardNote {
  readonly cash?: string;
  readonly rest: string;
}

const LITE_PLAN = { inKind: 'Lite plan', inKindValue: 5988 } as const;
const ANALYST_PLAN = { inKind: 'Analyst plan', inKindValue: 1548 } as const;

const REWARD_BREAKDOWNS = new Map<string, RewardBreakdown>([
  [
    'long-tail',
    {
      cashToken: 'USDC',
      footnote: 'Both are 1-year CoinGecko API plans.',
      places: {
        1: { cash: 3000, ...LITE_PLAN },
        2: { cash: 2000, ...LITE_PLAN },
        3: { cash: 1250, ...LITE_PLAN },
        4: { cash: 0, ...ANALYST_PLAN },
        5: { cash: 0, ...ANALYST_PLAN },
      },
    },
  ],
]);

const formatUsd = (amount: number) => `$${amount.toLocaleString('en-US')}`;

// Only returns a breakdown when the listing's token and stored prizes match it
// place for place, so the notes can never contradict the amounts shown beside them.
export function getRewardBreakdown(
  hackathonSlug: string | null | undefined,
  rewards: { readonly [rank: number]: number } | null | undefined,
  token: string | null | undefined,
): RewardBreakdown | undefined {
  const breakdown = hackathonSlug
    ? REWARD_BREAKDOWNS.get(hackathonSlug)
    : undefined;
  if (!breakdown || !rewards || token !== breakdown.cashToken) {
    return undefined;
  }

  const stored = Object.entries(rewards);
  const matches =
    stored.length === Object.keys(breakdown.places).length &&
    stored.every(([position, amount]) => {
      if (!Object.prototype.hasOwnProperty.call(breakdown.places, position)) {
        return false;
      }
      const place = breakdown.places[position];
      return (
        place !== undefined && Number(amount) === place.cash + place.inKindValue
      );
    });

  return matches ? breakdown : undefined;
}

// e.g. { cash: '$3,000 USDC', rest: '+ Lite plan (worth $5,988)' }
// or   { rest: 'Analyst plan only (worth $1,548)' }
export function getPlaceRewardNote(
  breakdown: RewardBreakdown,
  position: string,
): PlaceRewardNote | undefined {
  if (!Object.prototype.hasOwnProperty.call(breakdown.places, position)) {
    return undefined;
  }
  const place = breakdown.places[position];
  if (!place) return undefined;
  const worth = `(worth ${formatUsd(place.inKindValue)})`;
  return place.cash > 0
    ? {
        cash: `${formatUsd(place.cash)} ${breakdown.cashToken}`,
        rest: `+ ${place.inKind} ${worth}`,
      }
    : { rest: `${place.inKind} only ${worth}` };
}
