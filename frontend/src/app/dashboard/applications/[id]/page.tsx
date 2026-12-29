"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertOctagon,
  ArrowLeft,
  ExternalLink,
  GitBranch,
  Layers,
  Pencil,
  Plus,
  PowerOff,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ApplicationFormModal } from "@/components/operations/ApplicationFormModal";
import { ServiceFormModal } from "@/components/operations/ServiceFormModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import {
  AccountStatusBadge,
  EnvironmentBadge,
  HealthStatusBadge,
  IncidentStatusBadge,
  ServiceTypeBadge,
  StatusBadge,
} from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { ApiRequestError, fetchUsers } from "@/lib/auth-api";
import { formatDate, formatDateTime } from "@/lib/formatters";
import {
  assignUserToApplication,
  deactivateService,
  fetchApplication,
  fetchApplicationAssignments,
  fetchApplicationServices,
  fetchIncidents,
  removeUserFromApplication,
  updateApplicationHealth,
} from "@/lib/operations-api";
import type { UserProfile } from "@/types/auth";
import type {
  Application,
  ApplicationAssignment,
  ApplicationService,
  HealthStatus,
  Incident,
} from "@/types/operations";

const HEALTH_STATUSES: HealthStatus[] = ["Healthy", "Degraded", "Down"];
type DetailTab = "services" | "assignments" | "incidents";

function ApplicationDetailContent() {
  const params = useParams<{ id: string }>();
  const applicationId = params.id;
  const { token, user } = useAuth();
  const { showToast } = useToast();

  const isAdmin = user?.role === "Administrator";
  const canWrite =
    user?.role === "Administrator" || user?.role === "Developer";

  const [application, setApplication] = useState<Application | null>(null);
  const [assignments, setAssignments] = useState<ApplicationAssignment[]>([]);
  const [services, setServices] = useState<ApplicationService[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [availableUsers, setAvailableUsers] = useState<UserProfile[]>([]);

  const [activeTab, setActiveTab] = useState<DetailTab>("services");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [editAppOpen, setEditAppOpen] = useState(false);
  const [serviceModalMode, setServiceModalMode] = useState<
    "create" | "edit" | null
  >(null);
  const [editingService, setEditingService] =
    useState<ApplicationService | null>(null);

  const [removingAssignment, setRemovingAssignment] =
    useState<ApplicationAssignment | null>(null);
  const [deactivatingService, setDeactivatingService] =
    useState<ApplicationService | null>(null);
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    if (!token || !applicationId) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [appData, assignData, svcData, incData] = await Promise.all([
        fetchApplication(token, applicationId),
        fetchApplicationAssignments(token, applicationId),
        fetchApplicationServices(token, applicationId, true),
        fetchIncidents(token, {
          applicationId,
          page: 1,
          pageSize: 15,
          sortBy: "created_at",
          sortOrder: "desc",
        }),
      ]);
      setApplication(appData);
      setAssignments(assignData);
      setServices(svcData);
      setIncidents(incData.items);

      if (user?.role === "Administrator") {
        const usersResp = await fetchUsers(token, { page: 1, pageSize: 100 });
        setAvailableUsers(
          usersResp.items.filter(
            (u) =>
              u.is_active && (u.role === "Developer" || u.role === "Viewer")
          )
        );
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to load application details."
      );
    } finally {
      setIsLoading(false);
    }
  }, [applicationId, token, user?.role]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleHealthChange(nextHealth: HealthStatus) {
    if (!token || !application) return;
    try {
      const updated = await updateApplicationHealth(
        token,
        application.id,
        nextHealth
      );
      setApplication(updated);
      showToast(`Health status updated to ${updated.health_status}.`, "success");
    } catch (error) {
      showToast(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to update application health status.",
        "error"
      );
    }
  }

  async function handleAssignUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !application || !selectedUserId) return;
    setIsAssigning(true);
    try {
      const created = await assignUserToApplication(
        token,
        application.id,
        selectedUserId
      );
      setAssignments((prev) => [created, ...prev]);
      setSelectedUserId("");
      showToast(
        `Assigned ${created.user_full_name} to ${application.name}.`,
        "success"
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to assign user.",
        "error"
      );
    } finally {
      setIsAssigning(false);
    }
  }

  async function handleConfirmModalAction() {
    if (!token || !application) return;
    setIsConfirmSubmitting(true);
    try {
      if (removingAssignment) {
        await removeUserFromApplication(
          token,
          application.id,
          removingAssignment.user_id
        );
        setAssignments((prev) =>
          prev.filter((a) => a.id !== removingAssignment.id)
        );
        showToast(
          `Removed ${removingAssignment.user_full_name} from ${application.name}.`,
          "success"
        );
        setRemovingAssignment(null);
      } else if (deactivatingService) {
        const updated = await deactivateService(token, deactivatingService.id);
        setServices((prev) =>
          prev.map((s) => (s.id === updated.id ? updated : s))
        );
        showToast(`Deactivated service "${updated.name}".`, "success");
        setDeactivatingService(null);
      }
    } catch (error) {
      setRemovingAssignment(null);
      setDeactivatingService(null);
      showToast(
        error instanceof ApiRequestError
          ? error.message
          : "Action failed. Please try again.",
        "error"
      );
    } finally {
      setIsConfirmSubmitting(false);
    }
  }

  const assignedUserIds = new Set(assignments.map((a) => a.user_id));
  const unassignedCandidates = availableUsers.filter(
    (u) => !assignedUserIds.has(u.id)
  );

  const incidentColumns: DataTableColumn<Incident>[] = [
    {
      key: "number",
      header: "Incident",
      render: (inc) => (
        <Link
          href={`/dashboard/incidents/${inc.id}`}
          className="cursor-pointer font-mono text-xs font-medium text-accent hover:underline"
        >
          {inc.incident_number}
        </Link>
      ),
    },
    {
      key: "title",
      header: "Title",
      render: (inc) => (
        <div className="min-w-0">
          <Link
            href={`/dashboard/incidents/${inc.id}`}
            className="line-clamp-1 cursor-pointer font-medium text-ink hover:text-accent"
          >
            {inc.title}
          </Link>
          <p className="text-xs text-ink-muted">
            {inc.category}
            {inc.service_name ? ` · ${inc.service_name}` : ""}
          </p>
        </div>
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
      key: "created",
      header: "Reported",
      align: "right",
      render: (inc) => (
        <span className="font-mono text-xs text-ink-muted">
          {formatDate(inc.created_at)}
        </span>
      ),
    },
  ];

  const tabs: { id: DetailTab; label: string; count: number; icon: typeof Layers }[] = [
    {
      id: "services",
      label: "Services",
      count: services.length,
      icon: Layers,
    },
    {
      id: "assignments",
      label: "Assigned Users",
      count: assignments.length,
      icon: Users,
    },
    {
      id: "incidents",
      label: "Related Incidents",
      count: incidents.length,
      icon: AlertOctagon,
    },
  ];

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Applications", href: "/dashboard/applications" },
        { label: application?.name ?? "Application Details" },
      ]}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/dashboard/applications"
            className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-muted transition-colors duration-150 hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Applications</span>
          </Link>

          {application && canWrite && application.is_active ? (
            <Link
              href={`/dashboard/incidents/new?applicationId=${encodeURIComponent(application.id)}`}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <AlertOctagon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Report incident</span>
            </Link>
          ) : null}
        </div>

        {errorMessage ? (
          <ErrorState message={errorMessage} onRetry={() => void loadAll()} />
        ) : null}

        {isLoading ? (
          <LoadingSkeleton variant="panel" />
        ) : application ? (
          <>
            <section
              aria-label="Application Overview"
              className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink">
                      {application.name}
                    </h1>
                    <EnvironmentBadge environment={application.environment} />
                    <HealthStatusBadge status={application.health_status} />
                    <AccountStatusBadge isActive={application.is_active} />
                  </div>
                  <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">
                    {application.description}
                  </p>
                </div>

                {canWrite && application.is_active ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label htmlFor="detail-health-select" className="sr-only">
                      Update manual health status
                    </label>
                    <select
                      id="detail-health-select"
                      value={application.health_status}
                      onChange={(e) =>
                        void handleHealthChange(e.target.value as HealthStatus)
                      }
                      className="h-9 cursor-pointer rounded-lg border border-border-subtle bg-canvas px-3 text-xs font-medium text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-sky-500/25"
                    >
                      {HEALTH_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          Health: {st}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setEditAppOpen(true)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>
                ) : null}
              </div>

              <dl className="mt-5 grid gap-4 text-xs sm:grid-cols-3">
                <div className="rounded-lg border border-border-subtle bg-canvas/55 p-3.5">
                  <dt className="text-ink-muted">Owner / Team</dt>
                  <dd className="mt-1 text-sm font-medium text-ink">
                    {application.owner}
                  </dd>
                </div>

                <div className="rounded-lg border border-border-subtle bg-canvas/55 p-3.5">
                  <dt className="text-ink-muted">Repository Details</dt>
                  <dd className="mt-1 truncate text-sm">
                    {application.repository_url ? (
                      <a
                        href={application.repository_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs text-accent hover:underline"
                      >
                        <GitBranch
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {application.repository_url}
                        </span>
                        <ExternalLink
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                    ) : (
                      <span className="text-xs text-ink-muted">
                        No repository URL linked
                      </span>
                    )}
                  </dd>
                </div>

                <div className="rounded-lg border border-border-subtle bg-canvas/55 p-3.5">
                  <dt className="text-ink-muted">Last Updated</dt>
                  <dd className="mt-1 font-mono text-xs text-ink-secondary">
                    {formatDateTime(application.updated_at)}
                  </dd>
                </div>
              </dl>
            </section>

            <section
              aria-label="Application Details Sections"
              className="rounded-xl border border-border-subtle bg-surface shadow-panel"
            >
              <div
                role="tablist"
                aria-label="Application detail sections"
                className="flex flex-wrap gap-1 border-b border-border-subtle px-4 pt-3 sm:px-6"
              >
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        selected
                          ? "border-accent text-ink"
                          : "border-transparent text-ink-muted hover:text-ink"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>{tab.label}</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="p-5 sm:p-6">
                {activeTab === "services" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-ink">
                          Registered Services
                        </h2>
                        <p className="text-xs text-ink-muted">
                          Manual health statuses and service endpoints for{" "}
                          {application.name}.
                        </p>
                      </div>

                      {canWrite && application.is_active ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingService(null);
                            setServiceModalMode("create");
                          }}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          <span>Add service</span>
                        </button>
                      ) : null}
                    </div>

                    {services.length === 0 ? (
                      <EmptyState
                        icon={Layers}
                        title="No services registered"
                        description="Add API, Backend, Frontend, Database, or Worker services belonging to this application."
                      />
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {services.map((svc) => (
                          <div
                            key={svc.id}
                            className="flex flex-col justify-between rounded-xl border border-border-subtle bg-canvas/55 p-4"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-ink">
                                    {svc.name}
                                  </span>
                                  <ServiceTypeBadge
                                    serviceType={svc.service_type}
                                  />
                                  <HealthStatusBadge
                                    status={svc.health_status}
                                  />
                                  {!svc.is_active ? (
                                    <AccountStatusBadge isActive={false} />
                                  ) : null}
                                </div>
                                <p className="text-xs leading-relaxed text-ink-muted">
                                  {svc.description}
                                </p>
                              </div>

                              {canWrite &&
                              svc.is_active &&
                              application.is_active ? (
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingService(svc);
                                      setServiceModalMode("edit");
                                    }}
                                    aria-label={`Edit service ${svc.name}`}
                                    className="cursor-pointer rounded-lg border border-border-subtle bg-surface-elevated p-2 text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink"
                                  >
                                    <Pencil
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeactivatingService(svc)}
                                    aria-label={`Deactivate service ${svc.name}`}
                                    className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 transition-colors duration-150 hover:bg-rose-500/20"
                                  >
                                    <PowerOff
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                </div>
                              ) : null}
                            </div>

                            {svc.endpoint_url ? (
                              <p className="mt-3 truncate border-t border-border-subtle pt-2.5 font-mono text-[11px] text-accent">
                                {svc.endpoint_url}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {activeTab === "assignments" ? (
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-sm font-semibold text-ink">
                        Assigned Team Members
                      </h2>
                      <p className="text-xs text-ink-muted">
                        Active Developers and Viewers authorized to access this
                        application.
                      </p>
                    </div>

                    {isAdmin && application.is_active ? (
                      <form
                        onSubmit={handleAssignUser}
                        className="flex flex-col gap-2.5 rounded-xl border border-border-subtle bg-canvas/55 p-3.5 sm:flex-row"
                      >
                        <label
                          htmlFor="assign-user-select"
                          className="sr-only"
                        >
                          Select user to assign
                        </label>
                        <select
                          id="assign-user-select"
                          value={selectedUserId}
                          onChange={(e) => setSelectedUserId(e.target.value)}
                          className="h-10 flex-1 cursor-pointer rounded-lg border border-border-subtle bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none"
                        >
                          <option value="">
                            {unassignedCandidates.length === 0
                              ? "No unassigned active Developers or Viewers"
                              : "Select active Developer or Viewer to assign..."}
                          </option>
                          {unassignedCandidates.map((candidate) => (
                            <option key={candidate.id} value={candidate.id}>
                              {candidate.full_name} ({candidate.role}) —{" "}
                              {candidate.email}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          disabled={!selectedUserId || isAssigning}
                          className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-ink px-4 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAssigning ? "Assigning..." : "Assign"}</span>
                        </button>
                      </form>
                    ) : null}

                    {assignments.length === 0 ? (
                      <EmptyState
                        icon={Users}
                        title="No users assigned"
                        description="Administrators always have access; assign active Developers and Viewers to grant workspace visibility."
                      />
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {assignments.map((assignment) => (
                          <div
                            key={assignment.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/55 px-4 py-3"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <UserAvatar
                                name={assignment.user_full_name}
                                role={assignment.user_role}
                                size="md"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-sm font-medium text-ink">
                                    {assignment.user_full_name}
                                  </span>
                                  <StatusBadge role={assignment.user_role} />
                                </div>
                                <p className="truncate font-mono text-xs text-ink-muted">
                                  {assignment.user_email}
                                </p>
                              </div>
                            </div>

                            {isAdmin ? (
                              <button
                                type="button"
                                onClick={() => setRemovingAssignment(assignment)}
                                aria-label={`Remove ${assignment.user_full_name}`}
                                className="shrink-0 cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 transition-colors duration-150 hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {activeTab === "incidents" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-ink">
                          Related Incidents
                        </h2>
                        <p className="text-xs text-ink-muted">
                          Most recent incidents linked to {application.name}.
                        </p>
                      </div>
                      <Link
                        href={`/dashboard/incidents?applicationId=${encodeURIComponent(application.id)}`}
                        className="cursor-pointer text-xs font-medium text-ink-secondary hover:text-ink"
                      >
                        Open filtered queue →
                      </Link>
                    </div>

                    <DataTable
                      columns={incidentColumns}
                      rows={incidents}
                      getRowKey={(inc) => inc.id}
                      emptyState={
                        <EmptyState
                          icon={AlertOctagon}
                          title="No incidents for this application"
                          description="Incidents reported against this application will appear here."
                        />
                      }
                    />
                  </div>
                ) : null}
              </div>
            </section>
          </>
        ) : null}
      </div>

      {token && user && application && editAppOpen ? (
        <ApplicationFormModal
          open={true}
          mode="edit"
          token={token}
          userRole={user.role}
          initialApplication={application}
          onClose={() => setEditAppOpen(false)}
          onSuccess={(updated) => {
            setEditAppOpen(false);
            setApplication(updated);
            showToast(`Updated "${updated.name}".`, "success");
          }}
        />
      ) : null}

      {token && application && serviceModalMode ? (
        <ServiceFormModal
          open={true}
          mode={serviceModalMode}
          token={token}
          applicationId={application.id}
          initialService={editingService}
          onClose={() => setServiceModalMode(null)}
          onSuccess={(saved) => {
            setServiceModalMode(null);
            showToast(
              serviceModalMode === "create"
                ? `Added service "${saved.name}".`
                : `Updated service "${saved.name}".`,
              "success"
            );
            void loadAll();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={removingAssignment !== null || deactivatingService !== null}
        title={
          removingAssignment
            ? "Remove Application Assignment"
            : "Deactivate Service Component"
        }
        description={
          removingAssignment
            ? `Remove ${removingAssignment.user_full_name} (${removingAssignment.user_email}) from this application? They will immediately lose access to this application and its incidents.`
            : deactivatingService
              ? `Soft-deactivate service "${deactivatingService.name}"? Existing incidents remain linked, while new incidents cannot reference an inactive service.`
              : ""
        }
        confirmLabel={
          removingAssignment ? "Remove Assignment" : "Deactivate Service"
        }
        variant="danger"
        isSubmitting={isConfirmSubmitting}
        onConfirm={() => void handleConfirmModalAction()}
        onCancel={() => {
          if (!isConfirmSubmitting) {
            setRemovingAssignment(null);
            setDeactivatingService(null);
          }
        }}
      />
    </DashboardShell>
  );
}

export default function ApplicationDetailPage() {
  return (
    <ProtectedRoute>
      <ApplicationDetailContent />
    </ProtectedRoute>
  );
}
