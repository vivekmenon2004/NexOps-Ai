"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  IncidentStatusBadge,
  SeverityBadge,
} from "@/components/operations/StatusBadges";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/auth-api";
import { fetchApplications, fetchIncidents } from "@/lib/operations-api";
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

function IncidentsListContent() {
  const searchParams = useSearchParams();
  const initialAppId = searchParams.get("applicationId") ?? "";

  const { token, user } = useAuth();
  const canCreateIncident =
    user?.role === "Administrator" || user?.role === "Developer";

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [applicationFilter, setApplicationFilter] = useState(initialAppId);
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | "">("");
  const [severityFilter, setSeverityFilter] = useState<IncidentSeverity | "">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [appliedCategory, setAppliedCategory] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [sortBy, setSortBy] = useState<
    "created_at" | "updated_at" | "severity" | "status" | "incident_number"
  >("created_at");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    void fetchApplications(token, { page: 1, pageSize: 100 })
      .then((res) => setApplications(res.items))
      .catch(() => {
        // Applications dropdown stays empty if fetch fails; incident fetch surfaces error.
      });
  }, [token]);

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
    setAppliedCategory(categoryFilter.trim());
  }

  function handleResetFilters() {
    setSearchInput("");
    setAppliedSearch("");
    setApplicationFilter("");
    setStatusFilter("");
    setSeverityFilter("");
    setCategoryFilter("");
    setAppliedCategory("");
    setCreatedFrom("");
    setCreatedTo("");
    setSortBy("created_at");
    setSortOrder("desc");
    setPage(1);
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 text-xs font-medium text-indigo-300">
              <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
              Operational Incident Queue
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-50">
              Incidents
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Track, triage, and resolve incidents scoped to your authorized applications.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadIncidents()}
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-slate-800 disabled:opacity-60"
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
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Incident</span>
              </Link>
            ) : null}
          </div>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <section
          aria-label="Incident Filters and Table"
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 shadow-lg sm:p-5"
        >
          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-4">
              <div className="relative md:col-span-2">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search by incident number or title"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search NEX-INC number or title..."
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div>
                <label htmlFor="filter-category" className="sr-only">
                  Filter by category
                </label>
                <input
                  id="filter-category"
                  type="text"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  placeholder="Filter by category..."
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 cursor-pointer rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors duration-200 hover:bg-slate-700"
                >
                  Apply Search
                </button>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="cursor-pointer rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition-colors duration-200 hover:bg-slate-800"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <label
                  htmlFor="filter-app"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
                >
                  Application
                </label>
                <select
                  id="filter-app"
                  value={applicationFilter}
                  onChange={(e) => {
                    setPage(1);
                    setApplicationFilter(e.target.value);
                  }}
                  className="w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">All Applications</option>
                  {applications.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.name} ({app.environment})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-status"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
                >
                  Status
                </label>
                <select
                  id="filter-status"
                  value={statusFilter}
                  onChange={(e) => {
                    setPage(1);
                    setStatusFilter(e.target.value as IncidentStatus | "");
                  }}
                  className="w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-severity"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
                >
                  Severity
                </label>
                <select
                  id="filter-severity"
                  value={severityFilter}
                  onChange={(e) => {
                    setPage(1);
                    setSeverityFilter(e.target.value as IncidentSeverity | "");
                  }}
                  className="w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">All Severities</option>
                  {SEVERITIES.map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-from"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
                >
                  Created From
                </label>
                <input
                  id="filter-from"
                  type="date"
                  value={createdFrom}
                  onChange={(e) => {
                    setPage(1);
                    setCreatedFrom(e.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="filter-to"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
                >
                  Created To
                </label>
                <input
                  id="filter-to"
                  type="date"
                  value={createdTo}
                  onChange={(e) => {
                    setPage(1);
                    setCreatedTo(e.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sort-incidents"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
                >
                  Sort
                </label>
                <select
                  id="sort-incidents"
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(e) => {
                    const [col, ord] = e.target.value.split(":") as [
                      "created_at" | "updated_at" | "severity" | "status" | "incident_number",
                      "asc" | "desc",
                    ];
                    setSortBy(col);
                    setSortOrder(ord);
                    setPage(1);
                  }}
                  className="w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="created_at:desc">Newest first</option>
                  <option value="created_at:asc">Oldest first</option>
                  <option value="severity:desc">Highest severity</option>
                  <option value="severity:asc">Lowest severity</option>
                  <option value="status:asc">Status (A-Z)</option>
                  <option value="incident_number:desc">Incident # (Desc)</option>
                </select>
              </div>
            </div>
          </form>

          <div className="mt-5 overflow-x-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
                <span>Loading incidents...</span>
              </div>
            ) : incidents.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-12 text-center">
                <AlertOctagon className="h-8 w-8 text-slate-600" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  No matching incidents
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Try adjusting your search filters or report a new incident.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-3 py-3">Incident #</th>
                    <th className="px-3 py-3">Title</th>
                    <th className="px-3 py-3">Application</th>
                    <th className="px-3 py-3">Severity</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Assigned Developer</th>
                    <th className="px-3 py-3 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {incidents.map((inc) => (
                    <tr
                      key={inc.id}
                      className="transition-colors duration-150 hover:bg-slate-800/30"
                    >
                      <td className="px-3 py-3.5 font-mono text-xs text-indigo-300">
                        <Link
                          href={`/dashboard/incidents/${inc.id}`}
                          className="cursor-pointer hover:underline"
                        >
                          {inc.incident_number}
                        </Link>
                      </td>
                      <td className="px-3 py-3.5">
                        <Link
                          href={`/dashboard/incidents/${inc.id}`}
                          className="cursor-pointer font-semibold text-slate-100 transition-colors duration-150 hover:text-indigo-300"
                        >
                          {inc.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {inc.category}
                          {inc.service_name ? ` · ${inc.service_name}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 text-xs text-slate-200">
                        <Link
                          href={`/dashboard/applications/${inc.application_id}`}
                          className="cursor-pointer text-slate-300 hover:text-indigo-300"
                        >
                          {inc.application_name}
                        </Link>
                      </td>
                      <td className="px-3 py-3.5">
                        <SeverityBadge severity={inc.severity} />
                      </td>
                      <td className="px-3 py-3.5">
                        <IncidentStatusBadge status={inc.status} />
                      </td>
                      <td className="px-3 py-3.5 text-xs text-slate-300">
                        {inc.assignee ? (
                          <span>{inc.assignee.full_name}</span>
                        ) : (
                          <span className="text-slate-500">Unassigned</span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs text-slate-400">
                        {new Date(inc.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {total > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
              <span>
                Showing page <strong className="text-slate-200">{page}</strong> of{" "}
                <strong className="text-slate-200">{Math.max(totalPages, 1)}</strong>{" "}
                ({total} {total === 1 ? "incident" : "incidents"})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={page <= 1 || isLoading}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPage((prev) =>
                      totalPages > 0 ? Math.min(totalPages, prev + 1) : prev
                    )
                  }
                  disabled={page >= totalPages || isLoading}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </DashboardShell>
  );
}

export default function IncidentsPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-slate-950">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" aria-hidden="true" />
          </div>
        }
      >
        <IncidentsListContent />
      </Suspense>
    </ProtectedRoute>
  );
}
