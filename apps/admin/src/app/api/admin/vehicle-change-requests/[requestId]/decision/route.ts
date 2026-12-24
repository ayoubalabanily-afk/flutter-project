
import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

interface RouteContext {
  params: Promise<{
    requestId: string;
  }>;
}

async function refreshSession(
  refreshToken: string,
): Promise<Tokens | null> {
  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refreshToken }),
    cache: "no-store",
  });

  if (!response.ok) return null;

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

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { message },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

function clearCookies(response: NextResponse) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };

  response.cookies.set(ACCESS_COOKIE, "", options);
  response.cookies.set(REFRESH_COOKIE, "", options);

  return response;
}

function setCookies(
  response: NextResponse,
  tokens: Tokens,
) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };

  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, options);
  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, options);
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  if (!isSameOriginRequest(request)) {
    return errorResponse("طلب غير مصرح به", 403);
  }

  const { requestId } = await context.params;

  if (
    !requestId ||
    requestId.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(requestId)
  ) {
    return errorResponse("معرف طلب تغيير المركبة غير صالح", 400);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return errorResponse("بيانات الطلب غير صالحة", 400);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    (body.status !== "APPROVED" && body.status !== "REJECTED")
  ) {
    return errorResponse("القرار غير صالح", 400);
  }

  const status = body.status;

  let rejectionReason: string | undefined;

  if (
    "rejectionReason" in body &&
    body.rejectionReason !== undefined
  ) {
    if (
      typeof body.rejectionReason !== "string" ||
      body.rejectionReason.length > 500
    ) {
      return errorResponse("سبب الرفض غير صالح", 400);
    }

    rejectionReason = body.rejectionReason.trim();
  }

  if (status === "REJECTED" && !rejectionReason) {
    return errorResponse("يجب كتابة سبب رفض طلب تغيير المركبة", 400);
  }

  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  if (!accessToken && !refreshToken) {
    return errorResponse("يجب تسجيل الدخول أولاً", 401);
  }

  try {
    let tokens: Tokens | null = null;
    let currentAccessToken = accessToken;

    if (!currentAccessToken && refreshToken) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          errorResponse("انتهت الجلسة، سجّل الدخول من جديد", 401),
        );
      }

      currentAccessToken = tokens.accessToken;
    }

    if (!currentAccessToken) {
      return errorResponse("تعذر التحقق من الجلسة", 401);
    }

    const sendDecision = (token: string) =>
      fetch(
        `${API_BASE_URL}/drivers/applications/vehicle-change-requests/${encodeURIComponent(requestId)}/decision`,
        {
          method: "PATCH",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status,
            ...(rejectionReason !== undefined
              ? { rejectionReason }
              : {}),
          }),
          cache: "no-store",
        },
      );

    let response = await sendDecision(currentAccessToken);

    if (response.status === 401 && refreshToken && !tokens) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          errorResponse("انتهت الجلسة، سجّل الدخول من جديد", 401),
        );
      }

      response = await sendDecision(tokens.accessToken);
    }

    const responseText = await response.text();

    let responseData: unknown = null;

    try {
      responseData = responseText
        ? JSON.parse(responseText)
        : null;
    } catch {
      return errorResponse("استجابة غير صالحة من الخادم", 502);
    }

    if (response.status === 401) {
      return clearCookies(
        errorResponse("انتهت الجلسة، سجّل الدخول من جديد", 401),
      );
    }

    const result = NextResponse.json(
      responseData,
      {
        status: response.status,
        headers: { "Cache-Control": "private, no-store" },
      },
    );

    if (tokens) {
      setCookies(result, tokens);
    }

    return result;
  } catch {
    return errorResponse("تعذر الاتصال بالخادم", 500);
  }
}
