import logger from '@/lib/logger';
import { prisma } from '@/prisma';
import { safeStringify } from '@/utils/safeStringify';

import { createSponsorEmailSettings } from '@/features/sponsor-dashboard/utils/createSponsorEmailSettings';

interface InviteAcceptanceResult {
  success: boolean;
  message: string;
  redirectUrl?: string;
}

const DUPLICATE_ACCEPT_GRACE_MS = 90 * 1000;

export async function handleInviteAcceptance(
  userId: string,
  inviteToken?: string,
): Promise<InviteAcceptanceResult> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      logger.warn(`User not found for ID: ${userId}`);
      return {
        success: false,
        message: 'User not found',
      };
    }

    let invite;
    if (inviteToken) {
      invite = await prisma.userInvites.findUnique({
        where: { token: inviteToken },
      });
    } else {
      invite = await prisma.userInvites.findFirst({
        where: { email: user.email },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (!invite || (invite.expires && invite.expires < new Date())) {
      if (inviteToken) {
        const acceptedRecently = await prisma.userSponsors.findFirst({
          where: {
            userId,
            createdAt: {
              gte: new Date(Date.now() - DUPLICATE_ACCEPT_GRACE_MS),
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        });

        if (
          acceptedRecently &&
          user.currentSponsorId === acceptedRecently.sponsorId
        ) {
          logger.info(
            `Invite appears already consumed for user ${userId}; returning idempotent success`,
          );
          return {
            success: true,
            message: 'Invitation already accepted',
            redirectUrl: '/earn/dashboard/listings/',
          };
        }
      }

      logger.info(
        'User does not have a valid invite, redirecting to onboarding',
      );
      return {
        success: false,
        message: 'No valid invitation found',
        redirectUrl: '/earn/new?onboarding=true',
      };
    }

    if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
      logger.warn(
        `Email mismatch for invite acceptance. User email: ${user.email}, Invited email: ${invite.email}, User ID: ${userId}`,
      );
      return {
        success: false,
        message:
          'This invitation was sent to a different email address. Please sign in with the correct email to accept this invitation.',
      };
    }

    const existingUserSponsor = await prisma.userSponsors.findUnique({
      where: {
        userId_sponsorId: {
          userId: userId,
          sponsorId: invite.sponsorId,
        },
      },
    });

    if (existingUserSponsor) {
      await prisma.userInvites.deleteMany({
        where: { id: invite.id },
      });
      logger.info(
        `User ${userId} is already a member of sponsor ${invite.sponsorId}`,
      );
      return {
        success: true,
        message: 'Invitation already accepted',
        redirectUrl: '/earn/dashboard/listings/',
      };
    }

    await prisma.$transaction(async (prisma) => {
      await prisma.userSponsors.create({
        data: {
          userId: userId,
          sponsorId: invite.sponsorId,
          role: invite.memberType,
        },
      });

      await prisma.user.update({
        where: { id: userId },
        data: { currentSponsorId: invite.sponsorId },
      });

      await prisma.userInvites.delete({
        where: { id: invite.id },
      });
    });

    await createSponsorEmailSettings(userId);

    logger.info(`Invitation accepted successfully for user ${userId}`);
    return {
      success: true,
      message: 'Invitation accepted successfully',
      redirectUrl: '/earn/dashboard/listings/',
    };
  } catch (error) {
    logger.error(`Error accepting invite: ${safeStringify(error)}`);
    return {
      success: false,
      message: 'An error occurred while accepting the invitation',
    };
  }
}
