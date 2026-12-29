"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Play,
  Send,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ActivityTimeline } from "@/components/ui/ActivityTimeline";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import {
  FormField,
  SelectField,
  TextareaField,
} from "@/components/ui/FormField";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { IncidentStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { ApiRequestError } from "@/lib/auth-api";
import { formatBytes, formatDateTime } from "@/lib/formatters";
import {
  addIncidentComment,
  assignIncident,
  closeIncident,
  downloadIncidentLog,
  fetchApplicationAssignments,
  fetchApplicationServices,
  fetchIncident,
  fetchIncidentComments,
  fetchIncidentHistory,
  fetchIncidentLogs,
  resolveIncident,
  transitionIncidentStatus,
  updateIncident,
  uploadIncidentLog,
} from "@/lib/operations-api";
import type {
  ApplicationAssignment,
  ApplicationService,
  Incident,
  IncidentComment,
  IncidentHistoryEntry,
  IncidentLog,
  IncidentSeverity,
  IncidentStatus,
} from "@/types/operations";

const SEVERITIES: IncidentSeverity[] = ["Low", "Medium", "High", "Critical"];
const LIFECYCLE_STAGES: IncidentStatus[] = [
  "Open",
  "Investigating",
  "Resolved",
  "Closed",
];
const MAX_LOG_BYTES = 5 * 1024 * 1024;

type WorkspaceTab = "comments" | "logs" | "history";

function IncidentDetailContent() {
  const params = useParams<{ id: string }>();
  const incidentId = params.id;
  const { token, user } = useAuth();
  const { showToast } = useToast();

  const isAdmin = user?.role === "Administrator";
  const canModify =
    user?.role === "Administrator" || user?.role === "Developer";

  const [incident, setIncident] = useState<Incident | null>(null);
  const [comments, setComments] = useState<IncidentComment[]>([]);
  const [history, setHistory] = useState<IncidentHistoryEntry[]>([]);
  const [logs, setLogs] = useState<IncidentLog[]>([]);
  const [appDevelopers, setAppDevelopers] = useState<ApplicationAssignment[]>(
    []
  );
  const [appServices, setAppServices] = useState<ApplicationService[]>([]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("comments");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Assignment
  const [selectedDevId, setSelectedDevId] = useState("");
  const [confirmAssignOpen, setConfirmAssignOpen] = useState(false);

  // Lifecycle transition confirmation
  const [pendingTransition, setPendingTransition] = useState<
    "Investigating" | "Closed" | null
  >(null);
  const [isLifecycleSubmitting, setIsLifecycleSubmitting] = useState(false);

  // Resolve modal
  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [rootCause, setRootCause] = useState("");
  const [resolutionDescription, setResolutionDescription] = useState("");

  // Edit metadata modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editSeverity, setEditSeverity] = useState<IncidentSeverity>("Medium");
  const [editServiceId, setEditServiceId] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Comments
  const [newComment, setNewComment] = useState("");
  const [isPostingComment, setIsPostingComment] = useState(false);

  // Log upload / download
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploadingLog, setIsUploadingLog] = useState(false);
  const [downloadingLogId, setDownloadingLogId] = useState<string | null>(null);

  const loadIncidentWorkspace = useCallback(async () => {
    if (!token || !incidentId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const [incData, commentData, historyData, logData] = await Promise.all([
        fetchIncident(token, incidentId),
        fetchIncidentComments(token, incidentId),
        fetchIncidentHistory(token, incidentId),
        fetchIncidentLogs(token, incidentId),
      ]);
      setIncident(incData);
      setComments(commentData);
      setHistory(historyData);
      setLogs(logData);
      setSelectedDevId(incData.assigned_to ?? "");

      const [assignResult, svcResult] = await Promise.allSettled([
        fetchApplicationAssignments(token, incData.application_id),
        fetchApplicationServices(token, incData.application_id, false),
      ]);
      if (assignResult.status === "fulfilled") {
        setAppDevelopers(
          assignResult.value.filter(
            (a) => a.user_role === "Developer" && a.user_is_active
          )
        );
      }
      if (svcResult.status === "fulfilled") {
        setAppServices(svcResult.value);
      }
    } catch (error) {
      setLoadError(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to load incident workspace."
      );
    } finally {
      setIsLoading(false);
    }
  }, [incidentId, token]);

  useEffect(() => {
    void loadIncidentWorkspace();
  }, [loadIncidentWorkspace]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (resolveModalOpen && !isLifecycleSubmitting) {
        setResolveModalOpen(false);
      }
      if (editModalOpen && !isSavingEdit) {
        setEditModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    editModalOpen,
    isLifecycleSubmitting,
    isSavingEdit,
    resolveModalOpen,
  ]);

  async function refreshAuditAndLogs() {
    if (!token || !incidentId) return;
    const [historyData, commentData, logData] = await Promise.all([
      fetchIncidentHistory(token, incidentId),
      fetchIncidentComments(token, incidentId),
      fetchIncidentLogs(token, incidentId),
    ]);
    setHistory(historyData);
    setComments(commentData);
    setLogs(logData);
  }

  async function handleConfirmAssignment() {
    if (!token || !incident) return;
    setIsLifecycleSubmitting(true);
    setActionError(null);
    try {
      const updated = await assignIncident(
        token,
        incident.id,
        selectedDevId || null
      );
      setIncident(updated);
      setConfirmAssignOpen(false);
      showToast(
        updated.assignee
          ? `Assigned incident to ${updated.assignee.full_name}.`
          : "Removed developer assignment.",
        "success"
      );
      await refreshAuditAndLogs();
    } catch (error) {
      setConfirmAssignOpen(false);
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Failed to assign incident.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setIsLifecycleSubmitting(false);
    }
  }

  async function handleConfirmStatusTransition() {
    if (!token || !incident || !pendingTransition) return;
    setIsLifecycleSubmitting(true);
    setActionError(null);
    try {
      const updated =
        pendingTransition === "Closed"
          ? await closeIncident(token, incident.id)
          : await transitionIncidentStatus(
              token,
              incident.id,
              pendingTransition
            );
      setIncident(updated);
      setPendingTransition(null);
      showToast(`Incident status changed to ${updated.status}.`, "success");
      await refreshAuditAndLogs();
    } catch (error) {
      setPendingTransition(null);
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Status transition failed.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setIsLifecycleSubmitting(false);
    }
  }

  async function handleResolveSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident) return;
    if (
      rootCause.trim().length < 5 ||
      resolutionDescription.trim().length < 5
    ) {
      setActionError(
        "Both root cause and resolution description require at least 5 characters."
      );
      return;
    }
    setIsLifecycleSubmitting(true);
    setActionError(null);
    try {
      const updated = await resolveIncident(
        token,
        incident.id,
        rootCause.trim(),
        resolutionDescription.trim()
      );
      setIncident(updated);
      setResolveModalOpen(false);
      setRootCause("");
      setResolutionDescription("");
      showToast("Incident resolved and findings recorded.", "success");
      await refreshAuditAndLogs();
    } catch (error) {
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Failed to resolve incident.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setIsLifecycleSubmitting(false);
    }
  }

  function openEditModal() {
    if (!incident) return;
    setActionError(null);
    setEditTitle(incident.title);
    setEditDescription(incident.description);
    setEditCategory(incident.category);
    setEditSeverity(incident.severity);
    setEditServiceId(incident.service_id ?? "");
    setEditModalOpen(true);
  }

  async function handleEditSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident) return;
    setIsSavingEdit(true);
    setActionError(null);
    try {
      const updated = await updateIncident(token, incident.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        category: editCategory.trim(),
        severity: editSeverity,
        service_id: editServiceId || null,
      });
      setIncident(updated);
      setEditModalOpen(false);
      showToast("Incident details updated.", "success");
      await refreshAuditAndLogs();
    } catch (error) {
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Failed to update incident.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleAddComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident || !newComment.trim()) return;
    setIsPostingComment(true);
    setActionError(null);
    try {
      await addIncidentComment(token, incident.id, newComment.trim());
      setNewComment("");
      showToast("Comment posted.", "success");
      await refreshAuditAndLogs();
    } catch (error) {
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Unable to post comment.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setIsPostingComment(false);
    }
  }

  async function handleUploadLog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident || !selectedFile) return;
    setActionError(null);

    const lowerName = selectedFile.name.toLowerCase();
    if (!lowerName.endsWith(".log") && !lowerName.endsWith(".txt")) {
      setActionError("Only .log and .txt log files are accepted.");
      return;
    }
    if (selectedFile.size === 0) {
      setActionError("Selected log file is empty.");
      return;
    }
    if (selectedFile.size > MAX_LOG_BYTES) {
      setActionError("Log file exceeds the 5 MB upload limit.");
      return;
    }

    setIsUploadingLog(true);
    try {
      const uploaded = await uploadIncidentLog(token, incident.id, selectedFile);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      showToast(`Uploaded "${uploaded.original_filename}".`, "success");
      await refreshAuditAndLogs();
    } catch (error) {
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Failed to upload log file.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setIsUploadingLog(false);
    }
  }

  async function handleDownloadLog(logItem: IncidentLog) {
    if (!token) return;
    setDownloadingLogId(logItem.id);
    setActionError(null);
    try {
      await downloadIncidentLog(token, logItem.id, logItem.original_filename);
    } catch (error) {
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Failed to download log file.";
      setActionError(msg);
      showToast(msg, "error");
    } finally {
      setDownloadingLogId(null);
    }
  }

  const isClosed = incident?.status === "Closed";
  const canMutateIncident = Boolean(incident && canModify && !isClosed);
  const currentStageIndex = incident
    ? LIFECYCLE_STAGES.indexOf(incident.status)
    : 0;

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Incidents", href: "/dashboard/incidents" },
        { label: incident ? incident.incident_number : "Workspace" },
      ]}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard/incidents"
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Incidents</span>
          </Link>
        </div>

        {actionError ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="cursor-pointer rounded p-0.5 text-rose-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {isLoading ? (
          <LoadingSkeleton variant="panel" rows={5} />
        ) : loadError ? (
          <ErrorState
            title="Unable to load incident"
            message={loadError}
            onRetry={() => void loadIncidentWorkspace()}
          />
        ) : incident ? (
          <>
            <section
              aria-label="Incident Summary"
              className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-accent">
                      {incident.incident_number}
                    </span>
                    <IncidentStatusBadge status={incident.status} />
                    <SeverityBadge severity={incident.severity} />
                    <span className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-xs font-medium text-ink-secondary">
                      {incident.category}
                    </span>
                  </div>
                  <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink">
                    {incident.title}
                  </h1>
                </div>

                {canMutateIncident ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    {incident.status === "Open" ? (
                      <button
                        type="button"
                        onClick={() => setPendingTransition("Investigating")}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Start Investigation</span>
                      </button>
                    ) : null}

                    {incident.status === "Investigating" ? (
                      <button
                        type="button"
                        onClick={() => setResolveModalOpen(true)}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors duration-150 hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                      >
                        <ShieldCheck
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>Resolve Incident</span>
                      </button>
                    ) : null}

                    {incident.status === "Resolved" ? (
                      <button
                        type="button"
                        onClick={() => setPendingTransition("Closed")}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Lock className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Close incident</span>
                      </button>
                    ) : null}
                  </div>
                ) : isClosed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink-muted">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Closed · Read-Only</span>
                  </span>
                ) : null}
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-8">
                <section
                  aria-label="Incident Description"
                  className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel"
                >
                  <h2 className="text-xs font-medium text-ink-muted">
                    Operational impact &amp; symptoms
                  </h2>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                    {incident.description}
                  </p>
                </section>

                {incident.root_cause || incident.resolution_description ? (
                  <section
                    aria-label="Resolution Findings"
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 shadow-panel"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 pb-3">
                      <div className="flex items-center gap-2">
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-400"
                          aria-hidden="true"
                        />
                        <h2 className="text-sm font-semibold text-emerald-300">
                          Resolution Findings
                        </h2>
                      </div>
                      {incident.resolver && incident.resolved_at ? (
                        <span className="font-mono text-[11px] text-ink-muted">
                          Resolved by {incident.resolver.full_name} ·{" "}
                          {formatDateTime(incident.resolved_at)}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-medium text-ink-muted">
                          Root cause
                        </p>
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                          {incident.root_cause}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-ink-muted">
                          Resolution description
                        </p>
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                          {incident.resolution_description}
                        </p>
                      </div>
                    </div>
                  </section>
                ) : null}

                <section
                  aria-label="Investigation Workspace Tabs"
                  className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel"
                >
                  <div
                    role="tablist"
                    aria-label="Incident workspace sections"
                    className="flex flex-wrap gap-2 border-b border-border-subtle pb-3"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "comments"}
                      onClick={() => setActiveTab("comments")}
                      className={`inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        activeTab === "comments"
                          ? "border border-border-strong bg-surface-elevated text-ink"
                          : "border border-transparent text-ink-muted hover:bg-surface-elevated hover:text-ink"
                      }`}
                    >
                      <MessageSquare
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Comments</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {comments.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "logs"}
                      onClick={() => setActiveTab("logs")}
                      className={`inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        activeTab === "logs"
                          ? "border border-border-strong bg-surface-elevated text-ink"
                          : "border border-transparent text-ink-muted hover:bg-surface-elevated hover:text-ink"
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Diagnostic logs</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {logs.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "history"}
                      onClick={() => setActiveTab("history")}
                      className={`inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        activeTab === "history"
                          ? "border border-border-strong bg-surface-elevated text-ink"
                          : "border border-transparent text-ink-muted hover:bg-surface-elevated hover:text-ink"
                      }`}
                    >
                      <History className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Audit history</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {history.length}
                      </span>
                    </button>
                  </div>

                  {activeTab === "comments" ? (
                    <div role="tabpanel" className="mt-5 space-y-5">
                      {comments.length === 0 ? (
                        <EmptyState
                          icon={MessageSquare}
                          title="No investigation notes yet"
                          description={
                            canMutateIncident
                              ? "Document triage steps, findings, or handoff notes below."
                              : "No comments have been posted on this incident."
                          }
                        />
                      ) : (
                        <div className="space-y-3">
                          {comments.map((c) => (
                            <article
                              key={c.id}
                              className="rounded-xl border border-border-subtle bg-canvas/60 p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                  <UserAvatar
                                    name={c.author_name}
                                    role={c.author_role}
                                    size="sm"
                                  />
                                  <span className="text-xs font-semibold text-ink">
                                    {c.author_name}
                                  </span>
                                  <StatusBadge role={c.author_role} />
                                </div>
                                <span className="font-mono text-[11px] text-ink-muted">
                                  {formatDateTime(c.created_at)}
                                </span>
                              </div>
                              <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                                {c.comment}
                              </p>
                            </article>
                          ))}
                        </div>
                      )}

                      {canMutateIncident ? (
                        <form
                          onSubmit={handleAddComment}
                          className="space-y-3 border-t border-border-subtle pt-4"
                        >
                          <TextareaField
                            id="new-comment"
                            label="Add Investigation Comment"
                            rows={3}
                            required
                            value={newComment}
                            onChange={(e) => setNewComment(e.target.value)}
                            placeholder="Share diagnostic findings, reproduction notes, or mitigation updates..."
                          />
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={isPostingComment || !newComment.trim()}
                              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isPostingComment ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Send
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {isPostingComment
                                  ? "Posting..."
                                  : "Post Comment"}
                              </span>
                            </button>
                          </div>
                        </form>
                      ) : (
                        <p className="border-t border-border-subtle pt-3 text-xs text-ink-muted">
                          {isClosed
                            ? "Closed incidents are locked against new comments."
                            : "Viewers have read-only access to incident comments."}
                        </p>
                      )}
                    </div>
                  ) : activeTab === "logs" ? (
                    <div role="tabpanel" className="mt-5 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-ink-muted">
                          Accepted log formats:{" "}
                          <span className="font-mono text-ink-secondary">
                            .log, .txt
                          </span>{" "}
                          (max 5 MB per upload)
                        </p>
                      </div>

                      {logs.length === 0 ? (
                        <EmptyState
                          icon={FileText}
                          title="No diagnostic logs uploaded"
                          description={
                            canMutateIncident
                              ? "Attach sanitized application or infrastructure log files below."
                              : "No diagnostic logs have been attached to this incident."
                          }
                        />
                      ) : (
                        <div className="space-y-2.5">
                          {logs.map((logItem) => (
                            <div
                              key={logItem.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/60 px-4 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-mono text-xs font-semibold text-ink">
                                  {logItem.original_filename}
                                </p>
                                <p className="mt-0.5 text-[11px] text-ink-muted">
                                  {formatBytes(logItem.file_size)} · Uploaded by{" "}
                                  {logItem.uploader_name} ·{" "}
                                  {formatDateTime(logItem.uploaded_at)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDownloadLog(logItem)}
                                disabled={downloadingLogId === logItem.id}
                                className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {downloadingLogId === logItem.id ? (
                                  <Loader2
                                    className="h-3.5 w-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Download
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>Download</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {canMutateIncident ? (
                        <form
                          onSubmit={handleUploadLog}
                          className="space-y-3 border-t border-border-subtle pt-4"
                        >
                          <label
                            htmlFor="incident-log-upload"
                            className="block text-xs font-medium text-ink-secondary"
                          >
                            Attach log file (.log or .txt, max 5 MB)
                          </label>
                          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                            <input
                              ref={fileInputRef}
                              id="incident-log-upload"
                              type="file"
                              accept=".log,.txt,text/plain"
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                setSelectedFile(file);
                              }}
                              className="min-h-[38px] flex-1 cursor-pointer rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink-secondary file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-surface-elevated file:px-3 file:py-1 file:text-xs file:font-medium file:text-ink"
                            />
                            <button
                              type="submit"
                              disabled={!selectedFile || isUploadingLog}
                              className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isUploadingLog ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Upload
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {isUploadingLog ? "Uploading..." : "Upload Log"}
                              </span>
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </div>
                  ) : (
                    <div role="tabpanel" className="mt-5 space-y-4">
                      <div className="flex items-center justify-between text-xs text-ink-muted">
                        <span>Chronological incident audit trail</span>
                        <span className="font-mono text-[11px]">
                          Immutable Log
                        </span>
                      </div>
                      <ActivityTimeline entries={history} />
                    </div>
                  )}
                </section>
              </div>

              <aside className="space-y-6 lg:col-span-4">
                <section
                  aria-label="Incident Lifecycle"
                  className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel"
                >
                  <h2 className="text-xs font-medium text-ink-muted">
                    Status lifecycle
                  </h2>
                  <ol className="mt-4 space-y-3">
                    {LIFECYCLE_STAGES.map((stage, index) => {
                      const isCompleted = index < currentStageIndex;
                      const isCurrent = index === currentStageIndex;
                      return (
                        <li
                          key={stage}
                          className="flex items-center gap-3 text-xs"
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
                              isCompleted
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : isCurrent
                                  ? "border-accent bg-sky-500/15 text-sky-200"
                                  : "border-border-subtle bg-canvas/70 text-ink-muted"
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              index + 1
                            )}
                          </span>
                          <div className="flex flex-1 items-center justify-between">
                            <span
                              className={
                                isCurrent
                                  ? "font-semibold text-ink"
                                  : isCompleted
                                    ? "font-medium text-ink-secondary"
                                    : "text-ink-muted"
                              }
                            >
                              {stage}
                            </span>
                            {isCurrent ? (
                              <span className="font-mono text-[11px] text-accent">
                                Current
                              </span>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>

                <section
                  aria-label="Incident Metadata"
                  className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5 shadow-panel"
                >
                  <h2 className="text-xs font-medium text-ink-muted">
                    Context &amp; ownership
                  </h2>

                  <dl className="space-y-3.5 text-xs">
                    <div className="border-b border-border-subtle/70 pb-3">
                      <dt className="text-ink-muted">Application</dt>
                      <dd className="mt-1 font-medium text-ink">
                        <Link
                          href={`/dashboard/applications/${incident.application_id}`}
                          className="cursor-pointer text-sky-300 transition-colors duration-150 hover:text-sky-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          {incident.application_name}
                        </Link>
                      </dd>
                    </div>

                    <div className="border-b border-border-subtle/70 pb-3">
                      <dt className="text-ink-muted">Service Component</dt>
                      <dd className="mt-1 font-medium text-ink-secondary">
                        {incident.service_name ?? "Application-wide"}
                      </dd>
                    </div>

                    <div className="border-b border-border-subtle/70 pb-3">
                      <dt className="text-ink-muted">Assigned Developer</dt>
                      <dd className="mt-1.5">
                        {incident.assignee ? (
                          <div className="flex items-center gap-2">
                            <UserAvatar
                              name={incident.assignee.full_name}
                              role="Developer"
                              size="sm"
                            />
                            <span className="font-medium text-ink">
                              {incident.assignee.full_name}
                            </span>
                          </div>
                        ) : (
                          <span className="text-ink-muted">Unassigned</span>
                        )}
                      </dd>
                    </div>

                    {isAdmin && !isClosed ? (
                      <div className="space-y-2.5 rounded-lg border border-border-subtle bg-canvas/65 p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                          <UserCheck
                            className="h-3.5 w-3.5 text-accent"
                            aria-hidden="true"
                          />
                          <label htmlFor="assign-dev-select">
                            Update Assignment
                          </label>
                        </div>
                        <select
                          id="assign-dev-select"
                          value={selectedDevId}
                          onChange={(e) => setSelectedDevId(e.target.value)}
                          className="h-9 w-full cursor-pointer rounded-lg border border-border-subtle bg-surface px-2.5 text-xs text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-sky-500/25"
                        >
                          <option value="">Unassigned</option>
                          {appDevelopers.map((dev) => (
                            <option key={dev.user_id} value={dev.user_id}>
                              {dev.user_full_name} ({dev.user_email})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setConfirmAssignOpen(true)}
                          disabled={
                            selectedDevId === (incident.assigned_to ?? "")
                          }
                          className="inline-flex min-h-[36px] w-full cursor-pointer items-center justify-center rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Apply assignment
                        </button>
                        {appDevelopers.length === 0 ? (
                          <p className="text-[11px] leading-relaxed text-amber-300">
                            No active Developers assigned to{" "}
                            {incident.application_name}.{" "}
                            <Link
                              href={`/dashboard/applications/${incident.application_id}`}
                              className="underline hover:text-amber-200"
                            >
                              Assign one first
                            </Link>
                            .
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="border-b border-border-subtle/70 pb-3">
                      <dt className="text-ink-muted">Reported By</dt>
                      <dd className="mt-1.5 flex items-center gap-2">
                        <UserAvatar
                          name={incident.creator.full_name}
                          size="sm"
                        />
                        <span className="font-medium text-ink-secondary">
                          {incident.creator.full_name}
                        </span>
                      </dd>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Created
                        </span>
                        <span className="font-mono text-[11px] text-ink-secondary">
                          {formatDateTime(incident.created_at)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Updated
                        </span>
                        <span className="font-mono text-[11px] text-ink-secondary">
                          {formatDateTime(incident.updated_at)}
                        </span>
                      </div>
                      {incident.resolved_at ? (
                        <div className="flex items-center justify-between gap-2 text-ink-muted">
                          <span>Resolved</span>
                          <span className="font-mono text-[11px] text-emerald-300">
                            {formatDateTime(incident.resolved_at)}
                          </span>
                        </div>
                      ) : null}
                      {incident.closed_at ? (
                        <div className="flex items-center justify-between gap-2 text-ink-muted">
                          <span>Closed</span>
                          <span className="font-mono text-[11px] text-ink-secondary">
                            {formatDateTime(incident.closed_at)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </dl>
                </section>
              </aside>
            </div>
          </>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmAssignOpen}
        title="Confirm Incident Assignment"
        description={
          selectedDevId
            ? "Assign this incident to the selected active Developer? Assignment changes are permanently recorded in the audit log."
            : "Remove the current developer assignment from this incident?"
        }
        confirmLabel="Update Assignment"
        isSubmitting={isLifecycleSubmitting}
        onConfirm={() => void handleConfirmAssignment()}
        onCancel={() => {
          if (!isLifecycleSubmitting) setConfirmAssignOpen(false);
        }}
      />

      <ConfirmDialog
        open={pendingTransition !== null}
        title={
          pendingTransition === "Closed"
            ? "Close Resolved Incident"
            : "Start Incident Investigation"
        }
        description={
          pendingTransition === "Closed"
            ? "Closing locks this incident against further edits, comments, or log uploads. Confirm that all post-incident checks are complete."
            : "Transition this incident from Open to Investigating? This status change is recorded in the audit history."
        }
        confirmLabel={
          pendingTransition === "Closed"
            ? "Close Incident"
            : "Start Investigation"
        }
        variant={pendingTransition === "Closed" ? "danger" : "primary"}
        isSubmitting={isLifecycleSubmitting}
        onConfirm={() => void handleConfirmStatusTransition()}
        onCancel={() => {
          if (!isLifecycleSubmitting) setPendingTransition(null);
        }}
      />

      {resolveModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isLifecycleSubmitting) {
              setResolveModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-xl border border-border-strong bg-surface p-6 shadow-overlay">
            <div className="flex items-start justify-between gap-4 border-b border-border-subtle pb-4">
              <div>
                <h2
                  id="resolve-modal-title"
                  className="text-lg font-semibold text-ink"
                >
                  Resolve Incident
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Document root cause and mitigation before moving this incident to Resolved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isLifecycleSubmitting) setResolveModalOpen(false);
                }}
                aria-label="Close resolve modal"
                className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleResolveSubmit} className="mt-5 space-y-4">
              <TextareaField
                id="resolve-root-cause"
                label="Root Cause"
                required
                rows={3}
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                placeholder="Explain the underlying technical failure..."
                helperText="Minimum 5 characters."
              />

              <TextareaField
                id="resolve-description"
                label="Resolution Description"
                required
                rows={3}
                value={resolutionDescription}
                onChange={(e) => setResolutionDescription(e.target.value)}
                placeholder="Describe the remediation applied and how recovery was verified..."
                helperText="Minimum 5 characters."
              />

              <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setResolveModalOpen(false)}
                  disabled={isLifecycleSubmitting}
                  className="inline-flex min-h-[38px] cursor-pointer items-center rounded-lg border border-border-subtle bg-surface-elevated px-4 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLifecycleSubmitting}
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLifecycleSubmitting ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Resolving...</span>
                    </>
                  ) : (
                    <span>Mark as Resolved</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-incident-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingEdit) {
              setEditModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-xl border border-border-strong bg-surface p-6 shadow-overlay">
            <div className="flex items-start justify-between gap-4 border-b border-border-subtle pb-4">
              <div>
                <h2
                  id="edit-incident-modal-title"
                  className="text-lg font-semibold text-ink"
                >
                  Edit Incident Details
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Updates are logged automatically in the incident audit history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isSavingEdit) setEditModalOpen(false);
                }}
                aria-label="Close edit modal"
                className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-5 space-y-4">
              <FormField
                id="edit-title"
                label="Title"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  id="edit-severity"
                  label="Severity"
                  value={editSeverity}
                  onChange={(e) =>
                    setEditSeverity(e.target.value as IncidentSeverity)
                  }
                >
                  {SEVERITIES.map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </SelectField>

                <FormField
                  id="edit-category"
                  label="Category"
                  required
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                />
              </div>

              <SelectField
                id="edit-service"
                label="Service"
                value={editServiceId}
                onChange={(e) => setEditServiceId(e.target.value)}
              >
                <option value="">Application-wide</option>
                {appServices.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.name} ({svc.service_type})
                  </option>
                ))}
              </SelectField>

              <TextareaField
                id="edit-description"
                label="Description"
                required
                rows={4}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />

              <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  disabled={isSavingEdit}
                  className="inline-flex min-h-[38px] cursor-pointer items-center rounded-lg border border-border-subtle bg-surface-elevated px-4 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSavingEdit ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </DashboardShell>
  );
}

export default function IncidentDetailPage() {
  return (
    <ProtectedRoute>
      <IncidentDetailContent />
    </ProtectedRoute>
  );
}
