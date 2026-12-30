import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  RiderPromotionStatus,
  RiderPromotionType,
} from '@prisma/client';

import { JwtAuthGuard } from '../auth/jwt.guard';

import {
  CreateRiderPromotionInput,
  ListRiderPromotionsInput,
  RiderPromotionAdminService,
  UpdateRiderPromotionInput,
} from './rider-promotion-admin.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

interface ChangePromotionStatusBody {
  status: RiderPromotionStatus;
}

@Controller('admin/rider-promotions')
@UseGuards(JwtAuthGuard)
export class RiderPromotionAdminController {
  constructor(
    private readonly promotions: RiderPromotionAdminService,
  ) {}

  private parsePositiveInteger(
    value: string | undefined,
    fallback: number,
    maximum = 100,
  ): number {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return fallback;
    }

    const parsed = Number(value);

    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > maximum
    ) {
      throw new BadRequestException(
        'قيمة الصفحة أو عدد النتائج غير صالحة',
      );
    }

    return parsed;
  }

  private parseEnum<T extends string>(
    value: string | undefined,
    allowedValues: readonly T[],
    fieldName: string,
  ): T | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    if (!allowedValues.includes(value as T)) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return value as T;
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

  private validateSearch(search?: string) {
    if (
      search !== undefined &&
      (
        typeof search !== 'string' ||
        search.length > 120
      )
    ) {
      throw new BadRequestException(
        'عبارة البحث غير صالحة',
      );
    }

    return search;
  }

  @Get()
  listCampaigns(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const input: ListRiderPromotionsInput = {
      status: this.parseEnum(
        status,
        Object.values(RiderPromotionStatus),
        'حالة الحملة',
      ),
      type: this.parseEnum(
        type,
        Object.values(RiderPromotionType),
        'نوع العرض',
      ),
      search: this.validateSearch(search),
      page: this.parsePositiveInteger(
        page,
        1,
        1000000,
      ),
      limit: this.parsePositiveInteger(
        limit,
        20,
      ),
    };

    return this.promotions.listCampaigns(
      req.user.id,
      input,
    );
  }

  @Post()
  createCampaign(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateRiderPromotionInput,
  ) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'بيانات الحملة غير صالحة',
      );
    }

    return this.promotions.createCampaign(
      req.user.id,
      body,
    );
  }

  @Get(':id')
  getCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
  ) {
    return this.promotions.getCampaign(
      req.user.id,
      this.validateId(campaignId),
    );
  }

  @Patch(':id')
  updateCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
    @Body() body: UpdateRiderPromotionInput,
  ) {
    this.validateId(campaignId);

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'بيانات تعديل الحملة غير صالحة',
      );
    }

    return this.promotions.updateCampaign(
      req.user.id,
      campaignId,
      body,
    );
  }

  @Post(':id/status')
  changeCampaignStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
    @Body() body: ChangePromotionStatusBody,
  ) {
    this.validateId(campaignId);

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'بيانات تغيير حالة الحملة غير صالحة',
      );
    }

    const status = this.parseEnum(
      body.status,
      Object.values(RiderPromotionStatus),
      'حالة الحملة',
    );

    if (!status) {
      throw new BadRequestException(
        'حالة الحملة مطلوبة',
      );
    }

    return this.promotions.changeCampaignStatus(
      req.user.id,
      campaignId,
      status,
    );
  }
}
