import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from '../auth/jwt.guard';
import { UpdateLocationDto } from './dto/location.dto';
import { DriverPresenceService } from './driver-presence.service';

interface AuthedRequest extends AuthenticatedRequest {
  user: NonNullable<AuthenticatedRequest['user']>;
}

@Controller('drivers/me')
@UseGuards(JwtAuthGuard)
export class DriverPresenceController {
  constructor(
    private readonly presence: DriverPresenceService,
  ) {}

  @Post('online')
  @HttpCode(200)
  online(
    @Req() req: AuthedRequest,
    @Body() dto: UpdateLocationDto,
  ) {
    return this.presence.goOnline(
      req.user.id,
      dto.lat,
      dto.lng,
    );
  }

  @Post('offline')
  @HttpCode(200)
  offline(@Req() req: AuthedRequest) {
    return this.presence.goOffline(req.user.id);
  }

  @Post('location')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  location(
    @Req() req: AuthedRequest,
    @Body() dto: UpdateLocationDto,
  ) {
    return this.presence.updateLocation(
      req.user.id,
      dto.lat,
      dto.lng,
    );
  }
}
