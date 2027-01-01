import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  DriverStatus,
  NotificationAudience,
  NotificationCampaignStatus,
  NotificationCategory,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

export interface CreateNotificationCampaignInput {
  title: string;
  body: string;
  category: NotificationCategory;
  audience: NotificationAudience;
  targetUserId?: string | null;
  scheduledAt?: Date | string | null;
}

export interface UpdateNotificationCampaignInput {
  title?: string;
  body?: string;
  category?: NotificationCategory;
  audience?: NotificationAudience;
  targetUserId?: string | null;
  scheduledAt?: Date | string | null;
}

export interface ListNotificationCampaignsInput {
  status?: NotificationCampaignStatus;
  category?: NotificationCategory;
  audience?: NotificationAudience;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class NotificationAdminService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureAdmin(adminId: string) {
    if (
      typeof adminId !== 'string' ||
      adminId.trim().length === 0
    ) {
      throw new ForbiddenException(
        'هوية المدير غير صالحة',
      );
    }

    const admin = await this.prisma.user.findUnique({
      where: {
        id: adminId,
      },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.role !== UserRole.ADMIN ||
      admin.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'هذه العملية متاحة للمدير النشط فقط',
      );
    }

    return admin;
  }

  private validateId(value: string): string {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.length > 128
    ) {
      throw new BadRequestException(
        'معرّف الحملة غير صالح',
      );
    }

    return value.trim();
  }

  private validateTitle(value: string): string {
    if (
      typeof value !== 'string' ||
      value.trim().length < 3 ||
      value.trim().length > 120
    ) {
      throw new BadRequestException(
        'عنوان الإشعار مطلوب ويجب ألا يتجاوز 120 حرفاً',
      );
    }

    return value.trim();
  }

  private validateBody(value: string): string {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.trim().length > 2000
    ) {
      throw new BadRequestException(
        'محتوى الإشعار مطلوب ويجب ألا يتجاوز 2000 حرف',
      );
    }

    return value.trim();
  }

  private validateCategory(
    value: NotificationCategory,
  ): NotificationCategory {
    if (
      !Object.values(NotificationCategory).includes(value)
    ) {
      throw new BadRequestException(
        'تصنيف الإشعار غير صالح',
      );
    }

    return value;
  }

  private validateAudience(
    value: NotificationAudience,
  ): NotificationAudience {
    if (
      !Object.values(NotificationAudience).includes(value)
    ) {
      throw new BadRequestException(
        'الفئة المستهدفة غير صالحة',
      );
    }

    return value;
  }

  private validateTargetUserId(
    value: string | null | undefined,
  ): string | null | undefined {
    if (value === undefined || value === null) {
      return value;
    }

    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.length > 128
    ) {
      throw new BadRequestException(
        'معرّف المستخدم المستهدف غير صالح',
      );
    }

    return value.trim();
  }

  private validateScheduledAt(
    value: Date | string | null | undefined,
  ): Date | null | undefined {
    if (value === undefined || value === null) {
      return value;
    }

    if (
      typeof value !== 'string' &&
      !(value instanceof Date)
    ) {
      throw new BadRequestException(
        'تاريخ جدولة الإشعار غير صالح',
      );
    }

    const parsed =
      value instanceof Date
        ? value
        : value.trim()
          ? new Date(value)
          : new Date(Number.NaN);

    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(
        'تاريخ جدولة الإشعار غير صالح',
      );
    }

    if (parsed.getTime() <= Date.now()) {
      throw new BadRequestException(
        'موعد الإرسال المجدول يجب أن يكون في المستقبل',
      );
    }

    return parsed;
  }

  private validateAudienceTarget(
    audience: NotificationAudience,
    targetUserId: string | null | undefined,
  ): void {
    if (
      audience === NotificationAudience.USER &&
      !targetUserId
    ) {
      throw new BadRequestException(
        'يجب تحديد المستخدم عند اختيار الاستهداف الفردي',
      );
    }

    if (
      audience !== NotificationAudience.USER &&
      targetUserId
    ) {
      throw new BadRequestException(
        'لا يمكن تحديد مستخدم بعينه عند اختيار استهداف جماعي',
      );
    }
  }

  private async ensureTargetUser(
    targetUserId: string | null | undefined,
  ) {
    if (!targetUserId) {
      return null;
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: targetUserId,
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        driverProfile: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    if (
      !user ||
      user.role !== UserRole.USER ||
      user.status !== UserStatus.ACTIVE
    ) {
      throw new NotFoundException(
        'المستخدم المستهدف غير موجود أو غير نشط',
      );
    }

    return user;
  }

  private buildRecipientWhere(
    audience: NotificationAudience,
    targetUserId?: string | null,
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
          throw new BadRequestException(
            'يجب تحديد المستخدم المستهدف',
          );
        }

        return {
          ...base,
          id: targetUserId,
        };

      default:
        throw new BadRequestException(
          'الفئة المستهدفة غير صالحة',
        );
    }
  }

  private buildCreateData(
    input: CreateNotificationCampaignInput,
    adminId: string,
  ): Prisma.NotificationCampaignUncheckedCreateInput {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    ) {
      throw new BadRequestException(
        'بيانات حملة الإشعارات غير صالحة',
      );
    }

    const title = this.validateTitle(input.title);
    const body = this.validateBody(input.body);

    const category = this.validateCategory(
      input.category,
    );

    const audience = this.validateAudience(
      input.audience,
    );

    const targetUserId = this.validateTargetUserId(
      input.targetUserId,
    );

    this.validateAudienceTarget(
      audience,
      targetUserId,
    );

    const scheduledAt = this.validateScheduledAt(
      input.scheduledAt,
    );

    return {
      title,
      body,
      category,
      audience,
      targetUserId: targetUserId ?? null,
      scheduledAt: scheduledAt ?? null,
      status: scheduledAt
        ? NotificationCampaignStatus.SCHEDULED
        : NotificationCampaignStatus.DRAFT,
      createdBy: adminId,
    };
  }

  private buildUpdateData(
    input: UpdateNotificationCampaignInput,
  ): Prisma.NotificationCampaignUncheckedUpdateInput {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    ) {
      throw new BadRequestException(
        'بيانات تعديل الحملة غير صالحة',
      );
    }

    const data: Prisma.NotificationCampaignUncheckedUpdateInput =
      {};

    if (input.title !== undefined) {
      data.title = this.validateTitle(input.title);
    }

    if (input.body !== undefined) {
      data.body = this.validateBody(input.body);
    }

    if (input.category !== undefined) {
      data.category = this.validateCategory(
        input.category,
      );
    }

    if (input.audience !== undefined) {
      data.audience = this.validateAudience(
        input.audience,
      );
    }

    if (input.targetUserId !== undefined) {
      data.targetUserId = this.validateTargetUserId(
        input.targetUserId,
      );
    }

    if (input.scheduledAt !== undefined) {
      data.scheduledAt = this.validateScheduledAt(
        input.scheduledAt,
      );

      data.status = input.scheduledAt
        ? NotificationCampaignStatus.SCHEDULED
        : NotificationCampaignStatus.DRAFT;
    }

    return data;
  }

  private validatePagination(
    page = 1,
    limit = 20,
  ) {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException(
        'بيانات تقسيم النتائج غير صالحة',
      );
    }

    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }

  async createCampaign(
    adminId: string,
    input: CreateNotificationCampaignInput,
  ) {
    await this.ensureAdmin(adminId);

    const data = this.buildCreateData(
      input,
      adminId,
    );

    await this.ensureTargetUser(
      data.targetUserId,
    );

    return this.prisma.$transaction(async (tx) => {
      const campaign =
        await tx.notificationCampaign.create({
          data,
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'NOTIFICATION_CAMPAIGN_CREATED',
          entityType: 'NotificationCampaign',
          entityId: campaign.id,
          meta: {
            title: campaign.title,
            category: campaign.category,
            audience: campaign.audience,
            scheduledAt:
              campaign.scheduledAt?.toISOString() ?? null,
          },
        },
      });

      return {
        success: true,
        campaign,
      };
    });
  }

  async previewRecipients(
    adminId: string,
    audience: NotificationAudience,
    targetUserId?: string | null,
  ) {
    await this.ensureAdmin(adminId);

    const validatedAudience = this.validateAudience(
      audience,
    );

    const validatedTargetUserId =
      this.validateTargetUserId(targetUserId);

    this.validateAudienceTarget(
      validatedAudience,
      validatedTargetUserId,
    );

    await this.ensureTargetUser(
      validatedTargetUserId,
    );

    const where = this.buildRecipientWhere(
      validatedAudience,
      validatedTargetUserId,
    );

    const total = await this.prisma.user.count({
      where,
    });

    return {
      audience: validatedAudience,
      totalRecipients: total,
    };
  }

  async listCampaigns(
    adminId: string,
    input: ListNotificationCampaignsInput = {},
  ) {
    await this.ensureAdmin(adminId);

    const { page, limit, skip } =
      this.validatePagination(
        input.page,
        input.limit,
      );

    if (
      input.status !== undefined &&
      !Object.values(NotificationCampaignStatus).includes(
        input.status,
      )
    ) {
      throw new BadRequestException(
        'حالة الحملة غير صالحة',
      );
    }

    if (
      input.category !== undefined &&
      !Object.values(NotificationCategory).includes(
        input.category,
      )
    ) {
      throw new BadRequestException(
        'تصنيف الإشعار غير صالح',
      );
    }

    if (
      input.audience !== undefined &&
      !Object.values(NotificationAudience).includes(
        input.audience,
      )
    ) {
      throw new BadRequestException(
        'الفئة المستهدفة غير صالحة',
      );
    }

    if (
      input.search !== undefined &&
      (
        typeof input.search !== 'string' ||
        input.search.length > 120
      )
    ) {
      throw new BadRequestException(
        'عبارة البحث غير صالحة',
      );
    }

    const search = input.search?.trim();

    const where: Prisma.NotificationCampaignWhereInput = {
      ...(input.status
        ? {
            status: input.status,
          }
        : {}),
      ...(input.category
        ? {
            category: input.category,
          }
        : {}),
      ...(input.audience
        ? {
            audience: input.audience,
          }
        : {}),
      ...(search
        ? {
            OR: [
              {
                title: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                body: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.notificationCampaign.findMany({
          where,
          orderBy: [
            {
              createdAt: 'desc',
            },
            {
              id: 'desc',
            },
          ],
          skip,
          take: limit,
          include: {
            _count: {
              select: {
                notifications: true,
              },
            },
          },
        }),

        this.prisma.notificationCampaign.count({
          where,
        }),
      ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getCampaign(
    adminId: string,
    campaignId: string,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);

    const campaign =
      await this.prisma.notificationCampaign.findUnique({
        where: {
          id,
        },
        include: {
          creator: {
            select: {
              id: true,
              fullName: true,
            },
          },
          targetUser: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },
          _count: {
            select: {
              notifications: true,
            },
          },
        },
      });

    if (!campaign) {
      throw new NotFoundException(
        'حملة الإشعارات غير موجودة',
      );
    }

    const deliveryStats =
      await this.prisma.notification.groupBy({
        by: ['deliveryStatus'],
        where: {
          campaignId: id,
        },
        _count: {
          _all: true,
        },
      });

    return {
      ...campaign,
      deliveryStats: deliveryStats.map((item) => ({
        status: item.deliveryStatus,
        count: item._count._all,
      })),
    };
  }

  async updateCampaign(
    adminId: string,
    campaignId: string,
    input: UpdateNotificationCampaignInput,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);
    const data = this.buildUpdateData(input);

    return this.prisma.$transaction(async (tx) => {
      const current =
        await tx.notificationCampaign.findUnique({
          where: {
            id,
          },
        });

      if (!current) {
        throw new NotFoundException(
          'حملة الإشعارات غير موجودة',
        );
      }

      if (
        current.status !== NotificationCampaignStatus.DRAFT &&
        current.status !== NotificationCampaignStatus.SCHEDULED
      ) {
        throw new ConflictException(
          'لا يمكن تعديل الحملة إلا وهي مسودة أو مجدولة',
        );
      }

      const nextAudience =
        data.audience !== undefined
          ? data.audience as NotificationAudience
          : current.audience;

      const nextTargetUserId =
        data.targetUserId !== undefined
          ? data.targetUserId as string | null
          : current.targetUserId;

      this.validateAudienceTarget(
        nextAudience,
        nextTargetUserId,
      );

      await this.ensureTargetUser(
        nextTargetUserId,
      );

      const updated =
        await tx.notificationCampaign.update({
          where: {
            id,
          },
          data,
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'NOTIFICATION_CAMPAIGN_UPDATED',
          entityType: 'NotificationCampaign',
          entityId: id,
          meta: {
            changedFields: Object.keys(data),
            previousStatus: current.status,
            newStatus: updated.status,
          },
        },
      });

      return {
        success: true,
        campaign: updated,
      };
    });
  }

  async startCampaign(
    adminId: string,
    campaignId: string,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);

    return this.prisma.$transaction(async (tx) => {
      const campaign =
        await tx.notificationCampaign.findUnique({
          where: {
            id,
          },
        });

      if (!campaign) {
        throw new NotFoundException(
          'حملة الإشعارات غير موجودة',
        );
      }

      if (
        campaign.status !==
        NotificationCampaignStatus.DRAFT
      ) {
        throw new ConflictException(
          'لا يمكن بدء الحملة إلا إذا كانت مسودة',
        );
      }

      if (campaign.scheduledAt !== null) {
        throw new ConflictException(
          'هذه الحملة مجدولة بالفعل وليست حملة فورية',
        );
      }

      this.validateAudienceTarget(
        campaign.audience,
        campaign.targetUserId,
      );

      await this.ensureTargetUser(
        campaign.targetUserId,
      );

      const recipientWhere = this.buildRecipientWhere(
        campaign.audience,
        campaign.targetUserId,
      );

      const totalRecipients = await tx.user.count({
        where: recipientWhere,
      });

      if (totalRecipients === 0) {
        throw new ConflictException(
          'لا يوجد مستخدمون نشطون ضمن الفئة المستهدفة',
        );
      }

      const now = new Date();

      const started = await tx.notificationCampaign.updateMany({
        where: {
          id,
          status: NotificationCampaignStatus.DRAFT,
          scheduledAt: null,
        },
        data: {
          status: NotificationCampaignStatus.SCHEDULED,
          scheduledAt: now,
          totalRecipients,
          updatedAt: now,
        },
      });

      if (started.count !== 1) {
        throw new ConflictException(
          'تم تغيير حالة الحملة بواسطة عملية أخرى، يرجى تحديث البيانات',
        );
      }

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'NOTIFICATION_CAMPAIGN_STARTED',
          entityType: 'NotificationCampaign',
          entityId: id,
          meta: {
            audience: campaign.audience,
            totalRecipients,
            scheduledAt: now.toISOString(),
          },
        },
      });

      const updatedCampaign =
        await tx.notificationCampaign.findUnique({
          where: {
            id,
          },
        });

      return {
        success: true,
        message: 'تم اعتماد الحملة وإضافتها إلى قائمة المعالجة',
        campaign: updatedCampaign,
        totalRecipients,
      };
    });
  }

  async cancelCampaign(
    adminId: string,
    campaignId: string,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);

    return this.prisma.$transaction(async (tx) => {
      const current =
        await tx.notificationCampaign.findUnique({
          where: {
            id,
          },
        });

      if (!current) {
        throw new NotFoundException(
          'حملة الإشعارات غير موجودة',
        );
      }

      if (
        current.status !== NotificationCampaignStatus.DRAFT &&
        current.status !== NotificationCampaignStatus.SCHEDULED
      ) {
        throw new ConflictException(
          'لا يمكن إلغاء الحملة بعد بدء معالجتها',
        );
      }

      const campaign =
        await tx.notificationCampaign.update({
          where: {
            id,
          },
          data: {
            status: NotificationCampaignStatus.CANCELLED,
            cancelledAt: new Date(),
          },
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'NOTIFICATION_CAMPAIGN_CANCELLED',
          entityType: 'NotificationCampaign',
          entityId: id,
          meta: {
            previousStatus: current.status,
          },
        },
      });

      return {
        success: true,
        campaign,
      };
    });
  }
}
