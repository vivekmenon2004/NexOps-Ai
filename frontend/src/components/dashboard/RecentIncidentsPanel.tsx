"use client";

import { useCallback } from "react";
import Link from "next/link";
import { DashboardPanel } from "@/components/dashboard/DashboardPanel";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { IncidentStatusBadge } from "@/components/ui/StatusBadge";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useQueryPage } from "@/hooks/useQueryPage";
import { formatDate } from "@/lib/formatters";
import { fetchIncidents } from "@/lib/operations-api";
import type { AnalyticsQuery } from "@/types/analytics";
import type { Incident } from "@/types/operations";

const PAGE_SIZE = 5;

const COLUMNS: DataTableColumn<Incident>[] = [
  {
    key: "number",
    header: "Incident",
    render: (inc) => (
      <Link
        href={`/dashboard/incidents/${inc.id}`}
        className="whitespace-nowrap font-mono text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {inc.incident_number}
      </Link>
    ),
  },
  {
    key: "title",
    header: "Title",
    render: (inc) => (
      <span className="line-clamp-1 font-medium text-ink" title={inc.title}>
        {inc.title}
      </span>
    ),
  },
  {
    key: "application",
    header: "Application",
    render: (inc) => (
      <span className="text-xs text-ink-secondary">{inc.application_name}</span>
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
    key: "assignee",
    header: "Assigned developer",
    render: (inc) => (
      <span
        className={`text-xs ${inc.assignee ? "text-ink-secondary" : "text-ink-muted"}`}
      >
        {inc.assignee?.full_name ?? "Unassigned"}
      </span>
    ),
  },
  {
    key: "created",
    header: "Created",
    align: "right",
    render: (inc) => (
      <span className="whitespace-nowrap font-mono text-xs tabular-nums text-ink-muted">
        {formatDate(inc.created_at)}
      </span>
    ),
  },
];

interface RecentIncidentsPanelProps {
  token: string;
  userId: string;
  query: AnalyticsQuery;
  refreshKey: number;
  incidentsHref: string;
}

export function RecentIncidentsPanel({
  token,
  userId,
  query,
  refreshKey,
  incidentsHref,
}: RecentIncidentsPanelProps) {
  const [page, setPage] = useQueryPage(query);
  const load = useCallback(
    () =>
      fetchIncidents(token, {
        page,
        pageSize: PAGE_SIZE,
        applicationId: query.applicationId,
        severity: query.severity,
        status: query.status,
        assignedTo: query.assignedToMe ? userId : undefined,
        createdFrom: query.dateFrom && `${query.dateFrom}T00:00:00Z`,
        createdTo: query.dateTo && `${query.dateTo}T23:59:59.999999Z`,
        sortBy: "created_at",
        sortOrder: "desc",
      }),
    [page, query, token, userId]
  );
  const incidentsQuery = useApiQuery(load, refreshKey);

  return (
    <DashboardPanel
      title="Recent incidents"
      description="Most recently created first"
      skeleton="table"
      query={incidentsQuery}
      action={
        <Link
          href={incidentsHref}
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
            getRowKey={(inc) => inc.id}
            minWidthClass="min-w-[920px]"
            emptyState={
              <EmptyState
                title="No incidents found"
                description="No incidents match the selected filters in your applications"
              />
            }
          />
          {data.total_pages > 1 ? (
            <Pagination
              page={data.page}
              totalPages={data.total_pages}
              totalItems={data.total}
              itemLabel="incidents"
              isLoading={incidentsQuery.isLoading}
              onPageChange={setPage}
            />
          ) : null}
        </div>
      )}
    </DashboardPanel>
  );
}
