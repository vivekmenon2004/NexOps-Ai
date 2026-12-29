"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Users } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { StatCard } from "@/components/ui/StatCard";
import { IncidentStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/auth-api";
import { formatDate } from "@/lib/formatters";
import { fetchApplications, fetchIncidents } from "@/lib/operations-api";
import type {
  Application,
  HealthStatus,
  Incident,
  IncidentSeverity,
} from "@/types/operations";

interface OverviewMetrics {
  totalApplications: number;
  healthCounts: Record<HealthStatus, number>;
  totalIncidents: number;
  openIncidents: number;
  investigatingIncidents: number;
  resolvedIncidents: number;
  severityCounts: Record<IncidentSeverity, number>;
  recentIncidents: Incident[];
  applications: Application[];
}

const HEALTH_DOT: Record<HealthStatus, string> = {
  Healthy: "bg-status-success",
  Degraded: "bg-status-warning",
  Down: "bg-status-danger",
};

function DashboardOverviewContent() {
  const { token, user } = useAuth();
  const canCreateIncident =
    user?.role === "Administrator" || user?.role === "Developer";

  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const [
        appsResp,
        recentResp,
        openResp,
        investigatingResp,
        resolvedResp,
        criticalResp,
        highResp,
        mediumResp,
        lowResp,
      ] = await Promise.all([
        fetchApplications(token, { page: 1, pageSize: 100 }),
        fetchIncidents(token, {
          page: 1,
          pageSize: 5,
          sortBy: "created_at",
          sortOrder: "desc",
        }),
        fetchIncidents(token, { page: 1, pageSize: 1, status: "Open" }),
        fetchIncidents(token, {
          page: 1,
          pageSize: 1,
          status: "Investigating",
        }),
        fetchIncidents(token, { page: 1, pageSize: 1, status: "Resolved" }),
        fetchIncidents(token, { page: 1, pageSize: 1, severity: "Critical" }),
        fetchIncidents(token, { page: 1, pageSize: 1, severity: "High" }),
        fetchIncidents(token, { page: 1, pageSize: 1, severity: "Medium" }),
        fetchIncidents(token, { page: 1, pageSize: 1, severity: "Low" }),
      ]);

      const healthCounts: Record<HealthStatus, number> = {
        Healthy: 0,
        Degraded: 0,
        Down: 0,
      };
      for (const app of appsResp.items) {
        healthCounts[app.health_status] += 1;
      }

      setMetrics({
        totalApplications: appsResp.total,
        healthCounts,
        totalIncidents: recentResp.total,
        openIncidents: openResp.total,
        investigatingIncidents: investigatingResp.total,
        resolvedIncidents: resolvedResp.total,
        severityCounts: {
          Critical: criticalResp.total,
          High: highResp.total,
          Medium: mediumResp.total,
          Low: lowResp.total,
        },
        recentIncidents: recentResp.items,
        applications: appsResp.items.slice(0, 6),
      });
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to load operational overview data."
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!user) return null;

  const recentColumns: DataTableColumn<Incident>[] = [
    {
      key: "number",
      header: "Incident",
      render: (inc) => (
        <Link
          href={`/dashboard/incidents/${inc.id}`}
          className="cursor-pointer font-mono text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {inc.incident_number}
        </Link>
      ),
    },
    {
      key: "title",
      header: "Summary",
      render: (inc) => (
        <div className="min-w-0">
          <Link
            href={`/dashboard/incidents/${inc.id}`}
            className="line-clamp-1 cursor-pointer font-medium text-ink transition-colors duration-150 hover:text-accent"
          >
            {inc.title}
          </Link>
          <p className="text-xs text-ink-muted">{inc.application_name}</p>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      render: (inc) => <SeverityBadge severity={inc.severity} />,
    },
    {
      key: "status",
      header: "Status",
      render: (inc) => <IncidentStatusBadge status={inc.status} />,
    },
    {
      key: "created",
      header: "Reported",
      align: "right",
      render: (inc) => (
        <span className="font-mono text-xs tabular-nums text-ink-muted">
          {formatDate(inc.created_at)}
        </span>
      ),
    },
  ];

  // Single highlight bar for Critical incidents; neutral ramp steps for lower tiers.
  const severityRows: {
    severity: IncidentSeverity;
    barClass: string;
  }[] = [
    { severity: "Critical", barClass: "bg-status-danger" },
    { severity: "High", barClass: "bg-accent" },
    { severity: "Medium", barClass: "bg-ink-secondary" },
    { severity: "Low", barClass: "bg-ink-muted/60" },
  ];

  return (
    <DashboardShell breadcrumbs={[{ label: "Overview" }]}>
      <div className="space-y-6">
        <PageHeader
          title="Operations overview"
          description={`Live application and incident status scoped to ${user.full_name}'s authorized workspace`}
          badge={<StatusBadge role={user.role} />}
          actions={
            <>
              <button
                type="button"
                onClick={() => void loadOverview()}
                disabled={isLoading}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>

              {user.role === "Administrator" ? (
                <Link
                  href="/dashboard/users"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Users className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>User management</span>
                </Link>
              ) : null}

              {canCreateIncident ? (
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

        {errorMessage ? (
          <ErrorState
            message={errorMessage}
            onRetry={() => void loadOverview()}
          />
        ) : null}

        {isLoading ? (
          <>
            <LoadingSkeleton rows={4} variant="cards" />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <LoadingSkeleton variant="panel" />
              </div>
              <div className="lg:col-span-4">
                <LoadingSkeleton variant="panel" />
              </div>
            </div>
          </>
        ) : metrics ? (
          <>
            <section
              aria-label="Key Operational Metrics"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <StatCard
                label="Applications"
                value={metrics.totalApplications}
                helper={`${metrics.healthCounts.Healthy} healthy of ${metrics.totalApplications}`}
                tone="accent"
                href="/dashboard/applications"
              />
              <StatCard
                label="Open incidents"
                value={metrics.openIncidents}
                helper={`${metrics.investigatingIncidents} investigating`}
                tone={metrics.openIncidents > 0 ? "warning" : "neutral"}
                href="/dashboard/incidents?status=Open"
              />
              <StatCard
                label="Critical incidents"
                value={metrics.severityCounts.Critical}
                helper={
                  metrics.totalIncidents > 0
                    ? `${Math.round(
                        (metrics.severityCounts.Critical /
                          metrics.totalIncidents) *
                          100
                      )}% of ${metrics.totalIncidents} total`
                    : "No incidents recorded"
                }
                tone={
                  metrics.severityCounts.Critical > 0 ? "danger" : "neutral"
                }
                href="/dashboard/incidents?severity=Critical"
              />
              <StatCard
                label="Resolved incidents"
                value={metrics.resolvedIncidents}
                helper={`Out of ${metrics.totalIncidents} total`}
                tone="success"
                href="/dashboard/incidents?status=Resolved"
              />
            </section>

            <div className="grid gap-6 lg:grid-cols-12">
              <section
                aria-label="Incident Severity Distribution"
                className="flex flex-col justify-between rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6 lg:col-span-8"
              >
                <div className="flex items-center justify-between border-b border-border-subtle pb-4">
                  <div>
                    <h2 className="text-sm font-medium text-ink">
                      Incident severity distribution
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Share across {metrics.totalIncidents} authorized{" "}
                      {metrics.totalIncidents === 1 ? "incident" : "incidents"}
                    </p>
                  </div>
                  <Link
                    href="/dashboard/incidents"
                    className="cursor-pointer text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
                  >
                    Open queue →
                  </Link>
                </div>

                {metrics.totalIncidents === 0 ? (
                  <div className="mt-5">
                    <EmptyState
                      title="No incidents reported"
                      description="Severity counts appear here when incidents exist under your assigned applications"
                    />
                  </div>
                ) : (
                  <div className="mt-5 flex flex-1 flex-col justify-between space-y-4">
                    <div className="space-y-4">
                      {severityRows.map(({ severity, barClass }) => {
                        const count = metrics.severityCounts[severity];
                        const pct =
                          metrics.totalIncidents > 0
                            ? Math.round((count / metrics.totalIncidents) * 100)
                            : 0;
                        return (
                          <div key={severity} className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-ink-secondary">
                                {severity}
                              </span>
                              <span className="font-mono tabular-nums text-ink">
                                {count}{" "}
                                <span className="text-ink-muted">({pct}%)</span>
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-sm bg-canvas">
                              <div
                                className={`h-full rounded-sm ${barClass}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between border-t border-border-subtle pt-3 font-mono text-[11px] tabular-nums text-ink-muted">
                      <span>0%</span>
                      <span>25%</span>
                      <span>50%</span>
                      <span>75%</span>
                      <span>100%</span>
                    </div>
                  </div>
                )}
              </section>

              <section
                aria-label="Application Health Overview"
                className="flex flex-col rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6 lg:col-span-4"
              >
                <div className="flex items-center justify-between border-b border-border-subtle pb-4">
                  <div>
                    <h2 className="text-sm font-medium text-ink">
                      Application health
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Manual status by service
                    </p>
                  </div>
                  <Link
                    href="/dashboard/applications"
                    className="cursor-pointer text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
                  >
                    View all →
                  </Link>
                </div>

                {metrics.totalApplications === 0 ? (
                  <div className="mt-5">
                    <EmptyState
                      title="No applications visible"
                      description={
                        user.role === "Administrator"
                          ? "Register an application to track services and incidents"
                          : "Ask an Administrator to assign an application"
                      }
                    />
                  </div>
                ) : (
                  <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-border-subtle bg-canvas p-3 text-center">
                      <div>
                        <p className="font-mono text-base font-medium tabular-nums text-status-success">
                          {metrics.healthCounts.Healthy}
                        </p>
                        <p className="text-[11px] text-ink-muted">Healthy</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-medium tabular-nums text-status-warning">
                          {metrics.healthCounts.Degraded}
                        </p>
                        <p className="text-[11px] text-ink-muted">Degraded</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-medium tabular-nums text-status-danger">
                          {metrics.healthCounts.Down}
                        </p>
                        <p className="text-[11px] text-ink-muted">Down</p>
                      </div>
                    </div>

                    <ul className="divide-y divide-border-subtle">
                      {metrics.applications.map((app) => (
                        <li
                          key={app.id}
                          className="flex h-10 items-center justify-between gap-3 text-xs"
                        >
                          <Link
                            href={`/dashboard/applications/${app.id}`}
                            className="flex min-w-0 cursor-pointer items-center gap-2 font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                HEALTH_DOT[app.health_status]
                              }`}
                            />
                            <span className="truncate">{app.name}</span>
                          </Link>
                          <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                            {app.environment}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            </div>

            <section
              aria-label="Recent Incidents"
              className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-medium text-ink">
                    Recent incidents
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Latest incidents reported in your workspace
                  </p>
                </div>
                <Link
                  href="/dashboard/incidents"
                  className="cursor-pointer text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
                >
                  View all incidents →
                </Link>
              </div>

              <DataTable
                columns={recentColumns}
                rows={metrics.recentIncidents}
                getRowKey={(inc) => inc.id}
                emptyState={
                  <EmptyState
                    title="No incidents in queue"
                    description="Your authorized applications currently have zero reported incidents"
                    action={
                      canCreateIncident ? (
                        <Link
                          href="/dashboard/incidents/new"
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-medium text-canvas hover:bg-white"
                        >
                          <Plus
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>Report incident</span>
                        </Link>
                      ) : undefined
                    }
                  />
                }
              />
            </section>
          </>
        ) : null}
      </div>
    </DashboardShell>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardOverviewContent />
    </ProtectedRoute>
  );
}
