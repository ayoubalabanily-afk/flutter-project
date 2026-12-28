import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const LIBYA_PHONE = /^\+2189\d{8}$/;
const OTP_CODE = /^\d{6}$/;

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";
const TRUSTED_DEVICE_COOKIE = "mishwar_admin_device";

interface AdminAuthResponse {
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

interface AdminOtpResponse {
  setupRequired?: boolean;
  challengeToken?: string;
  expiresInSeconds?: number;
}

function setSessionCookies(
  response: NextResponse,
  authData: AdminAuthResponse,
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
      !("phone" in body) ||
      !("code" in body) ||
      typeof body.phone !== "string" ||
      typeof body.code !== "string" ||
      !LIBYA_PHONE.test(body.phone) ||
      !OTP_CODE.test(body.code)
    ) {
      return NextResponse.json(
        { message: "رقم الهاتف أو رمز التحقق غير صحيح" },
        { status: 400 },
      );
    }

    let challengeToken: string | undefined;

    if ("challengeToken" in body) {
      if (
        body.challengeToken !== undefined &&
        typeof body.challengeToken !== "string"
      ) {
        return NextResponse.json(
          { message: "بيانات التحقق غير صالحة" },
          { status: 400 },
        );
      }

      challengeToken = body.challengeToken as
        | string
        | undefined;
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };

    if (challengeToken) {
      headers["x-admin-challenge"] = challengeToken;
    }

    const backendResponse = await fetch(
      `${API_BASE_URL}/auth/admin/otp/verify`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          phone: body.phone,
          code: body.code,
          deviceInfo: "MISHWAR Admin Web",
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
          message: "تعذر التحقق من رمز الدخول",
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

    const authData = responseData as
      | AdminOtpResponse
      | AdminAuthResponse;

    if (
      "setupRequired" in authData &&
      authData.setupRequired === true
    ) {
      if (
        typeof authData.challengeToken !== "string" ||
        !authData.challengeToken
      ) {
        return NextResponse.json(
          { message: "تعذر بدء إعداد كلمة المرور" },
          { status: 502 },
        );
      }

      return NextResponse.json({
        success: true,
        setupRequired: true,
        challengeToken: authData.challengeToken,
        expiresInSeconds: authData.expiresInSeconds ?? 300,
      });
    }

    const session = authData as AdminAuthResponse;

    if (
      typeof session.accessToken !== "string" ||
      !session.accessToken ||
      typeof session.refreshToken !== "string" ||
      !session.refreshToken ||
      typeof session.trustedDeviceCredential !== "string" ||
      session.trustedDeviceCredential.length < 32 ||
      typeof session.user !== "object" ||
      session.user === null ||
      session.user.role !== "ADMIN"
    ) {
      return NextResponse.json(
        { message: "بيانات جلسة الإدارة غير مكتملة أو غير صالحة" },
        { status: 502 },
      );
    }

    const result = NextResponse.json({
      success: true,
      setupRequired: false,
      user: session.user,
    });

    setSessionCookies(result, session);

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم، حاول مرة أخرى" },
      { status: 500 },
    );
  }
}
