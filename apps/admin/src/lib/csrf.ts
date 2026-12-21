import { NextRequest } from "next/server";

/**
 * يتحقق من أن الطلب صادر من نفس أصل لوحة الإدارة.
 * نرفض الطلب إذا كان Origin مفقوداً أو غير صالح أو مختلفاً.
 */
export function isSameOriginRequest(
  request: NextRequest,
): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}
