import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
  clearAdminSessionCookies,
  setAdminSessionCookies,
} from "../../../../../lib/admin-auth-cookies";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

async function getCurrentUser(
  accessToken: string,
): Promise<{
  ok: boolean;
  status: number;
  user: AdminUser | null;
}> {
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      user: null,
    };
  }

  const data: unknown = await response.json();

  if (
    !isObject(data) ||
    typeof data.id !== "string" ||
    typeof data.phone !== "string" ||
    typeof data.role !== "string"
  ) {
    return {
      ok: false,
      status: 502,
      user: null,
    };
  }

  return {
    ok: true,
    status: 200,
    user: {
      id: data.id,
      phone: data.phone,
      fullName:
        typeof data.fullName === "string"
          ? data.fullName
          : null,
      role: data.role,
    },
  };
}

async function refreshTokens(
  refreshToken: string,
): Promise<RefreshResponse | null> {
  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refreshToken }),
    cache: "no-store",
  });

  if (!response.ok) {
    return null;
  }

  const data: unknown = await response.json();

  if (
    !isObject(data) ||
    typeof data.accessToken !== "string" ||
    typeof data.refreshToken !== "string" ||
    !data.accessToken ||
    !data.refreshToken
  ) {
    return null;
  }

  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
  };
}

function unauthorizedResponse() {
  const response = NextResponse.json(
    { message: "انتهت الجلسة، سجّل الدخول من جديد" },
    { status: 401 },
  );

  clearAdminSessionCookies(response);

  return response;
}

function forbiddenResponse() {
  const response = NextResponse.json(
    { message: "غير مصرح بالدخول إلى لوحة الإدارة" },
    { status: 403 },
  );

  clearAdminSessionCookies(response);

  return response;
}

export async function GET(request: NextRequest) {
  try {
    const accessToken = request.cookies.get(
      ADMIN_ACCESS_COOKIE,
    )?.value;

    const refreshToken = request.cookies.get(
      ADMIN_REFRESH_COOKIE,
    )?.value;

    if (accessToken) {
      const currentSession = await getCurrentUser(accessToken);

      if (currentSession.ok && currentSession.user) {
        if (currentSession.user.role !== "ADMIN") {
          return forbiddenResponse();
        }

        return NextResponse.json({
          success: true,
          user: currentSession.user,
        });
      }

      if (currentSession.status !== 401) {
        return NextResponse.json(
          { message: "تعذر التحقق من الجلسة" },
          { status: currentSession.status },
        );
      }
    }

    if (!refreshToken) {
      return unauthorizedResponse();
    }

    const newTokens = await refreshTokens(refreshToken);

    if (!newTokens) {
      return unauthorizedResponse();
    }

    const refreshedSession = await getCurrentUser(
      newTokens.accessToken,
    );

    if (
      !refreshedSession.ok ||
      !refreshedSession.user
    ) {
      return unauthorizedResponse();
    }

    if (refreshedSession.user.role !== "ADMIN") {
      return forbiddenResponse();
    }

    const result = NextResponse.json({
      success: true,
      user: refreshedSession.user,
    });

    setAdminSessionCookies(result, {
      accessToken: newTokens.accessToken,
      refreshToken: newTokens.refreshToken,
    });

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم" },
      { status: 500 },
    );
  }
}
