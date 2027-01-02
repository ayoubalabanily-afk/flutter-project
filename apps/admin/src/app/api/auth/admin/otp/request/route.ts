import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../../../lib/csrf";
import { getApiBaseUrl } from "@/lib/server/api-base-url";

const API_BASE_URL = getApiBaseUrl();

const LIBYA_PHONE = /^\+2189\d{8}$/;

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
      typeof body.phone !== "string" ||
      !LIBYA_PHONE.test(body.phone)
    ) {
      return NextResponse.json(
        { message: "رقم الهاتف غير صحيح" },
        { status: 400 },
      );
    }

    const response = await fetch(
      `${API_BASE_URL}/auth/admin/otp/request`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: body.phone,
        }),
        cache: "no-store",
      },
    );

    const responseText = await response.text();

    let responseData: unknown;

    try {
      responseData = responseText
        ? JSON.parse(responseText)
        : null;
    } catch {
      responseData = {
        message: "استجابة غير صالحة من الخادم",
      };
    }

    return NextResponse.json(
      responseData ?? {},
      { status: response.status },
    );
  } catch {
    return NextResponse.json(
      { message: "تعذر الاتصال بالخادم، حاول مرة أخرى" },
      { status: 500 },
    );
  }
}
