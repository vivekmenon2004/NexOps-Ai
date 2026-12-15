import {
  ApiRequestError,
  apiFetch,
  parseErrorMessage,
} from "@/lib/auth-api";
import { getPublicApiBaseUrl } from "@/lib/config";
import type { MessageResponse } from "@/types/auth";
import type {
  Application,
  ApplicationAssignment,
  ApplicationEnvironment,
  ApplicationListResponse,
  ApplicationService,
  HealthStatus,
  Incident,
  IncidentComment,
  IncidentHistoryEntry,
  IncidentListResponse,
  IncidentLog,
  IncidentSeverity,
  IncidentStatus,
  ServiceType,
} from "@/types/operations";

export interface ListApplicationsParams {
  page?: number;
  pageSize?: number;
  search?: string;
  environment?: ApplicationEnvironment | "";
  healthStatus?: HealthStatus | "";
  isActive?: boolean | "";
}

export function fetchApplications(
  token: string,
  params: ListApplicationsParams = {}
): Promise<ApplicationListResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("page_size", String(params.pageSize));
  if (params.search && params.search.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.environment) query.set("environment", params.environment);
  if (params.healthStatus) query.set("health_status", params.healthStatus);
  if (typeof params.isActive === "boolean") {
    query.set("is_active", String(params.isActive));
  }
  const qs = query.toString();
  return apiFetch<ApplicationListResponse>(
    qs ? `/api/v1/applications?${qs}` : "/api/v1/applications",
    { method: "GET" },
    token
  );
}

export function fetchApplication(
  token: string,
  applicationId: string
): Promise<Application> {
  return apiFetch<Application>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}`,
    { method: "GET" },
    token
  );
}

export interface CreateApplicationPayload {
  name: string;
  description: string;
  owner: string;
  environment: ApplicationEnvironment;
  repository_url: string | null;
  health_status: HealthStatus;
}

export function createApplication(
  token: string,
  payload: CreateApplicationPayload
): Promise<Application> {
  return apiFetch<Application>(
    "/api/v1/applications",
    { method: "POST", body: JSON.stringify(payload) },
    token
  );
}

export interface UpdateApplicationPayload {
  name?: string;
  description?: string;
  owner?: string;
  environment?: ApplicationEnvironment;
  repository_url?: string | null;
  health_status?: HealthStatus;
}

export function updateApplication(
  token: string,
  applicationId: string,
  payload: UpdateApplicationPayload
): Promise<Application> {
  return apiFetch<Application>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    token
  );
}

export function updateApplicationHealth(
  token: string,
  applicationId: string,
  healthStatus: HealthStatus
): Promise<Application> {
  return apiFetch<Application>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ health_status: healthStatus }),
    },
    token
  );
}

export function deactivateApplication(
  token: string,
  applicationId: string
): Promise<Application> {
  return apiFetch<Application>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}`,
    { method: "DELETE" },
    token
  );
}

export function fetchApplicationAssignments(
  token: string,
  applicationId: string
): Promise<ApplicationAssignment[]> {
  return apiFetch<ApplicationAssignment[]>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/assignments`,
    { method: "GET" },
    token
  );
}

export function assignUserToApplication(
  token: string,
  applicationId: string,
  userId: string
): Promise<ApplicationAssignment> {
  return apiFetch<ApplicationAssignment>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/assignments`,
    { method: "POST", body: JSON.stringify({ user_id: userId }) },
    token
  );
}

export function removeUserFromApplication(
  token: string,
  applicationId: string,
  userId: string
): Promise<MessageResponse> {
  return apiFetch<MessageResponse>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/assignments/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
    token
  );
}

export function fetchApplicationServices(
  token: string,
  applicationId: string,
  includeInactive = false
): Promise<ApplicationService[]> {
  const qs = includeInactive ? "?include_inactive=true" : "";
  return apiFetch<ApplicationService[]>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/services${qs}`,
    { method: "GET" },
    token
  );
}

export interface CreateServicePayload {
  name: string;
  description: string;
  service_type: ServiceType;
  endpoint_url: string | null;
  health_status: HealthStatus;
}

export function createService(
  token: string,
  applicationId: string,
  payload: CreateServicePayload
): Promise<ApplicationService> {
  return apiFetch<ApplicationService>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/services`,
    { method: "POST", body: JSON.stringify(payload) },
    token
  );
}

export interface UpdateServicePayload {
  name?: string;
  description?: string;
  service_type?: ServiceType;
  endpoint_url?: string | null;
  health_status?: HealthStatus;
}

export function updateService(
  token: string,
  serviceId: string,
  payload: UpdateServicePayload
): Promise<ApplicationService> {
  return apiFetch<ApplicationService>(
    `/api/v1/services/${encodeURIComponent(serviceId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    token
  );
}

export function deactivateService(
  token: string,
  serviceId: string
): Promise<ApplicationService> {
  return apiFetch<ApplicationService>(
    `/api/v1/services/${encodeURIComponent(serviceId)}`,
    { method: "DELETE" },
    token
  );
}

export interface ListIncidentsParams {
  page?: number;
  pageSize?: number;
  search?: string;
  applicationId?: string;
  serviceId?: string;
  status?: IncidentStatus | "";
  severity?: IncidentSeverity | "";
  category?: string;
  assignedTo?: string;
  createdFrom?: string;
  createdTo?: string;
  sortBy?: "created_at" | "updated_at" | "severity" | "status" | "incident_number";
  sortOrder?: "asc" | "desc";
}

export function fetchIncidents(
  token: string,
  params: ListIncidentsParams = {}
): Promise<IncidentListResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("page_size", String(params.pageSize));
  if (params.search && params.search.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.applicationId) query.set("application_id", params.applicationId);
  if (params.serviceId) query.set("service_id", params.serviceId);
  if (params.status) query.set("status", params.status);
  if (params.severity) query.set("severity", params.severity);
  if (params.category && params.category.trim()) {
    query.set("category", params.category.trim());
  }
  if (params.assignedTo) query.set("assigned_to", params.assignedTo);
  if (params.createdFrom) query.set("created_from", params.createdFrom);
  if (params.createdTo) query.set("created_to", params.createdTo);
  if (params.sortBy) query.set("sort_by", params.sortBy);
  if (params.sortOrder) query.set("sort_order", params.sortOrder);

  const qs = query.toString();
  return apiFetch<IncidentListResponse>(
    qs ? `/api/v1/incidents?${qs}` : "/api/v1/incidents",
    { method: "GET" },
    token
  );
}

export function fetchIncident(
  token: string,
  incidentId: string
): Promise<Incident> {
  return apiFetch<Incident>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}`,
    { method: "GET" },
    token
  );
}

export interface CreateIncidentPayload {
  title: string;
  description: string;
  application_id: string;
  service_id: string | null;
  category: string;
  severity: IncidentSeverity;
}

export function createIncident(
  token: string,
  payload: CreateIncidentPayload
): Promise<Incident> {
  return apiFetch<Incident>(
    "/api/v1/incidents",
    { method: "POST", body: JSON.stringify(payload) },
    token
  );
}

export interface UpdateIncidentPayload {
  title?: string;
  description?: string;
  service_id?: string | null;
  category?: string;
  severity?: IncidentSeverity;
}

export function updateIncident(
  token: string,
  incidentId: string,
  payload: UpdateIncidentPayload
): Promise<Incident> {
  return apiFetch<Incident>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    token
  );
}

export function assignIncident(
  token: string,
  incidentId: string,
  assignedTo: string | null
): Promise<Incident> {
  return apiFetch<Incident>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/assign`,
    { method: "PATCH", body: JSON.stringify({ assigned_to: assignedTo }) },
    token
  );
}

export function transitionIncidentStatus(
  token: string,
  incidentId: string,
  status: IncidentStatus
): Promise<Incident> {
  return apiFetch<Incident>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/status`,
    { method: "PATCH", body: JSON.stringify({ status }) },
    token
  );
}

export function resolveIncident(
  token: string,
  incidentId: string,
  rootCause: string,
  resolutionDescription: string
): Promise<Incident> {
  return apiFetch<Incident>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/resolve`,
    {
      method: "POST",
      body: JSON.stringify({
        root_cause: rootCause,
        resolution_description: resolutionDescription,
      }),
    },
    token
  );
}

export function closeIncident(
  token: string,
  incidentId: string
): Promise<Incident> {
  return apiFetch<Incident>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/close`,
    { method: "POST" },
    token
  );
}

export function fetchIncidentComments(
  token: string,
  incidentId: string
): Promise<IncidentComment[]> {
  return apiFetch<IncidentComment[]>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/comments`,
    { method: "GET" },
    token
  );
}

export function addIncidentComment(
  token: string,
  incidentId: string,
  comment: string
): Promise<IncidentComment> {
  return apiFetch<IncidentComment>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/comments`,
    { method: "POST", body: JSON.stringify({ comment }) },
    token
  );
}

export function fetchIncidentHistory(
  token: string,
  incidentId: string
): Promise<IncidentHistoryEntry[]> {
  return apiFetch<IncidentHistoryEntry[]>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/history`,
    { method: "GET" },
    token
  );
}

export function fetchIncidentLogs(
  token: string,
  incidentId: string
): Promise<IncidentLog[]> {
  return apiFetch<IncidentLog[]>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/logs`,
    { method: "GET" },
    token
  );
}

export function uploadIncidentLog(
  token: string,
  incidentId: string,
  file: File
): Promise<IncidentLog> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<IncidentLog>(
    `/api/v1/incidents/${encodeURIComponent(incidentId)}/logs`,
    { method: "POST", body: formData },
    token
  );
}

export async function downloadIncidentLog(
  token: string,
  logId: string,
  filename: string
): Promise<void> {
  const baseUrl = getPublicApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(
      `${baseUrl}/api/v1/logs/${encodeURIComponent(logId)}/download`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
  } catch {
    throw new ApiRequestError(
      "Unable to reach the NexOps AI backend service to download log.",
      0
    );
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiRequestError(message, response.status);
  }

  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
}
