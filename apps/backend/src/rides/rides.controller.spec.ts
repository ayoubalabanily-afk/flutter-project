
import { AuthenticatedRequest } from '../auth/jwt.guard';
import { CreateRideDto } from './dto/create-ride.dto';
import { RidesController } from './rides.controller';
import { RidesService } from './rides.service';

describe('RidesController', () => {
  let controller: RidesController;

  const ridesService = {
    createRide: jest.fn(),
    acceptRide: jest.fn(),
    markDriverArrived: jest.fn(),
    startRide: jest.fn(),
    cancelRide: jest.fn(),
    completeRide: jest.fn(),
  };

  const createAuthenticatedRequest = (
    userId: string,
  ): AuthenticatedRequest & {
    user: NonNullable<AuthenticatedRequest['user']>;
  } => ({
    headers: {
      authorization: 'Bearer test-access-token',
    },
    user: {
      id: userId,
      role: 'USER',
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();

    controller = new RidesController(
      ridesService as unknown as RidesService,
    );
  });

  describe('createRide', () => {
    const riderId = 'rider-user-123';

    const dto: CreateRideDto = {
      vehicleType: 'ECONOMY' as CreateRideDto['vehicleType'],
      pickupLat: 32.8872,
      pickupLng: 13.1913,
      dropoffLat: 32.9,
      dropoffLng: 13.22,
      paymentMethod: 'CASH' as CreateRideDto['paymentMethod'],
    };

    it('should create a ride using the authenticated user ID', async () => {
      const request = createAuthenticatedRequest(riderId);
      const expectedRide = {
        id: 'ride-123',
        riderId,
      };

      ridesService.createRide.mockResolvedValue(expectedRide);

      const result = await controller.createRide(request, dto);

      expect(ridesService.createRide).toHaveBeenCalledTimes(1);
      expect(ridesService.createRide).toHaveBeenCalledWith(
        riderId,
        dto,
      );
      expect(result).toEqual(expectedRide);
    });

    it('should use the authenticated user ID instead of a client-supplied ID', async () => {
      const request = createAuthenticatedRequest(riderId);

      const forgedDto = {
        ...dto,
        riderId: 'another-user-456',
      } as CreateRideDto;

      ridesService.createRide.mockResolvedValue({
        id: 'ride-456',
        riderId,
      });

      await controller.createRide(request, forgedDto);

      expect(ridesService.createRide).toHaveBeenCalledWith(
        riderId,
        forgedDto,
      );

      expect(ridesService.createRide).not.toHaveBeenCalledWith(
        'another-user-456',
        expect.anything(),
      );
    });
  });

  describe('acceptRide', () => {
    const driverId = 'driver-user-123';
    const rideId = 'ride-123';

    it('should accept a ride using the authenticated user ID', async () => {
      const request = createAuthenticatedRequest(driverId);
      const expectedRide = {
        id: rideId,
        driverId,
      };

      ridesService.acceptRide.mockResolvedValue(expectedRide);

      const result = await controller.acceptRide(
        request,
        rideId,
      );

      expect(ridesService.acceptRide).toHaveBeenCalledTimes(1);
      expect(ridesService.acceptRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );
      expect(result).toEqual(expectedRide);
    });

    it('should not use a client-supplied driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);

      await controller.acceptRide(request, rideId);

      expect(ridesService.acceptRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );

      expect(ridesService.acceptRide).not.toHaveBeenCalledWith(
        'another-driver-456',
        rideId,
      );
    });

    it('should pass the exact ride ID to the service', async () => {
      const request = createAuthenticatedRequest(driverId);

      await controller.acceptRide(request, rideId);

      expect(ridesService.acceptRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );
    });
  });

  describe('markDriverArrived', () => {
    const driverId = 'driver-user-123';
    const rideId = 'ride-123';

    it('should mark arrival using the authenticated driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);
      const expectedRide = {
        id: rideId,
        driverId,
        status: 'DRIVER_ARRIVED',
      };

      ridesService.markDriverArrived.mockResolvedValue(
        expectedRide,
      );

      const result = await controller.markDriverArrived(
        request,
        rideId,
      );

      expect(
        ridesService.markDriverArrived,
      ).toHaveBeenCalledTimes(1);

      expect(
        ridesService.markDriverArrived,
      ).toHaveBeenCalledWith(driverId, rideId);

      expect(result).toEqual(expectedRide);
    });

    it('should not use a client-supplied driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);

      await controller.markDriverArrived(request, rideId);

      expect(
        ridesService.markDriverArrived,
      ).toHaveBeenCalledWith(driverId, rideId);

      expect(
        ridesService.markDriverArrived,
      ).not.toHaveBeenCalledWith(
        'another-driver-456',
        rideId,
      );
    });
  });

  describe('startRide', () => {
    const driverId = 'driver-user-123';
    const rideId = 'ride-123';

    it('should start a ride using the authenticated driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);
      const expectedRide = {
        id: rideId,
        driverId,
        status: 'IN_PROGRESS',
      };

      ridesService.startRide.mockResolvedValue(expectedRide);

      const result = await controller.startRide(
        request,
        rideId,
      );

      expect(ridesService.startRide).toHaveBeenCalledTimes(1);
      expect(ridesService.startRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );
      expect(result).toEqual(expectedRide);
    });

    it('should not use a client-supplied driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);

      await controller.startRide(request, rideId);

      expect(ridesService.startRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );

      expect(ridesService.startRide).not.toHaveBeenCalledWith(
        'another-driver-456',
        rideId,
      );
    });
  });

  describe('cancelRide', () => {
    const userId = 'authenticated-user-123';
    const rideId = 'ride-123';
    const reason = 'Passenger changed their plans';

    it('should cancel a ride using the authenticated user ID and reason', async () => {
      const request = createAuthenticatedRequest(userId);
      const expectedRide = {
        id: rideId,
        status: 'CANCELLED_BY_RIDER',
        cancellationReason: reason,
      };

      ridesService.cancelRide.mockResolvedValue(expectedRide);

      const result = await controller.cancelRide(
        request,
        rideId,
        { reason },
      );

      expect(ridesService.cancelRide).toHaveBeenCalledTimes(1);

      expect(ridesService.cancelRide).toHaveBeenCalledWith(
        userId,
        rideId,
        reason,
      );

      expect(result).toEqual(expectedRide);
    });

    it('should not use a client-supplied user ID', async () => {
      const request = createAuthenticatedRequest(userId);

      await controller.cancelRide(
        request,
        rideId,
        {
          reason,
          userId: 'another-user-456',
        } as { reason: string },
      );

      expect(ridesService.cancelRide).toHaveBeenCalledWith(
        userId,
        rideId,
        reason,
      );

      expect(ridesService.cancelRide).not.toHaveBeenCalledWith(
        'another-user-456',
        rideId,
        reason,
      );
    });

    it('should pass the exact cancellation reason to the service', async () => {
      const request = createAuthenticatedRequest(userId);

      await controller.cancelRide(
        request,
        rideId,
        { reason },
      );

      expect(ridesService.cancelRide).toHaveBeenCalledWith(
        userId,
        rideId,
        reason,
      );
    });
  });

  describe('completeRide', () => {
    const driverId = 'driver-user-123';
    const rideId = 'ride-123';

    it('should complete a ride using the authenticated driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);
      const expectedResult = {
        id: rideId,
        status: 'COMPLETED',
        payment: {
          method: 'CASH',
          status: 'PENDING',
        },
      };

      ridesService.completeRide.mockResolvedValue(
        expectedResult,
      );

      const result = await controller.completeRide(
        request,
        rideId,
      );

      expect(ridesService.completeRide).toHaveBeenCalledTimes(1);

      expect(ridesService.completeRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );

      expect(result).toEqual(expectedResult);
    });

    it('should not use a client-supplied driver ID', async () => {
      const request = createAuthenticatedRequest(driverId);

      await controller.completeRide(request, rideId);

      expect(ridesService.completeRide).toHaveBeenCalledWith(
        driverId,
        rideId,
      );

      expect(ridesService.completeRide).not.toHaveBeenCalledWith(
        'another-driver-456',
        rideId,
      );
    });
  });
});
