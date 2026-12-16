import type { NextApiResponse } from 'next';

import logger from '@/lib/logger';
import { prisma } from '@/prisma';
import { type BountyType } from '@/prisma/enums';
import { safeStringify } from '@/utils/safeStringify';

import { type NextApiRequestWithSponsor } from '@/features/auth/types';
import { withSponsorAuth } from '@/features/auth/utils/withSponsorAuth';
import { LISTING_ACCESS_ERROR_CODE } from '@/features/sponsor-dashboard/utils/listingLoadError';

async function handler(req: NextApiRequestWithSponsor, res: NextApiResponse) {
  const userId = req.userId;

  const params = req.query;
  const slug = params.slug as string;
  const type = params.type as BountyType;

  logger.debug(`Request query: ${safeStringify(params)}`);

  try {
    const user = await prisma.user.findUnique({
      where: {
        id: userId as string,
      },
      select: {
        currentSponsorId: true,
        role: true,
        UserSponsors: {
          select: {
            sponsorId: true,
          },
        },
      },
    });

    if (!user) {
      logger.warn(`Unauthorized access attempt by user ${userId}`);
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const result = await prisma.bounties.findFirst({
      where: {
        slug,
        type,
        isActive: true,
      },
      include: {
        sponsor: {
          select: {
            name: true,
            logo: true,
            isVerified: true,
            chapter: {
              select: {
                id: true,
              },
            },
          },
        },
        poc: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        Hackathon: {
          select: {
            altLogo: true,
            startDate: true,
            name: true,
            description: true,
            slug: true,
            announceDate: true,
            deadline: true,
            id: true,
            eligibility: true,
          },
        },
      },
    });

    const canSwitch =
      result &&
      (user.role === 'GOD' ||
        user.UserSponsors.some(
          ({ sponsorId }) => sponsorId === result.sponsorId,
        ));

    // Keep hidden listings indistinguishable from missing ones for outsiders.
    if (
      !result ||
      (result.sponsorId !== user.currentSponsorId &&
        !canSwitch &&
        (!result.isPublished || result.isPrivate || result.isArchived))
    ) {
      return res.status(404).json({ message: 'Listing not found.' });
    }

    if (result.sponsorId !== user.currentSponsorId) {
      logger.warn(`Listing sponsor mismatch for slug=${slug}, user=${userId}`);
      return res.status(403).json(
        canSwitch
          ? {
              code: LISTING_ACCESS_ERROR_CODE.sponsorMismatch,
              message: 'Switch sponsor profiles to view this listing.',
              sponsorId: result.sponsorId,
            }
          : {
              code: LISTING_ACCESS_ERROR_CODE.accessDenied,
              message: 'You do not have access to this listing.',
            },
      );
    }

    const totalPaymentsMade = await prisma.submission.count({
      where: {
        listingId: result.id,
        isPaid: true,
      },
    });
    const resultTransformed = {
      ...result,
      totalPaymentsMade,
    };

    logger.info(`Successfully fetched bounty details for slug=${slug}`);
    return res.status(200).json(resultTransformed);
  } catch (error) {
    logger.error(
      `Error fetching bounty with slug=${slug}:`,
      safeStringify(error),
    );
    return res.status(400).json({
      error: 'Internal Server Error',
      message: `Error occurred while fetching bounty with slug=${slug}.`,
    });
  }
}

export default withSponsorAuth(handler);
