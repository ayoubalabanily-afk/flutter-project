
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  DriverStatus,
  OutboxEventStatus,
  Prisma,
  RideStatus,
  UserStatus,
  VehicleType,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

interface ClaimedOutboxEvent {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Prisma.JsonValue;
  attempts: number;
  lockToken: string;
}

const ACTIVE_RIDE_STATUSES: RideStatus[] = [
  RideStatus.REQUESTED,
  RideStatus.ACCEPTED,
  RideStatus.DRIVER_ARRIVED,
  RideStatus.IN_PROGRESS,
];

@Injectable()
export class OutboxProcessorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxProcessorService.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopped = false;

  private readonly pollIntervalMs = 1000;
  private readonly batchSize = 25;
  private readonly maxAttempts = 8;
  private readonly lockTimeoutSeconds = 60;

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.schedule(0);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.poll(), delayMs);
    this.timer.unref?.();
  }

  private async poll(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      const events = await this.claimBatch();
      for (const event of events) {
        await this.processEvent(event);
      }
    } catch (error) {
      this.logger.error(
        'Outbox polling failed.',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
      this.schedule(this.pollIntervalMs);
    }
  }

  /**
   * Claim committed rows atomically. FOR UPDATE SKIP LOCKED allows multiple
   * backend instances without claiming the same event concurrently. Expired
   * PROCESSING leases are reclaimable after a worker crash.
   */
  private async claimBatch(): Promise<ClaimedOutboxEvent[]> {
    const lockToken = randomUUID();
    return this.prisma.$queryRaw<ClaimedOutboxEvent[]>`
      WITH candidates AS (
        SELECT "id"
        FROM "OutboxEvent"
        WHERE (
          "status" = 'PENDING'::"OutboxEventStatus"
          AND "availableAt" <= NOW()
        ) OR (
          "status" = 'PROCESSING'::"OutboxEventStatus"
          AND "lockedAt" < NOW() - (${this.lockTimeoutSeconds} * INTERVAL '1 second')
        )
        ORDER BY "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${this.batchSize}
      )
      UPDATE "OutboxEvent" AS event
      SET
        "status" = 'PROCESSING'::"OutboxEventStatus",
        "attempts" = event."attempts" + 1,
        "lockedAt" = NOW(),
        "lockToken" = ${lockToken},
        "updatedAt" = NOW()
      FROM candidates
      WHERE event."id" = candidates."id"
      RETURNING
        event."id",
        event."aggregateType",
        event."aggregateId",
        event."eventType",
        event."payload",
        event."attempts",
        event."lockToken"
    `;
  }

  private async processEvent(event: ClaimedOutboxEvent): Promise<void> {
    try {
      if (event.aggregateType !== 'RIDE') {
        throw new Error(`Unsupported outbox aggregate: ${event.aggregateType}`);
      }

      await this.dispatchRideEvent(event);

      await this.prisma.outboxEvent.updateMany({
        where: {
          id: event.id,
          status: OutboxEventStatus.PROCESSING,
          lockToken: event.lockToken,
        },
        data: {
          status: OutboxEventStatus.PROCESSED,
          processedAt: new Date(),
          lockedAt: null,
          lockToken: null,
          lastError: null,
        },
      });
    } catch (error) {
      await this.recordFailure(event, error);
    }
  }

  private async dispatchRideEvent(event: ClaimedOutboxEvent): Promise<void> {
    const ride = await this.prisma.ride.findUnique({
      where: { id: event.aggregateId },
      select: {
        id: true,
        riderId: true,
        driverId: true,
        vehicleType: true,
        status: true,
        driver: { select: { userId: true } },
      },
    });

    if (!ride) throw new Error(`Ride ${event.aggregateId} was not found.`);

    const payload = this.asPlainObject(event.payload);
    const eventStatus =
      typeof payload.status === 'string' ? payload.status : ride.status;

    const envelopePayload = {
      ...payload,
      rideId: ride.id,
      status: eventStatus,
    };

    if (event.eventType === 'ride.requested') {
      if (ride.status !== RideStatus.REQUESTED || ride.driverId !== null) return;
      await this.dispatchNewRideToEligibleDrivers(
        ride,
        event,
        envelopePayload,
      );
      return;
    }

    const recipients = new Set<string>([ride.riderId]);
    if (ride.driver?.userId) recipients.add(ride.driver.userId);

    for (const userId of recipients) {
      this.realtime.emitToUser(
        userId,
        event.id,
        event.eventType,
        envelopePayload,
      );
    }
  }

  private async dispatchNewRideToEligibleDrivers(
    ride: {
      id: string;
      vehicleType: VehicleType;
      status: RideStatus;
      driverId: string | null;
    },
    event: ClaimedOutboxEvent,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const settings = await this.prisma.platformFinancialSettings.findUnique({
      where: { id: 'global' },
      select: { driverCreditLimit: true },
    });

    const creditLimit = settings?.driverCreditLimit;

    if (!creditLimit || creditLimit.greaterThanOrEqualTo(0)) {
      this.logger.warn(
        `Ride ${ride.id} has no valid negative driver credit limit; no drivers notified.`,
      );
      return;
    }

    const eligibleDrivers = await this.prisma.driverProfile.findMany({
      where: {
        status: DriverStatus.APPROVED,
        isOnline: true,
        walletBalance: { gte: creditLimit },
        user: { status: UserStatus.ACTIVE },
        vehicles: {
          some: {
            isActive: true,
            vehicleType: ride.vehicleType,
          },
        },
        rides: {
          none: { status: { in: ACTIVE_RIDE_STATUSES } },
        },
      },
      select: { userId: true },
    });

    for (const driver of eligibleDrivers) {
      this.realtime.emitToUser(
        driver.userId,
        event.id,
        event.eventType,
        payload,
      );
    }
  }

  private async recordFailure(
    event: ClaimedOutboxEvent,
    error: unknown,
  ): Promise<void> {
    const message = (
      error instanceof Error ? error.message : String(error)
    ).slice(0, 4000);

    const terminal = event.attempts >= this.maxAttempts;
    const delaySeconds = Math.min(300, 2 ** Math.min(event.attempts, 8));

    await this.prisma.outboxEvent.updateMany({
      where: {
        id: event.id,
        status: OutboxEventStatus.PROCESSING,
        lockToken: event.lockToken,
      },
      data: {
        status: terminal
          ? OutboxEventStatus.FAILED
          : OutboxEventStatus.PENDING,
        availableAt: terminal
          ? undefined
          : new Date(Date.now() + delaySeconds * 1000),
        lockedAt: null,
        lockToken: null,
        lastError: message,
      },
    });

    if (terminal) {
      this.logger.error(
        `Outbox event ${event.id} permanently failed: ${message}`,
      );
    } else {
      this.logger.warn(
        `Outbox event ${event.id} failed on attempt ${event.attempts}; retrying in ${delaySeconds}s: ${message}`,
      );
    }
  }

  private asPlainObject(value: Prisma.JsonValue): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }
}
