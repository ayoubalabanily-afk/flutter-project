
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
  params: Promise<{ segments: string[] }>;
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

  response.cookies.set(
    ACCESS_COOKIE,
    tokens.accessToken,
    options,
  );

  response.cookies.set(
    REFRESH_COOKIE,
    tokens.refreshToken,
    options,
  );
}

function isValidId(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

function isAllowedPath(
  segments: string[],
  method: "GET" | "POST",
): boolean {
  if (segments.length === 1) {
    return (
      method === "GET" &&
      [
        "overview",
        "cash-payments",
        "drivers",
        "wallet-transactions",
        "audit-logs",
      ].includes(segments[0])
    );
  }

  if (
    segments.length === 2 &&
    segments[0] === "company-account"
  ) {
    if (method === "GET") {
      return [
        "overview",
        "transactions",
        "pending-commissions",
      ].includes(segments[1]);
    }

    return [
      "expenses",
      "adjustment-credits",
      "adjustment-debits",
    ].includes(segments[1]);
  }

  if (
    segments.length === 3 &&
    segments[0] === "company-account" &&
    segments[1] === "commission-collections"
  ) {
    return method === "POST" && isValidId(segments[2]);
  }

  if (
    segments.length === 3 &&
    segments[0] === "drivers" &&
    isValidId(segments[1])
  ) {
    if (segments[2] === "statement") {
      return method === "GET";
    }

    if (segments[2] === "top-ups") {
      return method === "POST";
    }
  }

  if (
    segments.length === 3 &&
    segments[0] === "riders" &&
    isValidId(segments[1])
  ) {
    if (segments[2] === "statement") {
      return method === "GET";
    }

    if (segments[2] === "wallet-operations") {
      return method === "POST";
    }
  }

  return false;
}

async function handleRequest(
  request: NextRequest,
  context: RouteContext,
  method: "GET" | "POST",
) {
  const { segments } = await context.params;

  if (
    !Array.isArray(segments) ||
    !isAllowedPath(segments, method)
  ) {
    return errorResponse(
      "مسار العمليات المالية غير صالح",
      404,
    );
  }

  const isDriverTopUp =
    segments[0] === "drivers" &&
    segments[2] === "top-ups";

  const isRiderWalletOperation =
    segments[0] === "riders" &&
    segments[2] === "wallet-operations";

  if (
    method === "POST" &&
    !isDriverTopUp &&
    !isRiderWalletOperation &&
    segments[0] !== "company-account"
  ) {
    return errorResponse(
      "العملية المطلوبة غير مسموح بها",
      405,
    );
  }

  if (
    method === "GET" &&
    (isDriverTopUp || isRiderWalletOperation)
  ) {
    return errorResponse(
      "طريقة الطلب غير مسموح بها",
      405,
    );
  }

  const accessToken = request.cookies.get(
    ACCESS_COOKIE,
  )?.value;

  const refreshToken = request.cookies.get(
    REFRESH_COOKIE,
  )?.value;

  if (!accessToken && !refreshToken) {
    return errorResponse(
      "يجب تسجيل الدخول أولاً",
      401,
    );
  }

  const incomingUrl = new URL(request.url);
  const query = incomingUrl.searchParams.toString();

  const endpoint = segments
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const targetUrl = `${API_BASE_URL}/admin/operations/${endpoint}${
    query ? `?${query}` : ""
  }`;

  let requestBody: string | undefined;

  if (method === "POST") {
    requestBody = await request.text();

    if (!requestBody) {
      return errorResponse(
        "بيانات العملية مطلوبة",
        400,
      );
    }

    if (requestBody.length > 20_000) {
      return errorResponse(
        "حجم بيانات العملية كبير جداً",
        413,
      );
    }
  }

  const sendRequest = (token: string) =>
    fetch(targetUrl, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(method === "POST"
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body: requestBody,
      cache: "no-store",
    });

  try {
    let tokens: Tokens | null = null;
    let currentAccessToken = accessToken;

    if (!currentAccessToken && refreshToken) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          errorResponse(
            "انتهت الجلسة، سجّل الدخول من جديد",
            401,
          ),
        );
      }

      currentAccessToken = tokens.accessToken;
    }

    if (!currentAccessToken) {
      return errorResponse(
        "تعذر التحقق من الجلسة",
        401,
      );
    }

    let response = await sendRequest(currentAccessToken);

    if (
      response.status === 401 &&
      refreshToken &&
      !tokens
    ) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          errorResponse(
            "انتهت الجلسة، سجّل الدخول من جديد",
            401,
          ),
        );
      }

      response = await sendRequest(tokens.accessToken);
    }

    const responseText = await response.text();

    let responseData: unknown = null;

    try {
      responseData = responseText
        ? JSON.parse(responseText)
        : null;
    } catch {
      return errorResponse(
        "استجابة غير صالحة من الخادم",
        502,
      );
    }

    if (response.status === 401) {
      return clearCookies(
        errorResponse(
          "انتهت الجلسة، سجّل الدخول من جديد",
          401,
        ),
      );
    }

    const result = NextResponse.json(responseData, {
      status: response.status,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });

    if (tokens) {
      setCookies(result, tokens);
    }

    return result;
  } catch {
    return errorResponse(
      "تعذر الاتصال بالخادم",
      500,
    );
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  return handleRequest(request, context, "GET");
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return handleRequest(request, context, "POST");
}
