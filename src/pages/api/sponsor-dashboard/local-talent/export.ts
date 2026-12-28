import type { NextApiResponse } from 'next';
import Papa from 'papaparse';

import { type Prisma } from '@/generated/prisma/client';
import { type Skills } from '@/interface/skills';
import logger from '@/lib/logger';
import { prisma } from '@/prisma';
import { safeStringify } from '@/utils/safeStringify';

import { type NextApiRequestWithSponsor } from '@/features/auth/types';
import { withSponsorAuth } from '@/features/auth/utils/withSponsorAuth';

export const config = {
  api: {
    responseLimit: false,
  },
};

async function handler(req: NextApiRequestWithSponsor, res: NextApiResponse) {
  const userId = req.userId;

  try {
    const requestingUser = await prisma.user.findUnique({
      where: { id: userId as string },
      select: {
        role: true,
        people: {
          select: {
            chapterId: true,
            type: true,
          },
        },
        currentSponsor: {
          select: {
            chapter: {
              select: {
                id: true,
                region: true,
                countries: true,
              },
            },
          },
        },
      },
    });

    const sponsorChapter = requestingUser?.currentSponsor?.chapter;
    if (!sponsorChapter) {
      return res.status(400).json({ error: 'Sponsor chapter not configured' });
    }

    const isCoreMember = requestingUser?.people?.type?.toUpperCase() === 'CORE';
    const isAuthorizedCoreForChapter =
      isCoreMember && requestingUser?.people?.chapterId === sponsorChapter.id;
    if (requestingUser?.role !== 'GOD' && !isAuthorizedCoreForChapter) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const countriesFromChapter = Array.isArray(sponsorChapter.countries)
      ? sponsorChapter.countries.filter(
          (country): country is string => typeof country === 'string',
        )
      : [];
    const superteamCountries = countriesFromChapter.length
      ? countriesFromChapter
      : [sponsorChapter.region];
    const superteamRegion = sponsorChapter.region;

    logger.debug('Fetching user details with optimized query');

    const localTalentSelect = {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      skills: true,
      telegram: true,
      twitter: true,
      website: true,
      discord: true,
      username: true,
      photo: true,
      bio: true,
      community: true,
      interests: true,
      createdAt: true,
      Submission: {
        select: {
          isWinner: true,
          rewardInUSD: true,
          listing: {
            select: {
              isWinnersAnnounced: true,
            },
          },
        },
      },
      GrantApplication: {
        select: {
          approvedAmountInUSD: true,
          applicationStatus: true,
        },
      },
    } satisfies Prisma.UserSelect;

    const BATCH_SIZE = 10000;
    const localTalent: Prisma.UserGetPayload<{
      select: typeof localTalentSelect;
    }>[] = [];
    let cursor: string | undefined = undefined;

    while (true) {
      const batch: Prisma.UserGetPayload<{
        select: typeof localTalentSelect;
      }>[] = await prisma.user.findMany({
        where: { location: { in: superteamCountries }, private: false },
        select: localTalentSelect,
        take: BATCH_SIZE,
        ...(cursor && { skip: 1, cursor: { id: cursor } }),
        orderBy: { id: 'asc' },
      });

      localTalent.push(...batch);

      if (batch.length < BATCH_SIZE) {
        break;
      }

      cursor = batch[batch.length - 1]!.id;
    }

    const talentWithStats = localTalent.map((talent) => {
      const totalSubmissions = talent.Submission.length;
      const wins = talent.Submission.filter(
        (s) => s.isWinner && s.listing.isWinnersAnnounced,
      ).length;

      const listingWinnings = talent.Submission.filter(
        (s) => s.isWinner && s.listing.isWinnersAnnounced,
      ).reduce((sum, submission) => sum + (submission.rewardInUSD || 0), 0);

      const grantWinnings = talent.GrantApplication.filter(
        (g) => g.applicationStatus === 'Approved',
      ).reduce(
        (sum, application) => sum + (application.approvedAmountInUSD || 0),
        0,
      );

      const totalEarnings = listingWinnings + grantWinnings;

      return { ...talent, totalSubmissions, wins, totalEarnings };
    });

    const rankedTalent = talentWithStats
      .sort((a, b) => b.totalEarnings - a.totalEarnings)
      .map((talent, index) => ({
        ...talent,
        rank: index + 1,
      }));

    logger.debug('Transforming users to JSON format for CSV export');
    const finalJson = rankedTalent.map((user) => {
      const parentSkills = (user?.skills as Skills)?.map(
        (skill: any) => skill.skills,
      );
      const subSkills = (user?.skills as Skills)?.flatMap(
        (skill: any) => skill.subskills,
      );
      const communities = JSON.parse(user?.community || '[]');
      const interests = JSON.parse(user?.interests || '[]');

      return {
        Rank: user.rank,
        Name: `${user.firstName} ${user.lastName}`,
        'Email ID': user.email,
        'Profile Link': `https://superteam.fun/earn/t/${user.username}`,
        Wins: user.wins,
        Submissions: user.totalSubmissions,
        'Total Earnings': `$${user.totalEarnings.toLocaleString('en-us', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`,
        Bio: user.bio,
        Skills: parentSkills.length > 0 ? parentSkills.join(', ') : '-',
        Subkills: subSkills.length > 0 ? subSkills.join(', ') : '-',
        Interests: interests.length > 0 ? interests.join(', ') : '-',
        Communities: communities.length > 0 ? communities.join(', ') : '-',
      };
    });

    logger.debug('Converting JSON to CSV');
    const csv = Papa.unparse(finalJson);
    const sanitizedRegion = superteamRegion.replace(/[^a-zA-Z0-9_-]/g, '-');
    const fileName = `${sanitizedRegion}-local-profiles-${Date.now()}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');

    logger.info(`CSV export successful for region: ${superteamRegion}`);
    return res.status(200).send(csv);
  } catch (error: any) {
    logger.error(
      `User ${userId} unable to download CSV: ${safeStringify(error)}`,
    );
    return res.status(400).json({
      error: 'Internal Server Error',
      message: `Error occurred while exporting users of local region.`,
    });
  }
}

export default withSponsorAuth(handler);
