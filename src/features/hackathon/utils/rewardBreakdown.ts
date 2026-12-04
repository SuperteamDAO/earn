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
  // Stacked notes put each part of a prize on its own line with its worth;
  // otherwise the parts share one line.
  readonly stacked?: boolean;
  readonly places: Readonly<Record<string, PlaceBreakdown>>;
}

// A note is one or more lines; a line is text segments, some emphasised (cash).
export type PlaceRewardNote = readonly (readonly {
  readonly text: string;
  readonly strong?: boolean;
}[])[];

const LITE_PLAN = { inKind: 'Lite plan', inKindValue: 5988 } as const;
const ANALYST_PLAN = { inKind: 'Analyst plan', inKindValue: 1548 } as const;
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
        footnote: 'Both are 1-year Coingecko API plans.',
        places: {
          1: { cash: 3000, ...LITE_PLAN },
          2: { cash: 2000, ...LITE_PLAN },
          3: { cash: 1250, ...LITE_PLAN },
          4: { cash: 0, ...ANALYST_PLAN },
          5: { cash: 0, ...ANALYST_PLAN },
        },
      },
      {
        cashToken: 'USDC',
        footnote: 'Plans are Coingecko API Analyst plans.',
        stacked: true,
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

// Inline, e.g. "**$3,000 USDC** + Lite plan (worth $5,988)" or
// "Analyst plan only (worth $1,548)". Stacked, one part per line, e.g.
// "**$3,000 USDC**" / "+ 3 Seekers (worth $1,500)" / "+ 1-year Analyst plan (worth $1,548)".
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
  const cash =
    place.cash > 0
      ? {
          text: `${formatUsd(place.cash)} ${breakdown.cashToken}`,
          strong: true,
        }
      : undefined;

  if (breakdown.stacked) {
    const parts = [
      ...(place.extras
        ? [`${place.extras.label} ${worth(place.extras.value)}`]
        : []),
      `${place.inKind} ${worth(place.inKindValue)}`,
    ];
    const lines: { text: string; strong?: boolean }[][] = cash ? [[cash]] : [];
    parts.forEach((part, index) => {
      const joined = lines.length > 0 || index > 0 ? `+ ${part}` : part;
      lines.push([{ text: joined }]);
    });
    return lines;
  }

  // Non-breaking spaces keep the plan and its worth together if the line wraps.
  const keepTogether = (text: string) => text.replaceAll(' ', '\u00a0');
  if (cash) {
    return [
      [
        cash,
        {
          text: ` + ${keepTogether(`${place.inKind} ${worth(place.inKindValue)}`)}`,
        },
      ],
    ];
  }
  return [
    [
      {
        text: keepTogether(`${place.inKind} only ${worth(place.inKindValue)}`),
      },
    ],
  ];
}
