import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  DocumentType,
  DocumentStatus,
  DriverApplicationStatus,
  VehicleChangeRequestStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDriverApplicationDto } from './dto/create-driver-application.dto';
import { CreateVehicleChangeRequestDto } from './dto/create-vehicle-change-request.dto';

const VEHICLE_CHANGE_REQUIRED_DOCUMENTS: DocumentType[] = [
  DocumentType.DRIVER_LICENSE,
  DocumentType.NATIONAL_ID,
  DocumentType.VEHICLE_REGISTRATION,
  DocumentType.VEHICLE_INSURANCE,
  DocumentType.VEHICLE_PHOTO_EXTERIOR,
  DocumentType.VEHICLE_PHOTO_INTERIOR,
];

const VEHICLE_CHANGE_ALLOWED_DOCUMENTS: DocumentType[] = [
  ...VEHICLE_CHANGE_REQUIRED_DOCUMENTS,
  DocumentType.OWNERSHIP_CONTRACT,
];

const APPLICATION_DOCUMENT_COUNTS: ReadonlyArray<{
  type: DocumentType;
  count: number;
}> = [
  { type: DocumentType.PROFILE_PHOTO, count: 1 },
  { type: DocumentType.DRIVER_LICENSE, count: 1 },
  { type: DocumentType.VEHICLE_INSURANCE, count: 1 },
  { type: DocumentType.VEHICLE_REGISTRATION, count: 1 },
  { type: DocumentType.VEHICLE_PHOTO_EXTERIOR, count: 4 },
  { type: DocumentType.VEHICLE_PHOTO_INTERIOR, count: 4 },
];

@Injectable()
export class DriverApplicationsService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeDocuments(
    documents: Array<{ type: DocumentType; fileKey: string }>,
  ) {
    const normalizedDocuments = documents.map((document) => ({
      type: document.type,
      fileKey: document.fileKey.trim(),
    }));

    if (normalizedDocuments.some((document) => !document.fileKey)) {
      throw new ConflictException('مفتاح ملف المستند مطلوب');
    }

    return normalizedDocuments;
  }

  private validateApplicationDocuments(
    documents: Array<{ type: DocumentType; fileKey: string }>,
  ) {
    const normalizedDocuments = this.normalizeDocuments(documents);

    for (const requirement of APPLICATION_DOCUMENT_COUNTS) {
      const actualCount = normalizedDocuments.filter(
        (document) => document.type === requirement.type,
      ).length;

      if (actualCount !== requirement.count) {
        throw new ConflictException(
          `عدد المستندات غير صحيح للنوع: ${requirement.type}. العدد المطلوب: ${requirement.count}`,
        );
      }
    }

    const allowedTypes = new Set(
      APPLICATION_DOCUMENT_COUNTS.map((requirement) => requirement.type),
    );

    if (
      normalizedDocuments.some((document) => !allowedTypes.has(document.type))
    ) {
      throw new ConflictException(
        'طلب التسجيل يحتوي على نوع مستند غير مسموح به',
      );
    }

    if (normalizedDocuments.length !== 12) {
      throw new ConflictException('يجب إرفاق 12 صورة ومستنداً بالضبط');
    }

    return normalizedDocuments;
  }

  private validateVehicleChangeDocuments(
    documents: Array<{ type: DocumentType; fileKey: string }>,
  ) {
    const normalizedDocuments = this.normalizeDocuments(documents);
    const documentTypes = normalizedDocuments.map((document) => document.type);
    const uniqueTypes = new Set(documentTypes);

    if (uniqueTypes.size !== documentTypes.length) {
      throw new ConflictException('لا يمكن تكرار نوع المستند');
    }

    for (const requiredType of VEHICLE_CHANGE_REQUIRED_DOCUMENTS) {
      if (!uniqueTypes.has(requiredType)) {
        throw new ConflictException(
          `المستند المطلوب غير موجود: ${requiredType}`,
        );
      }
    }

    for (const documentType of documentTypes) {
      if (!VEHICLE_CHANGE_ALLOWED_DOCUMENTS.includes(documentType)) {
        throw new ConflictException('نوع مستند غير مسموح به');
      }
    }

    return normalizedDocuments;
  }

  private async verifyActiveAdmin(
    tx: Prisma.TransactionClient,
    adminId: string,
    message: string,
  ) {
    const admin = await tx.user.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.status !== 'ACTIVE' ||
      admin.role !== 'ADMIN'
    ) {
      throw new ForbiddenException(message);
    }

    return admin;
  }

  async submit(userId: string, dto: CreateDriverApplicationDto) {
    const documents = this.validateApplicationDocuments(dto.documents);

    const make = dto.vehicle.make.trim();
    const model = dto.vehicle.model.trim();
    const color = dto.vehicle.color.trim();
    const plateNumber = dto.vehicle.plateNumber.trim();

    if (!make || !model || !color || !plateNumber) {
      throw new ConflictException('جميع بيانات المركبة مطلوبة');
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          let driver = await tx.driverProfile.findUnique({
            where: { userId },
          });

          if (driver?.status === 'APPROVED') {
            throw new ConflictException(
              'حسابك معتمد بالفعل كسائق',
            );
          }

          if (driver?.status === 'SUSPENDED') {
            throw new ForbiddenException(
              'لا يمكن تقديم طلب انضمام بسبب إيقاف حساب السائق',
            );
          }

          if (driver) {
            const pendingApplication =
              await tx.driverApplicationHistory.findFirst({
                where: {
                  driverId: driver.id,
                  status: 'PENDING',
                },
                select: { id: true },
              });

            if (pendingApplication) {
              throw new ConflictException(
                'لديك طلب انضمام قيد المراجعة بالفعل',
              );
            }

            driver = await tx.driverProfile.update({
              where: { id: driver.id },
              data: {
                status: 'PENDING',
                rejectionNote: null,
                isOnline: false,
                approvedAt: null,
              },
            });
          } else {
            driver = await tx.driverProfile.create({
              data: {
                userId,
                status: 'PENDING',
                isOnline: false,
              },
            });
          }

          const application =
            await tx.driverApplicationHistory.create({
              data: {
                driverId: driver.id,
                status: 'PENDING',
                vehicleSnapshot: {
                  create: {
                    make,
                    model,
                    year: dto.vehicle.year,
                    color,
                    plateNumber,
                    vehicleType: dto.vehicle.vehicleType,
                  },
                },
              },
            });

          await tx.driverDocument.createMany({
            data: documents.map((document) => ({
              driverId: driver.id,
              applicationId: application.id,
              type: document.type,
              fileKey: document.fileKey,
              status: 'PENDING',
            })),
          });

          return tx.driverApplicationHistory.findUniqueOrThrow({
            where: { id: application.id },
            include: {
              vehicleSnapshot: true,
              documents: {
                select: {
                  id: true,
                  type: true,
                  status: true,
                  createdAt: true,
                },
              },
            },
          });
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034' || error.code === 'P2002') {
          throw new ConflictException(
            'تعذر إتمام الطلب بسبب وجود عملية متزامنة. حاول مرة أخرى.',
          );
        }
      }

      throw error;
    }
  }

  async getMyApplications(userId: string) {
    const driver = await this.prisma.driverProfile.findUnique({
      where: { userId },
      select: { id: true },
    });

    if (!driver) {
      return [];
    }

    return this.prisma.driverApplicationHistory.findMany({
      where: { driverId: driver.id },
      orderBy: { submittedAt: 'desc' },
      select: {
        id: true,
        status: true,
        rejectionReason: true,
        submittedAt: true,
        reviewedAt: true,
        vehicleSnapshot: true,
        documents: {
          select: {
            id: true,
            type: true,
            status: true,
            note: true,
            reviewedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async submitVehicleChangeRequest(
    userId: string,
    dto: CreateVehicleChangeRequestDto,
  ) {
    const documents = this.validateVehicleChangeDocuments(dto.documents);

    const make = dto.vehicle.make.trim();
    const model = dto.vehicle.model.trim();
    const color = dto.vehicle.color.trim();
    const plateNumber = dto.vehicle.plateNumber.trim();

    if (!make || !model || !color || !plateNumber) {
      throw new BadRequestException(
        'جميع بيانات المركبة مطلوبة',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const driver = await tx.driverProfile.findUnique({
            where: { userId },
            select: {
              id: true,
              status: true,
            },
          });

          if (!driver) {
            throw new NotFoundException(
              'ملف السائق غير موجود',
            );
          }

          if (driver.status !== 'APPROVED') {
            throw new ForbiddenException(
              'يجب أن يكون حساب السائق معتمداً لتغيير المركبة',
            );
          }

          const activeVehicles = await tx.vehicle.findMany({
            where: {
              driverId: driver.id,
              isActive: true,
            },
            select: { id: true },
          });

          if (activeVehicles.length !== 1) {
            throw new ConflictException(
              'يجب وجود مركبة فعالة واحدة بالضبط قبل طلب التغيير',
            );
          }

          const pendingRequest =
            await tx.vehicleChangeRequest.findFirst({
              where: {
                driverId: driver.id,
                status: VehicleChangeRequestStatus.PENDING,
              },
              select: { id: true },
            });

          if (pendingRequest) {
            throw new ConflictException(
              'لديك طلب تغيير مركبة قيد المراجعة بالفعل',
            );
          }

          const request = await tx.vehicleChangeRequest.create({
            data: {
              driverId: driver.id,
              status: VehicleChangeRequestStatus.PENDING,
              make,
              model,
              year: dto.vehicle.year,
              color,
              plateNumber,
              vehicleType: dto.vehicle.vehicleType,
            },
          });

          await tx.driverDocument.createMany({
            data: documents.map((document) => ({
              driverId: driver.id,
              applicationId: null,
              vehicleChangeRequestId: request.id,
              type: document.type,
              fileKey: document.fileKey,
              status: DocumentStatus.PENDING,
            })),
          });

          return tx.vehicleChangeRequest.findUniqueOrThrow({
            where: { id: request.id },
            include: {
              documents: {
                select: {
                  id: true,
                  type: true,
                  status: true,
                  createdAt: true,
                },
                orderBy: { createdAt: 'asc' },
              },
            },
          });
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034' || error.code === 'P2002') {
          throw new ConflictException(
            'تعذر تقديم طلب تغيير المركبة بسبب عملية متزامنة أو تعارض في البيانات. حاول مرة أخرى.',
          );
        }
      }

      throw error;
    }
  }

  async getMyVehicleChangeRequests(userId: string) {
    const driver = await this.prisma.driverProfile.findUnique({
      where: { userId },
      select: { id: true },
    });

    if (!driver) {
      return [];
    }

    return this.prisma.vehicleChangeRequest.findMany({
      where: { driverId: driver.id },
      orderBy: { submittedAt: 'desc' },
      include: {
        documents: {
          select: {
            id: true,
            type: true,
            status: true,
            note: true,
            reviewedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        approvedVehicle: true,
      },
    });
  }

  async getVehicleChangeRequestsForAdmin(adminId: string) {
    await this.verifyActiveAdmin(
      this.prisma,
      adminId,
      'غير مصرح لك بعرض طلبات تغيير المركبات',
    );

    return this.prisma.vehicleChangeRequest.findMany({
      orderBy: {
        submittedAt: 'desc',
      },
      include: {
        driver: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
              },
            },
          },
        },
        documents: {
          select: {
            id: true,
            type: true,
            fileKey: true,
            status: true,
            note: true,
            reviewedBy: true,
            reviewedAt: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
        approvedVehicle: true,
      },
    });
  }

  async reviewDocument(
    documentId: string,
    reviewerId: string,
    status: DocumentStatus,
    note?: string,
  ) {
    if (
      status !== DocumentStatus.APPROVED &&
      status !== DocumentStatus.REJECTED
    ) {
      throw new BadRequestException(
        'حالة مراجعة المستند يجب أن تكون APPROVED أو REJECTED',
      );
    }

    const normalizedNote = note?.trim() || null;

    if (status === DocumentStatus.REJECTED && !normalizedNote) {
      throw new BadRequestException(
        'يجب كتابة سبب رفض المستند',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.verifyActiveAdmin(
        tx,
        reviewerId,
        'غير مصرح لك بمراجعة مستندات السائقين',
      );

      const document = await tx.driverDocument.findFirst({
        where: {
          id: documentId,
          OR: [
            { applicationId: { not: null } },
            { vehicleChangeRequestId: { not: null } },
          ],
        },
        select: {
          id: true,
          status: true,
          applicationId: true,
          vehicleChangeRequestId: true,
        },
      });

      if (!document) {
        throw new NotFoundException('المستند غير موجود');
      }

      if (document.status !== DocumentStatus.PENDING) {
        throw new ConflictException(
          'تمت مراجعة هذا المستند مسبقاً ولا يمكن تغيير القرار',
        );
      }

      const updated = await tx.driverDocument.updateMany({
        where: {
          id: documentId,
          status: DocumentStatus.PENDING,
          applicationId: document.applicationId,
          vehicleChangeRequestId:
            document.vehicleChangeRequestId,
        },
        data: {
          status,
          note: normalizedNote,
          reviewedBy: reviewerId,
          reviewedAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          'تمت مراجعة هذا المستند بواسطة عملية أخرى',
        );
      }

      return tx.driverDocument.findUniqueOrThrow({
        where: { id: documentId },
        select: {
          id: true,
          driverId: true,
          applicationId: true,
          vehicleChangeRequestId: true,
          type: true,
          status: true,
          note: true,
          reviewedBy: true,
          reviewedAt: true,
          createdAt: true,
        },
      });
    });
  }

  async decideApplication(
    applicationId: string,
    reviewerId: string,
    status: DriverApplicationStatus,
    rejectionReason?: string,
  ) {
    if (
      status !== DriverApplicationStatus.APPROVED &&
      status !== DriverApplicationStatus.REJECTED
    ) {
      throw new BadRequestException(
        'القرار النهائي يجب أن يكون APPROVED أو REJECTED',
      );
    }

    const normalizedReason = rejectionReason?.trim() || null;

    if (
      status === DriverApplicationStatus.REJECTED &&
      !normalizedReason
    ) {
      throw new BadRequestException(
        'يجب كتابة سبب رفض طلب الانضمام',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await this.verifyActiveAdmin(
            tx,
            reviewerId,
            'غير مصرح لك باتخاذ قرارات طلبات السائقين',
          );

          const application =
            await tx.driverApplicationHistory.findUnique({
              where: { id: applicationId },
              include: {
                vehicleSnapshot: true,
                documents: {
                  select: {
                    type: true,
                    status: true,
                  },
                },
              },
            });

          if (!application) {
            throw new NotFoundException(
              'طلب انضمام السائق غير موجود',
            );
          }

          if (application.status !== 'PENDING') {
            throw new ConflictException(
              'تم اتخاذ قرار نهائي بشأن هذا الطلب مسبقاً',
            );
          }

          const hasPendingDocuments = application.documents.some(
            (document) => document.status === DocumentStatus.PENDING,
          );

          if (hasPendingDocuments) {
            throw new ConflictException(
              'يجب مراجعة جميع المستندات المطلوبة قبل اتخاذ القرار النهائي',
            );
          }

          if (status === DriverApplicationStatus.APPROVED) {
            const missingOrRejectedDocuments =
              APPLICATION_DOCUMENT_COUNTS.filter((requirement) => {
                const approvedCount = application.documents.filter(
                  (document) =>
                    document.type === requirement.type &&
                    document.status === DocumentStatus.APPROVED,
                ).length;

                return approvedCount !== requirement.count;
              });

            if (missingOrRejectedDocuments.length > 0) {
              throw new ConflictException(
                'لا يمكن قبول الطلب قبل اعتماد جميع المستندات المطلوبة',
              );
            }
          }

          const driver = await tx.driverProfile.findUnique({
            where: { id: application.driverId },
            select: {
              id: true,
              status: true,
            },
          });

          if (!driver) {
            throw new NotFoundException(
              'ملف السائق المرتبط بالطلب غير موجود',
            );
          }

          if (driver.status !== 'PENDING') {
            throw new ConflictException(
              'حالة ملف السائق لا تسمح باتخاذ القرار النهائي',
            );
          }

          const now = new Date();

          if (status === DriverApplicationStatus.APPROVED) {
            const snapshot = application.vehicleSnapshot;

            if (!snapshot) {
              throw new ConflictException(
                'بيانات المركبة المسجلة مع الطلب غير موجودة',
              );
            }

            await tx.vehicle.create({
              data: {
                driverId: driver.id,
                make: snapshot.make,
                model: snapshot.model,
                year: snapshot.year,
                color: snapshot.color,
                plateNumber: snapshot.plateNumber,
                vehicleType: snapshot.vehicleType,
                isActive: true,
              },
            });

            await tx.driverProfile.update({
              where: { id: driver.id },
              data: {
                status: 'APPROVED',
                rejectionNote: null,
                approvedAt: now,
                isOnline: false,
              },
            });
          } else {
            await tx.driverProfile.update({
              where: { id: driver.id },
              data: {
                status: 'REJECTED',
                rejectionNote: normalizedReason,
                approvedAt: null,
                isOnline: false,
              },
            });
          }

          const updatedApplication =
            await tx.driverApplicationHistory.updateMany({
              where: {
                id: applicationId,
                status: 'PENDING',
              },
              data: {
                status,
                rejectionReason:
                  status === DriverApplicationStatus.REJECTED
                    ? normalizedReason
                    : null,
                reviewedBy: reviewerId,
                reviewedAt: now,
              },
            });

          if (updatedApplication.count !== 1) {
            throw new ConflictException(
              'تم اتخاذ قرار بشأن الطلب بواسطة عملية أخرى',
            );
          }

          return tx.driverApplicationHistory.findUniqueOrThrow({
            where: { id: applicationId },
            include: {
              vehicleSnapshot: true,
              documents: {
                select: {
                  id: true,
                  type: true,
                  status: true,
                  note: true,
                  reviewedAt: true,
                },
              },
            },
          });
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034' || error.code === 'P2002') {
          throw new ConflictException(
            'تعذر إتمام القرار بسبب وجود عملية متزامنة أو تعارض في البيانات. تحقق من البيانات وحاول مرة أخرى.',
          );
        }
      }

      throw error;
    }
  }

  async decideVehicleChangeRequest(
    requestId: string,
    reviewerId: string,
    status: VehicleChangeRequestStatus,
    rejectionReason?: string,
  ) {
    if (
      status !== VehicleChangeRequestStatus.APPROVED &&
      status !== VehicleChangeRequestStatus.REJECTED
    ) {
      throw new BadRequestException(
        'القرار يجب أن يكون APPROVED أو REJECTED',
      );
    }

    const normalizedReason = rejectionReason?.trim() || null;

    if (
      status === VehicleChangeRequestStatus.REJECTED &&
      !normalizedReason
    ) {
      throw new BadRequestException(
        'يجب كتابة سبب رفض طلب تغيير المركبة',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await this.verifyActiveAdmin(
            tx,
            reviewerId,
            'غير مصرح لك باتخاذ قرارات تغيير المركبات',
          );

          const request =
            await tx.vehicleChangeRequest.findUnique({
              where: { id: requestId },
              include: {
                documents: {
                  select: {
                    type: true,
                    status: true,
                  },
                },
              },
            });

          if (!request) {
            throw new NotFoundException(
              'طلب تغيير المركبة غير موجود',
            );
          }

          if (
            request.status !== VehicleChangeRequestStatus.PENDING
          ) {
            throw new ConflictException(
              'تم اتخاذ قرار نهائي بشأن طلب تغيير المركبة مسبقاً',
            );
          }

          const pendingRequiredDocuments =
            VEHICLE_CHANGE_REQUIRED_DOCUMENTS.filter((requiredType) =>
              request.documents.some(
                (document) =>
                  document.type === requiredType &&
                  document.status === DocumentStatus.PENDING,
              ),
            );

          if (pendingRequiredDocuments.length > 0) {
            throw new ConflictException(
              'يجب مراجعة جميع المستندات المطلوبة قبل اتخاذ القرار النهائي',
            );
          }

          if (
            status === VehicleChangeRequestStatus.APPROVED
          ) {
            const missingOrRejectedDocuments =
              VEHICLE_CHANGE_REQUIRED_DOCUMENTS.filter((requiredType) =>
                !request.documents.some(
                  (document) =>
                    document.type === requiredType &&
                    document.status === DocumentStatus.APPROVED,
                ),
              );

            if (missingOrRejectedDocuments.length > 0) {
              throw new ConflictException(
                'لا يمكن قبول طلب تغيير المركبة قبل اعتماد جميع المستندات المطلوبة',
              );
            }
          }

          const driver = await tx.driverProfile.findUnique({
            where: { id: request.driverId },
            select: {
              id: true,
              status: true,
            },
          });

          if (!driver) {
            throw new NotFoundException(
              'ملف السائق المرتبط بطلب التغيير غير موجود',
            );
          }

          if (driver.status !== 'APPROVED') {
            throw new ConflictException(
              'يجب أن يبقى السائق معتمداً لإتمام تغيير المركبة',
            );
          }

          let approvedVehicleId: string | null = null;

          if (
            status === VehicleChangeRequestStatus.APPROVED
          ) {
            const activeVehicles = await tx.vehicle.findMany({
              where: {
                driverId: driver.id,
                isActive: true,
              },
              select: { id: true },
            });

            if (activeVehicles.length !== 1) {
              throw new ConflictException(
                'يجب وجود مركبة فعالة واحدة بالضبط قبل اعتماد التغيير',
              );
            }

            const oldVehicle = activeVehicles[0];
            const now = new Date();

            const deactivated = await tx.vehicle.updateMany({
              where: {
                id: oldVehicle.id,
                driverId: driver.id,
                isActive: true,
              },
              data: {
                isActive: false,
              },
            });

            if (deactivated.count !== 1) {
              throw new ConflictException(
                'تعذر أرشفة المركبة السابقة بسبب عملية متزامنة',
              );
            }

            const newVehicle = await tx.vehicle.create({
              data: {
                driverId: driver.id,
                make: request.make,
                model: request.model,
                year: request.year,
                color: request.color,
                plateNumber: request.plateNumber,
                vehicleType: request.vehicleType,
                isActive: true,
              },
            });

            approvedVehicleId = newVehicle.id;
          }

          const now = new Date();

          const updatedRequest =
            await tx.vehicleChangeRequest.updateMany({
              where: {
                id: requestId,
                status: VehicleChangeRequestStatus.PENDING,
              },
              data: {
                status,
                rejectionReason:
                  status === VehicleChangeRequestStatus.REJECTED
                    ? normalizedReason
                    : null,
                reviewedBy: reviewerId,
                reviewedAt: now,
                approvedVehicleId,
              },
            });

          if (updatedRequest.count !== 1) {
            throw new ConflictException(
              'تم اتخاذ قرار بشأن طلب تغيير المركبة بواسطة عملية أخرى',
            );
          }

          return tx.vehicleChangeRequest.findUniqueOrThrow({
            where: { id: requestId },
            include: {
              documents: {
                select: {
                  id: true,
                  type: true,
                  status: true,
                  note: true,
                  reviewedBy: true,
                  reviewedAt: true,
                },
              },
              approvedVehicle: true,
            },
          });
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034' || error.code === 'P2002') {
          throw new ConflictException(
            'تعذر إتمام قرار تغيير المركبة بسبب عملية متزامنة أو تعارض في البيانات. حاول مرة أخرى.',
          );
        }
      }

      throw error;
    }
  }

  async getApplicationsForAdmin(adminId: string) {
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
        'غير مصرح لك بعرض طلبات انضمام السائقين',
      );
    }

    return this.prisma.driverApplicationHistory.findMany({
      orderBy: {
        submittedAt: 'desc',
      },
      include: {
        driver: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
              },
            },
          },
        },
        vehicleSnapshot: true,
        documents: {
          select: {
            id: true,
            type: true,
            fileKey: true,
            status: true,
            note: true,
            reviewedBy: true,
            reviewedAt: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
      },
    });
  }
}
