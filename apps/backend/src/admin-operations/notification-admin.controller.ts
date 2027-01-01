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
  NotificationAudience,
  NotificationCampaignStatus,
  NotificationCategory,
} from '@prisma/client';

import { JwtAuthGuard } from '../auth/jwt.guard';

import {
  CreateNotificationCampaignInput,
  ListNotificationCampaignsInput,
  NotificationAdminService,
  UpdateNotificationCampaignInput,
} from './notification-admin.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

interface PreviewRecipientsBody {
  audience: NotificationAudience;
  targetUserId?: string | null;
}

@Controller('admin/notifications')
@UseGuards(JwtAuthGuard)
export class NotificationAdminController {
  constructor(
    private readonly notifications: NotificationAdminService,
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

  private validateBody<T>(
    body: T,
    message: string,
  ): asserts body is T {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(message);
    }
  }

  @Get()
  listCampaigns(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('audience') audience?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const input: ListNotificationCampaignsInput = {
      status: this.parseEnum(
        status,
        Object.values(NotificationCampaignStatus),
        'حالة الحملة',
      ),
      category: this.parseEnum(
        category,
        Object.values(NotificationCategory),
        'تصنيف الإشعار',
      ),
      audience: this.parseEnum(
        audience,
        Object.values(NotificationAudience),
        'الفئة المستهدفة',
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

    return this.notifications.listCampaigns(
      req.user.id,
      input,
    );
  }

  @Post()
  createCampaign(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateNotificationCampaignInput,
  ) {
    this.validateBody(
      body,
      'بيانات حملة الإشعارات غير صالحة',
    );

    return this.notifications.createCampaign(
      req.user.id,
      body,
    );
  }

  @Post('preview')
  previewRecipients(
    @Req() req: AuthenticatedRequest,
    @Body() body: PreviewRecipientsBody,
  ) {
    this.validateBody(
      body,
      'بيانات معاينة المستلمين غير صالحة',
    );

    const audience = this.parseEnum(
      body.audience,
      Object.values(NotificationAudience),
      'الفئة المستهدفة',
    );

    if (!audience) {
      throw new BadRequestException(
        'الفئة المستهدفة مطلوبة',
      );
    }

    return this.notifications.previewRecipients(
      req.user.id,
      audience,
      body.targetUserId,
    );
  }

  @Post(':id/send')
  startCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
  ) {
    return this.notifications.startCampaign(
      req.user.id,
      this.validateId(campaignId),
    );
  }

  @Get(':id')
  getCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
  ) {
    return this.notifications.getCampaign(
      req.user.id,
      this.validateId(campaignId),
    );
  }

  @Patch(':id')
  updateCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
    @Body() body: UpdateNotificationCampaignInput,
  ) {
    const id = this.validateId(campaignId);

    this.validateBody(
      body,
      'بيانات تعديل الحملة غير صالحة',
    );

    return this.notifications.updateCampaign(
      req.user.id,
      id,
      body,
    );
  }

  @Post(':id/cancel')
  cancelCampaign(
    @Req() req: AuthenticatedRequest,
    @Param('id') campaignId: string,
  ) {
    return this.notifications.cancelCampaign(
      req.user.id,
      this.validateId(campaignId),
    );
  }
}
