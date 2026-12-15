import type { UserRole } from "@/types/auth";

export type ApplicationEnvironment =
  | "Development"
  | "Testing"
  | "Staging"
  | "Production";

export type HealthStatus = "Healthy" | "Degraded" | "Down";

export type ServiceType =
  | "API"
  | "Backend"
  | "Frontend"
  | "Database"
  | "Worker"
  | "Other";

export type IncidentSeverity = "Low" | "Medium" | "High" | "Critical";

export type IncidentStatus = "Open" | "Investigating" | "Resolved" | "Closed";

export interface Application {
  id: string;
  name: string;
  description: string;
  owner: string;
  environment: ApplicationEnvironment;
  repository_url: string | null;
  health_status: HealthStatus;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ApplicationListResponse {
  items: Application[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ApplicationAssignment {
  id: string;
  application_id: string;
  user_id: string;
  user_full_name: string;
  user_email: string;
  user_role: UserRole;
  user_is_active: boolean;
  assigned_at: string;
  assigned_by: string;
  assigned_by_name: string;
}

export interface ApplicationService {
  id: string;
  application_id: string;
  name: string;
  description: string;
  service_type: ServiceType;
  endpoint_url: string | null;
  health_status: HealthStatus;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface IncidentUserSummary {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
}

export interface Incident {
  id: string;
  incident_number: string;
  title: string;
  description: string;
  application_id: string;
  application_name: string;
  service_id: string | null;
  service_name: string | null;
  category: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  assigned_to: string | null;
  assignee: IncidentUserSummary | null;
  created_by: string;
  creator: IncidentUserSummary;
  root_cause: string | null;
  resolution_description: string | null;
  resolved_by: string | null;
  resolver: IncidentUserSummary | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  closed_at: string | null;
}

export interface IncidentListResponse {
  items: Incident[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface IncidentComment {
  id: string;
  incident_id: string;
  user_id: string;
  author_name: string;
  author_email: string;
  author_role: UserRole;
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface IncidentHistoryEntry {
  id: string;
  incident_id: string;
  user_id: string;
  actor_name: string;
  actor_email: string;
  actor_role: UserRole;
  action: string;
  previous_value: string | null;
  new_value: string | null;
  timestamp: string;
}

export interface IncidentLog {
  id: string;
  incident_id: string;
  original_filename: string;
  file_size: number;
  content_type: string;
  uploaded_by: string;
  uploader_name: string;
  uploader_email: string;
  uploaded_at: string;
}
