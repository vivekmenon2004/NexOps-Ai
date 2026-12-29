"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { ApplicationOverviewPanel } from "@/components/dashboard/ApplicationOverviewPanel";
import {
  DashboardFilters,
  DEFAULT_DASHBOARD_FILTERS,
  toAnalyticsQuery,
} from "@/components/dashboard/DashboardFilters";
import { DashboardPanel } from "@/components/dashboard/DashboardPanel";
import { DistributionBars } from "@/components/dashboard/DistributionBars";
import { IncidentTrendPanel } from "@/components/dashboard/IncidentTrendPanel";
import { RecentActivityPanel } from "@/components/dashboard/RecentActivityPanel";
import { RecentIncidentsPanel } from "@/components/dashboard/RecentIncidentsPanel";
import { ResolutionPanel } from "@/components/dashboard/ResolutionPanel";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { StatCard } from "@/components/ui/StatCard";
import { IncidentStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { useAuth } from "@/context/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { fetchAnalyticsOverview } from "@/lib/analytics-api";
import { fetchApplications } from "@/lib/operations-api";
import type { AnalyticsOverview, AnalyticsQuery } from "@/types/analytics";
import type { UserProfile } from "@/types/auth";
import type {
  Application,
  IncidentSeverity,
  IncidentStatus,
} from "@/types/operations";

const SEVERITY_BARS: { severity: IncidentSeverity; barClass: string }[] = [
  { severity: "Critical", barClass: "bg-chart-danger" },
  { severity: "High", barClass: "bg-chart-warning" },
  { severity: "Medium", barClass: "bg-chart-info" },
  { severity: "Low", barClass: "bg-chart-neutral" },
];

const STATUS_BARS: { status: IncidentStatus; barClass: string }[] = [
  { status: "Open", barClass: "bg-chart-danger" },
  { status: "Investigating", barClass: "bg-chart-warning" },
  { status: "Resolved", barClass: "bg-chart-success" },
  { status: "Closed", barClass: "bg-chart-neutral" },
];

/** Links to the incident list with the dashboard filters applied. */
function incidentsHref(
  query: AnalyticsQuery,
  userId: string,
  overrides: { status?: IncidentStatus; severity?: IncidentSeverity } = {}
): string {
  const values = {
    applicationId: query.applicationId,
    status: query.status,
    severity: query.severity,
    assignedTo: query.assignedToMe ? userId : undefined,
    createdFrom: query.dateFrom,
    createdTo: query.dateTo,
    ...overrides,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return `/dashboard/incidents${qs ? `?${qs}` : ""}`;
}

interface MetricCardsProps {
  overview: AnalyticsOverview;
  query: AnalyticsQuery;
  userId: string;
}

function MetricCards({ overview, query, userId }: MetricCardsProps) {
  const statusCount = (status: IncidentStatus) =>
    overview.incidents_by_status.find((row) => row.status === status)?.count ?? 0;
  const criticalTotal =
    overview.incidents_by_severity.find((row) => row.severity === "Critical")
      ?.count ?? 0;
  const healthy =
    overview.application_health.find((row) => row.health_status === "Healthy")
      ?.count ?? 0;
  const link = (overrides?: Parameters<typeof incidentsHref>[2]) =>
    incidentsHref(query, userId, overrides);

  return (
    <>
      <StatCard
        label="Applications"
        value={overview.total_applications}
        helper={`Active, ${healthy} reported healthy`}
        href="/dashboard/applications"
      />
      <StatCard
        label="Services"
        value={overview.total_services}
        helper="In active applications"
      />
      <StatCard
        label="Total incidents"
        value={overview.total_incidents}
        helper={`${overview.resolution.unresolved_count} unresolved`}
        href={link()}
      />
      <StatCard
        label="Critical incidents"
        value={overview.critical_unresolved_incidents}
        helper={`Unresolved, of ${criticalTotal} critical in total`}
        tone={overview.critical_unresolved_incidents > 0 ? "danger" : "neutral"}
        href={link({ severity: "Critical" })}
      />
      <StatCard
        label="Open incidents"
        value={statusCount("Open")}
        helper="Not yet being investigated"
        tone={statusCount("Open") > 0 ? "danger" : "neutral"}
        href={link({ status: "Open" })}
      />
      <StatCard
        label="Investigating incidents"
        value={statusCount("Investigating")}
        helper="Work in progress"
        tone={statusCount("Investigating") > 0 ? "warning" : "neutral"}
        href={link({ status: "Investigating" })}
      />
      <StatCard
        label="Resolved incidents"
        value={statusCount("Resolved")}
        helper="Awaiting closure"
        tone={statusCount("Resolved") > 0 ? "success" : "neutral"}
        href={link({ status: "Resolved" })}
      />
      <StatCard
        label="Closed incidents"
        value={statusCount("Closed")}
        helper="Lifecycle complete"
        href={link({ status: "Closed" })}
      />
    </>
  );
}

function DashboardContent({
  token,
  user,
}: {
  token: string;
  user: UserProfile;
}) {
  const isAdmin = user.role === "Administrator";
  const [filters, setFilters] = useState(DEFAULT_DASHBOARD_FILTERS);
  const [refreshKey, setRefreshKey] = useState(0);
  const [applications, setApplications] = useState<Application[]>([]);

  const query = useMemo(() => toAnalyticsQuery(filters), [filters]);
  const loadOverview = useCallback(
    () => fetchAnalyticsOverview(token, query),
    [query, token]
  );
  const overview = useApiQuery(loadOverview, refreshKey);

  useEffect(() => {
    let isCurrent = true;
    fetchApplications(token, { page: 1, pageSize: 100 }).then(
      (response) => {
        if (isCurrent) setApplications(response.items);
      },
      () => {
        // The filter keeps its "All applications" option; the panels report API failures.
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [token]);

  return (
    <DashboardShell breadcrumbs={[{ label: "Overview" }]}>
      <div className="space-y-6">
        <PageHeader
          title="Operations overview"
          description={
            isAdmin
              ? "Incidents, services, and activity across all applications"
              : "Incidents, services, and activity in the applications assigned to you"
          }
          badge={<StatusBadge role={user.role} />}
          actions={
            <>
              <button
                type="button"
                onClick={() => setRefreshKey((key) => key + 1)}
                disabled={overview.isLoading}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${overview.isLoading ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
              {user.role !== "Viewer" ? (
                <Link
                  href="/dashboard/incidents/new"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>Report incident</span>
                </Link>
              ) : null}
            </>
          }
        />

        <DashboardFilters
          filters={filters}
          applications={applications}
          showAssignment={user.role === "Developer"}
          onChange={setFilters}
        />

        <section aria-label="Key metrics" aria-busy={overview.isLoading}>
          {overview.error ? (
            <ErrorState message={overview.error} onRetry={overview.retry} />
          ) : overview.data ? (
            <div
              className={`grid gap-4 transition-opacity duration-150 sm:grid-cols-2 lg:grid-cols-4 ${
                overview.isLoading ? "opacity-50" : ""
              }`}
            >
              <MetricCards
                overview={overview.data}
                query={query}
                userId={user.id}
              />
            </div>
          ) : (
            <LoadingSkeleton rows={8} variant="cards" />
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-12">
          <IncidentTrendPanel
            token={token}
            query={query}
            refreshKey={refreshKey}
            className="lg:col-span-8"
          />
          <ResolutionPanel query={overview} className="lg:col-span-4" />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <DashboardPanel title="Incidents by severity" query={overview}>
            {(data) =>
              data.total_incidents === 0 ? (
                <EmptyState
                  title="No incidents found"
                  description="Severity counts appear once incidents match the filters"
                />
              ) : (
                <DistributionBars
                  rows={SEVERITY_BARS.map(({ severity, barClass }) => ({
                    key: severity,
                    name: severity,
                    label: <SeverityBadge severity={severity} />,
                    barClass,
                    count:
                      data.incidents_by_severity.find(
                        (row) => row.severity === severity
                      )?.count ?? 0,
                  }))}
                />
              )
            }
          </DashboardPanel>
          <DashboardPanel title="Incidents by status" query={overview}>
            {(data) =>
              data.total_incidents === 0 ? (
                <EmptyState
                  title="No incidents found"
                  description="Status counts appear once incidents match the filters"
                />
              ) : (
                <DistributionBars
                  rows={STATUS_BARS.map(({ status, barClass }) => ({
                    key: status,
                    name: status,
                    label: <IncidentStatusBadge status={status} />,
                    barClass,
                    count:
                      data.incidents_by_status.find(
                        (row) => row.status === status
                      )?.count ?? 0,
                  }))}
                />
              )
            }
          </DashboardPanel>
        </div>

        <ApplicationOverviewPanel
          token={token}
          query={query}
          refreshKey={refreshKey}
          isAdmin={isAdmin}
        />
        <RecentIncidentsPanel
          token={token}
          userId={user.id}
          query={query}
          refreshKey={refreshKey}
          incidentsHref={incidentsHref(query, user.id)}
        />
        <RecentActivityPanel token={token} query={query} refreshKey={refreshKey} />
      </div>
    </DashboardShell>
  );
}

function DashboardGate() {
  const { token, user } = useAuth();
  if (!token || !user) return null;
  return <DashboardContent token={token} user={user} />;
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardGate />
    </ProtectedRoute>
  );
}
