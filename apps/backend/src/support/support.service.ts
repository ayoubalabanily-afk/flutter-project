
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  SupportMessageAuthorType,
  SupportRequesterType,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

interface CreateSupportTicketInput {
  requesterType: SupportRequesterType;
  subject: string;
  category?: SupportTicketCategory;
  rideId?: string;
  message: string;
}

interface ListSupportTicketsInput {
  page?: number;
  limit?: number;
  status?: SupportTicketStatus;
  priority?: SupportTicketPriority;
  search?: string;
}

interface SendSupportMessageInput {
  content: string;
}

interface SendAdminMessageInput {
  content: string;
  isInternalNote?: boolean;
}

interface UpdateSupportTicketInput {
  status?: SupportTicketStatus;
  priority?: SupportTicketPriority;
  assignedAdminId?: string | null;
}

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private validateText(
    value: string,
    field: string,
    maximum: number,
  ): string {
    if (typeof value !== 'string') {
      throw new BadRequestException(
        `${field} غير صالح`,
      );
    }

    const normalized = value.trim();

    if (
      normalized.length === 0 ||
      normalized.length > maximum
    ) {
      throw new BadRequestException(
        `${field} يجب أن يكون بين 1 و${maximum} حرفاً`,
      );
    }

    return normalized;
  }

  private normalizePagination(
    page?: number,
    limit?: number,
  ) {
    const normalizedPage = Math.max(
      1,
      Math.floor(page ?? 1),
    );

    const normalizedLimit = Math.min(
      100,
      Math.max(1, Math.floor(limit ?? 20)),
    );

    return {
      page: normalizedPage,
      limit: normalizedLimit,
      skip: (normalizedPage - 1) * normalizedLimit,
    };
  }

  private async ensureActiveUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
        driverProfile: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'الحساب غير متاح لاستخدام خدمة الدعم',
      );
    }

    return user;
  }

  private async ensureAdmin(adminId: string) {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.role !== 'ADMIN' ||
      admin.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return admin;
  }

  private async ensureTicketAccess(
    userId: string,
    ticketId: string,
  ) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: {
        id: ticketId,
        requesterId: userId,
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (!ticket) {
      throw new NotFoundException(
        'تذكرة الدعم غير موجودة',
      );
    }

    return ticket;
  }

  private async ensureRideOwnership(
    userId: string,
    requesterType: SupportRequesterType,
    rideId: string,
  ) {
    const user = await this.ensureActiveUser(userId);

    const ride = await this.prisma.ride.findUnique({
      where: { id: rideId },
      select: {
        id: true,
        riderId: true,
        driverId: true,
      },
    });

    if (!ride) {
      throw new NotFoundException(
        'الرحلة المرتبطة غير موجودة',
      );
    }

    if (requesterType === SupportRequesterType.RIDER) {
      if (ride.riderId !== userId) {
        throw new ForbiddenException(
          'لا يمكن ربط التذكرة برحلة لا تخصك',
        );
      }

      return;
    }

    const driverProfileId = user.driverProfile?.id;

    if (
      !driverProfileId ||
      ride.driverId !== driverProfileId
    ) {
      throw new ForbiddenException(
        'لا يمكن ربط التذكرة برحلة لا تخصك',
      );
    }
  }

  async createTicket(
    userId: string,
    input: CreateSupportTicketInput,
  ) {
    const user = await this.ensureActiveUser(userId);

    if (
      input.requesterType !== SupportRequesterType.RIDER &&
      input.requesterType !== SupportRequesterType.DRIVER
    ) {
      throw new BadRequestException(
        'نوع صاحب التذكرة غير صالح',
      );
    }

    if (
      input.requesterType === SupportRequesterType.DRIVER &&
      !user.driverProfile
    ) {
      throw new ForbiddenException(
        'لا يوجد ملف سائق مرتبط بهذا الحساب',
      );
    }

    if (
      input.requesterType === SupportRequesterType.RIDER &&
      input.rideId
    ) {
      await this.ensureRideOwnership(
        userId,
        SupportRequesterType.RIDER,
        input.rideId,
      );
    }

    if (
      input.requesterType === SupportRequesterType.DRIVER &&
      input.rideId
    ) {
      await this.ensureRideOwnership(
        userId,
        SupportRequesterType.DRIVER,
        input.rideId,
      );
    }

    const subject = this.validateText(
      input.subject,
      'عنوان التذكرة',
      160,
    );

    const message = this.validateText(
      input.message,
      'الرسالة',
      5000,
    );

    const ticket = await this.prisma.$transaction(
      async (tx) => {
        const createdTicket = await tx.supportTicket.create({
          data: {
            requesterId: userId,
            requesterType: input.requesterType,
            subject,
            category:
              input.category ??
              SupportTicketCategory.GENERAL,
            rideId: input.rideId ?? null,
            status: SupportTicketStatus.OPEN,
            lastMessageAt: new Date(),
          },
        });

        await tx.supportMessage.create({
          data: {
            ticketId: createdTicket.id,
            senderId: userId,
            authorType: SupportMessageAuthorType.USER,
            content: message,
            isInternalNote: false,
          },
        });

        return createdTicket;
      },
    );

    return this.getUserTicket(userId, ticket.id);
  }

  async listUserTickets(
    userId: string,
    input: ListSupportTicketsInput = {},
  ) {
    await this.ensureActiveUser(userId);

    const pagination = this.normalizePagination(
      input.page,
      input.limit,
    );

    const where: Prisma.SupportTicketWhereInput = {
      requesterId: userId,
      ...(input.status
        ? { status: input.status }
        : {}),
      ...(input.priority
        ? { priority: input.priority }
        : {}),
      ...(input.search?.trim()
        ? {
            subject: {
              contains: input.search.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.supportTicket.findMany({
        where,
        orderBy: {
          lastMessageAt: 'desc',
        },
        skip: pagination.skip,
        take: pagination.limit,
        include: {
          ride: {
            select: {
              id: true,
              status: true,
            },
          },
          messages: {
            where: {
              isInternalNote: false,
            },
            orderBy: {
              createdAt: 'desc',
            },
            take: 1,
            select: {
              id: true,
              content: true,
              authorType: true,
              createdAt: true,
            },
          },
        },
      }),

      this.prisma.supportTicket.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(
          total / pagination.limit,
        ),
      },
    };
  }

  async getUserTicket(
    userId: string,
    ticketId: string,
  ) {
    await this.ensureActiveUser(userId);

    await this.ensureTicketAccess(
      userId,
      ticketId,
    );

    return this.prisma.supportTicket.findFirst({
      where: {
        id: ticketId,
        requesterId: userId,
      },
      include: {
        ride: {
          select: {
            id: true,
            status: true,
            pickupAddress: true,
            dropoffAddress: true,
          },
        },
        messages: {
          where: {
            isInternalNote: false,
          },
          orderBy: {
            createdAt: 'asc',
          },
          include: {
            sender: {
              select: {
                id: true,
                fullName: true,
                role: true,
              },
            },
          },
        },
      },
    });
  }

  async sendUserMessage(
    userId: string,
    ticketId: string,
    input: SendSupportMessageInput,
  ) {
    await this.ensureActiveUser(userId);

    const ticket = await this.ensureTicketAccess(
      userId,
      ticketId,
    );

    if (
      ticket.status === SupportTicketStatus.CLOSED ||
      ticket.status === SupportTicketStatus.RESOLVED
    ) {
      throw new BadRequestException(
        'لا يمكن إرسال رسالة إلى تذكرة مغلقة أو محلولة',
      );
    }

    const content = this.validateText(
      input.content,
      'محتوى الرسالة',
      5000,
    );

    await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          ticketId,
          senderId: userId,
          authorType: SupportMessageAuthorType.USER,
          content,
          isInternalNote: false,
        },
      }),

      this.prisma.supportTicket.update({
        where: { id: ticketId },
        data: {
          lastMessageAt: new Date(),
          status: SupportTicketStatus.OPEN,
          resolvedAt: null,
          closedAt: null,
        },
      }),
    ]);

    return this.getUserTicket(userId, ticketId);
  }

  async listAdminTickets(
    adminId: string,
    input: ListSupportTicketsInput = {},
  ) {
    await this.ensureAdmin(adminId);

    const pagination = this.normalizePagination(
      input.page,
      input.limit,
    );

    const search = input.search?.trim();

    const where: Prisma.SupportTicketWhereInput = {
      ...(input.status
        ? { status: input.status }
        : {}),
      ...(input.priority
        ? { priority: input.priority }
        : {}),
      ...(search
        ? {
            OR: [
              {
                subject: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                requester: {
                  OR: [
                    {
                      fullName: {
                        contains: search,
                        mode: 'insensitive',
                      },
                    },
                    {
                      phone: {
                        contains: search,
                      },
                    },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.supportTicket.findMany({
        where,
        orderBy: [
          { priority: 'desc' },
          { lastMessageAt: 'desc' },
        ],
        skip: pagination.skip,
        take: pagination.limit,
        include: {
          requester: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },
          assignedAdmin: {
            select: {
              id: true,
              fullName: true,
            },
          },
          ride: {
            select: {
              id: true,
              status: true,
            },
          },
          messages: {
            orderBy: {
              createdAt: 'desc',
            },
            take: 1,
            select: {
              id: true,
              content: true,
              authorType: true,
              isInternalNote: true,
              createdAt: true,
            },
          },
        },
      }),

      this.prisma.supportTicket.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(
          total / pagination.limit,
        ),
      },
    };
  }

  async getAdminTicket(
    adminId: string,
    ticketId: string,
  ) {
    await this.ensureAdmin(adminId);

    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        requester: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            role: true,
          },
        },
        assignedAdmin: {
          select: {
            id: true,
            fullName: true,
            phone: true,
          },
        },
        ride: {
          select: {
            id: true,
            status: true,
            pickupAddress: true,
            dropoffAddress: true,
          },
        },
        messages: {
          orderBy: {
            createdAt: 'asc',
          },
          include: {
            sender: {
              select: {
                id: true,
                fullName: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException(
        'تذكرة الدعم غير موجودة',
      );
    }

    return ticket;
  }

  async sendAdminMessage(
    adminId: string,
    ticketId: string,
    input: SendAdminMessageInput,
  ) {
    await this.ensureAdmin(adminId);

    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        status: true,
      },
    });

    if (!ticket) {
      throw new NotFoundException(
        'تذكرة الدعم غير موجودة',
      );
    }

    if (
      ticket.status === SupportTicketStatus.CLOSED
    ) {
      throw new BadRequestException(
        'لا يمكن الرد على تذكرة مغلقة',
      );
    }

    const content = this.validateText(
      input.content,
      'محتوى الرسالة',
      5000,
    );

    await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          ticketId,
          senderId: adminId,
          authorType: SupportMessageAuthorType.ADMIN,
          content,
          isInternalNote: input.isInternalNote ?? false,
        },
      }),

      this.prisma.supportTicket.update({
        where: { id: ticketId },
        data: {
          lastMessageAt: new Date(),
          ...(input.isInternalNote
            ? {}
            : {
                status: SupportTicketStatus.WAITING_FOR_USER,
              }),
        },
      }),
    ]);

    return this.getAdminTicket(adminId, ticketId);
  }

  async updateTicket(
    adminId: string,
    ticketId: string,
    input: UpdateSupportTicketInput,
  ) {
    await this.ensureAdmin(adminId);

    const existing = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException(
        'تذكرة الدعم غير موجودة',
      );
    }

    if (
      input.assignedAdminId !== undefined &&
      input.assignedAdminId !== null
    ) {
      const assignee = await this.ensureAdmin(
        input.assignedAdminId,
      );

      if (!assignee) {
        throw new ForbiddenException(
          'الموظف المحدد غير صالح',
        );
      }
    }

    const now = new Date();

    const data: Prisma.SupportTicketUpdateInput = {
      ...(input.priority !== undefined
        ? { priority: input.priority }
        : {}),
      ...(input.assignedAdminId !== undefined
        ? {
            assignedAdmin: input.assignedAdminId
              ? {
                  connect: {
                    id: input.assignedAdminId,
                  },
                }
              : {
                  disconnect: true,
                },
          }
        : {}),
      ...(input.status !== undefined
        ? {
            status: input.status,
            resolvedAt:
              input.status === SupportTicketStatus.RESOLVED
                ? now
                : null,
            closedAt:
              input.status === SupportTicketStatus.CLOSED
                ? now
                : null,
          }
        : {}),
    };

    await this.prisma.supportTicket.update({
      where: { id: ticketId },
      data,
    });

    return this.getAdminTicket(adminId, ticketId);
  }
}
