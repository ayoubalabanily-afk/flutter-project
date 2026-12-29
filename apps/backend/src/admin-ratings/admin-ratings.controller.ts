import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/jwt.guard';
import { AdminRatingsService } from './admin-ratings.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

@Controller('admin/ratings')
@UseGuards(JwtAuthGuard)
export class AdminRatingsController {
  constructor(
    private readonly ratings: AdminRatingsService,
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

  private parseStars(
    value: string | undefined,
  ): number | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    const parsed = Number(value);

    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > 5
    ) {
      throw new BadRequestException(
        'عدد النجوم يجب أن يكون بين 1 و5',
      );
    }

    return parsed;
  }

  @Get()
  listRatings(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('stars') stars?: string,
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

    return this.ratings.listRatings(
      req.user.id,
      {
        search,
        stars: this.parseStars(stars),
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
