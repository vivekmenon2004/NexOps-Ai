"use client";

import { useCallback } from "react";
import Link from "next/link";
import { AlertOctagon, Boxes, Layers } from "lucide-react";
import { DashboardPanel } from "@/components/dashboard/DashboardPanel";
import { INCIDENT_ACTION_LABELS } from "@/components/ui/ActivityTimeline";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useQueryPage } from "@/hooks/useQueryPage";
import { fetchRecentActivity } from "@/lib/analytics-api";
import { formatDateTime } from "@/lib/formatters";
import type { ActivityItem, AnalyticsQuery } from "@/types/analytics";

const PAGE_SIZE = 8;

const ENTITY_ICONS = {
  incident: AlertOctagon,
  application: Boxes,
  service: Layers,
} as const;

function actionLabel(item: ActivityItem): string {
  if (item.entity === "incident") {
    return INCIDENT_ACTION_LABELS[item.action] ?? item.action;
  }
  const entity = item.entity === "application" ? "Application" : "Service";
  return `${entity} ${item.action}`;
}

function ActivityRow({ item }: { item: ActivityItem }) {
  const Icon = ENTITY_ICONS[item.entity];
  const href = item.incident_id
    ? `/dashboard/incidents/${item.incident_id}`
    : `/dashboard/applications/${item.application_id}`;
  const context = [
    item.entity === "application" ? null : item.application_name,
    item.actor_name ? `by ${item.actor_name}` : null,
  ].filter(Boolean);

  return (
    <li className="flex items-start gap-3 py-3">
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted"
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 text-xs">
        <p className="break-words text-ink-secondary">
          <span className="font-medium text-ink">{actionLabel(item)}</span>
          {item.detail ? <span> ({item.detail})</span> : null}
          {": "}
          <Link
            href={href}
            className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {item.incident_number ? `${item.incident_number} ` : ""}
            {item.subject}
          </Link>
        </p>
        {context.length > 0 ? (
          <p className="mt-0.5 text-ink-muted">{context.join(" ")}</p>
        ) : null}
      </div>
      <time
        dateTime={item.timestamp}
        className="shrink-0 font-mono text-[11px] text-ink-muted"
      >
        {formatDateTime(item.timestamp)}
      </time>
    </li>
  );
}

interface RecentActivityPanelProps {
  token: string;
  query: AnalyticsQuery;
  refreshKey: number;
}

export function RecentActivityPanel({
  token,
  query,
  refreshKey,
}: RecentActivityPanelProps) {
  const [page, setPage] = useQueryPage(query);
  const load = useCallback(
    () => fetchRecentActivity(token, query, page, PAGE_SIZE),
    [page, query, token]
  );
  const activityQuery = useApiQuery(load, refreshKey);

  return (
    <DashboardPanel
      title="Recent activity"
      description="Dates here filter by when the activity happened"
      skeleton="table"
      query={activityQuery}
    >
      {(data) =>
        data.items.length === 0 ? (
          <EmptyState
            title="No activity found"
            description="Incident, application, and service changes will be listed here"
          />
        ) : (
          <div className="space-y-2">
            <ul className="divide-y divide-border-subtle">
              {data.items.map((item) => (
                <ActivityRow key={item.id} item={item} />
              ))}
            </ul>
            {data.total_pages > 1 ? (
              <Pagination
                page={data.page}
                totalPages={data.total_pages}
                totalItems={data.total}
                itemLabel="events"
                isLoading={activityQuery.isLoading}
                onPageChange={setPage}
              />
            ) : null}
          </div>
        )
      }
    </DashboardPanel>
  );
}
