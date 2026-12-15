"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  PowerOff,
  RefreshCw,
  Search,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ApplicationFormModal } from "@/components/operations/ApplicationFormModal";
import {
  EnvironmentBadge,
  HealthStatusBadge,
} from "@/components/operations/StatusBadges";
import { ConfirmActionModal } from "@/components/users/ConfirmActionModal";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/auth-api";
import {
  deactivateApplication,
  fetchApplications,
} from "@/lib/operations-api";
import type {
  Application,
  ApplicationEnvironment,
  HealthStatus,
} from "@/types/operations";

const ENVIRONMENTS: ApplicationEnvironment[] = [
  "Development",
  "Testing",
  "Staging",
  "Production",
];
const HEALTH_STATUSES: HealthStatus[] = ["Healthy", "Degraded", "Down"];
const PAGE_SIZE = 10;

function ApplicationsContent() {
  const { token, user } = useAuth();
  const isAdmin = user?.role === "Administrator";
  const canEditApps = user?.role === "Administrator" || user?.role === "Developer";

  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [envFilter, setEnvFilter] = useState<ApplicationEnvironment | "">("");
  const [healthFilter, setHealthFilter] = useState<HealthStatus | "">("");

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingApp, setEditingApp] = useState<Application | null>(null);
  const [deactivatingApp, setDeactivatingApp] = useState<Application | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);

  const loadApplications = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchApplications(token, {
        page,
        pageSize: PAGE_SIZE,
        search: appliedSearch,
        environment: envFilter,
        healthStatus: healthFilter,
      });
      setApplications(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to load applications."
      );
    } finally {
      setIsLoading(false);
    }
  }, [appliedSearch, envFilter, healthFilter, page, token]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  async function handleConfirmDeactivate() {
    if (!token || !deactivatingApp) return;
    setIsDeactivating(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const updated = await deactivateApplication(token, deactivatingApp.id);
      setApplications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setFeedbackMessage(`Deactivated application "${updated.name}".`);
      setDeactivatingApp(null);
    } catch (error) {
      setDeactivatingApp(null);
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to deactivate application."
      );
    } finally {
      setIsDeactivating(false);
    }
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 text-xs font-medium text-indigo-300">
              <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
              Application Portfolio
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-50">
              Applications
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {isAdmin
                ? "Register applications, assign developers and viewers, and monitor manual service health."
                : "Applications assigned to your account for operational visibility and incident tracking."}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadApplications()}
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>

            {isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setEditingApp(null);
                  setModalMode("create");
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New Application</span>
              </button>
            ) : null}
          </div>
        </div>

        {feedbackMessage ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{feedbackMessage}</span>
          </div>
        ) : null}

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
          aria-label="Applications Directory"
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 shadow-lg sm:p-5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-1 items-center gap-2"
            >
              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search applications by name or owner"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name, owner..."
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
              <button
                type="submit"
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700"
              >
                Search
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="env-filter"
                  className="text-xs font-medium text-slate-400"
                >
                  Environment:
                </label>
                <select
                  id="env-filter"
                  value={envFilter}
                  onChange={(e) => {
                    setPage(1);
                    setEnvFilter(e.target.value as ApplicationEnvironment | "");
                  }}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  <option value="">All</option>
                  {ENVIRONMENTS.map((env) => (
                    <option key={env} value={env}>
                      {env}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="health-filter"
                  className="text-xs font-medium text-slate-400"
                >
                  Health:
                </label>
                <select
                  id="health-filter"
                  value={healthFilter}
                  onChange={(e) => {
                    setPage(1);
                    setHealthFilter(e.target.value as HealthStatus | "");
                  }}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  <option value="">All</option>
                  {HEALTH_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
                <span>Loading applications...</span>
              </div>
            ) : applications.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-12 text-center">
                <Boxes className="h-8 w-8 text-slate-600" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  No applications found
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {isAdmin
                    ? "Create an application or adjust your filters."
                    : "You do not have any matching applications assigned to your account."}
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-3 py-3">Application</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3">Environment</th>
                    <th className="px-3 py-3">Health</th>
                    <th className="px-3 py-3">State</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {applications.map((app) => (
                    <tr
                      key={app.id}
                      className="transition-colors duration-150 hover:bg-slate-800/30"
                    >
                      <td className="px-3 py-3.5">
                        <Link
                          href={`/dashboard/applications/${app.id}`}
                          className="cursor-pointer font-semibold text-indigo-300 transition-colors duration-150 hover:text-indigo-200"
                        >
                          {app.name}
                        </Link>
                        <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-slate-400">
                          {app.description}
                        </p>
                      </td>

                      <td className="px-3 py-3.5 text-xs text-slate-200">
                        {app.owner}
                      </td>

                      <td className="px-3 py-3.5">
                        <EnvironmentBadge environment={app.environment} />
                      </td>

                      <td className="px-3 py-3.5">
                        <HealthStatusBadge status={app.health_status} />
                      </td>

                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            app.is_active
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-slate-700 bg-slate-800 text-slate-400"
                          }`}
                        >
                          {app.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Link
                            href={`/dashboard/applications/${app.id}`}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700"
                          >
                            <span>Details</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>

                          {canEditApps && app.is_active ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingApp(app);
                                setModalMode("edit");
                              }}
                              aria-label={`Edit ${app.name}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-800"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                          ) : null}

                          {isAdmin && app.is_active ? (
                            <button
                              type="button"
                              onClick={() => setDeactivatingApp(app)}
                              aria-label={`Deactivate ${app.name}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition-colors duration-200 hover:bg-rose-500/20"
                            >
                              <PowerOff className="h-3 w-3" aria-hidden="true" />
                              <span>Deactivate</span>
                            </button>
                          ) : null}
                        </div>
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
                ({total} {total === 1 ? "application" : "applications"})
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

      {token && user && modalMode ? (
        <ApplicationFormModal
          open={true}
          mode={modalMode}
          token={token}
          userRole={user.role}
          initialApplication={editingApp}
          onClose={() => setModalMode(null)}
          onSuccess={(saved) => {
            setModalMode(null);
            setFeedbackMessage(
              modalMode === "create"
                ? `Application "${saved.name}" created.`
                : `Application "${saved.name}" updated.`
            );
            void loadApplications();
          }}
        />
      ) : null}

      <ConfirmActionModal
        open={deactivatingApp !== null}
        title="Confirm Application Deactivation"
        description={
          deactivatingApp
            ? `Soft-deactivate "${deactivatingApp.name}" (${deactivatingApp.environment})? Existing incidents and services are preserved, but new services or incidents cannot be created.`
            : ""
        }
        confirmLabel="Deactivate Application"
        variant="danger"
        isSubmitting={isDeactivating}
        onConfirm={() => void handleConfirmDeactivate()}
        onCancel={() => {
          if (!isDeactivating) setDeactivatingApp(null);
        }}
      />
    </DashboardShell>
  );
}

export default function ApplicationsPage() {
  return (
    <ProtectedRoute>
      <ApplicationsContent />
    </ProtectedRoute>
  );
}
