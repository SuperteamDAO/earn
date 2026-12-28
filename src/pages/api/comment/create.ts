import type { NextApiResponse } from 'next';
import { z } from 'zod';

import logger from '@/lib/logger';
import { prisma } from '@/prisma';
import { CommentRefType, CommentType } from '@/prisma/enums';
import { safeStringify } from '@/utils/safeStringify';

import { type NextApiRequestWithUser } from '@/features/auth/types';
import { withAuth } from '@/features/auth/utils/withAuth';
import { queueEmail } from '@/features/emails/utils/queueEmail';

type CreateCommentInput = {
  pocId?: string | null;
  message: string;
  refId: string;
  refType: CommentRefType;
  replyToId?: string | null;
  submissionId?: string | null;
  replyToUserId?: string | null;
  isPinned?: boolean;
  type?: CommentType;
};

const createCommentSchema = z.object({
  message: z.string().trim().min(1).max(280),
  refId: z.string().min(1),
  refType: z.nativeEnum(CommentRefType),
  pocId: z.string().nullish(),
  replyToId: z.string().nullish(),
  submissionId: z.string().nullish(),
  replyToUserId: z.string().nullish(),
  isPinned: z.boolean().optional(),
  type: z.nativeEnum(CommentType).optional(),
});

export async function createComment(
  userId: string,
  input: CreateCommentInput,
  options?: { logPrefix?: string },
) {
  const logPrefix = options?.logPrefix ?? 'CommentCreateAPI';
  const { message, refId, replyToId, submissionId, isPinned } = input;
  const refType = input.refType as CommentRefType;
  let { type } = input as { type: CommentType | undefined };
  if (!type) type = 'NORMAL';

  let verifiedPocId: string | null | undefined;
  if (isPinned) {
    if (refType === 'BOUNTY') {
      const listing = await prisma.bounties.findUnique({
        where: { id: refId },
        select: { pocId: true },
      });
      verifiedPocId = listing?.pocId ?? null;
      if (!listing || listing.pocId !== userId) {
        logger.warn(`Unauthorized pin attempt by user ID: ${userId}`);
        throw new Error('Only the listing POC can pin comments');
      }
    } else {
      throw new Error('Pinning is only allowed for bounty comments');
    }
  }

  logger.debug(`[${logPrefix}] Creating comment for user: ${userId}`);
  const result = await prisma.comment.create({
    data: {
      authorId: userId as string,
      message: message as string,
      replyToId: replyToId as string | undefined,
      refId: refId as string,
      refType: refType as CommentRefType,
      type,
      submissionId: submissionId as string | undefined,
      isPinned: isPinned || false,
    },
    include: {
      author: {
        select: {
          firstName: true,
          lastName: true,
          photo: true,
          username: true,
          currentSponsorId: true,
          isPro: true,
          isAgent: true,
        },
      },
      replies: {
        include: {
          author: {
            select: {
              firstName: true,
              lastName: true,
              photo: true,
              username: true,
              currentSponsorId: true,
              isPro: true,
              isAgent: true,
            },
          },
        },
      },
    },
  });

  logger.debug(`[${logPrefix}] Checking for tagged users in the comment`);
  const taggedUsernames = (message as string)
    .split(' ')
    .filter((tag) => tag.startsWith('@'))
    .map((tag) => tag.substring(1));
  const taggedUsers = await prisma.user.findMany({
    select: {
      id: true,
    },
    where: {
      AND: [
        {
          username: {
            in: taggedUsernames,
          },
        },
        {
          NOT: {
            id: userId as string,
          },
        },
      ],
    },
  });

  try {
    if (taggedUsers.length > 0) {
      logger.debug(
        `[${logPrefix}] Sending email notifications to tagged users`,
      );
      for (const taggedUser of taggedUsers) {
        await queueEmail({
          type: 'commentTag',
          id: refId,
          userId: taggedUser.id,
          otherInfo: {
            personName: result.author.firstName,
            type: refType,
          },
          triggeredBy: userId,
        });
      }
    }

    if (replyToId) {
      const parentComment = await prisma.comment.findUnique({
        where: { id: replyToId },
        select: { authorId: true, refId: true, refType: true },
      });
      const verifiedReplyToUserId =
        parentComment &&
        parentComment.refId === refId &&
        parentComment.refType === refType
          ? parentComment.authorId
          : null;

      if (verifiedReplyToUserId && verifiedReplyToUserId !== userId) {
        logger.debug(
          `[${logPrefix}] Sending email notification to user ID: ${verifiedReplyToUserId} for comment reply`,
        );
        await queueEmail({
          type: 'commentReply',
          id: refId,
          userId: verifiedReplyToUserId,
          triggeredBy: userId,
          otherInfo: {
            type: refType,
          },
        });
      }
    }

    if (!replyToId && type === 'NORMAL') {
      if (refType === 'BOUNTY') {
        if (verifiedPocId === undefined) {
          const listing = await prisma.bounties.findUnique({
            where: { id: refId },
            select: { pocId: true },
          });
          verifiedPocId = listing?.pocId ?? null;
        }

        if (
          verifiedPocId &&
          userId !== verifiedPocId &&
          !taggedUsers.some((t) => t.id === verifiedPocId)
        ) {
          logger.info(
            `[${logPrefix}] Sending email notification to POC ID: ${verifiedPocId}`,
          );
          await queueEmail({
            type: 'commentSponsor',
            id: refId,
            userId: verifiedPocId,
            triggeredBy: userId,
          });
        }
      } else {
        logger.info(
          `[${logPrefix}] Sending email notification for activity comment`,
        );
        await queueEmail({
          type: 'commentActivity',
          id: refId,
          otherInfo: {
            personName: result?.author?.firstName,
            type: refType,
            // earn-emails skips the email when the commenter owns the item.
            authorId: userId,
          },
          triggeredBy: userId,
        });
      }
    }
  } catch (err) {
    logger.error(`Error Sending Email Notifications - ${err}`);
  }

  logger.info(`[${logPrefix}] Comment added by user ${userId}: ${result.id}`);
  return result;
}

async function commentHandler(
  req: NextApiRequestWithUser,
  res: NextApiResponse,
) {
  const userId = req.userId;

  if (!userId) {
    logger.warn(
      '[CommentCreateAPI] userId not found after withAuth. This should not happen.',
    );
    return res
      .status(401)
      .json({ message: 'Authentication required and user ID missing.' });
  }

  logger.debug(
    `[CommentCreateAPI] Request body for user ${userId}: ${safeStringify(req.body)}`,
  );

  try {
    const parsed = createCommentSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.warn(
        `[CommentCreateAPI] Invalid comment payload: ${safeStringify(parsed.error.flatten())}`,
      );
      return res.status(400).json({ message: 'Invalid comment payload.' });
    }

    const result = await createComment(userId as string, parsed.data, {
      logPrefix: 'CommentCreateAPI',
    });
    return res.status(200).json(result);
  } catch (error: any) {
    logger.error(
      `[CommentCreateAPI] Error adding comment for user ${userId}: ${safeStringify(error)}`,
    );
    const errorMessage = error?.message ?? '';
    if (
      errorMessage.includes('Only the listing POC can pin comments') ||
      errorMessage.includes('Pinning is only allowed for bounty comments')
    ) {
      return res.status(403).json({ error: errorMessage });
    }
    return res.status(400).json({
      message: 'Error occurred while adding a new comment.',
    });
  }
}

export default withAuth(commentHandler);
