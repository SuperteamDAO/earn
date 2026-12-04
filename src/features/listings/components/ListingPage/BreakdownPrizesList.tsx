import { formatNumberWithSuffix } from '@/utils/formatNumberWithSuffix';
import { nthLabelGenerator } from '@/utils/rank';

import {
  getPlaceRewardNote,
  type getRewardBreakdown,
} from '@/features/hackathon/utils/rewardBreakdown';

import { type Rewards } from '../../types';

type RewardBreakdown = NonNullable<ReturnType<typeof getRewardBreakdown>>;

// Prize list for prizes that are part cash, part in kind: each place shows its
// full value with a line underneath saying what it is made of.
export function BreakdownPrizesList({
  rewards,
  breakdown,
}: {
  rewards: Rewards;
  breakdown: RewardBreakdown;
}) {
  const places = Object.entries(rewards).sort(
    ([a], [b]) => Number(a) - Number(b),
  );

  return (
    <div className="mt-3 flex w-full flex-col">
      <ol className="flex flex-col gap-3">
        {places.map(([position, amount], index) => {
          const note = getPlaceRewardNote(breakdown, position);
          return (
            <li key={position} className="relative flex gap-3">
              {index < places.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-3.5 left-[15px] h-[calc(100%+0.75rem)] w-px bg-slate-200"
                />
              )}
              <span
                aria-hidden="true"
                className="relative mx-2.5 mt-2 h-3 w-3 shrink-0 rounded-full bg-slate-200"
              />
              <div className="flex min-w-0 flex-col">
                <p className="flex items-baseline gap-2 text-lg md:text-xl">
                  <span className="font-semibold whitespace-nowrap text-slate-900">
                    ${formatNumberWithSuffix(amount, 2, true)}{' '}
                    <span className="text-slate-400">USD</span>
                  </span>
                  <span className="text-sm font-medium text-slate-500">
                    {nthLabelGenerator(Number(position), true)}
                  </span>
                </p>
                {note && (
                  <p className="text-xs text-slate-500">
                    {note.map((line, lineIndex) => (
                      <span key={lineIndex} className="block">
                        {line.map((segment, segmentIndex) =>
                          segment.strong ? (
                            <span
                              key={segmentIndex}
                              className="font-semibold text-slate-900"
                            >
                              {segment.text}
                            </span>
                          ) : (
                            segment.text
                          ),
                        )}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-slate-500">
        {breakdown.footnote}
      </p>
    </div>
  );
}
