import { apiFetch } from "@/lib/auth-api";
import type {
  ActivityItem,
  AnalyticsOverview,
  AnalyticsQuery,
  ApplicationOverviewItem,
  IncidentTrend,
  Paginated,
  TrendGranularity,
} from "@/types/analytics";

function getAnalytics<T>(
  token: string,
  endpoint: string,
  query: AnalyticsQuery,
  extra: Record<string, string> = {}
): Promise<T> {
  const params = new URLSearchParams(extra);
  if (query.dateFrom) params.set("date_from", query.dateFrom);
  if (query.dateTo) params.set("date_to", query.dateTo);
  if (query.applicationId) params.set("application_id", query.applicationId);
  if (query.severity) params.set("severity", query.severity);
  if (query.status) params.set("status", query.status);
  if (query.assignedToMe) params.set("assigned_to_me", "true");
  const qs = params.toString();
  return apiFetch<T>(
    `/api/v1/analytics/${endpoint}${qs ? `?${qs}` : ""}`,
    { method: "GET" },
    token
  );
}

export function fetchAnalyticsOverview(
  token: string,
  query: AnalyticsQuery
): Promise<AnalyticsOverview> {
  return getAnalytics(token, "overview", query);
}

export function fetchIncidentTrends(
  token: string,
  query: AnalyticsQuery,
  granularity: TrendGranularity
): Promise<IncidentTrend> {
  return getAnalytics(token, "incident-trends", query, { granularity });
}

export function fetchApplicationOverview(
  token: string,
  query: AnalyticsQuery,
  page: number,
  pageSize: number
): Promise<Paginated<ApplicationOverviewItem>> {
  return getAnalytics(token, "application-overview", query, {
    page: String(page),
    page_size: String(pageSize),
  });
}

export function fetchRecentActivity(
  token: string,
  query: AnalyticsQuery,
  page: number,
  pageSize: number
): Promise<Paginated<ActivityItem>> {
  return getAnalytics(token, "recent-activity", query, {
    page: String(page),
    page_size: String(pageSize),
  });
}
