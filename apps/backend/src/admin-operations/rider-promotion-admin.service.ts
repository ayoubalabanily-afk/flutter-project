import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  RiderPromotionStatus,
  RiderPromotionType,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

export interface CreateRiderPromotionInput {
  name: string;
  description?: string;
  type: RiderPromotionType;
  rewardAmount: string | number;
  requiredRideCount?: number;
  rewardExpiryDays?: number;
  budgetAmount: string | number;
  maxRewards?: number;
  perUserLimit?: number;
  promoCode?: string;
  conditions?: Prisma.InputJsonValue | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
}

export interface UpdateRiderPromotionInput {
  name?: string;
  description?: string | null;
  type?: RiderPromotionType;
  rewardAmount?: string | number;
  requiredRideCount?: number | null;
  rewardExpiryDays?: number | null;
  budgetAmount?: string | number;
  maxRewards?: number | null;
  perUserLimit?: number;
  promoCode?: string | null;
  conditions?: Prisma.InputJsonValue | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
}

export interface ListRiderPromotionsInput {
  status?: RiderPromotionStatus;
  type?: RiderPromotionType;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class RiderPromotionAdminService {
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

    if (
      typeof value !== 'string' &&
      !(value instanceof Date)
    ) {
      throw new BadRequestException(
        `تاريخ ${fieldName} غير صالح`,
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
        `تاريخ ${fieldName} غير صالح`,
      );
    }

    return parsed;
  }

  private validateType(value: RiderPromotionType) {
    if (!Object.values(RiderPromotionType).includes(value)) {
      throw new BadRequestException(
        'نوع عرض الركاب غير صالح',
      );
    }

    return value;
  }

  private validatePromoCode(
    value: string | null | undefined,
  ) {
    if (value === undefined || value === null) {
      return value;
    }

    const code = value.trim().toUpperCase();

    if (
      code.length < 3 ||
      code.length > 40 ||
      !/^[A-Z0-9_-]+$/.test(code)
    ) {
      throw new BadRequestException(
        'كود العرض يجب أن يحتوي على أحرف إنجليزية أو أرقام أو شرطة فقط',
      );
    }

    return code;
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
      startsAt >= endsAt
    ) {
      throw new BadRequestException(
        'تاريخ نهاية الحملة يجب أن يكون بعد تاريخ بدايتها',
      );
    }
  }

  private buildCreateData(
    input: CreateRiderPromotionInput,
    adminId: string,
  ): Prisma.RiderPromotionCampaignUncheckedCreateInput {
    if (!input || typeof input !== 'object') {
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

    const rewardExpiryDays =
      this.validatePositiveInteger(
        input.rewardExpiryDays,
        'مدة صلاحية المكافأة',
      );

    const maxRewards =
      this.validatePositiveInteger(
        input.maxRewards,
        'الحد الأقصى للمكافآت',
      );

    const perUserLimit =
      input.perUserLimit === undefined
        ? 1
        : this.validatePositiveInteger(
            input.perUserLimit,
            'حد المكافآت لكل مستخدم',
          );

    if (
      type === RiderPromotionType.RIDE_MILESTONE &&
      requiredRideCount === undefined
    ) {
      throw new BadRequestException(
        'يجب تحديد عدد الرحلات المطلوبة لهذا العرض',
      );
    }

    const promoCode = this.validatePromoCode(
      input.promoCode,
    );

    if (
      type === RiderPromotionType.PROMO_CODE &&
      !promoCode
    ) {
      throw new BadRequestException(
        'يجب تحديد كود العرض',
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
      rewardExpiryDays: rewardExpiryDays ?? null,
      budgetAmount,
      maxRewards: maxRewards ?? null,
      perUserLimit: perUserLimit ?? 1,
      promoCode: promoCode ?? null,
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
    input: UpdateRiderPromotionInput,
  ): Prisma.RiderPromotionCampaignUpdateInput {
    if (!input || typeof input !== 'object') {
      throw new BadRequestException(
        'بيانات تعديل الحملة غير صالحة',
      );
    }

    const data: Prisma.RiderPromotionCampaignUpdateInput = {};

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

    if (input.rewardExpiryDays !== undefined) {
      data.rewardExpiryDays =
        this.validatePositiveInteger(
          input.rewardExpiryDays,
          'مدة صلاحية المكافأة',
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

    if (input.perUserLimit !== undefined) {
      data.perUserLimit =
        this.validatePositiveInteger(
          input.perUserLimit,
          'حد المكافآت لكل مستخدم',
        ) as number;
    }

    if (input.promoCode !== undefined) {
      data.promoCode =
        this.validatePromoCode(input.promoCode);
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
    input: CreateRiderPromotionInput,
  ) {
    await this.ensureAdmin(adminId);

    const data = this.buildCreateData(
      input,
      adminId,
    );

    return this.prisma.$transaction(async (tx) => {
      const campaign =
        await tx.riderPromotionCampaign.create({
          data,
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'RIDER_PROMOTION_CAMPAIGN_CREATED',
          entityType: 'RiderPromotionCampaign',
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
    input: ListRiderPromotionsInput = {},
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

    const where: Prisma.RiderPromotionCampaignWhereInput = {
      ...(input.status
        ? { status: input.status }
        : {}),
      ...(input.type
        ? { type: input.type }
        : {}),
      ...(input.search?.trim()
        ? {
            OR: [
              {
                name: {
                  contains: input.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                promoCode: {
                  contains: input.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.riderPromotionCampaign.findMany({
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
                costs: true,
              },
            },
          },
        }),

        this.prisma.riderPromotionCampaign.count({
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
      await this.prisma.riderPromotionCampaign.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              rewards: true,
              walletTransactions: true,
              costs: true,
            },
          },
        },
      });

    if (!campaign) {
      throw new NotFoundException(
        'حملة العرض غير موجودة',
      );
    }

    const [costs, rewards] = await Promise.all([
      this.prisma.riderPromotionCost.aggregate({
        where: {
          campaignId: id,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.riderPromotionReward.groupBy({
        by: ['status'],
        where: {
          campaignId: id,
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    return {
      ...campaign,
      rewardAmount: campaign.rewardAmount.toString(),
      budgetAmount: campaign.budgetAmount.toString(),
      spentAmount: campaign.spentAmount.toString(),
      actualSupportCost:
        costs._sum.amount?.toString() ?? '0',
      rewardStatuses: rewards.map((item) => ({
        status: item.status,
        count: item._count._all,
      })),
    };
  }

  async updateCampaign(
    adminId: string,
    campaignId: string,
    input: UpdateRiderPromotionInput,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);
    const data = this.buildUpdateData(input);

    return this.prisma.$transaction(async (tx) => {
      const current =
        await tx.riderPromotionCampaign.findUnique({
          where: { id },
        });

      if (!current) {
        throw new NotFoundException(
          'حملة العرض غير موجودة',
        );
      }

      if (
        current.status !== RiderPromotionStatus.DRAFT &&
        current.status !== RiderPromotionStatus.PAUSED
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
          ? this.validateDate(input.startsAt, 'البداية') ?? null
          : current.startsAt;

      const nextEndsAt =
        input.endsAt !== undefined
          ? this.validateDate(input.endsAt, 'النهاية') ?? null
          : current.endsAt;

      this.validateCampaignDates(
        nextStartsAt,
        nextEndsAt,
      );

      if (
        nextBudgetAmount.lessThan(current.spentAmount)
      ) {
        throw new ConflictException(
          'لا يمكن تخفيض الميزانية إلى أقل من المصروف الفعلي',
        );
      }

      const updated =
        await tx.riderPromotionCampaign.update({
          where: { id },
          data,
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'RIDER_PROMOTION_CAMPAIGN_UPDATED',
          entityType: 'RiderPromotionCampaign',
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
    status: RiderPromotionStatus,
  ) {
    await this.ensureAdmin(adminId);

    const id = this.validateId(campaignId);

    if (!Object.values(RiderPromotionStatus).includes(status)) {
      throw new BadRequestException(
        'حالة الحملة غير صالحة',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const campaign =
        await tx.riderPromotionCampaign.findUnique({
          where: { id },
        });

      if (!campaign) {
        throw new NotFoundException(
          'حملة العرض غير موجودة',
        );
      }

      const allowedTransitions: Record<
        RiderPromotionStatus,
        RiderPromotionStatus[]
      > = {
        DRAFT: [
          RiderPromotionStatus.ACTIVE,
          RiderPromotionStatus.CANCELLED,
        ],
        ACTIVE: [
          RiderPromotionStatus.PAUSED,
          RiderPromotionStatus.COMPLETED,
          RiderPromotionStatus.CANCELLED,
        ],
        PAUSED: [
          RiderPromotionStatus.ACTIVE,
          RiderPromotionStatus.COMPLETED,
          RiderPromotionStatus.CANCELLED,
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
        status === RiderPromotionStatus.ACTIVE &&
        campaign.endsAt &&
        campaign.endsAt <= new Date()
      ) {
        throw new BadRequestException(
          'لا يمكن تفعيل حملة انتهى تاريخها',
        );
      }

      const updated =
        await tx.riderPromotionCampaign.update({
          where: { id },
          data: { status },
        });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: 'RIDER_PROMOTION_CAMPAIGN_STATUS_CHANGED',
          entityType: 'RiderPromotionCampaign',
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
