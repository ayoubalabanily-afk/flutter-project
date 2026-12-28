
import { AuthService } from './auth.service';

describe('AuthService logout', () => {
  it('ينهي الجلسة ولا يلغي الجهاز الموثوق', async () => {
    const revoke = jest.fn().mockResolvedValue(undefined);

    const trustedDeviceUpdateMany = jest.fn();

    const prisma = {
      adminTrustedDevice: {
        updateMany: trustedDeviceUpdateMany,
      },
    };

    const tokens = {
      revoke,
    };

    const service = new AuthService(
      prisma as any,
      {} as any,
      tokens as any,
      {} as any,
    );

    const result = await service.logout(
      'test-refresh-token',
      'test-trusted-device-credential',
    );

    expect(result).toEqual({
      success: true,
    });

    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith(
      'test-refresh-token',
    );

    expect(
      trustedDeviceUpdateMany,
    ).not.toHaveBeenCalled();
  });
});
