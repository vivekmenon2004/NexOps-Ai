import type {
  ApplicationEnvironment,
  HealthStatus,
  IncidentSeverity,
  IncidentStatus,
} from "@/types/operations";

export type TrendGranularity = "day" | "week" | "month";

export interface ResolutionMetrics {
  resolved_count: number;
  unresolved_count: number;
  average_resolution_seconds: number | null;
  sample_size: number;
}

export interface WorkloadMetrics {
  open: number;
  investigating: number;
  critical: number;
}

export interface UserMetrics {
  total: number;
  active: number;
  administrators: number;
  developers: number;
  viewers: number;
}

export interface AnalyticsOverview {
  total_applications: number;
  inactive_applications: number;
  total_services: number;
  total_incidents: number;
  critical_unresolved_incidents: number;
  application_health: { health_status: HealthStatus; count: number }[];
  incidents_by_severity: { severity: IncidentSeverity; count: number }[];
  incidents_by_status: { status: IncidentStatus; count: number }[];
  resolution: ResolutionMetrics;
  my_workload: WorkloadMetrics | null;
  users: UserMetrics | null;
}

export interface TrendBucket {
  period_start: string;
  period_end: string;
  count: number;
  is_partial: boolean;
}

export interface IncidentTrend {
  granularity: TrendGranularity;
  timezone: string;
  total: number;
  buckets: TrendBucket[];
}

export interface ApplicationOverviewItem {
  id: string;
  name: string;
  environment: ApplicationEnvironment;
  health_status: HealthStatus;
  is_active: boolean;
  total_services: number;
  total_incidents: number;
  open_incidents: number;
  investigating_incidents: number;
  critical_incidents: number;
  updated_at: string;
}

export interface ActivityItem {
  id: string;
  entity: "incident" | "application" | "service";
  action: string;
  timestamp: string;
  actor_name: string | null;
  application_id: string;
  application_name: string;
  incident_id: string | null;
  incident_number: string | null;
  subject: string;
  detail: string | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

/** Filters sent to every dashboard query. Dates are inclusive UTC days (YYYY-MM-DD). */
export interface AnalyticsQuery {
  dateFrom?: string;
  dateTo?: string;
  applicationId?: string;
  severity?: IncidentSeverity;
  status?: IncidentStatus;
  assignedToMe?: boolean;
}
