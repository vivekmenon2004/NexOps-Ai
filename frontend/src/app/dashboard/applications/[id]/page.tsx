"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Pencil,
  Plus,
  PowerOff,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { RoleBadge } from "@/components/auth/RoleBadge";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ApplicationFormModal } from "@/components/operations/ApplicationFormModal";
import { ServiceFormModal } from "@/components/operations/ServiceFormModal";
import {
  EnvironmentBadge,
  HealthStatusBadge,
  IncidentStatusBadge,
  ServiceTypeBadge,
  SeverityBadge,
} from "@/components/operations/StatusBadges";
import { ConfirmActionModal } from "@/components/users/ConfirmActionModal";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, fetchUsers } from "@/lib/auth-api";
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

function ApplicationDetailContent() {
  const params = useParams<{ id: string }>();
  const applicationId = params.id;
  const { token, user } = useAuth();

  const isAdmin = user?.role === "Administrator";
  const canWrite = user?.role === "Administrator" || user?.role === "Developer";

  const [application, setApplication] = useState<Application | null>(null);
  const [assignments, setAssignments] = useState<ApplicationAssignment[]>([]);
  const [services, setServices] = useState<ApplicationService[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [availableUsers, setAvailableUsers] = useState<UserProfile[]>([]);

  const [selectedUserId, setSelectedUserId] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [editAppOpen, setEditAppOpen] = useState(false);
  const [serviceModalMode, setServiceModalMode] = useState<"create" | "edit" | null>(null);
  const [editingService, setEditingService] = useState<ApplicationService | null>(null);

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
          pageSize: 10,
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
            (u) => u.is_active && (u.role === "Developer" || u.role === "Viewer")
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
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const updated = await updateApplicationHealth(
        token,
        application.id,
        nextHealth
      );
      setApplication(updated);
      setFeedbackMessage(`Updated health status to ${updated.health_status}.`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to update application health status."
      );
    }
  }

  async function handleAssignUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !application || !selectedUserId) return;
    setIsAssigning(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const created = await assignUserToApplication(
        token,
        application.id,
        selectedUserId
      );
      setAssignments((prev) => [created, ...prev]);
      setSelectedUserId("");
      setFeedbackMessage(`Assigned ${created.user_full_name} to ${application.name}.`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to assign user."
      );
    } finally {
      setIsAssigning(false);
    }
  }

  async function handleConfirmModalAction() {
    if (!token || !application) return;
    setIsConfirmSubmitting(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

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
        setFeedbackMessage(
          `Removed ${removingAssignment.user_full_name} from ${application.name}.`
        );
        setRemovingAssignment(null);
      } else if (deactivatingService) {
        const updated = await deactivateService(token, deactivatingService.id);
        setServices((prev) =>
          prev.map((s) => (s.id === updated.id ? updated : s))
        );
        setFeedbackMessage(`Deactivated service "${updated.name}".`);
        setDeactivatingService(null);
      }
    } catch (error) {
      setRemovingAssignment(null);
      setDeactivatingService(null);
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Action failed. Please try again."
      );
    } finally {
      setIsConfirmSubmitting(false);
    }
  }

  const assignedUserIds = new Set(assignments.map((a) => a.user_id));
  const unassignedCandidates = availableUsers.filter(
    (u) => !assignedUserIds.has(u.id)
  );

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/dashboard/applications"
            className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-400 transition-colors duration-200 hover:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Applications</span>
          </Link>

          {application && canWrite && application.is_active ? (
            <Link
              href={`/dashboard/incidents/new?applicationId=${encodeURIComponent(application.id)}`}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500"
            >
              <AlertOctagon className="h-4 w-4" aria-hidden="true" />
              <span>Report Incident</span>
            </Link>
          ) : null}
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

        {isLoading ? (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-800 bg-slate-900/70 py-16 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
            <span>Loading application details...</span>
          </div>
        ) : application ? (
          <>
            <section
              aria-label="Application Overview"
              className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-bold tracking-tight text-slate-50">
                      {application.name}
                    </h1>
                    <EnvironmentBadge environment={application.environment} />
                    <HealthStatusBadge status={application.health_status} />
                    {!application.is_active ? (
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">
                        Inactive
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">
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
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none"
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
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>
                ) : null}
              </div>

              <dl className="mt-4 grid gap-4 text-xs sm:grid-cols-3">
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Owner / Team</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-100">
                    {application.owner}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Repository URL</dt>
                  <dd className="mt-1 truncate text-sm text-slate-200">
                    {application.repository_url ? (
                      <a
                        href={application.repository_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex cursor-pointer items-center gap-1 text-indigo-300 hover:text-indigo-200"
                      >
                        <span className="truncate">{application.repository_url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-slate-500">Not configured</span>
                    )}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Last Updated</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-200">
                    {new Date(application.updated_at).toLocaleString()}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section
                aria-label="Registered Services"
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-slate-100">
                      Registered Services ({services.length})
                    </h2>
                  </div>

                  {canWrite && application.is_active ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingService(null);
                        setServiceModalMode("create");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Service</span>
                    </button>
                  ) : null}
                </div>

                {services.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No services registered under this application yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {services.map((svc) => (
                      <div
                        key={svc.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-100">
                                {svc.name}
                              </span>
                              <ServiceTypeBadge serviceType={svc.service_type} />
                              <HealthStatusBadge status={svc.health_status} />
                              {!svc.is_active ? (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                  Inactive
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-1 text-xs text-slate-400">
                              {svc.description}
                            </p>
                            {svc.endpoint_url ? (
                              <p className="mt-1 font-mono text-[11px] text-indigo-300">
                                {svc.endpoint_url}
                              </p>
                            ) : null}
                          </div>

                          {canWrite && svc.is_active && application.is_active ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingService(svc);
                                  setServiceModalMode("edit");
                                }}
                                aria-label={`Edit service ${svc.name}`}
                                className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeactivatingService(svc)}
                                aria-label={`Deactivate service ${svc.name}`}
                                className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              >
                                <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section
                aria-label="Assigned Team Members"
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-slate-100">
                      Assigned Users ({assignments.length})
                    </h2>
                  </div>
                </div>

                {isAdmin && application.is_active ? (
                  <form
                    onSubmit={handleAssignUser}
                    className="mt-4 flex flex-col gap-2 sm:flex-row"
                  >
                    <label htmlFor="assign-user-select" className="sr-only">
                      Select user to assign
                    </label>
                    <select
                      id="assign-user-select"
                      value={selectedUserId}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                      className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">
                        {unassignedCandidates.length === 0
                          ? "No unassigned active Developers/Viewers"
                          : "Select active Developer or Viewer..."}
                      </option>
                      {unassignedCandidates.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.full_name} ({candidate.role}) — {candidate.email}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!selectedUserId || isAssigning}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isAssigning ? "Assigning..." : "Assign"}</span>
                    </button>
                  </form>
                ) : null}

                {assignments.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No Developers or Viewers are currently assigned to this application.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {assignments.map((assignment) => (
                      <div
                        key={assignment.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-100">
                              {assignment.user_full_name}
                            </span>
                            <RoleBadge role={assignment.user_role} />
                          </div>
                          <p className="font-mono text-xs text-slate-400">
                            {assignment.user_email}
                          </p>
                        </div>

                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => setRemovingAssignment(assignment)}
                            aria-label={`Remove ${assignment.user_full_name}`}
                            className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 transition-colors duration-200 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <section
              aria-label="Related Incidents"
              className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <AlertOctagon className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-100">
                    Recent Related Incidents
                  </h2>
                </div>
                <Link
                  href={`/dashboard/incidents?applicationId=${encodeURIComponent(application.id)}`}
                  className="cursor-pointer text-xs font-medium text-indigo-300 hover:text-indigo-200"
                >
                  View all in Incidents →
                </Link>
              </div>

              {incidents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No incidents recorded for this application yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-800/70">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <Link
                          href={`/dashboard/incidents/${inc.id}`}
                          className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-indigo-300 hover:text-indigo-200"
                        >
                          <span className="font-mono text-xs text-slate-400">
                            {inc.incident_number}
                          </span>
                          <span>{inc.title}</span>
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {inc.category} ·{" "}
                          {inc.service_name ? `${inc.service_name} · ` : ""}
                          Reported {new Date(inc.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={inc.severity} />
                        <IncidentStatusBadge status={inc.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
            setFeedbackMessage(`Updated "${updated.name}".`);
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
            setFeedbackMessage(
              serviceModalMode === "create"
                ? `Added service "${saved.name}".`
                : `Updated service "${saved.name}".`
            );
            void loadAll();
          }}
        />
      ) : null}

      <ConfirmActionModal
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
              ? `Soft-deactivate service "${deactivatingService.name}"? Existing incidents remain linked, but new incidents cannot reference an inactive service.`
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
