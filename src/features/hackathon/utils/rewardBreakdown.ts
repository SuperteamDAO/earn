// Some hackathons pay part of each prize in kind (e.g. a year of API access or
// devices). Their reward fields hold each place's full value, so the listing
// sidebar uses this to say how much of it is cash and what the rest is.

interface PlaceBreakdown {
  readonly cash: number;
  // In-kind items listed before the plan, e.g. devices.
  readonly extras?: { readonly label: string; readonly value: number };
  readonly inKind: string;
  readonly inKindValue: number;
}

interface RewardBreakdown {
  readonly cashToken: string;
  readonly footnote: string;
  readonly places: Readonly<Record<string, PlaceBreakdown>>;
}

// A note is one or more lines; a line is text segments, some emphasised (cash).
export type PlaceRewardNote = readonly (readonly {
  readonly text: string;
  readonly strong?: boolean;
}[])[];

const YEAR_LITE_PLAN = {
  inKind: '1-year Lite plan',
  inKindValue: 5988,
} as const;
const YEAR_ANALYST_PLAN = {
  inKind: '1-year Analyst plan',
  inKindValue: 1548,
} as const;
const HALF_YEAR_ANALYST_PLAN = {
  inKind: '6-month Analyst plan',
  inKindValue: 774,
} as const;

const SEEKER_VALUE = 500;
const seekers = (count: number) => ({
  label: `${count} ${count === 1 ? 'Seeker' : 'Seekers'}`,
  value: count * SEEKER_VALUE,
});

// A hackathon can have tracks with different prize structures; a listing gets
// the breakdown whose places match its stored prizes.
const REWARD_BREAKDOWNS = new Map<string, readonly RewardBreakdown[]>([
  [
    'long-tail',
    [
      {
        cashToken: 'USDC',
        footnote: 'Plans are Coingecko API plans.',
        places: {
          1: { cash: 3000, ...YEAR_LITE_PLAN },
          2: { cash: 2000, ...YEAR_LITE_PLAN },
          3: { cash: 1250, ...YEAR_LITE_PLAN },
          4: { cash: 0, ...YEAR_ANALYST_PLAN },
          5: { cash: 0, ...YEAR_ANALYST_PLAN },
        },
      },
      {
        cashToken: 'USDC',
        footnote: 'Plans are Coingecko API Analyst plans.',
        places: {
          1: { cash: 3000, extras: seekers(3), ...YEAR_ANALYST_PLAN },
          2: { cash: 2000, extras: seekers(2), ...YEAR_ANALYST_PLAN },
          3: { cash: 1250, extras: seekers(1), ...YEAR_ANALYST_PLAN },
          4: { cash: 0, extras: seekers(1), ...HALF_YEAR_ANALYST_PLAN },
          5: { cash: 0, extras: seekers(1), ...HALF_YEAR_ANALYST_PLAN },
        },
      },
    ],
  ],
]);

const formatUsd = (amount: number) => `$${amount.toLocaleString('en-US')}`;

const placeTotal = (place: PlaceBreakdown) =>
  place.cash + (place.extras?.value ?? 0) + place.inKindValue;

function matchesRewards(
  breakdown: RewardBreakdown,
  stored: [string, number][],
): boolean {
  return (
    stored.length === Object.keys(breakdown.places).length &&
    stored.every(([position, amount]) => {
      if (!Object.prototype.hasOwnProperty.call(breakdown.places, position)) {
        return false;
      }
      const place = breakdown.places[position];
      return place !== undefined && Number(amount) === placeTotal(place);
    })
  );
}

// Only returns a breakdown when the listing's token and stored prizes match it
// place for place, so the notes can never contradict the amounts shown beside them.
export function getRewardBreakdown(
  hackathonSlug: string | null | undefined,
  rewards: { readonly [rank: number]: number } | null | undefined,
  token: string | null | undefined,
): RewardBreakdown | undefined {
  const breakdowns = hackathonSlug
    ? REWARD_BREAKDOWNS.get(hackathonSlug)
    : undefined;
  if (!breakdowns || !rewards) return undefined;

  const stored = Object.entries(rewards);
  return breakdowns.find(
    (breakdown) =>
      token === breakdown.cashToken && matchesRewards(breakdown, stored),
  );
}

// One part per line, each with its worth, e.g.
// "**$3,000 USDC**" / "+ 3 Seekers (worth $1,500)" / "+ 1-year Analyst plan (worth $1,548)",
// or, with no cash, "1-year Analyst plan (worth $1,548)".
export function getPlaceRewardNote(
  breakdown: RewardBreakdown,
  position: string,
): PlaceRewardNote | undefined {
  if (!Object.prototype.hasOwnProperty.call(breakdown.places, position)) {
    return undefined;
  }
  const place = breakdown.places[position];
  if (!place) return undefined;

  const worth = (value: number) => `(worth ${formatUsd(value)})`;
  const lines: { text: string; strong?: boolean }[][] =
    place.cash > 0
      ? [
          [
            {
              text: `${formatUsd(place.cash)} ${breakdown.cashToken}`,
              strong: true,
            },
          ],
        ]
      : [];
  const parts = [
    ...(place.extras
      ? [`${place.extras.label} ${worth(place.extras.value)}`]
      : []),
    `${place.inKind} ${worth(place.inKindValue)}`,
  ];
  for (const part of parts) {
    lines.push([{ text: lines.length > 0 ? `+ ${part}` : part }]);
  }
  return lines;
}
