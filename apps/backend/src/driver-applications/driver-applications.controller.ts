
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  DocumentStatus,
  DriverApplicationStatus,
  VehicleChangeRequestStatus,
} from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { CreateDriverApplicationDto } from './dto/create-driver-application.dto';
import { ReviewDriverDocumentDto } from './dto/review-driver-document.dto';
import { DecideDriverApplicationDto } from './dto/decide-driver-application.dto';
import { CreateVehicleChangeRequestDto } from './dto/create-vehicle-change-request.dto';
import { DecideVehicleChangeRequestDto } from './dto/decide-vehicle-change-request.dto';
import { DriverApplicationsService } from './driver-applications.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

@Controller('drivers/applications')
@UseGuards(JwtAuthGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class DriverApplicationsController {
  constructor(
    private readonly applications: DriverApplicationsService,
  ) {}

  @Post()
  submit(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateDriverApplicationDto,
  ) {
    return this.applications.submit(req.user.id, dto);
  }

  @Get('me')
  getMyApplications(@Req() req: AuthenticatedRequest) {
    return this.applications.getMyApplications(req.user.id);
  }

  @Get('admin')
  getApplicationsForAdmin(
    @Req() req: AuthenticatedRequest,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return this.applications.getApplicationsForAdmin(
      req.user.id,
    );
  }

  @Patch(':documentId/review')
  reviewDocument(
    @Req() req: AuthenticatedRequest,
    @Param('documentId') documentId: string,
    @Body() dto: ReviewDriverDocumentDto,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return this.applications.reviewDocument(
      documentId,
      req.user.id,
      dto.status as DocumentStatus,
      dto.note,
    );
  }

  @Patch(':applicationId/decision')
  decideApplication(
    @Req() req: AuthenticatedRequest,
    @Param('applicationId') applicationId: string,
    @Body() dto: DecideDriverApplicationDto,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return this.applications.decideApplication(
      applicationId,
      req.user.id,
      dto.status as DriverApplicationStatus,
      dto.rejectionReason,
    );
  }

  @Post('vehicle-change-requests')
  submitVehicleChangeRequest(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateVehicleChangeRequestDto,
  ) {
    return this.applications.submitVehicleChangeRequest(
      req.user.id,
      dto,
    );
  }

  @Get('vehicle-change-requests/me')
  getMyVehicleChangeRequests(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.applications.getMyVehicleChangeRequests(
      req.user.id,
    );
  }

  @Get('vehicle-change-requests/admin')
  getVehicleChangeRequestsForAdmin(
    @Req() req: AuthenticatedRequest,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return this.applications.getVehicleChangeRequestsForAdmin(
      req.user.id,
    );
  }

  @Patch('vehicle-change-requests/:requestId/decision')
  decideVehicleChangeRequest(
    @Req() req: AuthenticatedRequest,
    @Param('requestId') requestId: string,
    @Body() dto: DecideVehicleChangeRequestDto,
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return this.applications.decideVehicleChangeRequest(
      requestId,
      req.user.id,
      dto.status as VehicleChangeRequestStatus,
      dto.rejectionReason,
    );
  }
}
