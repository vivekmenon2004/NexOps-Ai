import { getPublicApiBaseUrl, getServerApiBaseUrl } from "@/lib/config";
import type { BackendCheckResult, BackendReadiness } from "@/types/health";

const READINESS_PATH = "/api/v1/health/ready";

async function queryReadiness(baseUrl: string): Promise<BackendCheckResult> {
  const checkedAt = new Date().toISOString();

  try {
    const response = await fetch(`${baseUrl}${READINESS_PATH}`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok && response.status !== 503) {
      return { reachable: false, data: null, checkedAt };
    }

    const payload = (await response.json()) as BackendReadiness;
    return {
      reachable: true,
      data: payload,
      checkedAt,
    };
  } catch {
    return { reachable: false, data: null, checkedAt };
  }
}

export async function fetchServerBackendReadiness(): Promise<BackendCheckResult> {
  return queryReadiness(getServerApiBaseUrl());
}

export async function fetchPublicBackendReadiness(): Promise<BackendCheckResult> {
  return queryReadiness(getPublicApiBaseUrl());
}
