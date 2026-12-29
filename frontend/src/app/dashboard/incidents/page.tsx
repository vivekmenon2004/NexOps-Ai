"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertOctagon, Plus, RefreshCw, RotateCcw } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { IncidentStatusBadge } from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, fetchUsers } from "@/lib/auth-api";
import { formatDate } from "@/lib/formatters";
import {
  fetchApplicationAssignments,
  fetchApplications,
  fetchIncidents,
} from "@/lib/operations-api";
import type {
  Application,
  Incident,
  IncidentSeverity,
  IncidentStatus,
} from "@/types/operations";

const SEVERITIES: IncidentSeverity[] = ["Critical", "High", "Medium", "Low"];
const STATUSES: IncidentStatus[] = [
  "Open",
  "Investigating",
  "Resolved",
  "Closed",
];
const PAGE_SIZE = 10;

type SortField =
  | "created_at"
  | "updated_at"
  | "severity"
  | "status"
  | "incident_number";

interface DeveloperOption {
  value: string;
  label: string;
}

function isValidStatus(value: string | null): value is IncidentStatus {
  return value !== null && STATUSES.includes(value as IncidentStatus);
}

function isValidSeverity(value: string | null): value is IncidentSeverity {
  return value !== null && SEVERITIES.includes(value as IncidentSeverity);
}

function toDateParam(value: string | null): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : "";
}

function IncidentsListContent() {
  const searchParams = useSearchParams();
  const initialAppId = searchParams.get("applicationId") ?? "";
  const rawStatus = searchParams.get("status");
  const rawSeverity = searchParams.get("severity");
  const initialAssignedTo = searchParams.get("assignedTo") ?? "";

  const { token, user } = useAuth();
  const canCreateIncident =
    user?.role === "Administrator" || user?.role === "Developer";

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [developerOptions, setDeveloperOptions] = useState<DeveloperOption[]>(
    []
  );
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [applicationFilter, setApplicationFilter] = useState(initialAppId);
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | "">(
    isValidStatus(rawStatus) ? rawStatus : ""
  );
  const [severityFilter, setSeverityFilter] = useState<IncidentSeverity | "">(
    isValidSeverity(rawSeverity) ? rawSeverity : ""
  );
  const [assignedToFilter, setAssignedToFilter] = useState(initialAssignedTo);
  const [categoryInput, setCategoryInput] = useState("");
  const [appliedCategory, setAppliedCategory] = useState("");
  const [createdFrom, setCreatedFrom] = useState(
    toDateParam(searchParams.get("createdFrom"))
  );
  const [createdTo, setCreatedTo] = useState(
    toDateParam(searchParams.get("createdTo"))
  );
  const [sortBy, setSortBy] = useState<SortField>("created_at");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Debounce text filters so typing feels responsive while remaining server-filtered.
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed !== appliedSearch) {
        setPage(1);
        setAppliedSearch(trimmed);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [appliedSearch, searchInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = categoryInput.trim();
      if (trimmed !== appliedCategory) {
        setPage(1);
        setAppliedCategory(trimmed);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [appliedCategory, categoryInput]);

  useEffect(() => {
    if (!token || !user) return;

    let cancelled = false;

    async function loadFilterMetadata() {
      if (!token || !user) return;
      try {
        const appsRes = await fetchApplications(token, {
          page: 1,
          pageSize: 100,
        });
        if (cancelled) return;
        setApplications(appsRes.items);

        if (user.role === "Administrator") {
          const usersRes = await fetchUsers(token, { page: 1, pageSize: 100 });
          if (cancelled) return;
          const devs = usersRes.items
            .filter((u) => u.role === "Developer")
            .sort((a, b) => a.full_name.localeCompare(b.full_name))
            .map((u) => ({
              value: u.id,
              label: u.is_active ? u.full_name : `${u.full_name} (Inactive)`,
            }));
          setDeveloperOptions(devs);
          return;
        }

        const assignmentResults = await Promise.allSettled(
          appsRes.items
            .slice(0, 25)
            .map((app) => fetchApplicationAssignments(token, app.id))
        );
        if (cancelled) return;

        const devMap = new Map<string, DeveloperOption>();
        for (const result of assignmentResults) {
          if (result.status !== "fulfilled") continue;
          for (const assignment of result.value) {
            if (assignment.user_role !== "Developer") continue;
            if (!devMap.has(assignment.user_id)) {
              devMap.set(assignment.user_id, {
                value: assignment.user_id,
                label:
                  assignment.user_id === user.id
                    ? `${assignment.user_full_name} (Me)`
                    : assignment.user_full_name,
              });
            }
          }
        }
        if (user.role === "Developer" && !devMap.has(user.id)) {
          devMap.set(user.id, {
            value: user.id,
            label: `${user.full_name} (Me)`,
          });
        }
        setDeveloperOptions(
          Array.from(devMap.values()).sort((a, b) =>
            a.label.localeCompare(b.label)
          )
        );
      } catch {
        // Filter dropdown options gracefully degrade if metadata fails; incident list surfaces errors.
      }
    }

    void loadFilterMetadata();
    return () => {
      cancelled = true;
    };
  }, [token, user]);

  const loadIncidents = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetchIncidents(token, {
        page,
        pageSize: PAGE_SIZE,
        search: appliedSearch,
        applicationId: applicationFilter || undefined,
        status: statusFilter,
        severity: severityFilter,
        assignedTo: assignedToFilter || undefined,
        category: appliedCategory || undefined,
        createdFrom: createdFrom
          ? new Date(`${createdFrom}T00:00:00Z`).toISOString()
          : undefined,
        createdTo: createdTo
          ? new Date(`${createdTo}T23:59:59Z`).toISOString()
          : undefined,
        sortBy,
        sortOrder,
      });
      setIncidents(response.items);
      setTotal(response.total);
      setTotalPages(response.total_pages);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to load incidents."
      );
    } finally {
      setIsLoading(false);
    }
  }, [
    applicationFilter,
    appliedCategory,
    appliedSearch,
    assignedToFilter,
    createdFrom,
    createdTo,
    page,
    severityFilter,
    sortBy,
    sortOrder,
    statusFilter,
    token,
  ]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
    setAppliedCategory(categoryInput.trim());
  }

  function handleResetFilters() {
    setSearchInput("");
    setAppliedSearch("");
    setApplicationFilter("");
    setStatusFilter("");
    setSeverityFilter("");
    setAssignedToFilter("");
    setCategoryInput("");
    setAppliedCategory("");
    setCreatedFrom("");
    setCreatedTo("");
    setSortBy("created_at");
    setSortOrder("desc");
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    appliedSearch ||
      applicationFilter ||
      statusFilter ||
      severityFilter ||
      assignedToFilter ||
      appliedCategory ||
      createdFrom ||
      createdTo ||
      sortBy !== "created_at" ||
      sortOrder !== "desc"
  );

  const columns = useMemo<DataTableColumn<Incident>[]>(
    () => [
      {
        key: "incident_number",
        header: "Incident",
        render: (inc) => (
          <Link
            href={`/dashboard/incidents/${inc.id}`}
            className="inline-flex cursor-pointer items-center font-mono text-xs font-medium text-accent transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {inc.incident_number}
          </Link>
        ),
      },
      {
        key: "title",
        header: "Summary",
        render: (inc) => (
          <div className="max-w-sm">
            <Link
              href={`/dashboard/incidents/${inc.id}`}
              className="line-clamp-1 cursor-pointer text-sm font-semibold text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {inc.title}
            </Link>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {inc.category}
              {inc.service_name ? ` · ${inc.service_name}` : ""}
            </p>
          </div>
        ),
      },
      {
        key: "application",
        header: "Application",
        render: (inc) => (
          <Link
            href={`/dashboard/applications/${inc.application_id}`}
            className="cursor-pointer text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {inc.application_name}
          </Link>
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
        header: "Assigned Developer",
        render: (inc) =>
          inc.assignee ? (
            <div className="flex items-center gap-2">
              <UserAvatar
                name={inc.assignee.full_name}
                role="Developer"
                size="sm"
              />
              <span className="truncate text-xs font-medium text-ink-secondary">
                {inc.assignee.full_name}
              </span>
            </div>
          ) : (
            <span className="text-xs text-ink-muted">Unassigned</span>
          ),
      },
      {
        key: "created_at",
        header: "Created",
        align: "right",
        render: (inc) => (
          <span className="font-mono text-xs text-ink-muted">
            {formatDate(inc.created_at)}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Incidents" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          title="Incidents"
          description="Track, triage, assign, and resolve operational incidents across your authorized applications"
          badge={
            <span className="font-mono text-xs text-ink-muted">
              {total} {total === 1 ? "incident" : "incidents"}
            </span>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => void loadIncidents()}
                disabled={isLoading}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>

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

        <section
          aria-label="Incident Search and Filters"
          className="rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
        >
          <form onSubmit={handleSearchSubmit} className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <SearchInput
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setAppliedSearch("");
                  setPage(1);
                }}
                ariaLabel="Search incidents by number or title"
                placeholder="Search incident ID or title"
                className="flex-1"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-lg border border-border-subtle bg-surface-elevated px-4 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Search
                </button>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-canvas/70 px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FilterDropdown
                id="filter-application"
                label="Application"
                value={applicationFilter}
                allLabel="All applications"
                options={applications.map((app) => ({
                  value: app.id,
                  label: app.name,
                }))}
                onChange={(val) => {
                  setApplicationFilter(val);
                  setPage(1);
                }}
              />

              <FilterDropdown
                id="filter-status"
                label="Status"
                value={statusFilter}
                allLabel="All statuses"
                options={STATUSES.map((s) => ({ value: s, label: s }))}
                onChange={(val) => {
                  setStatusFilter(val as IncidentStatus | "");
                  setPage(1);
                }}
              />

              <FilterDropdown
                id="filter-severity"
                label="Severity"
                value={severityFilter}
                allLabel="All severities"
                options={SEVERITIES.map((sev) => ({ value: sev, label: sev }))}
                onChange={(val) => {
                  setSeverityFilter(val as IncidentSeverity | "");
                  setPage(1);
                }}
              />

              <FilterDropdown
                id="filter-assigned-developer"
                label="Assigned Developer"
                value={assignedToFilter}
                allLabel="All developers"
                options={developerOptions}
                onChange={(val) => {
                  setAssignedToFilter(val);
                  setPage(1);
                }}
              />
            </div>

            <div className="grid gap-3 border-t border-border-subtle pt-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-category"
                  className="text-xs font-medium text-ink-muted"
                >
                  Category
                </label>
                <input
                  id="filter-category"
                  type="text"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  placeholder="Availability, Database..."
                  className="h-9 w-full rounded-lg border border-border-subtle bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted/75 transition-colors duration-150 focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-accent/35"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-created-from"
                  className="text-xs font-medium text-ink-muted"
                >
                  Created from
                </label>
                <input
                  id="filter-created-from"
                  type="date"
                  value={createdFrom}
                  onChange={(e) => {
                    setCreatedFrom(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-border-subtle bg-canvas px-3 text-xs text-ink transition-colors duration-150 focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-accent/35"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-created-to"
                  className="text-xs font-medium text-ink-muted"
                >
                  Created to
                </label>
                <input
                  id="filter-created-to"
                  type="date"
                  value={createdTo}
                  onChange={(e) => {
                    setCreatedTo(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-border-subtle bg-canvas px-3 text-xs text-ink transition-colors duration-150 focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-accent/35"
                />
              </div>

              <FilterDropdown
                id="sort-incidents"
                label="Sort order"
                value={`${sortBy}:${sortOrder}`}
                options={[
                  { value: "created_at:desc", label: "Newest first" },
                  { value: "created_at:asc", label: "Oldest first" },
                  { value: "severity:desc", label: "Highest severity" },
                  { value: "severity:asc", label: "Lowest severity" },
                  { value: "status:asc", label: "Status (A-Z)" },
                  {
                    value: "incident_number:desc",
                    label: "Incident # (Desc)",
                  },
                ]}
                onChange={(val) => {
                  const [col, ord] = val.split(":");
                  if (
                    col === "created_at" ||
                    col === "updated_at" ||
                    col === "severity" ||
                    col === "status" ||
                    col === "incident_number"
                  ) {
                    setSortBy(col);
                  }
                  if (ord === "asc" || ord === "desc") {
                    setSortOrder(ord);
                  }
                  setPage(1);
                }}
              />
            </div>
          </form>
        </section>

        {errorMessage ? (
          <ErrorState
            title="Unable to load incidents"
            message={errorMessage}
            onRetry={() => void loadIncidents()}
          />
        ) : (
          <section
            aria-label="Incident Records"
            className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
          >
            <DataTable
              columns={columns}
              rows={incidents}
              getRowKey={(inc) => inc.id}
              isLoading={isLoading}
              minWidthClass="min-w-[860px]"
              emptyState={
                <EmptyState
                  icon={AlertOctagon}
                  title={
                    hasActiveFilters
                      ? "No incidents match your filters"
                      : "No incidents recorded yet"
                  }
                  description={
                    hasActiveFilters
                      ? "Adjust or reset your active filters to view authorized incidents."
                      : "Incidents reported against your authorized applications will appear in this queue."
                  }
                  action={
                    hasActiveFilters ? (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reset Filters</span>
                      </button>
                    ) : canCreateIncident ? (
                      <Link
                        href="/dashboard/incidents/new"
                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Report first incident</span>
                      </Link>
                    ) : null
                  }
                />
              }
            />

            <Pagination
              page={page}
              totalPages={totalPages}
              totalItems={total}
              itemLabel={total === 1 ? "incident" : "incidents"}
              isLoading={isLoading}
              onPageChange={setPage}
            />
          </section>
        )}
      </div>
    </DashboardShell>
  );
}

export default function IncidentsPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <DashboardShell
            breadcrumbs={[
              { label: "Overview", href: "/dashboard" },
              { label: "Incidents" },
            ]}
          >
            <div className="rounded-xl border border-border-subtle bg-surface/80 p-8 text-center text-sm text-ink-muted">
              Loading incidents queue...
            </div>
          </DashboardShell>
        }
      >
        <IncidentsListContent />
      </Suspense>
    </ProtectedRoute>
  );
}
