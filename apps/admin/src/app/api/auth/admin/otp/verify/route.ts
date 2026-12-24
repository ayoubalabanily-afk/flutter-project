import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const LIBYA_PHONE = /^\+2189\d{8}$/;
const OTP_CODE = /^\d{6}$/;
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

interface AdminAuthResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    phone: string;
    fullName: string | null;
    role: string;
  };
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

    const response = await fetch(
      `${API_BASE_URL}/auth/admin/otp/verify`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: body.phone,
          code: body.code,
          deviceInfo: "MISHWAR Admin Web",
        }),
        cache: "no-store",
      },
    );

    const responseText = await response.text();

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

    if (!response.ok) {
      return NextResponse.json(
        responseData ?? {
          message: "تعذر التحقق من رمز الدخول",
        },
        { status: response.status },
      );
    }

    if (
      typeof responseData !== "object" ||
      responseData === null ||
      !("accessToken" in responseData) ||
      !("refreshToken" in responseData) ||
      !("user" in responseData)
    ) {
      return NextResponse.json(
        { message: "بيانات المصادقة المستلمة غير مكتملة" },
        { status: 502 },
      );
    }

    const authData = responseData as AdminAuthResponse;

    if (
      typeof authData.accessToken !== "string" ||
      typeof authData.refreshToken !== "string" ||
      typeof authData.user !== "object" ||
      authData.user === null ||
      authData.user.role !== "ADMIN"
    ) {
      return NextResponse.json(
        { message: "الحساب غير مخول للدخول إلى لوحة الإدارة" },
        { status: 403 },
      );
    }

    const secure = process.env.NODE_ENV === "production";

    const result = NextResponse.json({
      success: true,
      user: authData.user,
    });

    result.cookies.set(
      "mishwar_admin_access",
      authData.accessToken,
      {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE_SECONDS,
      },
    );

    result.cookies.set(
      "mishwar_admin_refresh",
      authData.refreshToken,
      {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_MAX_AGE_SECONDS,
      },
    );

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم، حاول مرة أخرى" },
      { status: 500 },
    );
  }
}
