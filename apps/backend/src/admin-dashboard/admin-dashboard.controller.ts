import {
  Controller,
  ForbiddenException,
  Get,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/jwt.guard';

import { AdminDashboardService } from './admin-dashboard.service';
import { AdminLiveMapService } from './admin-live-map.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

@Controller('admin/dashboard')
@UseGuards(JwtAuthGuard)
export class AdminDashboardController {
  constructor(
    private readonly dashboard: AdminDashboardService,
    private readonly liveMap: AdminLiveMapService,
  ) {}

  @Get('overview')
  getOverview(
    @Req() req: AuthenticatedRequest,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه البيانات متاحة للإدارة فقط',
      );
    }

    return this.dashboard.getOverview(
      req.user.id,
    );
  }

  @Get('live-map')
  getLiveMap(
    @Req() req: AuthenticatedRequest,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه البيانات متاحة للإدارة فقط',
      );
    }

    return this.liveMap.getLiveMap(
      req.user.id,
    );
  }
}
