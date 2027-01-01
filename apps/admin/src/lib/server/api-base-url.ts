import "server-only";

const REQUIRED_API_PATH = "/api/v1";

export function getApiBaseUrl(): string {
  const configuredValue = process.env.API_BASE_URL?.trim();

  if (!configuredValue) {
    throw new Error(
      "Missing required server environment variable: API_BASE_URL",
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(configuredValue);
  } catch {
    throw new Error(
      "API_BASE_URL must be a valid absolute URL.",
    );
  }

  if (
    parsedUrl.protocol !== "https:" &&
    parsedUrl.protocol !== "http:"
  ) {
    throw new Error(
      "API_BASE_URL must use HTTP or HTTPS.",
    );
  }

  if (
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error(
      "API_BASE_URL must not contain credentials, query parameters, or fragments.",
    );
  }

  const normalizedPath = parsedUrl.pathname.replace(/\/+$/, "");

  if (!normalizedPath.endsWith(REQUIRED_API_PATH)) {
    throw new Error(
      "API_BASE_URL must include the /api/v1 path.",
    );
  }

  return `${parsedUrl.origin}${normalizedPath}`;
}
