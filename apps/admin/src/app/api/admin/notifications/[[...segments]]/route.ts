
import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../lib/csrf";
import { getApiBaseUrl } from "@/lib/server/api-base-url";

const API_BASE_URL = getApiBaseUrl();

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

interface RouteContext {
  params: Promise<{ segments?: string[] }>;
}

type HttpMethod = "GET" | "POST" | "PATCH";

interface Endpoint {
  path: string;
  requiresBody: boolean;
}

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { message },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store",
      },
    },
  );
}

async function refreshSession(
  refreshToken: string,
): Promise<Tokens | null> {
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

    if (!response.ok) {
      return null;
    }

    const data: unknown = await response.json().catch(() => null);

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
  } catch {
    return null;
  }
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

function resolveEndpoint(
  segments: string[],
  method: HttpMethod,
): Endpoint | null {
  if (!Array.isArray(segments)) {
    return null;
  }

  if (segments.length === 0) {
    if (method === "GET") {
      return {
        path: "notifications",
        requiresBody: false,
      };
    }

    if (method === "POST") {
      return {
        path: "notifications",
        requiresBody: true,
      };
    }

    return null;
  }

  if (segments.length === 1) {
    const campaignId = segments[0];

    if (
      campaignId === "preview" &&
      method === "POST"
    ) {
      return {
        path: "notifications/preview",
        requiresBody: true,
      };
    }

    if (!isValidId(campaignId)) {
      return null;
    }

    if (method === "GET") {
      return {
        path: `notifications/${encodeURIComponent(campaignId)}`,
        requiresBody: false,
      };
    }

    if (method === "PATCH") {
      return {
        path: `notifications/${encodeURIComponent(campaignId)}`,
        requiresBody: true,
      };
    }

    return null;
  }

  if (segments.length === 2) {
    const [campaignId, action] = segments;

    if (!isValidId(campaignId)) {
      return null;
    }

    if (
      action === "send" &&
      method === "POST"
    ) {
      return {
        path: `notifications/${encodeURIComponent(campaignId)}/send`,
        requiresBody: false,
      };
    }

    if (
      action === "cancel" &&
      method === "POST"
    ) {
      return {
        path: `notifications/${encodeURIComponent(campaignId)}/cancel`,
        requiresBody: false,
      };
    }
  }

  return null;
}

async function handleRequest(
  request: NextRequest,
  context: RouteContext,
  method: HttpMethod,
) {
  if (
    method !== "GET" &&
    !isSameOriginRequest(request)
  ) {
    return errorResponse(
      "طلب غير مصرح به",
      403,
    );
  }

  const params = await context.params;
  const segments = params.segments ?? [];

  const endpoint = resolveEndpoint(
    segments,
    method,
  );

  if (!endpoint) {
    return errorResponse(
      "مسار الإشعارات غير صالح",
      404,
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

  let requestBody: string | undefined;

  if (method !== "GET") {
    requestBody = await request.text();

    if (
      endpoint.requiresBody &&
      !requestBody.trim()
    ) {
      return errorResponse(
        "بيانات الطلب مطلوبة",
        400,
      );
    }

    if (requestBody.length > 20000) {
      return errorResponse(
        "حجم بيانات الطلب كبير جداً",
        413,
      );
    }

    if (requestBody.trim()) {
      try {
        const parsed: unknown = JSON.parse(requestBody);

        if (
          typeof parsed !== "object" ||
          parsed === null ||
          Array.isArray(parsed)
        ) {
          return errorResponse(
            "بيانات الطلب غير صالحة",
            400,
          );
        }
      } catch {
        return errorResponse(
          "صيغة بيانات الطلب غير صالحة",
          400,
        );
      }
    }
  }

  const incomingUrl = new URL(request.url);
  const query = incomingUrl.searchParams.toString();

  const targetUrl =
    `${API_BASE_URL}/admin/${endpoint.path}` +
    (query ? `?${query}` : "");

  const sendRequest = (token: string) =>
    fetch(targetUrl, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(requestBody !== undefined
          ? {
              "Content-Type": "application/json",
            }
          : {}),
      },
      ...(requestBody !== undefined
        ? {
            body: requestBody,
          }
        : {}),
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

    let response = await sendRequest(
      currentAccessToken,
    );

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

      response = await sendRequest(
        tokens.accessToken,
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

    if (
      response.status === 204 ||
      response.status === 205
    ) {
      const result = new NextResponse(null, {
        status: response.status,
        headers: {
          "Cache-Control": "private, no-store",
        },
      });

      if (tokens) {
        setCookies(result, tokens);
      }

      return result;
    }

    const responseText = await response.text();

    let responseData: unknown = null;

    if (responseText) {
      try {
        responseData = JSON.parse(responseText);
      } catch {
        return errorResponse(
          "استجابة غير صالحة من الخادم",
          502,
        );
      }
    }

    const result = NextResponse.json(
      responseData,
      {
        status: response.status,
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );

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
  return handleRequest(
    request,
    context,
    "GET",
  );
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return handleRequest(
    request,
    context,
    "POST",
  );
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  return handleRequest(
    request,
    context,
    "PATCH",
  );
}
