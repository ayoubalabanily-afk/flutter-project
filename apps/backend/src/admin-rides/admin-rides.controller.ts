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

  private parseDate(
    value: string | undefined,
    fieldName: string,
  ): Date | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    const parsed = new Date(value);

    if (
      Number.isNaN(parsed.getTime()) ||
      !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value)
    ) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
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

    const parsedDateFrom = this.parseDate(
      dateFrom,
      'تاريخ البداية',
    );

    const parsedDateTo = this.parseDate(
      dateTo,
      'تاريخ النهاية',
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
