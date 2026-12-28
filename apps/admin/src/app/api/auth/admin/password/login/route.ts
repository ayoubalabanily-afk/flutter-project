import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";

const ACCESS_COOKIE_MAX_AGE = 15 * 60;
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

const LIBYA_PHONE = /^\+2189\d{8}$/;

interface LoginSessionResponse {
  accessToken: string;
  refreshToken: string;
  trustedDevice: true;
  user: {
    id: string;
    phone: string;
    fullName: string | null;
    role: string;
  };
}

interface LoginChallengeResponse {
  requiresOtp: true;
  challengeToken: string;
  expiresInSeconds: number;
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

function setSessionCookies(
  response: NextResponse,
  session: LoginSessionResponse,
) {
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set(
    ACCESS_COOKIE,
    session.accessToken,
    {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: ACCESS_COOKIE_MAX_AGE,
    },
  );

  response.cookies.set(
    REFRESH_COOKIE,
    session.refreshToken,
    {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: REFRESH_COOKIE_MAX_AGE,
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
      !isObject(body) ||
      typeof body.phone !== "string" ||
      !LIBYA_PHONE.test(body.phone) ||
      typeof body.password !== "string" ||
      body.password.length < 12 ||
      body.password.length > 128
    ) {
      return NextResponse.json(
        { message: "رقم الهاتف أو كلمة المرور غير صحيحة" },
        { status: 400 },
      );
    }

    const backendResponse = await fetch(
      `${API_BASE_URL}/auth/admin/password/login`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          cookie: request.headers.get("cookie") ?? "",
          "user-agent":
            request.headers.get("user-agent") ??
            "MISHWAR Admin Web",
        },
        body: JSON.stringify({
          phone: body.phone,
          password: body.password,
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
      const message =
        isObject(responseData) &&
        typeof responseData.message === "string"
          ? responseData.message
          : "تعذر تسجيل الدخول";

      return NextResponse.json(
        { message },
        { status: backendResponse.status },
      );
    }

    if (!isObject(responseData)) {
      return NextResponse.json(
        { message: "استجابة المصادقة غير صالحة" },
        { status: 502 },
      );
    }

    if (responseData.requiresOtp === true) {
      if (
        typeof responseData.challengeToken !== "string" ||
        !responseData.challengeToken
      ) {
        return NextResponse.json(
          { message: "تعذر بدء التحقق الإضافي" },
          { status: 502 },
        );
      }

      const expiresInSeconds =
        typeof responseData.expiresInSeconds === "number" &&
        Number.isInteger(responseData.expiresInSeconds) &&
        responseData.expiresInSeconds > 0
          ? responseData.expiresInSeconds
          : 300;

      return NextResponse.json({
        success: true,
        requiresOtp: true,
        challengeToken: responseData.challengeToken,
        expiresInSeconds,
      });
    }

    const session =
      responseData as unknown as LoginSessionResponse;

    if (
      typeof session.accessToken !== "string" ||
      !session.accessToken ||
      typeof session.refreshToken !== "string" ||
      !session.refreshToken ||
      session.trustedDevice !== true ||
      !isObject(session.user) ||
      session.user.role !== "ADMIN" ||
      typeof session.user.id !== "string" ||
      typeof session.user.phone !== "string"
    ) {
      return NextResponse.json(
        { message: "بيانات جلسة الإدارة غير مكتملة أو غير صالحة" },
        { status: 502 },
      );
    }

    const result = NextResponse.json({
      success: true,
      requiresOtp: false,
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
