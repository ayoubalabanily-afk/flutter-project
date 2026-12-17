
import { Test, TestingModule } from '@nestjs/testing';
import {
  OutboxEventStatus,
  Prisma,
  RideStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { OutboxProcessorService } from './outbox-processor.service';

describe('OutboxProcessorService', () => {
  let service: OutboxProcessorService;

  const prisma = {
    $queryRaw: jest.fn(),
    outboxEvent: {
      updateMany: jest.fn(),
    },
    ride: {
      findUnique: jest.fn(),
    },
    platformFinancialSettings: {
      findUnique: jest.fn(),
    },
    driverProfile: {
      findMany: jest.fn(),
    },
  };

  const realtime = {
    emitToUser: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutboxProcessorService,
        { provide: PrismaService, useValue: prisma },
        { provide: RealtimeGateway, useValue: realtime },
      ],
    }).compile();

    service = module.get<OutboxProcessorService>(OutboxProcessorService);
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should claim committed pending events using SKIP LOCKED', async () => {
    prisma.$queryRaw.mockResolvedValue([]);

    const events = await (service as any).claimBatch();

    expect(events).toEqual([]);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw.mock.calls[0][0].join('')).toContain(
      'SKIP LOCKED',
    );
  });

  it('should dispatch ride updates only to the rider and assigned driver', async () => {
    prisma.ride.findUnique.mockResolvedValue({
      id: 'ride-1',
      riderId: 'rider-1',
      driverId: 'driver-profile-1',
      vehicleType: VehicleType.ECONOMY,
      status: RideStatus.ACCEPTED,
      driver: { userId: 'driver-user-1' },
    });

    const event = {
      id: 'event-1',
      aggregateType: 'RIDE',
      aggregateId: 'ride-1',
      eventType: 'ride.accepted',
      payload: { status: 'ACCEPTED' } as Prisma.JsonValue,
      attempts: 1,
      lockToken: 'lock-1',
    };

    await (service as any).dispatchRideEvent(event);

    expect(realtime.emitToUser).toHaveBeenCalledTimes(2);
    expect(realtime.emitToUser).toHaveBeenCalledWith(
      'rider-1',
      'event-1',
      'ride.accepted',
      expect.objectContaining({ rideId: 'ride-1', status: 'ACCEPTED' }),
    );
    expect(realtime.emitToUser).toHaveBeenCalledWith(
      'driver-user-1',
      'event-1',
      'ride.accepted',
      expect.objectContaining({ rideId: 'ride-1', status: 'ACCEPTED' }),
    );
  });

  it('should not notify drivers when the ride is no longer requestable', async () => {
    prisma.ride.findUnique.mockResolvedValue({
      id: 'ride-1',
      riderId: 'rider-1',
      driverId: 'driver-profile-1',
      vehicleType: VehicleType.ECONOMY,
      status: RideStatus.ACCEPTED,
      driver: { userId: 'driver-user-1' },
    });

    const event = {
      id: 'event-2',
      aggregateType: 'RIDE',
      aggregateId: 'ride-1',
      eventType: 'ride.requested',
      payload: {} as Prisma.JsonValue,
      attempts: 1,
      lockToken: 'lock-2',
    };

    await (service as any).dispatchRideEvent(event);

    expect(realtime.emitToUser).not.toHaveBeenCalled();
    expect(prisma.driverProfile.findMany).not.toHaveBeenCalled();
  });

  it('should mark an event failed after the maximum attempts', async () => {
    prisma.outboxEvent.updateMany.mockResolvedValue({ count: 1 });

    const event = {
      id: 'event-3',
      aggregateType: 'RIDE',
      aggregateId: 'ride-1',
      eventType: 'ride.accepted',
      payload: {} as Prisma.JsonValue,
      attempts: 8,
      lockToken: 'lock-3',
    };

    await (service as any).recordFailure(event, new Error('socket unavailable'));

    expect(prisma.outboxEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'event-3',
          status: OutboxEventStatus.PROCESSING,
          lockToken: 'lock-3',
        },
        data: expect.objectContaining({
          status: OutboxEventStatus.FAILED,
          lockedAt: null,
          lockToken: null,
          lastError: 'socket unavailable',
        }),
      }),
    );
  });
});
