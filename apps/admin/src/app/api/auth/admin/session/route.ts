import { NextRequest, NextResponse } from "next/server";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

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

function clearSession(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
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
    typeof data !== "object" ||
    data === null ||
    !("id" in data) ||
    !("phone" in data) ||
    !("role" in data) ||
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
    user: data as AdminUser,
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
    typeof data !== "object" ||
    data === null ||
    !("accessToken" in data) ||
    !("refreshToken" in data) ||
    typeof data.accessToken !== "string" ||
    typeof data.refreshToken !== "string"
  ) {
    return null;
  }

  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
  };
}

function setSessionCookies(
  response: NextResponse,
  tokens: RefreshResponse,
) {
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function GET(request: NextRequest) {
  try {
    const accessToken = request.cookies.get(
      ACCESS_COOKIE,
    )?.value;

    const refreshToken = request.cookies.get(
      REFRESH_COOKIE,
    )?.value;

    if (!accessToken) {
      return clearSession(
        NextResponse.json(
          { message: "لا توجد جلسة دخول" },
          { status: 401 },
        ),
      );
    }

    const currentSession = await getCurrentUser(accessToken);

    if (currentSession.ok && currentSession.user) {
      if (currentSession.user.role !== "ADMIN") {
        return clearSession(
          NextResponse.json(
            { message: "غير مصرح بالدخول إلى لوحة الإدارة" },
            { status: 403 },
          ),
        );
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

    if (!refreshToken) {
      return clearSession(
        NextResponse.json(
          { message: "انتهت الجلسة، سجّل الدخول من جديد" },
          { status: 401 },
        ),
      );
    }

    const newTokens = await refreshTokens(refreshToken);

    if (!newTokens) {
      return clearSession(
        NextResponse.json(
          { message: "انتهت الجلسة، سجّل الدخول من جديد" },
          { status: 401 },
        ),
      );
    }

    const refreshedSession = await getCurrentUser(
      newTokens.accessToken,
    );

    if (!refreshedSession.ok || !refreshedSession.user) {
      return clearSession(
        NextResponse.json(
          { message: "تعذر استعادة جلسة الإدارة" },
          { status: 401 },
        ),
      );
    }

    if (refreshedSession.user.role !== "ADMIN") {
      return clearSession(
        NextResponse.json(
          { message: "غير مصرح بالدخول إلى لوحة الإدارة" },
          { status: 403 },
        ),
      );
    }

    const result = NextResponse.json({
      success: true,
      user: refreshedSession.user,
    });

    setSessionCookies(result, newTokens);

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم" },
      { status: 500 },
    );
  }
}
