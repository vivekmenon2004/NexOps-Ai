import { DashboardPanel } from "@/components/dashboard/DashboardPanel";
import { formatDuration } from "@/lib/formatters";
import type { AnalyticsOverview } from "@/types/analytics";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-medium tabular-nums text-ink">
        {value}
      </dd>
    </div>
  );
}

interface ResolutionPanelProps {
  query: {
    data: AnalyticsOverview | null;
    error: string | null;
    isLoading: boolean;
    retry: () => void;
  };
  className?: string;
}

/** Resolution metrics plus the role-specific summary the backend returned, if any. */
export function ResolutionPanel({ query, className }: ResolutionPanelProps) {
  return (
    <DashboardPanel
      title="Resolution"
      description="From creation to resolution"
      className={className}
      query={query}
    >
      {({ resolution, my_workload: workload, users }) => (
        <div className="space-y-5">
          <div>
            <p className="text-xs text-ink-muted">Average resolution time</p>
            <p className="mt-1 font-mono text-[28px] font-medium leading-tight tabular-nums text-ink">
              {resolution.average_resolution_seconds === null
                ? "—"
                : formatDuration(resolution.average_resolution_seconds)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {resolution.sample_size === 0
                ? "No resolved incidents to measure yet"
                : `Based on ${resolution.sample_size} resolved ${
                    resolution.sample_size === 1 ? "incident" : "incidents"
                  }`}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-3 border-t border-border-subtle pt-4">
            <Stat label="Resolved or closed" value={resolution.resolved_count} />
            <Stat label="Unresolved" value={resolution.unresolved_count} />
          </dl>
          {workload ? (
            <div className="border-t border-border-subtle pt-4">
              <h3 className="text-xs font-medium text-ink">Assigned to me</h3>
              <dl className="mt-3 grid grid-cols-3 gap-3">
                <Stat label="Open" value={workload.open} />
                <Stat label="Investigating" value={workload.investigating} />
                <Stat label="Critical" value={workload.critical} />
              </dl>
            </div>
          ) : null}
          {users ? (
            <div className="border-t border-border-subtle pt-4">
              <h3 className="text-xs font-medium text-ink">
                User accounts{" "}
                <span className="font-normal text-ink-muted">
                  ({users.active} of {users.total} active)
                </span>
              </h3>
              <dl className="mt-3 grid grid-cols-3 gap-3">
                <Stat label="Admins" value={users.administrators} />
                <Stat label="Developers" value={users.developers} />
                <Stat label="Viewers" value={users.viewers} />
              </dl>
            </div>
          ) : null}
        </div>
      )}
    </DashboardPanel>
  );
}
