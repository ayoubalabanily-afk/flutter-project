import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../lib/csrf";
import {
  ADMIN_REFRESH_COOKIE,
  clearAdminSessionCookies,
  setAdminSessionCookies,
} from "../../../../../lib/admin-auth-cookies";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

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

function unauthorizedResponse() {
  const result = NextResponse.json(
    { message: "انتهت الجلسة، سجّل الدخول من جديد" },
    { status: 401 },
  );

  clearAdminSessionCookies(result);

  return result;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { message: "طلب غير مصرح به" },
      { status: 403 },
    );
  }

  const refreshToken = request.cookies.get(
    ADMIN_REFRESH_COOKIE,
  )?.value;

  if (!refreshToken) {
    return unauthorizedResponse();
  }

  try {
    const backendResponse = await fetch(
      `${API_BASE_URL}/auth/refresh`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refreshToken }),
        cache: "no-store",
      },
    );

    const responseText = await backendResponse.text();

    let responseData: unknown = null;

    try {
      responseData = responseText
        ? JSON.parse(responseText)
        : null;
    } catch {
      return NextResponse.json(
        { message: "استجابة غير صالحة من الخادم" },
        { status: 502 },
      );
    }

    if (!backendResponse.ok) {
      if (backendResponse.status === 401) {
        return unauthorizedResponse();
      }

      return NextResponse.json(
        isObject(responseData)
          ? responseData
          : { message: "تعذر تجديد الجلسة" },
        { status: backendResponse.status },
      );
    }

    if (
      !isObject(responseData) ||
      typeof responseData.accessToken !== "string" ||
      typeof responseData.refreshToken !== "string" ||
      !responseData.accessToken ||
      !responseData.refreshToken
    ) {
      return NextResponse.json(
        {
          message:
            "بيانات تجديد الجلسة غير مكتملة أو غير صالحة",
        },
        { status: 502 },
      );
    }

    const tokens: RefreshResponse = {
      accessToken: responseData.accessToken,
      refreshToken: responseData.refreshToken,
    };

    const result = NextResponse.json({
      success: true,
    });

    setAdminSessionCookies(result, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم" },
      { status: 500 },
    );
  }
}
