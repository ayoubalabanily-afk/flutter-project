
import {
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RouteDistanceService } from './route-distance.service';

describe('RouteDistanceService', () => {
  let service: RouteDistanceService;
  let configService: {
    get: jest.Mock;
  };

  const accessToken = 'test-mapbox-token';

  beforeEach(() => {
    configService = {
      get: jest.fn().mockReturnValue(accessToken),
    };

    service = new RouteDistanceService(
      configService as unknown as ConfigService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('calculateRouteDistanceKm', () => {
    it('returns road distance in kilometers from Mapbox', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue({
          ok: true,
          json: async () => ({
            code: 'Ok',
            routes: [
              {
                distance: 4250,
              },
            ],
          }),
        } as Response);

      const distance = await service.calculateRouteDistanceKm(
        32.8872,
        13.1913,
        32.8972,
        13.2013,
      );

      expect(distance).toBe(4.25);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const requestedUrl = new URL(
        fetchMock.mock.calls[0][0] as string,
      );

      expect(requestedUrl.hostname).toBe('api.mapbox.com');
      expect(requestedUrl.pathname).toContain(
        '/directions/v5/mapbox/driving/',
      );
      expect(requestedUrl.searchParams.get('overview')).toBe(
        'false',
      );
      expect(requestedUrl.searchParams.get('steps')).toBe(
        'false',
      );
      expect(
        requestedUrl.searchParams.get('access_token'),
      ).toBe(accessToken);
    });

    it('uses longitude before latitude in Mapbox coordinates', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue({
          ok: true,
          json: async () => ({
            code: 'Ok',
            routes: [{ distance: 1500 }],
          }),
        } as Response);

      await service.calculateRouteDistanceKm(
        32.8872,
        13.1913,
        32.8972,
        13.2013,
      );

      const requestedUrl = new URL(
        fetchMock.mock.calls[0][0] as string,
      );

      expect(requestedUrl.pathname).toContain(
        '13.1913,32.8872;13.2013,32.8972',
      );
    });

    it('rejects when the Mapbox access token is missing', async () => {
      configService.get.mockReturnValue(undefined);

      const fetchMock = jest.spyOn(global, 'fetch');

      await expect(
        service.calculateRouteDistanceKm(
          32.8872,
          13.1913,
          32.8972,
          13.2013,
        ),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects invalid coordinates', async () => {
      const fetchMock = jest.spyOn(global, 'fetch');

      await expect(
        service.calculateRouteDistanceKm(
          91,
          13.1913,
          32.8972,
          13.2013,
        ),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects when Mapbox returns an unsuccessful HTTP response', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        json: async () => ({}),
      } as Response);

      await expect(
        service.calculateRouteDistanceKm(
          32.8872,
          13.1913,
          32.8972,
          13.2013,
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('rejects when Mapbox does not find a route', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          code: 'NoRoute',
          routes: [],
        }),
      } as Response);

      await expect(
        service.calculateRouteDistanceKm(
          32.8872,
          13.1913,
          32.8972,
          13.2013,
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('rejects an invalid route distance', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [{ distance: 0 }],
        }),
      } as Response);

      await expect(
        service.calculateRouteDistanceKm(
          32.8872,
          13.1913,
          32.8972,
          13.2013,
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('rejects when the Mapbox request fails', async () => {
      jest.spyOn(global, 'fetch').mockRejectedValue(
        new Error('Network failure'),
      );

      await expect(
        service.calculateRouteDistanceKm(
          32.8872,
          13.1913,
          32.8972,
          13.2013,
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
