import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  PaymentStatus,
  RideStatus,
  VehicleType,
} from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { AdminRidesService } from './admin-rides.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

@Controller('admin/rides')
@UseGuards(JwtAuthGuard)
export class AdminRidesController {
  constructor(
    private readonly rides: AdminRidesService,
  ) {}

  private ensureAdmin(req: AuthenticatedRequest) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }
  }

  private parsePositiveInteger(
    value: string | undefined,
    fallback: number,
    maximum?: number,
  ) {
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
      (
        maximum !== undefined &&
        parsed > maximum
      )
    ) {
      throw new BadRequestException(
        'قيمة رقم الصفحة أو عدد النتائج غير صالحة',
      );
    }

    return parsed;
  }

  private parseBoolean(
    value: string | undefined,
    fieldName: string,
  ): boolean {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return false;
    }

    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }

    throw new BadRequestException(
      `قيمة ${fieldName} غير صالحة`,
    );
  }

  private makeUtcDate(
    year: number,
    month: number,
    day: number,
  ): Date {
    const date = new Date(0);

    date.setUTCFullYear(
      year,
      month - 1,
      day,
    );

    date.setUTCHours(0, 0, 0, 0);

    return date;
  }

  private getTripoliOffset(date: Date): number {
    const formatter = new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: 'Africa/Tripoli',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      },
    );

    const parts = formatter.formatToParts(date);
    const values: Record<string, number> = {};

    for (const part of parts) {
      if (part.type !== 'literal') {
        values[part.type] = Number(part.value);
      }
    }

    const localTimeAsUtc = this.makeUtcDate(
      values.year,
      values.month,
      values.day,
    );

    localTimeAsUtc.setUTCHours(
      values.hour,
      values.minute,
      values.second,
      0,
    );

    return localTimeAsUtc.getTime() - date.getTime();
  }

  private tripoliMidnightToUtc(
    year: number,
    month: number,
    day: number,
  ): Date {
    const localDateAsUtc = this.makeUtcDate(
      year,
      month,
      day,
    );

    let utcTimestamp = localDateAsUtc.getTime();

    for (let attempt = 0; attempt < 2; attempt++) {
      const offset = this.getTripoliOffset(
        new Date(utcTimestamp),
      );

      utcTimestamp =
        localDateAsUtc.getTime() - offset;
    }

    return new Date(utcTimestamp);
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

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    if (dateOnlyPattern.test(value)) {
      const [year, month, day] = value
        .split('-')
        .map(Number);

      const normalized = this.makeUtcDate(
        year,
        month,
        day,
      );

      if (
        normalized.getUTCFullYear() !== year ||
        normalized.getUTCMonth() !== month - 1 ||
        normalized.getUTCDate() !== day
      ) {
        throw new BadRequestException(
          `قيمة ${fieldName} غير صالحة`,
        );
      }

      if (endOfDay) {
        const nextDay = this.makeUtcDate(
          year,
          month,
          day + 1,
        );

        return new Date(
          this.tripoliMidnightToUtc(
            nextDay.getUTCFullYear(),
            nextDay.getUTCMonth() + 1,
            nextDay.getUTCDate(),
          ).getTime() - 1,
        );
      }

      return this.tripoliMidnightToUtc(
        year,
        month,
        day,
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

    if (
      !allowedValues.includes(value as T)
    ) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return value as T;
  }

  @Get()
  listRides(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('vehicleType') vehicleType?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('cancelledOnly') cancelledOnly?: string,
  ) {
    this.ensureAdmin(req);

    if (
      search !== undefined &&
      search.length > 120
    ) {
      throw new BadRequestException(
        'عبارة البحث طويلة جداً',
      );
    }

    const rideStatus = this.parseEnum(
      status,
      Object.values(RideStatus),
      'حالة الرحلة',
    );

    const selectedPaymentStatus = this.parseEnum(
      paymentStatus,
      Object.values(PaymentStatus),
      'حالة الدفع',
    );

    const selectedVehicleType = this.parseEnum(
      vehicleType,
      Object.values(VehicleType),
      'نوع المركبة',
    );

    const selectedCancelledOnly = this.parseBoolean(
      cancelledOnly,
      'الرحلات الملغاة',
    );

    if (selectedCancelledOnly && rideStatus) {
      throw new BadRequestException(
        'لا يمكن الجمع بين فلتر الرحلات الملغاة وحالة رحلة محددة',
      );
    }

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

    return this.rides.listRides(
      req.user.id,
      {
        search,
        status: rideStatus,
        cancelledOnly: selectedCancelledOnly,
        paymentStatus: selectedPaymentStatus,
        vehicleType: selectedVehicleType,
        dateFrom: parsedDateFrom,
        dateTo: parsedDateTo,
        page: this.parsePositiveInteger(
          page,
          1,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
          100,
        ),
      },
    );
  }

  @Get(':rideId')
  getRideDetails(
    @Req() req: AuthenticatedRequest,
    @Param('rideId') rideId: string,
  ) {
    this.ensureAdmin(req);

    if (
      typeof rideId !== 'string' ||
      rideId.length > 128 ||
      rideId.trim().length === 0
    ) {
      throw new BadRequestException(
        'معرّف الرحلة غير صالح',
      );
    }

    return this.rides.getRideDetails(
      req.user.id,
      rideId,
    );
  }
}
