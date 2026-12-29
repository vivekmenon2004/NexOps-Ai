"use client";

import { useCallback } from "react";
import Link from "next/link";
import { DashboardPanel } from "@/components/dashboard/DashboardPanel";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import {
  EnvironmentBadge,
  HealthStatusBadge,
} from "@/components/ui/StatusBadge";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useQueryPage } from "@/hooks/useQueryPage";
import { fetchApplicationOverview } from "@/lib/analytics-api";
import { formatDate } from "@/lib/formatters";
import type { AnalyticsQuery, ApplicationOverviewItem } from "@/types/analytics";

const PAGE_SIZE = 5;

function CountCell({ value, danger }: { value: number; danger?: boolean }) {
  return (
    <span
      className={`font-mono text-xs tabular-nums ${
        value === 0
          ? "text-ink-muted"
          : danger
            ? "font-medium text-rose-300"
            : "text-ink"
      }`}
    >
      {value}
    </span>
  );
}

const COLUMNS: DataTableColumn<ApplicationOverviewItem>[] = [
  {
    key: "name",
    header: "Application",
    render: (app) => (
      <Link
        href={`/dashboard/applications/${app.id}`}
        className="font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {app.name}
        {app.is_active ? "" : " (inactive)"}
      </Link>
    ),
  },
  {
    key: "environment",
    header: "Environment",
    render: (app) => <EnvironmentBadge environment={app.environment} />,
  },
  {
    key: "health",
    header: "Reported status",
    render: (app) => <HealthStatusBadge status={app.health_status} />,
  },
  {
    key: "services",
    header: "Services",
    align: "right",
    render: (app) => <CountCell value={app.total_services} />,
  },
  {
    key: "incidents",
    header: "Incidents",
    align: "right",
    render: (app) => <CountCell value={app.total_incidents} />,
  },
  {
    key: "open",
    header: "Open",
    align: "right",
    render: (app) => <CountCell value={app.open_incidents} />,
  },
  {
    key: "critical",
    header: "Unresolved critical",
    align: "right",
    render: (app) => <CountCell value={app.critical_incidents} danger />,
  },
  {
    key: "updated",
    header: "Record updated",
    align: "right",
    render: (app) => (
      <span className="font-mono text-xs tabular-nums text-ink-muted">
        {formatDate(app.updated_at)}
      </span>
    ),
  },
];

interface ApplicationOverviewPanelProps {
  token: string;
  query: AnalyticsQuery;
  refreshKey: number;
  isAdmin: boolean;
}

export function ApplicationOverviewPanel({
  token,
  query,
  refreshKey,
  isAdmin,
}: ApplicationOverviewPanelProps) {
  const [page, setPage] = useQueryPage(query);
  const load = useCallback(
    () => fetchApplicationOverview(token, query, page, PAGE_SIZE),
    [page, query, token]
  );
  const appsQuery = useApiQuery(load, refreshKey);

  return (
    <DashboardPanel
      title="Applications"
      description="Status is set manually by your team, not by live monitoring"
      skeleton="table"
      query={appsQuery}
      action={
        <Link
          href="/dashboard/applications"
          className="text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
        >
          View all →
        </Link>
      }
    >
      {(data) => (
        <div className="space-y-4">
          <DataTable
            columns={COLUMNS}
            rows={data.items}
            getRowKey={(app) => app.id}
            minWidthClass="min-w-[860px]"
            emptyState={
              <EmptyState
                title="No active applications"
                description={
                  isAdmin
                    ? "Register an application to track its services and incidents"
                    : "Ask an Administrator to assign you to an application"
                }
              />
            }
          />
          {data.total_pages > 1 ? (
            <Pagination
              page={data.page}
              totalPages={data.total_pages}
              totalItems={data.total}
              itemLabel="applications"
              isLoading={appsQuery.isLoading}
              onPageChange={setPage}
            />
          ) : null}
        </div>
      )}
    </DashboardPanel>
  );
}
