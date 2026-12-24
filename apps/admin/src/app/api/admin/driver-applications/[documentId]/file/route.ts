import { NextRequest, NextResponse } from "next/server";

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
  params: Promise<{ documentId: string }>;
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

function setCookies(response: NextResponse, tokens: Tokens) {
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

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { message },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

function isSafeSameOriginGet(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (origin) {
    try {
      return new URL(origin).origin === request.nextUrl.origin;
    } catch {
      return false;
    }
  }

  return request.headers.get("sec-fetch-site") === "same-origin";
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  if (!isSafeSameOriginGet(request)) {
    return errorResponse("طلب غير مصرح به", 403);
  }

  const { documentId } = await context.params;

  if (
    !documentId ||
    documentId.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(documentId)
  ) {
    return errorResponse("معرف المستند غير صالح", 400);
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

    const fetchDocument = (token: string) =>
      fetch(
        `${API_BASE_URL}/drivers/applications/${encodeURIComponent(documentId)}/file`,
        {
          method: "GET",
          headers: {
            Accept: "application/pdf,image/jpeg,image/png,image/webp",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        },
      );

    let response = await fetchDocument(currentAccessToken);

    if (response.status === 401 && refreshToken && !tokens) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          errorResponse("انتهت الجلسة، سجّل الدخول من جديد", 401),
        );
      }

      response = await fetchDocument(tokens.accessToken);
    }

    if (response.status === 401) {
      return clearCookies(
        errorResponse("انتهت الجلسة، سجّل الدخول من جديد", 401),
      );
    }

    if (!response.ok) {
      const status =
        response.status >= 400 && response.status <= 599
          ? response.status
          : 502;

      const result = errorResponse(
        status === 404
          ? "المستند غير موجود"
          : status === 403
            ? "غير مصرح بعرض هذا المستند"
            : "تعذر جلب المستند",
        status,
      );

      if (tokens) setCookies(result, tokens);

      return result;
    }

    const contentType =
      response.headers.get("content-type") ?? "application/octet-stream";

    const normalizedType = contentType
      .split(";")[0]
      .trim()
      .toLowerCase();

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(normalizedType)) {
      return errorResponse("نوع الملف غير مدعوم للعرض", 415);
    }

    const body = await response.arrayBuffer();

    const result = new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });

    if (tokens) setCookies(result, tokens);

    return result;
  } catch {
    return errorResponse("تعذر الاتصال بالخادم", 500);
  }
}
