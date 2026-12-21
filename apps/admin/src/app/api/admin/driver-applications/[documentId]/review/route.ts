
import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../../lib/csrf";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:3000/api/v1"
).replace(/\/+$/, "");

const ACCESS_COOKIE = "mishwar_admin_access";
const REFRESH_COOKIE = "mishwar_admin_refresh";

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

interface RouteContext {
  params: Promise<{
    documentId: string;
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
  });

  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
  });
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { message: "طلب غير مصرح به" },
      { status: 403 },
    );
  }

  const { documentId } = await context.params;

  if (
    !documentId ||
    documentId.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(documentId)
  ) {
    return NextResponse.json(
      { message: "معرف المستند غير صالح" },
      { status: 400 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "بيانات الطلب غير صالحة" },
      { status: 400 },
    );
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    !["APPROVED", "REJECTED"].includes(
      String(body.status),
    )
  ) {
    return NextResponse.json(
      { message: "حالة مراجعة المستند غير صالحة" },
      { status: 400 },
    );
  }

  const status = body.status;

  let note: string | undefined;

  if ("note" in body && body.note !== undefined) {
    if (
      typeof body.note !== "string" ||
      body.note.length > 500
    ) {
      return NextResponse.json(
        { message: "ملاحظة المراجعة غير صالحة" },
        { status: 400 },
      );
    }

    note = body.note.trim();
  }

  if (status === "REJECTED" && !note) {
    return NextResponse.json(
      { message: "يجب كتابة سبب رفض المستند" },
      { status: 400 },
    );
  }

  const accessToken = request.cookies.get(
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

  try {
    let tokens: Tokens | null = null;
    let currentAccessToken = accessToken;

    if (!currentAccessToken && refreshToken) {
      tokens = await refreshSession(refreshToken);

      if (!tokens) {
        return clearCookies(
          NextResponse.json(
            { message: "انتهت الجلسة، سجّل الدخول من جديد" },
            { status: 401 },
          ),
        );
      }

      currentAccessToken = tokens.accessToken;
    }

    const sendReview = (token: string) =>
      fetch(
        `${API_BASE_URL}/drivers/applications/${encodeURIComponent(documentId)}/review`,
        {
          method: "PATCH",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status,
            ...(note !== undefined ? { note } : {}),
          }),
          cache: "no-store",
        },
      );

    if (!currentAccessToken) {
      return NextResponse.json(
        { message: "تعذر التحقق من الجلسة" },
        { status: 401 },
      );
    }

    let response = await sendReview(currentAccessToken);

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

      response = await sendReview(tokens.accessToken);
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
