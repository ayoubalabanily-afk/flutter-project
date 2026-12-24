import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { UsersService } from './users.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

@Controller('admin/users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly users: UsersService,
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
    if (value === undefined || value.trim() === '') {
      return fallback;
    }

    const parsed = Number(value);

    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      (maximum !== undefined && parsed > maximum)
    ) {
      throw new BadRequestException(
        'قيمة رقم الصفحة أو عدد النتائج غير صالحة',
      );
    }

    return parsed;
  }

  @Get()
  listUsers(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.ensureAdmin(req);

    let userStatus: UserStatus | undefined;

    if (status !== undefined && status !== '') {
      if (
        !Object.values(UserStatus).includes(
          status as UserStatus,
        )
      ) {
        throw new BadRequestException(
          'حالة الحساب غير صالحة',
        );
      }

      userStatus = status as UserStatus;
    }

    return this.users.listUsers(
      req.user.id,
      {
        search,
        status: userStatus,
        page: this.parsePositiveInteger(page, 1),
        limit: this.parsePositiveInteger(limit, 20, 100),
      },
    );
  }

  @Get(':userId')
  getUserDetails(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
  ) {
    this.ensureAdmin(req);

    return this.users.getUserDetails(
      req.user.id,
      userId,
    );
  }

  @Patch(':userId/status')
  updateUserStatus(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body('status') status: string,
  ) {
    this.ensureAdmin(req);

    if (
      !Object.values(UserStatus).includes(
        status as UserStatus,
      )
    ) {
      throw new BadRequestException(
        'حالة الحساب غير صالحة',
      );
    }

    return this.users.updateUserStatus(
      req.user.id,
      userId,
      status as UserStatus,
    );
  }
}
