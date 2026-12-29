import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  VehicleType,
} from '@prisma/client';

import { JwtAuthGuard } from '../auth/jwt.guard';
import { AdminVehiclesService } from './admin-vehicles.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

@Controller('admin/vehicles')
@UseGuards(JwtAuthGuard)
export class AdminVehiclesController {
  constructor(
    private readonly vehicles: AdminVehiclesService,
  ) {}

  private parsePositiveInteger(
    value: string | undefined,
    fallback: number,
    maximum: number,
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

  private parseVehicleType(
    value: string | undefined,
  ): VehicleType | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    if (
      !Object.values(VehicleType).includes(
        value as VehicleType,
      )
    ) {
      throw new BadRequestException(
        'فئة المركبة غير صالحة',
      );
    }

    return value as VehicleType;
  }

  private parseActiveStatus(
    value: string | undefined,
  ): boolean | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }

    throw new BadRequestException(
      'حالة المركبة غير صالحة',
    );
  }

  @Get()
  listVehicles(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('vehicleType') vehicleType?: string,
    @Query('isActive') isActive?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (
      search !== undefined &&
      search.length > 120
    ) {
      throw new BadRequestException(
        'عبارة البحث طويلة جداً',
      );
    }

    return this.vehicles.listVehicles(
      req.user.id,
      {
        search,
        vehicleType: this.parseVehicleType(
          vehicleType,
        ),
        isActive: this.parseActiveStatus(
          isActive,
        ),
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
          100,
        ),
      },
    );
  }
}
