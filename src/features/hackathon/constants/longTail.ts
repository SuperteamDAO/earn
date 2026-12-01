const ASSET_BASE = '/assets/hackathon/long-tail';

// Shared look for the Long Tail promos (home carousel, sidebar), taken from
// the hackathon landing page at /earn/hackathon/long-tail.
export const LONG_TAIL = {
  href: '/earn/hackathon/long-tail',
  deadlineLabel: '15 Dec',
  cubes: `${ASSET_BASE}/cubes.webp`,
  coingeckoApiLogo: `${ASSET_BASE}/coingecko-api.svg`,
  superteamLogo: `${ASSET_BASE}/superteam.svg`,
  paper: '#FBF9F7',
  green: '#4BCC00',
  gridBackground:
    'linear-gradient(#F1EEEA 1px, transparent 1px), linear-gradient(90deg, #F1EEEA 1px, transparent 1px)',
} as const;
