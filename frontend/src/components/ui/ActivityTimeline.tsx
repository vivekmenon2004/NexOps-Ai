import { Clock, History } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { formatDateTime } from "@/lib/formatters";
import type { IncidentHistoryEntry } from "@/types/operations";

export const INCIDENT_ACTION_LABELS: Record<string, string> = {
  created: "Incident reported",
  assigned: "Developer assigned",
  unassigned: "Assignment cleared",
  status_changed: "Status updated",
  severity_changed: "Severity changed",
  title_updated: "Title updated",
  description_updated: "Description updated",
  category_updated: "Category updated",
  service_updated: "Service updated",
  comment_added: "Comment added",
  log_uploaded: "Diagnostic log uploaded",
  resolved: "Incident resolved",
  closed: "Incident closed",
};

interface ActivityTimelineProps {
  entries: IncidentHistoryEntry[];
  emptyTitle?: string;
  emptyDescription?: string;
}

export function ActivityTimeline({
  entries,
  emptyTitle = "No audit events recorded",
  emptyDescription = "Status transitions, assignments, comments, and log uploads will appear here automatically.",
}: ActivityTimelineProps) {
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={History}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <ol className="relative space-y-4 border-l border-border-subtle pl-5">
      {entries.map((entry) => (
        <li key={entry.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[25px] top-2.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent"
          />
          <div className="rounded-xl border border-border-subtle bg-canvas/55 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <UserAvatar
                  name={entry.actor_name}
                  role={entry.actor_role}
                  size="sm"
                />
                <span className="text-xs font-semibold text-ink">
                  {entry.actor_name}
                </span>
                <StatusBadge role={entry.actor_role} />
                <span className="rounded-md border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-200">
                  {INCIDENT_ACTION_LABELS[entry.action] ?? entry.action}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted">
                <Clock className="h-3 w-3" aria-hidden="true" />
                <span>{formatDateTime(entry.timestamp)}</span>
              </span>
            </div>

            {entry.previous_value || entry.new_value ? (
              <p className="mt-2 break-words text-xs leading-relaxed text-ink-secondary">
                {entry.previous_value ? (
                  <span className="text-ink-muted">
                    {entry.previous_value} →{" "}
                  </span>
                ) : null}
                <span className="text-ink">{entry.new_value ?? ""}</span>
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
