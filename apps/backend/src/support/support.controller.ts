
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  SupportMessageAuthorType,
  SupportRequesterType,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '@prisma/client';

import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from '../auth/jwt.guard';

import { SupportService } from './support.service';

interface CreateTicketBody {
  requesterType: string;
  subject: string;
  category?: string;
  rideId?: string;
  message: string;
}

interface SendMessageBody {
  content: string;
}

interface SendAdminMessageBody {
  content: string;
  isInternalNote?: boolean;
}

interface UpdateTicketBody {
  status?: string;
  priority?: string;
  assignedAdminId?: string | null;
}

@Controller('support')
@UseGuards(JwtAuthGuard)
export class SupportController {
  constructor(
    private readonly supportService: SupportService,
  ) {}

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

    if (!allowedValues.includes(value as T)) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return value as T;
  }

  private parsePagination(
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

  private validateTicketId(ticketId: string) {
    if (
      typeof ticketId !== 'string' ||
      ticketId.trim().length === 0 ||
      ticketId.length > 128
    ) {
      throw new BadRequestException(
        'معرّف التذكرة غير صالح',
      );
    }
  }

  @Post('tickets')
  createTicket(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateTicketBody,
  ) {
    const requesterType = this.parseEnum(
      body.requesterType,
      Object.values(SupportRequesterType),
      'نوع صاحب التذكرة',
    );

    if (!requesterType) {
      throw new BadRequestException(
        'نوع صاحب التذكرة مطلوب',
      );
    }

    const category = this.parseEnum(
      body.category,
      Object.values(SupportTicketCategory),
      'تصنيف التذكرة',
    );

    return this.supportService.createTicket(
      request.user!.id,
      {
        requesterType,
        subject: body.subject,
        category,
        rideId: body.rideId,
        message: body.message,
      },
    );
  }

  @Get('tickets')
  listUserTickets(
    @Req() request: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('search') search?: string,
  ) {
    if (
      search !== undefined &&
      search.length > 120
    ) {
      throw new BadRequestException(
        'عبارة البحث طويلة جداً',
      );
    }

    const selectedStatus = this.parseEnum(
      status,
      Object.values(SupportTicketStatus),
      'حالة التذكرة',
    );

    const selectedPriority = this.parseEnum(
      priority,
      Object.values(SupportTicketPriority),
      'أولوية التذكرة',
    );

    return this.supportService.listUserTickets(
      request.user!.id,
      {
        page: this.parsePagination(page, 1, 1000000),
        limit: this.parsePagination(limit, 20, 100),
        status: selectedStatus,
        priority: selectedPriority,
        search,
      },
    );
  }

  @Get('tickets/:ticketId')
  getUserTicket(
    @Req() request: AuthenticatedRequest,
    @Param('ticketId') ticketId: string,
  ) {
    this.validateTicketId(ticketId);

    return this.supportService.getUserTicket(
      request.user!.id,
      ticketId,
    );
  }

  @Post('tickets/:ticketId/messages')
  sendUserMessage(
    @Req() request: AuthenticatedRequest,
    @Param('ticketId') ticketId: string,
    @Body() body: SendMessageBody,
  ) {
    this.validateTicketId(ticketId);

    return this.supportService.sendUserMessage(
      request.user!.id,
      ticketId,
      {
        content: body.content,
      },
    );
  }

  @Get('admin/tickets')
  listAdminTickets(
    @Req() request: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('search') search?: string,
  ) {
    if (
      search !== undefined &&
      search.length > 120
    ) {
      throw new BadRequestException(
        'عبارة البحث طويلة جداً',
      );
    }

    const selectedStatus = this.parseEnum(
      status,
      Object.values(SupportTicketStatus),
      'حالة التذكرة',
    );

    const selectedPriority = this.parseEnum(
      priority,
      Object.values(SupportTicketPriority),
      'أولوية التذكرة',
    );

    return this.supportService.listAdminTickets(
      request.user!.id,
      {
        page: this.parsePagination(page, 1, 1000000),
        limit: this.parsePagination(limit, 20, 100),
        status: selectedStatus,
        priority: selectedPriority,
        search,
      },
    );
  }

  @Get('admin/tickets/:ticketId')
  getAdminTicket(
    @Req() request: AuthenticatedRequest,
    @Param('ticketId') ticketId: string,
  ) {
    this.validateTicketId(ticketId);

    return this.supportService.getAdminTicket(
      request.user!.id,
      ticketId,
    );
  }

  @Post('admin/tickets/:ticketId/messages')
  sendAdminMessage(
    @Req() request: AuthenticatedRequest,
    @Param('ticketId') ticketId: string,
    @Body() body: SendAdminMessageBody,
  ) {
    this.validateTicketId(ticketId);

    if (
      body.isInternalNote !== undefined &&
      typeof body.isInternalNote !== 'boolean'
    ) {
      throw new BadRequestException(
        'قيمة الملاحظة الداخلية غير صالحة',
      );
    }

    return this.supportService.sendAdminMessage(
      request.user!.id,
      ticketId,
      {
        content: body.content,
        isInternalNote: body.isInternalNote,
      },
    );
  }

  @Patch('admin/tickets/:ticketId')
  updateTicket(
    @Req() request: AuthenticatedRequest,
    @Param('ticketId') ticketId: string,
    @Body() body: UpdateTicketBody,
  ) {
    this.validateTicketId(ticketId);

    const status = this.parseEnum(
      body.status,
      Object.values(SupportTicketStatus),
      'حالة التذكرة',
    );

    const priority = this.parseEnum(
      body.priority,
      Object.values(SupportTicketPriority),
      'أولوية التذكرة',
    );

    if (
      body.assignedAdminId !== undefined &&
      body.assignedAdminId !== null &&
      (
        typeof body.assignedAdminId !== 'string' ||
        body.assignedAdminId.trim().length === 0 ||
        body.assignedAdminId.length > 128
      )
    ) {
      throw new BadRequestException(
        'معرّف الموظف المسؤول غير صالح',
      );
    }

    if (
      status === undefined &&
      priority === undefined &&
      body.assignedAdminId === undefined
    ) {
      throw new BadRequestException(
        'يجب تحديد حقل واحد على الأقل للتحديث',
      );
    }

    return this.supportService.updateTicket(
      request.user!.id,
      ticketId,
      {
        status,
        priority,
        assignedAdminId: body.assignedAdminId,
      },
    );
  }
}
