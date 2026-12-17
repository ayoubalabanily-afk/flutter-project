import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DriverStatus, RideStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** أقصى عمر لآخر موقع يُعتبر السائق معه متصلاً. */
export const PRESENCE_STALE_SECONDS = 90;

@Injectable()
export class DriverPresenceService {
  constructor(private readonly prisma: PrismaService) {}

  private async getApprovedDriver(userId: string) {
    const driver = await this.prisma.driverProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        status: true,
        isOnline: true,
        vehicles: {
          where: { isActive: true },
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!driver) {
      throw new NotFoundException('لا يوجد ملف سائق لهذا الحساب');
    }

    if (driver.status !== DriverStatus.APPROVED) {
      throw new ForbiddenException('حساب السائق غير معتمد');
    }

    return driver;
  }

  /** يجعل السائق متصلاً بعد التحقق من الاعتماد والمركبة والموقع. */
  async goOnline(userId: string, lat: number, lng: number) {
    const driver = await this.getApprovedDriver(userId);

    if (driver.vehicles.length === 0) {
      throw new ConflictException('لا توجد مركبة فعّالة على حسابك');
    }

    await this.prisma.$transaction([
      this.prisma.driverProfile.update({
        where: { id: driver.id },
        data: { isOnline: true },
      }),
      this.prisma.$executeRaw`
        UPDATE "DriverProfile"
        SET "lastLat" = ${lat},
            "lastLng" = ${lng},
            "lastSeenAt" = NOW(),
            "location" = ST_SetSRID(
              ST_MakePoint(${lng}, ${lat}),
              4326
            )::geography
        WHERE "id" = ${driver.id}
      `,
    ]);

    return { isOnline: true };
  }

  /** يمنع قطع الاتصال أثناء وجود رحلة نشطة. */
  async goOffline(userId: string) {
    const driver = await this.getApprovedDriver(userId);

    const active = await this.prisma.ride.count({
      where: {
        driverId: driver.id,
        status: {
          in: [
            RideStatus.ACCEPTED,
            RideStatus.DRIVER_ARRIVED,
            RideStatus.IN_PROGRESS,
          ],
        },
      },
    });

    if (active > 0) {
      throw new ConflictException(
        'أنهِ رحلتك الحالية قبل قطع الاتصال',
      );
    }

    await this.prisma.driverProfile.update({
      where: { id: driver.id },
      data: { isOnline: false },
    });

    return { isOnline: false };
  }

  /** لا يسمح بتحديث الموقع إلا للسائق المتصل فعلياً. */
  async updateLocation(userId: string, lat: number, lng: number) {
    const driver = await this.getApprovedDriver(userId);

    if (!driver.isOnline) {
      throw new ConflictException(
        'يجب الاتصال أولاً قبل تحديث الموقع',
      );
    }

    const updated = await this.prisma.$executeRaw`
      UPDATE "DriverProfile"
      SET "lastLat" = ${lat},
          "lastLng" = ${lng},
          "lastSeenAt" = NOW(),
          "location" = ST_SetSRID(
            ST_MakePoint(${lng}, ${lat}),
            4326
          )::geography
      WHERE "id" = ${driver.id}
        AND "isOnline" = true
    `;

    if (updated === 0) {
      throw new ConflictException(
        'السائق غير متصل، أعد الاتصال قبل تحديث الموقع',
      );
    }

    const ride = await this.prisma.ride.findFirst({
      where: {
        driverId: driver.id,
        status: RideStatus.IN_PROGRESS,
      },
      select: { id: true },
    });

    if (ride) {
      await this.prisma.rideTrackPoint.create({
        data: {
          rideId: ride.id,
          lat,
          lng,
        },
      });
    }

    return { ok: true, tracking: !!ride };
  }
}
