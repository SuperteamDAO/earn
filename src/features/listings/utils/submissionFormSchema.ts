import { z } from 'zod';

import { URL_REGEX } from '@/constants/URL_REGEX';
import { type User } from '@/interface/user';

import { extractSocialUsername } from '@/features/social/utils/extractUsername';
import { telegramUsernameSchema } from '@/features/social/utils/schema';
import {
  extractXHandle,
  INVALID_X_STATUS_LINK_MESSAGE,
  isHandleVerified,
  isTweetLink,
  isXInternalStatusUrl,
  isXUrl,
  X_PROFILE_IN_TWEET_FIELD_MESSAGE,
} from '@/features/social/utils/x-verification';

import { type Listing } from '../types';

const projectTelegramSchema = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  return extractSocialUsername('telegram', value) || value;
}, telegramUsernameSchema);

const submissionSchema = (
  listing: Listing,
  minRewardAsk: number,
  maxRewardAsk: number,
  user: User | null,
  options?: { isAgent?: boolean },
) =>
  z
    .object({
      link: z
        .union([z.literal(''), z.string().regex(URL_REGEX, 'Invalid URL')])
        .optional(),
      tweet: z
        .union([
          z.literal(''),
          z.string().superRefine((value, ctx) => {
            if (isTweetLink(value)) return;
            ctx.addIssue({
              code: 'custom',
              message:
                isXUrl(value) && extractXHandle(value)
                  ? X_PROFILE_IN_TWEET_FIELD_MESSAGE
                  : 'Invalid tweet link',
            });
          }),
        ])
        .optional(),
      otherInfo: z.string().optional(),
      ask: z
        .union([
          z
            .number()
            .min(0)
            .refine(
              (val) => {
                const decimalPlaces = (val.toString().split('.')[1] || '')
                  .length;
                return decimalPlaces <= 4;
              },
              { message: 'Maximum 4 decimal places allowed' },
            ),
          z.null(),
        ])
        .optional(),
      eligibilityAnswers: z
        .array(
          z.object({
            question: z.string(),
            answer: z.string(),
          }),
        )
        .optional(),
      telegram:
        listing?.type === 'project'
          ? projectTelegramSchema
          : z.string().nullable().optional(),
    })
    .superRefine((data, ctx) => {
      const isAgent = options?.isAgent === true;

      if (listing.type !== 'project' && !data.link) {
        ctx.addIssue({
          code: 'custom',
          path: ['link'],
          message: 'Add a valid link to continue',
        });
      }

      if (listing.type === 'bounty' && data.tweet) {
        if (isXInternalStatusUrl(data.tweet)) {
          ctx.addIssue({
            code: 'custom',
            path: ['tweet'],
            message: INVALID_X_STATUS_LINK_MESSAGE,
          });
        }
      }

      if (listing.type === 'bounty' && data.link) {
        if (isXInternalStatusUrl(data.link)) {
          ctx.addIssue({
            code: 'custom',
            path: ['link'],
            message: INVALID_X_STATUS_LINK_MESSAGE,
          });
        }
      }

      if (
        !isAgent &&
        data.tweet &&
        isTweetLink(data.tweet) &&
        isXUrl(data.tweet) &&
        !isXInternalStatusUrl(data.tweet)
      ) {
        const handle = extractXHandle(data.tweet);
        if (handle) {
          const verifiedHandles = user?.linkedTwitter || [];
          if (!isHandleVerified(handle, verifiedHandles)) {
            ctx.addIssue({
              code: 'custom',
              path: ['tweet'],
              message: 'We need to verify that you own this X account.',
            });
          }
        }
      }

      if (
        !isAgent &&
        data.link &&
        isXUrl(data.link) &&
        !isXInternalStatusUrl(data.link)
      ) {
        const handle = extractXHandle(data.link);
        if (handle) {
          const verifiedHandles = user?.linkedTwitter || [];
          if (!isHandleVerified(handle, verifiedHandles)) {
            ctx.addIssue({
              code: 'custom',
              path: ['link'],
              message: 'We need to verify that you own this X account.',
            });
          }
        }
      }

      if (listing.type === 'project' && listing.compensationType !== 'fixed') {
        if (data.ask === undefined || data.ask === null || !data.ask) {
          ctx.addIssue({
            code: 'custom',
            path: ['ask'],
            message: 'Compensation is required',
          });
        } else if (
          listing.compensationType === 'range' &&
          data.ask < minRewardAsk
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['ask'],
            message: `Compensation must be at least ${minRewardAsk}`,
          });
        } else if (
          listing.compensationType === 'range' &&
          data.ask > maxRewardAsk
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['ask'],
            message: `Compensation cannot exceed ${maxRewardAsk}`,
          });
        }
      }

      const hasEligibilityQuestions =
        Array.isArray(listing.eligibility) && listing.eligibility.length > 0;

      if (hasEligibilityQuestions) {
        if (!data.eligibilityAnswers || data.eligibilityAnswers.length === 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['eligibilityAnswers'],
            message: 'Eligibility answers are required for this listing',
          });
        } else {
          listing?.eligibility?.forEach((question, index) => {
            const byQuestion = data.eligibilityAnswers?.find(
              (entry) => entry.question === question.question,
            );
            const byIndex = data.eligibilityAnswers?.[index];
            const answer = (byQuestion?.answer ?? byIndex?.answer)?.trim();
            const optional = Boolean(question.optional);
            if (!optional && !answer) {
              ctx.addIssue({
                code: 'custom',
                path: ['eligibilityAnswers', index, 'answer'],
                message: `Required`,
              });
            }
            if (answer && (question.isLink || question.type === 'link')) {
              const urlResult = z
                .string()
                .regex(URL_REGEX, 'Invalid URL')
                .safeParse(answer);
              if (!urlResult.success) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: 'Please enter a valid URL',
                  path: ['eligibilityAnswers', index, 'answer'],
                });
              }
            }
          });
        }
      }
    });

export { submissionSchema };
