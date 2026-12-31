import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  DriverIncentiveStatus,
  DriverIncentiveType,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

export interface CreateDriverIncentiveInput {
  name: string;
  description?: string;
  type: DriverIncentiveType;
  rewardAmount: string | number;
  requiredRideCount?: number;
  budgetAmount: string | number;
  maxRewards?: number;
  conditions?: Prisma.InputJsonValue | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
}

export interface UpdateDriverIncentiveInput {
  name?: string;
  description?: string | null;
  type?: DriverIncentiveType;
  rewardAmount?: string | number;
  requiredRideCount?: number | null;
  budgetAmount?: string | number;
  maxRewards?: number | null;
  conditions?: Prisma.InputJsonValue | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
}

export interface ListDriverIncentivesInput {
  status?: DriverIncentiveStatus;
  type?: DriverIncentiveType;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class DriverIncentiveAdminService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureAdmin(adminId: string) {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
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

  private validateId(value: string) {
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

  private validateName(value: string) {
    if (
      typeof value !== 'string' ||
      value.trim().length < 3 ||
      value.trim().length > 120
    ) {
      throw new BadRequestException(
        'اسم الحملة مطلوب ويجب ألا يتجاوز 120 حرفاً',
      );
    }

    return value.trim();
  }

  private validateDescription(
    value: string | null | undefined,
  ) {
    if (value === undefined) {
      return undefined;
    }

    if (value === null) {
      return null;
    }

    if (
      typeof value !== 'string' ||
      value.trim().length > 1000
    ) {
      throw new BadRequestException(
        'وصف الحملة غير صالح',
      );
    }

    return value.trim() || null;
  }

  private validateAmount(
    value: string | number,
    fieldName: string,
  ) {
    let amount: Prisma.Decimal;

    try {
      amount = new Prisma.Decimal(value);
    } catch {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    if (
      !amount.isFinite() ||
      !amount.greaterThan(0) ||
      amount.greaterThan(1000000000)
    ) {
      throw new BadRequestException(
        `قيمة ${fieldName} يجب أن تكون أكبر من صفر`,
      );
    }

    if (amount.decimalPlaces() > 2) {
      throw new BadRequestException(
        `قيمة ${fieldName} يجب ألا تتجاوز منزلتين عشريتين`,
      );
    }

    return amount;
  }

  private validatePositiveInteger(
    value: number | null | undefined,
    fieldName: string,
    allowNull = false,
  ) {
    if (value === undefined) {
      return undefined;
    }

    if (value === null && allowNull) {
      return null;
    }

    if (
      !Number.isInteger(value) ||
      (value as number) < 1 ||
      (value as number) > 10000000
    ) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return value;
  }

  private validateDate(
    value: Date | string | null | undefined,
    fieldName: string,
  ): Date | null | undefined {
    if (value === undefined || value === null) {
      return value;
    }

    let date: Date;

    if (value instanceof Date) {
      date = value;
    } else if (typeof value === 'string') {
      if (value.trim().length === 0) {
        throw new BadRequestException(
          `تاريخ ${fieldName} غير صالح`,
        );
      }

      date = new Date(value);
    } else {
      throw new BadRequestException(
        `تاريخ ${fieldName} غير صالح`,
      );
    }

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(
        `تاريخ ${fieldName} غير صالح`,
      );
    }

    return date;
  }

  private validateType(value: DriverIncentiveType) {
    if (
      !Object.values(DriverIncentiveType).includes(value)
    ) {
      throw new BadRequestException(
        'نوع حافز السائقين غير صالح',
      );
    }

    return value;
  }

  private validateConditions(
    value: Prisma.InputJsonValue | null | undefined,
  ) {
    if (value === undefined || value === null) {
      return value;
    }

    if (
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      throw new BadRequestException(
        'شروط الحملة يجب أن تكون كائناً صالحاً',
      );
    }

    return value;
  }

  private validateCampaignDates(
    startsAt?: Date | null,
    endsAt?: Date | null,
  ) {
    if (
      startsAt &&
      endsAt &&
      startsAt.getTime() >= endsAt.getTime()
    ) {
      throw new BadRequestException(
        'تاريخ نهاية الحملة يجب أن يكون بعد تاريخ بدايتها',
      );
    }
  }

  private buildCreateData(
    input: CreateDriverIncentiveInput,
    adminId: string,
  ): Prisma.DriverIncentiveCampaignUncheckedCreateInput {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    ) {
      throw new BadRequestException(
        'بيانات الحملة غير صالحة',
      );
    }

    const name = this.validateName(input.name);
    const type = this.validateType(input.type);

    const rewardAmount = this.validateAmount(
      input.rewardAmount,
      'المكافأة',
    );

    const budgetAmount = this.validateAmount(
      input.budgetAmount,
      'الميزانية',
    );

    if (rewardAmount.greaterThan(budgetAmount)) {
      throw new BadRequestException(
        'قيمة المكافأة لا يمكن أن تتجاوز ميزانية الحملة',
      );
    }

    const requiredRideCount =
      this.validatePositiveInteger(
        input.requiredRideCount,
        'عدد الرحلات المطلوبة',
      );

    const maxRewards =
      this.validatePositiveInteger(
        input.maxRewards,
        'الحد الأقصى للمكافآت',
      );

    if (
      type === DriverIncentiveType.RIDE_MILESTONE &&
      requiredRideCount === undefined
    ) {
      throw new BadRequestException(
        'يجب تحديد عدد الرحلات المطلوبة لهذا الحافز',
      );
    }

    const startsAt = this.validateDate(
      input.startsAt,
      'البداية',
    );

    const endsAt = this.validateDate(
      input.endsAt,
      'النهاية',
    );

    this.validateCampaignDates(
      startsAt,
      endsAt,
    );

    const conditions = this.validateConditions(
      input.conditions,
    );

    return {
      name,
      description: this.validateDescription(
        input.description,
      ),
      type,
      rewardAmount,
      requiredRideCount: requiredRideCount ?? null,
      budgetAmount,
      maxRewards: maxRewards ?? null,
      conditions:
        conditions === null
          ? Prisma.DbNull
          : conditions,
      startsAt: startsAt ?? null,
      endsAt: endsAt ?? null,
      createdBy: adminId,
    };
  }

  private buildUpdateData(
    input: UpdateDriverIncentiveInput,
  ): Prisma.DriverIncentiveCampaignUpdateInput {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    ) {
      throw new BadRequestException(
        'بيانات تعديل الحملة غير صالحة',
      );
    }

    const data: Prisma.DriverIncentiveCampaignUpdateInput = {};

    if (input.name !== undefined) {
      data.name = this.validateName(input.name);
    }

    if (input.description !== undefined) {
      data.description = this.validateDescription(
        input.description,
      );
    }

    if (input.type !== undefined) {
      data.type = this.validateType(input.type);
    }

    if (input.rewardAmount !== undefined) {
      data.rewardAmount = this.validateAmount(
        input.rewardAmount,
        'المكافأة',
      );
    }

    if (input.budgetAmount !== undefined) {
      data.budgetAmount = this.validateAmount(
        input.budgetAmount,
        'الميزانية',
      );
    }

    if (input.requiredRideCount !== undefined) {
      data.requiredRideCount =
        this.validatePositiveInteger(
          input.requiredRideCount,
          'عدد الرحلات المطلوبة',
          true,
        );
    }

    if (input.maxRewards !== undefined) {
      data.maxRewards =
        this.validatePositiveInteger(
          input.maxRewards,
          'الحد الأقصى للمكافآت',
          true,
        );
    }

    if (input.conditions !== undefined) {
      const conditions = this.validateConditions(
        input.conditions,
      );

      data.conditions =
        conditions === null
          ? Prisma.DbNull
          : conditions;
    }

    if (input.startsAt !== undefined) {
      data.startsAt = this.validateDate(
        input.startsAt,
        'البداية',
      );
    }

    if (input.endsAt !== undefined) {
      data.endsAt = this.validateDate(
        input.endsAt,
        'النهاية',
      );
    }

    return data;
  }

  async createCampaign(
    adminId: string,
    input: CreateDriverIncentiveInput,
  ) {
    await this.ensureAdmin(adminId);

    const data = this.buildCreateData(
      input,
      adminId,
    );

    return this.prisma.$transaction(async (tx) => {
      const campaign =
        await tx.driverIncentiveCampaign.create({
          data,
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'DRIVER_INCENTIVE_CAMPAIGN_CREATED',
          entityType: 'DriverIncentiveCampaign',
          entityId: campaign.id,
          meta: {
            name: campaign.name,
            type: campaign.type,
            rewardAmount: campaign.rewardAmount.toString(),
            budgetAmount: campaign.budgetAmount.toString(),
          },
        },
      });

      return {
        success: true,
        campaign,
      };
    });
  }

  async listCampaigns(
    adminId: string,
    input: ListDriverIncentivesInput = {},
  ) {
    await this.ensureAdmin(adminId);

    const page = input.page ?? 1;
    const limit = input.limit ?? 20;

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException(
        'بيانات تقسيم النتائج غير صالحة',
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

    const where: Prisma.DriverIncentiveCampaignWhereInput = {
      ...(input.status
        ? { status: input.status }
        : {}),
      ...(input.type
        ? { type: input.type }
        : {}),
      ...(input.search?.trim()
        ? {
            name: {
              contains: input.search.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.driverIncentiveCampaign.findMany({
          where,
          orderBy: [
            { createdAt: 'desc' },
            { id: 'desc' },
          ],
          skip,
          take: limit,
          include: {
            _count: {
              select: {
                rewards: true,
              },
            },
          },
        }),

        this.prisma.driverIncentiveCampaign.count({
          where,
        }),
      ]);

    return {
      items: items.map((campaign) => ({
        ...campaign,
        rewardAmount: campaign.rewardAmount.toString(),
        budgetAmount: campaign.budgetAmount.toString(),
        spentAmount: campaign.spentAmount.toString(),
      })),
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
      await this.prisma.driverIncentiveCampaign.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              rewards: true,
            },
          },
        },
      });

    if (!campaign) {
      throw new NotFoundException(
        'حملة الحوافز غير موجودة',
      );
    }

    const [rewards, paidRewards] = await Promise.all([
      this.prisma.driverIncentiveReward.groupBy({
        by: ['status'],
        where: {
          campaignId: id,
        },
        _count: {
          _all: true,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.driverIncentiveReward.aggregate({
        where: {
          campaignId: id,
          status: 'PAID',
        },
        _sum: {
          amount: true,
        },
      }),
    ]);

    return {
      ...campaign,
      rewardAmount: campaign.rewardAmount.toString(),
      budgetAmount: campaign.budgetAmount.toString(),
      spentAmount: campaign.spentAmount.toString(),
      paidAmount:
        paidRewards._sum.amount?.toString() ?? '0',
      rewardStatuses: rewards.map((item) => ({
        status: item.status,
        count: item._count._all,
        amount: item._sum.amount?.toString() ?? '0',
      })),
    };
  }

  async updateCampaign(
    adminId: string,
    campaignId: string,
    input: UpdateDriverIncentiveInput,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);
    const data = this.buildUpdateData(input);

    return this.prisma.$transaction(async (tx) => {
      const current =
        await tx.driverIncentiveCampaign.findUnique({
          where: { id },
        });

      if (!current) {
        throw new NotFoundException(
          'حملة الحوافز غير موجودة',
        );
      }

      if (
        current.status !== DriverIncentiveStatus.DRAFT &&
        current.status !== DriverIncentiveStatus.PAUSED
      ) {
        throw new ConflictException(
          'لا يمكن تعديل بيانات الحملة إلا وهي مسودة أو متوقفة مؤقتاً',
        );
      }

      const nextRewardAmount =
        data.rewardAmount instanceof Prisma.Decimal
          ? data.rewardAmount
          : current.rewardAmount;

      const nextBudgetAmount =
        data.budgetAmount instanceof Prisma.Decimal
          ? data.budgetAmount
          : current.budgetAmount;

      if (
        nextRewardAmount.greaterThan(nextBudgetAmount)
      ) {
        throw new BadRequestException(
          'قيمة المكافأة لا يمكن أن تتجاوز ميزانية الحملة',
        );
      }

      const nextStartsAt =
        input.startsAt !== undefined
          ? this.validateDate(
              input.startsAt,
              'البداية',
            )
          : current.startsAt;

      const nextEndsAt =
        input.endsAt !== undefined
          ? this.validateDate(
              input.endsAt,
              'النهاية',
            )
          : current.endsAt;

      this.validateCampaignDates(
        nextStartsAt,
        nextEndsAt,
      );

      if (
        nextBudgetAmount.lessThan(current.spentAmount)
      ) {
        throw new ConflictException(
          'لا يمكن تخفيض الميزانية إلى أقل من المبلغ المصروف',
        );
      }

      const updated =
        await tx.driverIncentiveCampaign.update({
          where: { id },
          data,
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'DRIVER_INCENTIVE_CAMPAIGN_UPDATED',
          entityType: 'DriverIncentiveCampaign',
          entityId: id,
          meta: {
            changedFields: Object.keys(data),
          },
        },
      });

      return {
        success: true,
        campaign: updated,
      };
    });
  }

  async changeCampaignStatus(
    adminId: string,
    campaignId: string,
    status: DriverIncentiveStatus,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);

    if (
      !Object.values(DriverIncentiveStatus).includes(status)
    ) {
      throw new BadRequestException(
        'حالة الحملة غير صالحة',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const campaign =
        await tx.driverIncentiveCampaign.findUnique({
          where: { id },
        });

      if (!campaign) {
        throw new NotFoundException(
          'حملة الحوافز غير موجودة',
        );
      }

      const allowedTransitions: Record<
        DriverIncentiveStatus,
        DriverIncentiveStatus[]
      > = {
        DRAFT: [
          DriverIncentiveStatus.ACTIVE,
          DriverIncentiveStatus.CANCELLED,
        ],
        ACTIVE: [
          DriverIncentiveStatus.PAUSED,
          DriverIncentiveStatus.COMPLETED,
          DriverIncentiveStatus.CANCELLED,
        ],
        PAUSED: [
          DriverIncentiveStatus.ACTIVE,
          DriverIncentiveStatus.COMPLETED,
          DriverIncentiveStatus.CANCELLED,
        ],
        COMPLETED: [],
        CANCELLED: [],
      };

      if (
        !allowedTransitions[campaign.status].includes(status)
      ) {
        throw new ConflictException(
          'لا يمكن الانتقال من حالة الحملة الحالية إلى الحالة المطلوبة',
        );
      }

      if (
        status === DriverIncentiveStatus.ACTIVE &&
        campaign.endsAt &&
        campaign.endsAt <= new Date()
      ) {
        throw new BadRequestException(
          'لا يمكن تفعيل حملة انتهى تاريخها',
        );
      }

      const updated =
        await tx.driverIncentiveCampaign.update({
          where: { id },
          data: { status },
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'DRIVER_INCENTIVE_CAMPAIGN_STATUS_CHANGED',
          entityType: 'DriverIncentiveCampaign',
          entityId: id,
          meta: {
            previousStatus: campaign.status,
            newStatus: status,
          },
        },
      });

      return {
        success: true,
        campaign: updated,
      };
    });
  }
}
