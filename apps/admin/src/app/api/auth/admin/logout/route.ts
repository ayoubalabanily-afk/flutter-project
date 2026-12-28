
import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../lib/csrf";
import {
  ADMIN_REFRESH_COOKIE,
  clearAdminSessionCookies,
} from "../../../../../lib/admin-auth-cookies";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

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

  try {
    if (refreshToken) {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refreshToken }),
        cache: "no-store",
      });
    }
  } catch {
    // نحذف ملفات ارتباط الجلسة حتى لو تعذر الاتصال بالخادم.
  }

  const response = NextResponse.json({
    success: true,
  });

  clearAdminSessionCookies(response);

  return response;
}
