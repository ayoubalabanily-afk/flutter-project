import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";
const TRUSTED_DEVICE_COOKIE = "mishwar_admin_device";

interface AdminSetupResponse {
  accessToken: string;
  refreshToken: string;
  trustedDeviceCredential: string;
  user: {
    id: string;
    phone: string;
    fullName: string | null;
    role: string;
  };
}

function setSessionCookies(
  response: NextResponse,
  authData: AdminSetupResponse,
) {
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set(ACCESS_COOKIE, authData.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  response.cookies.set(REFRESH_COOKIE, authData.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  response.cookies.set(
    TRUSTED_DEVICE_COOKIE,
    authData.trustedDeviceCredential,
    {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    },
  );
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { message: "طلب غير مصرح به" },
      { status: 403 },
    );
  }

  try {
    const body: unknown = await request.json();

    if (
      typeof body !== "object" ||
      body === null ||
      !("challengeToken" in body) ||
      !("password" in body) ||
      typeof body.challengeToken !== "string" ||
      !body.challengeToken ||
      typeof body.password !== "string" ||
      body.password.length < 12 ||
      body.password.length > 128
    ) {
      return NextResponse.json(
        { message: "بيانات إعداد كلمة المرور غير صحيحة" },
        { status: 400 },
      );
    }

    const backendResponse = await fetch(
      `${API_BASE_URL}/auth/admin/password/setup`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "x-admin-challenge": body.challengeToken,
        },
        body: JSON.stringify({
          password: body.password,
        }),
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
      return NextResponse.json(
        responseData ?? {
          message: "تعذر إعداد كلمة المرور",
        },
        { status: backendResponse.status },
      );
    }

    if (
      typeof responseData !== "object" ||
      responseData === null
    ) {
      return NextResponse.json(
        { message: "استجابة المصادقة غير صالحة" },
        { status: 502 },
      );
    }

    const authData = responseData as AdminSetupResponse;

    if (
      typeof authData.accessToken !== "string" ||
      !authData.accessToken ||
      typeof authData.refreshToken !== "string" ||
      !authData.refreshToken ||
      typeof authData.trustedDeviceCredential !== "string" ||
      authData.trustedDeviceCredential.length < 32 ||
      typeof authData.user !== "object" ||
      authData.user === null ||
      authData.user.role !== "ADMIN" ||
      typeof authData.user.id !== "string" ||
      typeof authData.user.phone !== "string"
    ) {
      return NextResponse.json(
        { message: "بيانات جلسة الإدارة غير مكتملة أو غير صالحة" },
        { status: 502 },
      );
    }

    const result = NextResponse.json({
      success: true,
      user: authData.user,
    });

    setSessionCookies(result, authData);

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم، حاول مرة أخرى" },
      { status: 500 },
    );
  }
}
