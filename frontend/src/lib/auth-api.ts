import { getPublicApiBaseUrl } from "@/lib/config";
import type {
  LoginPayload,
  MessageResponse,
  RegisterPayload,
  TokenResponse,
  UserListResponse,
  UserProfile,
  UserRole,
} from "@/types/auth";

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

interface ValidationErrorItem {
  msg?: string;
}

interface ErrorBody {
  detail?: string;
  errors?: ValidationErrorItem[];
}

export async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ErrorBody;
    if (Array.isArray(body.errors) && body.errors.length > 0) {
      const firstError = body.errors[0];
      if (firstError?.msg) {
        return firstError.msg;
      }
    }
    if (typeof body.detail === "string" && body.detail.trim().length > 0) {
      return body.detail;
    }
  } catch {
    // Fall back to generic status text if body is not valid JSON.
  }
  return response.statusText || "Request failed. Please try again.";
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const baseUrl = getPublicApiBaseUrl();
  const headers = new Headers(options.headers);
  if (
    !headers.has("Content-Type") &&
    options.body &&
    !(options.body instanceof FormData)
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiRequestError(
      "Unable to reach the NexOps AI backend service. Please verify it is running.",
      0
    );
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiRequestError(message, response.status);
  }

  return (await response.json()) as T;
}

export function registerAccount(payload: RegisterPayload): Promise<UserProfile> {
  return apiFetch<UserProfile>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: LoginPayload): Promise<TokenResponse> {
  return apiFetch<TokenResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser(token: string): Promise<UserProfile> {
  return apiFetch<UserProfile>("/api/v1/auth/me", { method: "GET" }, token);
}

export function logoutAccount(token: string): Promise<MessageResponse> {
  return apiFetch<MessageResponse>("/api/v1/auth/logout", { method: "POST" }, token);
}

export interface ListUsersParams {
  page?: number;
  pageSize?: number;
  search?: string;
  role?: UserRole | "";
}

export function fetchUsers(
  token: string,
  params: ListUsersParams = {}
): Promise<UserListResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("page_size", String(params.pageSize));
  if (params.search && params.search.trim().length > 0) {
    query.set("search", params.search.trim());
  }
  if (params.role) {
    query.set("role", params.role);
  }
  const qs = query.toString();
  const path = qs ? `/api/v1/users?${qs}` : "/api/v1/users";
  return apiFetch<UserListResponse>(path, { method: "GET" }, token);
}

export function updateUserRole(
  token: string,
  userId: string,
  role: UserRole
): Promise<UserProfile> {
  return apiFetch<UserProfile>(
    `/api/v1/users/${encodeURIComponent(userId)}/role`,
    {
      method: "PATCH",
      body: JSON.stringify({ role }),
    },
    token
  );
}

export function updateUserStatus(
  token: string,
  userId: string,
  isActive: boolean
): Promise<UserProfile> {
  return apiFetch<UserProfile>(
    `/api/v1/users/${encodeURIComponent(userId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    },
    token
  );
}
