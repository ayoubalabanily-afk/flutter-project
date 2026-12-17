
import {
  Body,
  Controller,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from '../auth/jwt.guard';
import { CreateRideDto } from './dto/create-ride.dto';
import { RidesService } from './rides.service';

interface AuthenticatedRideRequest extends AuthenticatedRequest {
  user: NonNullable<AuthenticatedRequest['user']>;
}

interface CancelRideBody {
  reason: string;
}

@Controller('rides')
@UseGuards(JwtAuthGuard)
export class RidesController {
  constructor(
    private readonly ridesService: RidesService,
  ) {}

  /**
   * Create a ride for the authenticated passenger.
   *
   * The rider ID is always taken from the verified JWT.
   * The client cannot choose another rider ID.
   */
  @Post()
  createRide(
    @Req() request: AuthenticatedRideRequest,
    @Body() dto: CreateRideDto,
  ) {
    return this.ridesService.createRide(
      request.user.id,
      dto,
    );
  }

  /**
   * Accept a ride for the authenticated driver.
   *
   * The driver ID is always taken from the verified JWT.
   * Driver eligibility and active-ride restrictions
   * are enforced by RidesService.
   */
  @Post(':id/accept')
  acceptRide(
    @Req() request: AuthenticatedRideRequest,
    @Param('id') rideId: string,
  ) {
    return this.ridesService.acceptRide(
      request.user.id,
      rideId,
    );
  }

  /**
   * Mark the assigned ride as arrived by its driver.
   */
  @Post(':id/arrived')
  markDriverArrived(
    @Req() request: AuthenticatedRideRequest,
    @Param('id') rideId: string,
  ) {
    return this.ridesService.markDriverArrived(
      request.user.id,
      rideId,
    );
  }

  /**
   * Start the assigned ride.
   */
  @Post(':id/start')
  startRide(
    @Req() request: AuthenticatedRideRequest,
    @Param('id') rideId: string,
  ) {
    return this.ridesService.startRide(
      request.user.id,
      rideId,
    );
  }

  /**
   * Cancel a ride using the authenticated user's identity.
   *
   * The service validates ownership, ride status,
   * and cancellation reason.
   */
  @Post(':id/cancel')
  cancelRide(
    @Req() request: AuthenticatedRideRequest,
    @Param('id') rideId: string,
    @Body() body: CancelRideBody,
  ) {
    return this.ridesService.cancelRide(
      request.user.id,
      rideId,
      body.reason,
    );
  }

  /**
   * Complete the assigned ride and perform financial settlement.
   *
   * The service enforces driver assignment, ride status,
   * payment method, and settlement rules.
   */
  @Post(':id/complete')
  completeRide(
    @Req() request: AuthenticatedRideRequest,
    @Param('id') rideId: string,
  ) {
    return this.ridesService.completeRide(
      request.user.id,
      rideId,
    );
  }
}
