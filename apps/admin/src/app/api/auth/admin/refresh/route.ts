import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { message: "طلب غير مصرح به" },
      { status: 403 },
    );
  }

  const refreshToken = request.cookies.get(
    "mishwar_admin_refresh",
  )?.value;

  if (!refreshToken) {
    return NextResponse.json(
      { message: "انتهت الجلسة، سجّل الدخول من جديد" },
      { status: 401 },
    );
  }

  try {
    const response = await fetch(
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
      const result = NextResponse.json(
        responseData ?? {
          message: "تعذر تجديد الجلسة",
        },
        { status: response.status },
      );

      if (response.status === 401) {
        result.cookies.delete("mishwar_admin_access");
        result.cookies.delete("mishwar_admin_refresh");
      }

      return result;
    }

    if (
      typeof responseData !== "object" ||
      responseData === null ||
      !("accessToken" in responseData) ||
      !("refreshToken" in responseData)
    ) {
      return NextResponse.json(
        { message: "بيانات تجديد الجلسة غير مكتملة" },
        { status: 502 },
      );
    }

    const tokens = responseData as RefreshResponse;

    if (
      typeof tokens.accessToken !== "string" ||
      typeof tokens.refreshToken !== "string" ||
      !tokens.accessToken ||
      !tokens.refreshToken
    ) {
      return NextResponse.json(
        { message: "بيانات تجديد الجلسة غير صالحة" },
        { status: 502 },
      );
    }

    const secure = process.env.NODE_ENV === "production";

    const result = NextResponse.json({
      success: true,
    });

    result.cookies.set(
      "mishwar_admin_access",
      tokens.accessToken,
      {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
      },
    );

    result.cookies.set(
      "mishwar_admin_refresh",
      tokens.refreshToken,
      {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
      },
    );

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم" },
      { status: 500 },
    );
  }
}
