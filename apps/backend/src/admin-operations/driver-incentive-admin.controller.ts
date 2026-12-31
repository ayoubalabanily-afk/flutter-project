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
  DriverIncentiveStatus,
  DriverIncentiveType,
} from '@prisma/client';

import { JwtAuthGuard } from '../auth/jwt.guard';

import {
  CreateDriverIncentiveInput,
  DriverIncentiveAdminService,
  UpdateDriverIncentiveInput,
} from './driver-incentive-admin.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

interface ChangeIncentiveStatusBody {
  status: DriverIncentiveStatus;
}

@Controller('admin/driver-incentives')
@UseGuards(JwtAuthGuard)
export class DriverIncentiveAdminController {
  constructor(
    private readonly incentives: DriverIncentiveAdminService,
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
    return this.incentives.listCampaigns(
      req.user.id,
      {
        status: this.parseEnum(
          status,
          Object.values(DriverIncentiveStatus),
          'حالة الحملة',
        ),
        type: this.parseEnum(
          type,
          Object.values(DriverIncentiveType),
          'نوع الحافز',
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
      },
    );
  }

  @Post()
  createCampaign(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateDriverIncentiveInput,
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

    return this.incentives.createCampaign(
      req.user.id,
      body,
    );
  }

  @Get(':id')
  getCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
  ) {
    return this.incentives.getCampaign(
      req.user.id,
      this.validateId(campaignId),
    );
  }

  @Patch(':id')
  updateCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
    @Body() body: UpdateDriverIncentiveInput,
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

    return this.incentives.updateCampaign(
      req.user.id,
      campaignId,
      body,
    );
  }

  @Post(':id/status')
  changeCampaignStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
    @Body() body: ChangeIncentiveStatusBody,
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
      Object.values(DriverIncentiveStatus),
      'حالة الحملة',
    );

    if (!status) {
      throw new BadRequestException(
        'حالة الحملة مطلوبة',
      );
    }

    return this.incentives.changeCampaignStatus(
      req.user.id,
      campaignId,
      status,
    );
  }
}
