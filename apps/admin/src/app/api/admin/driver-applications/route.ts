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

  if (!response.ok) {
    return null;
  }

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

async function fetchApplications(accessToken: string) {
  return fetch(`${API_BASE_URL}/drivers/applications/admin`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });
}

function clearCookies(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}

function setCookies(
  response: NextResponse,
  tokens: Tokens,
) {
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function GET(request: NextRequest) {
  let accessToken = request.cookies.get(
    ACCESS_COOKIE,
  )?.value;

  const refreshToken = request.cookies.get(
    REFRESH_COOKIE,
  )?.value;

  if (!accessToken && !refreshToken) {
    return NextResponse.json(
      { message: "يجب تسجيل الدخول أولاً" },
      { status: 401 },
    );
  }

  let tokens: Tokens | null = null;

  try {
    if (!accessToken && refreshToken) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          NextResponse.json(
            { message: "انتهت الجلسة، سجّل الدخول من جديد" },
            { status: 401 },
          ),
        );
      }

      accessToken = tokens.accessToken;
    }

    if (!accessToken) {
      return NextResponse.json(
        { message: "تعذر التحقق من الجلسة" },
        { status: 401 },
      );
    }

    let response = await fetchApplications(accessToken);

    if (response.status === 401 && refreshToken && !tokens) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          NextResponse.json(
            { message: "انتهت الجلسة، سجّل الدخول من جديد" },
            { status: 401 },
          ),
        );
      }

      response = await fetchApplications(tokens.accessToken);
    }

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

    if (response.status === 401) {
      return clearCookies(
        NextResponse.json(
          { message: "انتهت الجلسة، سجّل الدخول من جديد" },
          { status: 401 },
        ),
      );
    }

    const result = NextResponse.json(
      responseData,
      { status: response.status },
    );

    if (tokens) {
      setCookies(result, tokens);
    }

    return result;
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم" },
      { status: 500 },
    );
  }
}
