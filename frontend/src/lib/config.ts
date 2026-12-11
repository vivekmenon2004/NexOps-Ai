/**
 * Central configuration for NexOps AI backend API base URLs.
 *
 * - `getPublicApiBaseUrl()` is used by browser-side requests.
 * - `getServerApiBaseUrl()` is used by Next.js server components / route handlers
 *   (e.g. `http://backend:8000` inside the Docker Compose network).
 */

const DEFAULT_PUBLIC_API_URL = "http://localhost:8000";

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function getPublicApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  return stripTrailingSlash(
    configured && configured.length > 0 ? configured : DEFAULT_PUBLIC_API_URL
  );
}

export function getServerApiBaseUrl(): string {
  const serverUrl = process.env.API_BASE_URL?.trim();
  if (serverUrl && serverUrl.length > 0) {
    return stripTrailingSlash(serverUrl);
  }
  return getPublicApiBaseUrl();
}
