import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/jwt.guard';

import { AdminReportsService } from './admin-reports.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REPORT_DAYS = 366;

@Controller('admin/reports')
@UseGuards(JwtAuthGuard)
export class AdminReportsController {
  constructor(
    private readonly reports: AdminReportsService,
  ) {}

  private ensureAdmin(
    req: AuthenticatedRequest,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه التقارير متاحة للإدارة فقط',
      );
    }
  }

  private parseDate(
    value: string | undefined,
    fieldName: string,
    endOfDay = false,
  ): Date | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
    const dateTimePattern =
      /^\d{4}-\d{2}-\d{2}T.+$/;

    if (
      !dateOnlyPattern.test(value) &&
      !dateTimePattern.test(value)
    ) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    if (dateOnlyPattern.test(value)) {
      const [year, month, day] = value
        .split('-')
        .map(Number);

      const validationDate = new Date(
        Date.UTC(year, month - 1, day),
      );

      if (
        validationDate.getUTCFullYear() !== year ||
        validationDate.getUTCMonth() !== month - 1 ||
        validationDate.getUTCDate() !== day
      ) {
        throw new BadRequestException(
          `قيمة ${fieldName} غير صالحة`,
        );
      }

      const time = endOfDay
        ? '23:59:59.999'
        : '00:00:00.000';

      const parsed = new Date(
        `${value}T${time}+02:00`,
      );

      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException(
          `قيمة ${fieldName} غير صالحة`,
        );
      }

      return parsed;
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return parsed;
  }

  @Get('overview')
  getOverview(
    @Req() req: AuthenticatedRequest,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    this.ensureAdmin(req);

    const parsedDateFrom = this.parseDate(
      dateFrom,
      'تاريخ البداية',
    );

    const parsedDateTo = this.parseDate(
      dateTo,
      'تاريخ النهاية',
      true,
    );

    if (
      parsedDateFrom &&
      parsedDateTo &&
      parsedDateFrom > parsedDateTo
    ) {
      throw new BadRequestException(
        'تاريخ البداية يجب ألا يكون بعد تاريخ النهاية',
      );
    }

    if (
      parsedDateFrom &&
      parsedDateTo
    ) {
      const difference =
        Math.ceil(
          (
            parsedDateTo.getTime() -
            parsedDateFrom.getTime()
          ) / DAY_MS,
        ) + 1;

      if (difference > MAX_REPORT_DAYS) {
        throw new BadRequestException(
          'الفترة القصوى للتقرير هي 366 يوماً',
        );
      }
    }

    return this.reports.getOverview(
      req.user.id,
      {
        dateFrom: parsedDateFrom,
        dateTo: parsedDateTo,
      },
    );
  }
}
