"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Boxes,
  ExternalLink,
  GitBranch,
  Pencil,
  Plus,
  PowerOff,
  RefreshCw,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ApplicationFormModal } from "@/components/operations/ApplicationFormModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import {
  AccountStatusBadge,
  EnvironmentBadge,
  HealthStatusBadge,
} from "@/components/ui/StatusBadge";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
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
  const { showToast } = useToast();
  const isAdmin = user?.role === "Administrator";
  const canEditApps =
    user?.role === "Administrator" || user?.role === "Developer";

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

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingApp, setEditingApp] = useState<Application | null>(null);
  const [deactivatingApp, setDeactivatingApp] = useState<Application | null>(
    null
  );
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
    try {
      const updated = await deactivateApplication(token, deactivatingApp.id);
      setApplications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      showToast(`Deactivated application "${updated.name}".`, "success");
      setDeactivatingApp(null);
    } catch (error) {
      setDeactivatingApp(null);
      showToast(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to deactivate application.",
        "error"
      );
    } finally {
      setIsDeactivating(false);
    }
  }

  const columns: DataTableColumn<Application>[] = [
    {
      key: "application",
      header: "Application",
      render: (app) => (
        <div className="min-w-0">
          <Link
            href={`/dashboard/applications/${app.id}`}
            className="cursor-pointer font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {app.name}
          </Link>
          <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-ink-muted">
            {app.description}
          </p>
        </div>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      render: (app) => (
        <span className="text-xs font-medium text-ink-secondary">
          {app.owner}
        </span>
      ),
    },
    {
      key: "environment",
      header: "Environment",
      render: (app) => <EnvironmentBadge environment={app.environment} />,
    },
    {
      key: "health",
      header: "Health",
      render: (app) => <HealthStatusBadge status={app.health_status} />,
    },
    {
      key: "repository",
      header: "Repository",
      render: (app) =>
        app.repository_url ? (
          <a
            href={app.repository_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-[160px] cursor-pointer items-center gap-1 truncate font-mono text-xs text-ink-secondary hover:text-accent"
          >
            <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Repo</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-xs text-ink-muted">—</span>
        ),
    },
    {
      key: "status",
      header: "State",
      render: (app) => <AccountStatusBadge isActive={app.is_active} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (app) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Link
            href={`/dashboard/applications/${app.id}`}
            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-border-subtle bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink"
          >
            <span>Open</span>
          </Link>

          {canEditApps && app.is_active ? (
            <button
              type="button"
              onClick={() => {
                setEditingApp(app);
                setModalMode("edit");
              }}
              aria-label={`Edit ${app.name}`}
              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink"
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
              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-200 transition-colors duration-150 hover:bg-rose-500/20"
            >
              <PowerOff className="h-3 w-3" aria-hidden="true" />
              <span>Deactivate</span>
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Applications" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          title="Applications"
          description={
            isAdmin
              ? "Register enterprise applications, assign team members, and maintain manual health states"
              : "Applications assigned to your account for operational visibility and incident reporting"
          }
          badge={
            <span className="font-mono text-xs text-ink-muted">
              {total} {total === 1 ? "application" : "applications"}
            </span>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => void loadApplications()}
                disabled={isLoading}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink disabled:opacity-60"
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
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>New Application</span>
                </button>
              ) : null}
            </>
          }
        />

        {errorMessage ? (
          <ErrorState
            message={errorMessage}
            onRetry={() => void loadApplications()}
          />
        ) : null}

        <section
          aria-label="Applications Directory"
          className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-1 items-center gap-2"
            >
              <SearchInput
                ariaLabel="Search applications by name or owner"
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setAppliedSearch("");
                  setPage(1);
                }}
                placeholder="Search application or owner"
                className="flex-1 sm:max-w-xs"
              />
              <button
                type="submit"
                className="h-10 cursor-pointer rounded-lg border border-border-subtle bg-surface-elevated px-3.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink"
              >
                Search
              </button>
            </form>

            <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
              <FilterDropdown
                id="env-filter"
                label="Environment"
                value={envFilter}
                allLabel="All environments"
                options={ENVIRONMENTS.map((env) => ({
                  label: env,
                  value: env,
                }))}
                onChange={(val) => {
                  setPage(1);
                  setEnvFilter(val as ApplicationEnvironment | "");
                }}
                className="sm:w-40"
              />

              <FilterDropdown
                id="health-filter"
                label="Health"
                value={healthFilter}
                allLabel="All health states"
                options={HEALTH_STATUSES.map((st) => ({
                  label: st,
                  value: st,
                }))}
                onChange={(val) => {
                  setPage(1);
                  setHealthFilter(val as HealthStatus | "");
                }}
                className="sm:w-40"
              />
            </div>
          </div>

          <DataTable
            columns={columns}
            rows={applications}
            getRowKey={(app) => app.id}
            isLoading={isLoading}
            minWidthClass="min-w-[820px]"
            emptyState={
              <EmptyState
                icon={Boxes}
                title="No applications found"
                description={
                  isAdmin
                    ? "Register an application or adjust your active filters."
                    : "You do not have any matching applications assigned to your account."
                }
                action={
                  isAdmin ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingApp(null);
                        setModalMode("create");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-white"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>New Application</span>
                    </button>
                  ) : undefined
                }
              />
            }
          />

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={total}
            itemLabel={total === 1 ? "application" : "applications"}
            isLoading={isLoading}
            onPageChange={setPage}
          />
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
            showToast(
              modalMode === "create"
                ? `Application "${saved.name}" created.`
                : `Application "${saved.name}" updated.`,
              "success"
            );
            void loadApplications();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deactivatingApp !== null}
        title="Confirm Application Deactivation"
        description={
          deactivatingApp
            ? `Soft-deactivate "${deactivatingApp.name}" (${deactivatingApp.environment})? Existing incidents and services remain preserved, while new services and incidents are blocked.`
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
