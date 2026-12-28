import { NextResponse } from "next/server";

export const ADMIN_ACCESS_COOKIE = "mishwar_admin_access";
export const ADMIN_REFRESH_COOKIE = "mishwar_admin_refresh";
export const ADMIN_TRUSTED_DEVICE_COOKIE = "mishwar_admin_device";

const DEFAULT_ACCESS_MAX_AGE_SECONDS = 15 * 60;
const DEFAULT_REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const TRUSTED_DEVICE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

interface AdminSessionTokens {
  accessToken: string;
  refreshToken: string;
  trustedDeviceCredential?: string;
}

function getCookieSecurityOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

function getAccessTokenMaxAge(token: string): number {
  try {
    const parts = token.split(".");

    if (parts.length !== 3) {
      return DEFAULT_ACCESS_MAX_AGE_SECONDS;
    }

    const payload: unknown = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("exp" in payload) ||
      typeof payload.exp !== "number" ||
      !Number.isFinite(payload.exp)
    ) {
      return DEFAULT_ACCESS_MAX_AGE_SECONDS;
    }

    const remainingSeconds = Math.ceil(
      payload.exp - Date.now() / 1000,
    );

    if (remainingSeconds <= 0) {
      return 0;
    }

    return remainingSeconds;
  } catch {
    return DEFAULT_ACCESS_MAX_AGE_SECONDS;
  }
}

function getRefreshMaxAge(): number {
  const configuredTtl = process.env.JWT_REFRESH_TTL;

  if (!configuredTtl) {
    return DEFAULT_REFRESH_MAX_AGE_SECONDS;
  }

  const match = /^([1-9]\d*)([smhd])$/.exec(configuredTtl);

  if (!match) {
    return DEFAULT_REFRESH_MAX_AGE_SECONDS;
  }

  const value = Number(match[1]);

  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 60 * 60,
    d: 24 * 60 * 60,
  };

  const seconds = value * multipliers[match[2]];

  if (!Number.isSafeInteger(seconds) || seconds <= 0) {
    return DEFAULT_REFRESH_MAX_AGE_SECONDS;
  }

  return seconds;
}

export function setAdminSessionCookies(
  response: NextResponse,
  tokens: AdminSessionTokens,
): void {
  const options = getCookieSecurityOptions();

  response.cookies.set(
    ADMIN_ACCESS_COOKIE,
    tokens.accessToken,
    {
      ...options,
      maxAge: getAccessTokenMaxAge(tokens.accessToken),
    },
  );

  response.cookies.set(
    ADMIN_REFRESH_COOKIE,
    tokens.refreshToken,
    {
      ...options,
      maxAge: getRefreshMaxAge(),
    },
  );

  if (tokens.trustedDeviceCredential) {
    response.cookies.set(
      ADMIN_TRUSTED_DEVICE_COOKIE,
      tokens.trustedDeviceCredential,
      {
        ...options,
        maxAge: TRUSTED_DEVICE_MAX_AGE_SECONDS,
      },
    );
  }
}

export function clearAdminSessionCookies(
  response: NextResponse,
  includeTrustedDevice = false,
): void {
  const options = getCookieSecurityOptions();

  response.cookies.set(ADMIN_ACCESS_COOKIE, "", {
    ...options,
    maxAge: 0,
  });

  response.cookies.set(ADMIN_REFRESH_COOKIE, "", {
    ...options,
    maxAge: 0,
  });

  if (includeTrustedDevice) {
    response.cookies.set(ADMIN_TRUSTED_DEVICE_COOKIE, "", {
      ...options,
      maxAge: 0,
    });
  }
}
