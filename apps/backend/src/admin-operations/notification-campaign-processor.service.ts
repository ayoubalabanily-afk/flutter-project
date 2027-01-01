import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

import {
  DriverStatus,
  NotificationAudience,
  NotificationCampaignStatus,
  NotificationDeliveryStatus,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

interface ClaimedCampaign {
  id: string;
}

@Injectable()
export class NotificationCampaignProcessorService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(
    NotificationCampaignProcessorService.name,
  );

  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopped = false;

  private readonly pollIntervalMs = 5000;
  private readonly campaignBatchSize = 5;
  private readonly recipientBatchSize = 500;
  private readonly staleProcessingMinutes = 10;

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.schedule(0);
  }

  onModuleDestroy(): void {
    this.stopped = true;

    if (this.timer) {
      clearTimeout(this.timer);
    }
  }

  private schedule(delayMs: number): void {
    if (this.stopped) {
      return;
    }

    this.timer = setTimeout(
      () => void this.poll(),
      delayMs,
    );

    this.timer.unref?.();
  }

  private async poll(): Promise<void> {
    if (this.running || this.stopped) {
      return;
    }

    this.running = true;

    try {
      const campaigns = await this.claimCampaigns();

      for (const campaign of campaigns) {
        if (this.stopped) {
          break;
        }

        await this.processCampaign(campaign.id);
      }
    } catch (error: unknown) {
      this.logger.error(
        'Notification campaign polling failed.',
        error instanceof Error
          ? error.stack
          : String(error),
      );
    } finally {
      this.running = false;
      this.schedule(this.pollIntervalMs);
    }
  }

  /**
   * Atomically claims due campaigns.
   *
   * SKIP LOCKED prevents multiple backend instances
   * from claiming the same campaign concurrently.
   *
   * Stale PROCESSING campaigns can be reclaimed
   * after the worker stops updating updatedAt.
   */
  private async claimCampaigns(): Promise<ClaimedCampaign[]> {
    return this.prisma.$queryRaw<ClaimedCampaign[]>`
      WITH candidates AS (
        SELECT "id"
        FROM "NotificationCampaign"
        WHERE
          (
            "status" = 'SCHEDULED'::"NotificationCampaignStatus"
            AND "scheduledAt" IS NOT NULL
            AND "scheduledAt" <= NOW()
          )
          OR
          (
            "status" = 'PROCESSING'::"NotificationCampaignStatus"
            AND "updatedAt" <
              NOW() - (
                ${this.staleProcessingMinutes}
                * INTERVAL '1 minute'
              )
          )
        ORDER BY
          COALESCE("scheduledAt", "createdAt") ASC,
          "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${this.campaignBatchSize}
      )
      UPDATE "NotificationCampaign" AS campaign
      SET
        "status" = 'PROCESSING'::"NotificationCampaignStatus",
        "startedAt" = COALESCE(
          campaign."startedAt",
          NOW()
        ),
        "updatedAt" = NOW()
      FROM candidates
      WHERE campaign."id" = candidates."id"
      RETURNING campaign."id"
    `;
  }

  private buildRecipientWhere(
    audience: NotificationAudience,
    targetUserId: string | null,
  ): Prisma.UserWhereInput {
    const base: Prisma.UserWhereInput = {
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    };

    switch (audience) {
      case NotificationAudience.ALL:
        return base;

      case NotificationAudience.RIDERS:
        return {
          ...base,
          driverProfile: {
            is: null,
          },
        };

      case NotificationAudience.DRIVERS:
        return {
          ...base,
          driverProfile: {
            is: {
              status: DriverStatus.APPROVED,
            },
          },
        };

      case NotificationAudience.USER:
        if (!targetUserId) {
          throw new Error(
            'USER audience requires targetUserId.',
          );
        }

        return {
          ...base,
          id: targetUserId,
        };

      default:
        throw new Error(
          `Unsupported notification audience: ${audience}`,
        );
    }
  }

  private async processCampaign(
    campaignId: string,
  ): Promise<void> {
    try {
      const campaign =
        await this.prisma.notificationCampaign.findUnique({
          where: {
            id: campaignId,
          },
        });

      if (!campaign) {
        this.logger.warn(
          `Notification campaign ${campaignId} no longer exists.`,
        );
        return;
      }

      if (
        campaign.status !==
        NotificationCampaignStatus.PROCESSING
      ) {
        return;
      }

      const recipientWhere = this.buildRecipientWhere(
        campaign.audience,
        campaign.targetUserId,
      );

      let cursor: string | undefined;

      while (!this.stopped) {
        const recipients = await this.prisma.user.findMany({
          where: {
            ...recipientWhere,
            ...(cursor
              ? {
                  id: {
                    gt: cursor,
                  },
                }
              : {}),
          },
          select: {
            id: true,
          },
          orderBy: {
            id: 'asc',
          },
          take: this.recipientBatchSize,
        });

        if (recipients.length === 0) {
          break;
        }

        const createdAt = new Date();

        await this.prisma.notification.createMany({
          data: recipients.map((recipient) => ({
            campaignId: campaign.id,
            userId: recipient.id,
            title: campaign.title,
            body: campaign.body,
            category: campaign.category,
            deliveryStatus:
              NotificationDeliveryStatus.SENT,
            sentAt: createdAt,
          })),
          skipDuplicates: true,
        });

        cursor = recipients[recipients.length - 1].id;

        await this.prisma.notificationCampaign.updateMany({
          where: {
            id: campaign.id,
            status: NotificationCampaignStatus.PROCESSING,
          },
          data: {
            updatedAt: new Date(),
          },
        });
      }

      if (this.stopped) {
        return;
      }

      const storedCount =
        await this.prisma.notification.count({
          where: {
            campaignId: campaign.id,
            deliveryStatus:
              NotificationDeliveryStatus.SENT,
          },
        });

      await this.prisma.notificationCampaign.updateMany({
        where: {
          id: campaign.id,
          status: NotificationCampaignStatus.PROCESSING,
        },
        data: {
          status: NotificationCampaignStatus.COMPLETED,
          totalRecipients: storedCount,
          sentCount: storedCount,
          failedCount: 0,
          completedAt: new Date(),
          updatedAt: new Date(),
        },
      });

      this.logger.log(
        `Notification campaign ${campaign.id} completed. ` +
        `${storedCount} notifications stored in user inboxes.`,
      );
    } catch (error: unknown) {
      this.logger.error(
        `Notification campaign ${campaignId} processing failed. ` +
        'The campaign will be eligible for recovery if it becomes stale.',
        error instanceof Error
          ? error.stack
          : String(error),
      );
    }
  }
}
