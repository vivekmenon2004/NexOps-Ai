"use client";

import { RotateCcw } from "lucide-react";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import type { AnalyticsQuery } from "@/types/analytics";
import type {
  Application,
  IncidentSeverity,
  IncidentStatus,
} from "@/types/operations";

type RangePreset = "all" | "7" | "30" | "90" | "custom";

export interface DashboardFilterState {
  range: RangePreset;
  dateFrom: string;
  dateTo: string;
  applicationId: string;
  severity: IncidentSeverity | "";
  status: IncidentStatus | "";
  assignedToMe: boolean;
}

export const DEFAULT_DASHBOARD_FILTERS: DashboardFilterState = {
  range: "all",
  dateFrom: "",
  dateTo: "",
  applicationId: "",
  severity: "",
  status: "",
  assignedToMe: false,
};

const RANGE_OPTIONS: { value: RangePreset; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "custom", label: "Custom range" },
];
const SEVERITIES: IncidentSeverity[] = ["Critical", "High", "Medium", "Low"];
const STATUSES: IncidentStatus[] = [
  "Open",
  "Investigating",
  "Resolved",
  "Closed",
];
const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST_DATE = "2000-01-01";
const LATEST_DATE = "2100-12-31";

function toUtcDay(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/** Date inputs emit years such as 0002 while the user is still typing. */
function completeDate(value: string): string | undefined {
  return value >= EARLIEST_DATE && value <= LATEST_DATE ? value : undefined;
}

export function toAnalyticsQuery(filters: DashboardFilterState): AnalyticsQuery {
  let dateFrom: string | undefined;
  let dateTo: string | undefined;
  if (filters.range === "custom") {
    dateFrom = completeDate(filters.dateFrom);
    dateTo = completeDate(filters.dateTo);
  } else if (filters.range !== "all") {
    const now = Date.now();
    dateFrom = toUtcDay(now - (Number(filters.range) - 1) * DAY_MS);
    dateTo = toUtcDay(now);
  }
  return {
    dateFrom,
    dateTo,
    applicationId: filters.applicationId || undefined,
    severity: filters.severity || undefined,
    status: filters.status || undefined,
    assignedToMe: filters.assignedToMe || undefined,
  };
}

interface DashboardFiltersProps {
  filters: DashboardFilterState;
  applications: Application[];
  showAssignment: boolean;
  onChange: (filters: DashboardFilterState) => void;
}

export function DashboardFilters({
  filters,
  applications,
  showAssignment,
  onChange,
}: DashboardFiltersProps) {
  const isDefault = Object.entries(DEFAULT_DASHBOARD_FILTERS).every(
    ([key, value]) => filters[key as keyof DashboardFilterState] === value
  );

  function update(changes: Partial<DashboardFilterState>) {
    onChange({ ...filters, ...changes });
  }

  /** Keeps a custom range valid by moving the other end when the two would cross. */
  function updateDate(field: "dateFrom" | "dateTo", value: string) {
    const other = field === "dateFrom" ? "dateTo" : "dateFrom";
    const crosses =
      completeDate(value) !== undefined &&
      filters[other] !== "" &&
      (field === "dateFrom" ? value > filters[other] : value < filters[other]);
    update({ [field]: value, ...(crosses ? { [other]: value } : {}) });
  }

  const dateInputClass =
    "h-9 w-full rounded-lg border border-border-subtle bg-canvas px-3 text-xs text-ink transition-colors duration-150 focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-accent/35";

  return (
    <section
      aria-label="Dashboard filters"
      className="rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <FilterDropdown
          id="dashboard-range"
          label="Date range"
          value={filters.range}
          options={RANGE_OPTIONS}
          onChange={(value) => update({ range: value as RangePreset })}
        />
        {filters.range === "custom" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="dashboard-from"
                className="text-xs font-medium text-ink-muted"
              >
                From
              </label>
              <input
                id="dashboard-from"
                type="date"
                min={EARLIEST_DATE}
                max={LATEST_DATE}
                value={filters.dateFrom}
                onChange={(e) => updateDate("dateFrom", e.target.value)}
                className={dateInputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="dashboard-to"
                className="text-xs font-medium text-ink-muted"
              >
                To
              </label>
              <input
                id="dashboard-to"
                type="date"
                min={EARLIEST_DATE}
                max={LATEST_DATE}
                value={filters.dateTo}
                onChange={(e) => updateDate("dateTo", e.target.value)}
                className={dateInputClass}
              />
            </div>
          </>
        ) : null}
        <FilterDropdown
          id="dashboard-application"
          label="Application"
          value={filters.applicationId}
          allLabel="All applications"
          options={applications.map((app) => ({
            value: app.id,
            label: `${app.name} (${app.environment}${
              app.is_active ? "" : ", inactive"
            })`,
          }))}
          onChange={(applicationId) => update({ applicationId })}
        />
        <FilterDropdown
          id="dashboard-severity"
          label="Severity"
          value={filters.severity}
          allLabel="All severities"
          options={SEVERITIES.map((s) => ({ value: s, label: s }))}
          onChange={(value) =>
            update({ severity: value as IncidentSeverity | "" })
          }
        />
        <FilterDropdown
          id="dashboard-status"
          label="Status"
          value={filters.status}
          allLabel="All statuses"
          options={STATUSES.map((s) => ({ value: s, label: s }))}
          onChange={(value) => update({ status: value as IncidentStatus | "" })}
        />
        {showAssignment ? (
          <FilterDropdown
            id="dashboard-assignment"
            label="Assignment"
            value={filters.assignedToMe ? "me" : ""}
            allLabel="All incidents"
            options={[{ value: "me", label: "Assigned to me" }]}
            onChange={(value) => update({ assignedToMe: value === "me" })}
          />
        ) : null}
      </div>
      <div className="mt-3 flex min-h-[28px] flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-muted">
          Dates select incidents by creation day, in UTC. Application and service
          totals follow only the application filter.
        </p>
        {!isDefault ? (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_DASHBOARD_FILTERS)}
            className="inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}
