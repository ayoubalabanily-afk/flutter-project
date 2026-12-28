import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";
import { setAdminSessionCookies } from "../../../../../../lib/admin-auth-cookies";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const LIBYA_PHONE = /^\+2189\d{8}$/;
const OTP_CODE = /^\d{6}$/;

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

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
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

    if (body.challengeToken !== undefined) {
      if (
        typeof body.challengeToken !== "string" ||
        body.challengeToken.length === 0
      ) {
        return NextResponse.json(
          { message: "بيانات التحقق غير صالحة" },
          { status: 400 },
        );
      }

      challengeToken = body.challengeToken;
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "user-agent":
        request.headers.get("user-agent") ??
        "MISHWAR Admin Web",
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

    if (!isObject(responseData)) {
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
        expiresInSeconds:
          authData.expiresInSeconds ?? 300,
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
      !isObject(session.user) ||
      session.user.role !== "ADMIN" ||
      typeof session.user.id !== "string" ||
      typeof session.user.phone !== "string"
    ) {
      return NextResponse.json(
        {
          message:
            "بيانات جلسة الإدارة غير مكتملة أو غير صالحة",
        },
        { status: 502 },
      );
    }

    const result = NextResponse.json({
      success: true,
      setupRequired: false,
      user: session.user,
    });

    setAdminSessionCookies(result, {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      trustedDeviceCredential:
        session.trustedDeviceCredential,
    });

    return result;
  } catch {
    return NextResponse.json(
      {
        message:
          "تعذر الاتصال بالخادم، حاول مرة أخرى",
      },
      { status: 500 },
    );
  }
}
