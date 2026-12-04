import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  CandlestickChart,
  type LucideIcon,
  Smartphone,
  SmartphoneNfc,
} from 'lucide-react';
import type { GetServerSideProps } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Countdown from 'react-countdown';

import { CountDownRenderer } from '@/components/shared/countdownRenderer';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { type TrackProps } from '@/interface/hackathon';
import { Default } from '@/layouts/Default';
import { Meta } from '@/layouts/Meta';
import { domPurify } from '@/lib/domPurify';
import { prisma } from '@/prisma';
import { type HackathonGetPayload } from '@/prisma/models/Hackathon';
import { trackDataQuery } from '@/queries/hackathon';
import { cn } from '@/utils/cn';
import { dayjs } from '@/utils/dayjs';
import { getURL } from '@/utils/validUrl';

type Hackathon = HackathonGetPayload<{
  include: {
    Sponsor: true;
  };
}>;

const SLUG = 'long-tail';
const ASSET_BASE = '/assets/hackathon/long-tail';
const OG_IMAGE = `${getURL()}assets/hackathon/long-tail/og.png`;

const ACCESS_FORM_URL = 'https://tally.so/r/4arjxO';
const TELEGRAM_URL = 'https://t.me/+uEoXo_kXpe84NjM9';
const BUILDER_KIT_URL = 'https://faint-thicket-5vqq.here.now/';

// Coingecko brand palette (brand.coingecko.com/visual-identity/color),
// plus the paper, grid and prize yellow from the Long Tail key visual.
const PAPER = '#FBF9F7';
const GRID = '#F1EEEA';
const GECKO_GREEN = '#4BCC00';
const GECKO_INK = '#19412D';
const PRIZE_YELLOW = '#FFD900';

type HackathonPhase = 'upcoming' | 'open' | 'judging' | 'announced';

function getPhase(
  now: dayjs.Dayjs,
  start: string | Date,
  deadline: string | Date,
  announce: string | Date,
): HackathonPhase {
  if (now.isBefore(dayjs(start))) return 'upcoming';
  if (now.isBefore(dayjs(deadline))) return 'open';
  if (now.isBefore(dayjs(announce))) return 'judging';
  return 'announced';
}

// Status depends on the viewer's clock, so it is only known after mount.
function usePhase(
  start: string | Date,
  deadline: string | Date,
  announce: string | Date,
) {
  const [phase, setPhase] = useState<HackathonPhase | null>(null);

  useEffect(() => {
    const update = () => setPhase(getPhase(dayjs(), start, deadline, announce));
    update();
    const intervalId = window.setInterval(update, 1000);
    return () => window.clearInterval(intervalId);
  }, [start, deadline, announce]);

  return phase;
}

export default function LongTail({ hackathon }: { hackathon: Hackathon }) {
  if (!hackathon.startDate || !hackathon.deadline) {
    throw new Error('Start Date and deadline missing');
  }

  const startDate = hackathon.startDate;
  const deadline = hackathon.deadline;
  const announceDate =
    hackathon.announceDate ?? dayjs.utc('2026-12-22').toISOString();

  const { data: trackData } = useQuery(trackDataQuery(SLUG));

  return (
    <Default
      className="bg-white"
      meta={
        <>
          <meta name="twitter:image" content={OG_IMAGE} />
          <Meta
            title="Long Tail: a Coingecko API Hackathon on Solana | Superteam Earn"
            description="From Bitcoin to tokenized stocks: build on Solana with data that covers the long tail. $125,000+ in prizes across five tracks."
            canonical="https://superteam.fun/earn/hackathon/long-tail/"
            og={OG_IMAGE}
          />
        </>
      }
    >
      <Hero
        startDate={startDate}
        deadline={deadline}
        announceDate={announceDate}
      />
      <main className="mx-auto mt-12 mb-20 w-full max-w-[41rem] px-4 sm:mt-14">
        <PrizeSummary />
        <Tracks tracks={trackData} />
        <FAQs />
      </main>
    </Default>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function GridBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage: `linear-gradient(${GRID} 2px, transparent 2px), linear-gradient(90deg, ${GRID} 2px, transparent 2px)`,
        backgroundSize: '60px 60px',
        backgroundPosition: 'center top',
        maskImage:
          'linear-gradient(to bottom, black 0%, black 75%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to bottom, black 0%, black 75%, transparent 100%)',
      }}
    />
  );
}

function Lockup({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center justify-center gap-3 sm:gap-4',
        className,
      )}
    >
      <img
        src={`${ASSET_BASE}/coingecko-api.svg`}
        alt="Coingecko API"
        width={1000}
        height={182}
        className="h-7 w-auto sm:h-9"
      />
      <span className="text-lg text-[#64748B] sm:text-xl" aria-hidden="true">
        ×
      </span>
      <span className="sr-only">and</span>
      <img
        src={`${ASSET_BASE}/superteam.svg`}
        alt="Superteam"
        width={200}
        height={32}
        className="h-[1.3rem] w-auto sm:h-[1.65rem]"
      />
    </div>
  );
}

function Hero({
  startDate,
  deadline,
  announceDate,
}: {
  startDate: string | Date;
  deadline: string | Date;
  announceDate: string | Date;
}) {
  const buildWindow = `${dayjs.utc(startDate).format('D')}–${dayjs
    .utc(deadline)
    .format('D MMM')}`;
  const results = dayjs.utc(announceDate).format('D MMM');

  return (
    <section
      className="relative overflow-hidden border-b border-[#EFF2F5]"
      style={{ backgroundColor: PAPER }}
    >
      <GridBackdrop />
      <div className="relative mx-auto flex max-w-6xl flex-col items-center px-4 pt-10 pb-14 text-center sm:px-6 sm:pt-14 md:pb-16">
        <Lockup />

        <h1 className="mt-8 flex flex-col items-center gap-3 sm:mt-10 md:flex-row md:items-stretch md:gap-7">
          <span className="text-[4.25rem] leading-[1] font-bold tracking-[-0.02em] sm:text-[6rem] lg:text-[7.5rem]">
            Long Tail
          </span>
          <span
            aria-hidden="true"
            className="hidden w-[3px] self-stretch bg-[#0D1217] md:block"
          />
          <span className="text-2xl leading-[1.1] font-bold tracking-[-0.01em] sm:text-3xl md:self-center md:text-left md:text-[2.75rem] lg:text-[3.25rem]">
            A Solana <br className="hidden md:block" />
            Hackathon
          </span>
        </h1>

        <p className="mt-6 max-w-[36rem] text-base leading-[1.5] text-balance text-[#475569] sm:text-lg">
          From Bitcoin to tokenized stocks: build on Solana with data that
          covers the long tail.
        </p>

        <CubeFigure />

        <div className="mt-2 grid w-full max-w-[46rem] grid-cols-2 items-center gap-3 md:grid-cols-[1fr_1.6fr_1fr] md:gap-6">
          <KeyFact
            label="Build window"
            value={buildWindow}
            className="order-2 md:order-1 md:justify-self-end md:text-left"
          />
          <div
            className="order-1 col-span-2 rounded-xl px-6 py-4 md:order-2 md:col-span-1"
            style={{ backgroundColor: PRIZE_YELLOW }}
          >
            <p className="font-mono text-xs text-[#0D1217]/75 sm:text-sm">
              Prize pool worth
            </p>
            <p className="font-mono text-3xl font-bold tracking-[-0.03em] tabular-nums sm:text-4xl">
              $125,000+
            </p>
          </div>
          <KeyFact
            label="Results"
            value={results}
            className="order-3 md:justify-self-start md:text-left"
          />
        </div>

        <p className="mt-4 max-w-[36rem] text-sm text-[#64748B]">
          $31,250 in USDC, Coingecko API plans worth $90,432 and 8 Seeker
          phones, across five tracks and 25 winners.
        </p>

        <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
          <a
            href={ACCESS_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-[#0D1217] transition-colors hover:brightness-95 focus-visible:ring-2 focus-visible:ring-[#0D1217] focus-visible:ring-offset-2 focus-visible:outline-none sm:w-auto sm:text-base"
            style={{ backgroundColor: GECKO_GREEN }}
          >
            Claim free Analyst API access
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
          <a
            href="#tracks-section"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-5 text-sm font-semibold text-[#0D1217] transition-colors hover:bg-[#F8FAFC] focus-visible:ring-2 focus-visible:ring-[#0D1217] focus-visible:ring-offset-2 focus-visible:outline-none sm:w-auto sm:text-base"
          >
            Explore the tracks
            <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </div>

        <StatusLine
          startDate={startDate}
          deadline={deadline}
          announceDate={announceDate}
        />
      </div>
    </section>
  );
}

function KeyFact({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1 px-2 py-2', className)}>
      <span className="font-mono text-xs text-[#64748B] sm:text-sm">
        {label}
      </span>
      <span className="font-mono text-xl font-semibold tabular-nums sm:text-2xl">
        {value}
      </span>
    </div>
  );
}

const CALLOUTS = [
  {
    text: ['21,000+ coins', '51M+ tokens'],
    position: 'top-[12%] right-[calc(50%+11rem)]',
    side: 'left',
  },
  {
    text: ['Solana', 'infrastructure'],
    position: 'top-[12%] left-[calc(50%+11rem)]',
    side: 'right',
  },
  {
    text: ['Your idea'],
    position: 'top-[62%] right-[calc(50%+12rem)]',
    side: 'left',
  },
  {
    text: ['A product', 'onchain'],
    position: 'top-[62%] left-[calc(50%+12rem)]',
    side: 'right',
  },
] as const;

function CubeFigure() {
  return (
    <div className="relative mt-6 w-full max-w-[52rem] md:mt-4">
      <Image
        src={`${ASSET_BASE}/cubes.webp`}
        alt="A Coingecko cube and a Solana cube side by side"
        width={747}
        height={597}
        priority
        sizes="(min-width: 768px) 22rem, 16rem"
        className="mx-auto h-auto w-[16rem] sm:w-[19rem] md:w-[22rem]"
      />
      {CALLOUTS.map((callout) => (
        <div
          key={callout.text.join(' ')}
          aria-hidden="true"
          className={cn(
            'absolute hidden items-center gap-3 font-mono text-sm text-[#0D1217] md:flex lg:text-base',
            callout.position,
            callout.side === 'right' && 'flex-row-reverse',
          )}
        >
          <span
            className={cn(
              'leading-[1.4] whitespace-nowrap',
              callout.side === 'left' ? 'text-right' : 'text-left',
            )}
          >
            {callout.text.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </span>
          <span className="h-px w-10 bg-[#CBD5E1] lg:w-16" />
        </div>
      ))}
    </div>
  );
}

function StatusLine({
  startDate,
  deadline,
  announceDate,
}: {
  startDate: string | Date;
  deadline: string | Date;
  announceDate: string | Date;
}) {
  const phase = usePhase(startDate, deadline, announceDate);

  const dotColor =
    phase === 'open'
      ? GECKO_GREEN
      : phase === 'upcoming'
        ? '#F59E0B'
        : '#94A3B8';

  return (
    <p
      className="mt-6 inline-flex min-h-8 items-center gap-2 rounded-full border border-[#E2E8F0] bg-white/80 px-4 py-1.5 font-mono text-xs text-[#334155] tabular-nums sm:text-sm"
      aria-live="polite"
    >
      <span
        className={cn(
          'size-2 rounded-full',
          phase === 'open' && 'animate-pulse motion-reduce:animate-none',
        )}
        style={{ backgroundColor: phase ? dotColor : 'transparent' }}
        aria-hidden="true"
      />
      {phase === null && <span className="invisible">Loading status</span>}
      {phase === 'upcoming' && (
        <>
          Submissions open in{' '}
          <Countdown
            date={dayjs.utc(startDate).toDate()}
            renderer={CountDownRenderer}
          />
        </>
      )}
      {phase === 'open' && (
        <>
          Submissions close in{' '}
          <Countdown
            date={dayjs.utc(deadline).toDate()}
            renderer={CountDownRenderer}
          />
        </>
      )}
      {phase === 'judging' &&
        `Submissions closed. Winners announced ${dayjs
          .utc(announceDate)
          .format('D MMM')}`}
      {phase === 'announced' && 'Winners announced'}
    </p>
  );
}

function PrizeSummary() {
  return (
    <section className="flex flex-col gap-1 overflow-hidden text-[#0D1217]">
      <div className="flex items-center justify-between rounded-md bg-[#4BCC0017] px-5 py-4">
        <p className="text-2xl font-extrabold">
          $125,000+{' '}
          <span className="text-xl font-medium text-[#0D1217]/60">USD</span>
        </p>
        <p className="text-sm font-semibold">Prize Pool</p>
      </div>
      <div className="rounded-md bg-[#4BCC0017] px-5 py-4 text-[14px] leading-relaxed font-medium text-[#334155]">
        A two-week Solana hackathon by Coingecko API and Superteam. $31,250 in
        USDC, Coingecko API plans worth $90,432 and 8 Seeker phones, across five
        tracks and 25 winners. Every registered builder gets free Analyst plan
        access:{' '}
        <a
          href={ACCESS_FORM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#19412D] underline decoration-[#4BCC00] decoration-2 underline-offset-2"
        >
          claim it here
        </a>
        .
      </div>
    </section>
  );
}

function Tracks({ tracks }: { tracks: TrackProps[] | undefined }) {
  return (
    <section id="tracks-section" className="mt-8 scroll-mt-20">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-base font-medium text-[#626262]">
          Submission Tracks
        </h2>
        <span className="text-sm text-slate-500">5 winners per track</span>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {tracks?.map((track) => (
          <LongTailTrackCard key={track.slug} track={track} />
        ))}
      </div>
    </section>
  );
}

interface TrackMeta {
  icon: LucideIcon;
  // A partner's mark shown in place of the icon.
  logo?: { src: string; alt: string };
  // Non-cash parts of the prize, shown as chips after the cash token.
  prizeParts?: string[];
}

const TRACK_META: (TrackMeta & { match: RegExp })[] = [
  {
    match: /seeker/i,
    icon: SmartphoneNfc,
    logo: {
      src: `${ASSET_BASE}/solana-mobile-mark.png`,
      alt: 'Solana Mobile',
    },
    prizeParts: ['Seekers', 'API plans'],
  },
  {
    match: /consumer/i,
    icon: Smartphone,
  },
  {
    match: /agent/i,
    icon: Bot,
  },
  {
    match: /trading|financial/i,
    icon: CandlestickChart,
  },
  {
    match: /analytics|media/i,
    icon: BarChart3,
  },
];

const DEFAULT_TRACK_META: TrackMeta = {
  icon: BarChart3,
};

function getTrackMeta(title: string) {
  return (
    TRACK_META.find((track) => track.match.test(title)) ?? DEFAULT_TRACK_META
  );
}

// Listing titles repeat the hackathon and data source; the card drops both.
function getShortTrackTitle(title: string) {
  return title
    .replace(/^Long Tail:\s*/i, '')
    .replace(/\s+with Coingecko Data$/i, '');
}

function LongTailTrackCard({ track }: { track: TrackProps }) {
  const {
    icon: Icon,
    logo,
    prizeParts = ['API plans'],
  } = getTrackMeta(track.title);
  const prizeChips = [track.token, ...prizeParts].filter(Boolean);

  return (
    <Link
      href={`/earn/listing/${track.slug}`}
      className="flex flex-col justify-between gap-4 rounded-lg border border-slate-200 p-3 transition-colors focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 focus-visible:outline-none md:p-4 [@media(hover:hover)]:hover:border-slate-300"
    >
      <div className="flex items-center gap-3">
        <div
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded md:size-14"
          style={{ backgroundColor: '#4BCC0018', color: GECKO_INK }}
        >
          {logo ? (
            <img
              src={logo.src}
              alt={logo.alt}
              width={194}
              height={164}
              className="h-5 w-auto md:h-6"
            />
          ) : (
            <Icon className="size-6" strokeWidth={1.75} />
          )}
        </div>
        <div className="flex flex-col">
          <h3 className="line-clamp-2 text-sm font-medium text-slate-900 md:text-base">
            {getShortTrackTitle(track.title)}
          </h3>
          <span className="text-sm text-slate-500 md:text-base">
            {track.sponsor.name}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <ul
          aria-label="Prizes include"
          className="flex min-w-0 flex-wrap gap-1"
        >
          {prizeChips.map((chip) => (
            <li
              key={chip}
              className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600"
            >
              {chip}
            </li>
          ))}
        </ul>
        <span className="shrink-0 text-sm font-semibold text-slate-700 md:text-base">
          $
          {track.rewardAmount?.toLocaleString('en-US', {
            maximumFractionDigits: 0,
          })}
        </span>
      </div>
    </Link>
  );
}

const LINK = (href: string, text: string) =>
  `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

const faqs: { question: string; answer: string }[] = [
  {
    question: 'Why is it called Long Tail?',
    answer:
      'Most assets sit beyond the top 100 coins: millions of onchain tokens and pools, plus tokenized stocks, ETFs and commodities that now trade onchain. Coingecko API covers that whole range, so you can build for the assets people actually hold and trade. And yes, geckos have long tails too.',
  },
  {
    question: 'Who can take part?',
    answer:
      'Anyone, as an individual or a team. AI tools can help you build, but a real person must own the entry and receive the prize.',
  },
  {
    question: 'What API access do I get?',
    answer: `Every registered builder gets a complimentary Coingecko API key with Analyst plan access, free until 31 Dec. Fill in the ${LINK(ACCESS_FORM_URL, 'access form')} by 12 Dec and we'll email you your key.`,
  },
  {
    question: 'Can I enter more than one track?',
    answer:
      "Yes, with a different project in each. The same project can't go into two tracks. You can win once per track.",
  },
  {
    question: 'Can I submit something I built before?',
    answer:
      'Only new work. Build from 1 Dec onwards, and if you extend an existing project, say in the README exactly what is new.',
  },
  {
    question: 'Is there starter code?',
    answer: `Yes. The ${LINK(BUILDER_KIT_URL, 'Long Tail Builder Kit')} has a working reference build for each track and setup steps for Claude Code, Cursor and Codex.`,
  },
  {
    question: 'Where do I get help?',
    answer: `Ask in the ${LINK(TELEGRAM_URL, 'builders Telegram group')}. For Coingecko API technical questions, check the ${LINK('https://docs.coingecko.com/', 'Coingecko API docs')} or email support@coingecko.com.`,
  },
];

function FAQs() {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-base font-medium text-[#626262]">FAQs</h2>
      <Accordion type="single" collapsible className="space-y-2">
        {faqs.map((faq) => (
          <AccordionItem
            key={faq.question}
            value={faq.question}
            className="rounded-md border-0 bg-[#F7F7F7] px-4"
          >
            <AccordionTrigger
              className={cn(
                'group py-4 text-left text-sm font-semibold text-[#717171] hover:no-underline [&>svg]:hidden',
              )}
            >
              <span className="pr-4">{faq.question}</span>
              <span
                aria-hidden="true"
                className="relative ml-4 size-2 shrink-0 text-[#959595] transition-transform duration-200 ease-out group-data-[state=open]:rotate-180"
              >
                <span className="absolute top-1/2 left-0 h-px w-full -translate-y-1/2 bg-current" />
                <span className="absolute top-0 left-1/2 h-full w-px -translate-x-1/2 bg-current transition-transform duration-200 ease-out group-data-[state=open]:scale-y-0" />
              </span>
            </AccordionTrigger>
            <AccordionContent className="-mx-4 bg-[#FAFBFA] px-4 pb-4 text-sm leading-relaxed text-[#727272] [&_a]:text-[#19412D] [&_a]:underline">
              <div
                dangerouslySetInnerHTML={{
                  __html: domPurify(faq.answer),
                }}
              />
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  const hackathon = await prisma.hackathon.findUnique({
    where: {
      slug: SLUG,
    },
    include: {
      Sponsor: true,
    },
  });

  if (!hackathon) throw Error('Hackathon not found');

  return {
    props: {
      hackathon: {
        ...hackathon,
        deadline: hackathon.deadline?.toISOString() || null,
        startDate: hackathon.startDate?.toISOString() || null,
        announceDate: hackathon.announceDate?.toISOString() || null,
        Sponsor: hackathon.Sponsor
          ? {
              ...hackathon.Sponsor,
              createdAt: hackathon.Sponsor.createdAt.toISOString(),
              updatedAt: hackathon.Sponsor.updatedAt.toISOString(),
            }
          : null,
      },
    },
  };
};
