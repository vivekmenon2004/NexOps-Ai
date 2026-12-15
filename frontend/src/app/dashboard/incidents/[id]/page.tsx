"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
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
import { RoleBadge } from "@/components/auth/RoleBadge";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  IncidentStatusBadge,
  SeverityBadge,
} from "@/components/operations/StatusBadges";
import { ConfirmActionModal } from "@/components/users/ConfirmActionModal";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/auth-api";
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
} from "@/types/operations";

const SEVERITIES: IncidentSeverity[] = ["Low", "Medium", "High", "Critical"];
const MAX_LOG_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function IncidentDetailContent() {
  const params = useParams<{ id: string }>();
  const incidentId = params.id;
  const { token, user } = useAuth();

  const isAdmin = user?.role === "Administrator";
  const canModify = user?.role === "Administrator" || user?.role === "Developer";

  const [incident, setIncident] = useState<Incident | null>(null);
  const [comments, setComments] = useState<IncidentComment[]>([]);
  const [history, setHistory] = useState<IncidentHistoryEntry[]>([]);
  const [logs, setLogs] = useState<IncidentLog[]>([]);
  const [appDevelopers, setAppDevelopers] = useState<ApplicationAssignment[]>([]);
  const [appServices, setAppServices] = useState<ApplicationService[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Assignment state
  const [selectedDevId, setSelectedDevId] = useState("");
  const [confirmAssignOpen, setConfirmAssignOpen] = useState(false);

  // Status transition confirmation (Investigating / Closed)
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

  // Comment state
  const [newComment, setNewComment] = useState("");
  const [isPostingComment, setIsPostingComment] = useState(false);

  // Log upload / download state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploadingLog, setIsUploadingLog] = useState(false);
  const [downloadingLogId, setDownloadingLogId] = useState<string | null>(null);

  const loadIncidentWorkspace = useCallback(async () => {
    if (!token || !incidentId) return;
    setIsLoading(true);
    setErrorMessage(null);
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

      const [assignData, svcData] = await Promise.all([
        fetchApplicationAssignments(token, incData.application_id),
        fetchApplicationServices(token, incData.application_id, false),
      ]);
      setAppDevelopers(
        assignData.filter(
          (a) => a.user_role === "Developer" && a.user_is_active
        )
      );
      setAppServices(svcData);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to load incident details."
      );
    } finally {
      setIsLoading(false);
    }
  }, [incidentId, token]);

  useEffect(() => {
    void loadIncidentWorkspace();
  }, [loadIncidentWorkspace]);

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
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const updated = await assignIncident(
        token,
        incident.id,
        selectedDevId || null
      );
      setIncident(updated);
      setConfirmAssignOpen(false);
      setFeedbackMessage(
        updated.assignee
          ? `Assigned incident to ${updated.assignee.full_name}.`
          : "Removed developer assignment."
      );
      await refreshAuditAndLogs();
    } catch (error) {
      setConfirmAssignOpen(false);
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to assign incident."
      );
    } finally {
      setIsLifecycleSubmitting(false);
    }
  }

  async function handleConfirmStatusTransition() {
    if (!token || !incident || !pendingTransition) return;
    setIsLifecycleSubmitting(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const updated =
        pendingTransition === "Closed"
          ? await closeIncident(token, incident.id)
          : await transitionIncidentStatus(token, incident.id, pendingTransition);
      setIncident(updated);
      setPendingTransition(null);
      setFeedbackMessage(`Incident status changed to ${updated.status}.`);
      await refreshAuditAndLogs();
    } catch (error) {
      setPendingTransition(null);
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Status transition failed."
      );
    } finally {
      setIsLifecycleSubmitting(false);
    }
  }

  async function handleResolveSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident) return;
    if (rootCause.trim().length < 5 || resolutionDescription.trim().length < 5) {
      setErrorMessage(
        "Both root cause and resolution description require at least 5 characters."
      );
      return;
    }
    setIsLifecycleSubmitting(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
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
      setFeedbackMessage("Incident resolved and findings recorded.");
      await refreshAuditAndLogs();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to resolve incident."
      );
    } finally {
      setIsLifecycleSubmitting(false);
    }
  }

  function openEditModal() {
    if (!incident) return;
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
    setErrorMessage(null);
    setFeedbackMessage(null);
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
      setFeedbackMessage("Incident details updated.");
      await refreshAuditAndLogs();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to update incident."
      );
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleAddComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident || !newComment.trim()) return;
    setIsPostingComment(true);
    setErrorMessage(null);
    try {
      await addIncidentComment(token, incident.id, newComment.trim());
      setNewComment("");
      setFeedbackMessage("Comment added.");
      await refreshAuditAndLogs();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to post comment."
      );
    } finally {
      setIsPostingComment(false);
    }
  }

  async function handleUploadLog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !incident || !selectedFile) return;
    setErrorMessage(null);
    setFeedbackMessage(null);

    const lowerName = selectedFile.name.toLowerCase();
    if (!lowerName.endsWith(".log") && !lowerName.endsWith(".txt")) {
      setErrorMessage("Only .log and .txt log files are accepted.");
      return;
    }
    if (selectedFile.size === 0) {
      setErrorMessage("Selected log file is empty.");
      return;
    }
    if (selectedFile.size > MAX_LOG_BYTES) {
      setErrorMessage("Log file exceeds the 5 MB upload limit.");
      return;
    }

    setIsUploadingLog(true);
    try {
      const uploaded = await uploadIncidentLog(token, incident.id, selectedFile);
      setSelectedFile(null);
      setFeedbackMessage(`Uploaded log "${uploaded.original_filename}".`);
      await refreshAuditAndLogs();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to upload log file."
      );
    } finally {
      setIsUploadingLog(false);
    }
  }

  async function handleDownloadLog(logItem: IncidentLog) {
    if (!token) return;
    setDownloadingLogId(logItem.id);
    setErrorMessage(null);
    try {
      await downloadIncidentLog(token, logItem.id, logItem.original_filename);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to download log file."
      );
    } finally {
      setDownloadingLogId(null);
    }
  }

  const isClosed = incident?.status === "Closed";
  const canMutateIncident = Boolean(incident && canModify && !isClosed);

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/dashboard/incidents"
            className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-400 transition-colors duration-200 hover:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Incidents</span>
          </Link>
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
            <span>Loading incident workspace...</span>
          </div>
        ) : incident ? (
          <>
            <section
              aria-label="Incident Summary"
              className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-lg"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-300">
                      {incident.incident_number}
                    </span>
                    <IncidentStatusBadge status={incident.status} />
                    <SeverityBadge severity={incident.severity} />
                    <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
                      {incident.category}
                    </span>
                  </div>
                  <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-50">
                    {incident.title}
                  </h1>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                    {incident.description}
                  </p>
                </div>

                {canMutateIncident ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    {incident.status === "Open" ? (
                      <button
                        type="button"
                        onClick={() => setPendingTransition("Investigating")}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-amber-500"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Start Investigation</span>
                      </button>
                    ) : null}

                    {incident.status === "Investigating" ? (
                      <button
                        type="button"
                        onClick={() => setResolveModalOpen(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-emerald-500"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Resolve Incident</span>
                      </button>
                    ) : null}

                    {incident.status === "Resolved" ? (
                      <button
                        type="button"
                        onClick={() => setPendingTransition("Closed")}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500"
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Close Incident</span>
                      </button>
                    ) : null}
                  </div>
                ) : isClosed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-300">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Closed · Read-Only</span>
                  </span>
                ) : null}
              </div>

              <dl className="mt-5 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Application</dt>
                  <dd className="mt-1 text-sm font-medium text-indigo-300">
                    <Link
                      href={`/dashboard/applications/${incident.application_id}`}
                      className="cursor-pointer hover:underline"
                    >
                      {incident.application_name}
                    </Link>
                  </dd>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Service</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-200">
                    {incident.service_name ?? "Application-wide"}
                  </dd>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Assigned Developer</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-100">
                    {incident.assignee
                      ? `${incident.assignee.full_name}`
                      : "Unassigned"}
                  </dd>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
                  <dt className="text-slate-400">Reported By</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-200">
                    {incident.creator.full_name}
                  </dd>
                  <dd className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {new Date(incident.created_at).toLocaleString()}
                  </dd>
                </div>
              </dl>

              {isAdmin && !isClosed ? (
                <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                    <UserCheck className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <label htmlFor="assign-dev-select">Assign Developer:</label>
                  </div>
                  <select
                    id="assign-dev-select"
                    value={selectedDevId}
                    onChange={(e) => setSelectedDevId(e.target.value)}
                    className="min-w-[240px] flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none sm:max-w-sm"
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
                    disabled={selectedDevId === (incident.assigned_to ?? "")}
                    className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Update Assignment
                  </button>
                  {appDevelopers.length === 0 ? (
                    <span className="text-[11px] text-amber-300">
                      Assign an active Developer to {incident.application_name} first.
                    </span>
                  ) : null}
                </div>
              ) : null}

              {incident.root_cause || incident.resolution_description ? (
                <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-emerald-300">
                      Resolution Findings
                    </h2>
                    {incident.resolver && incident.resolved_at ? (
                      <span className="font-mono text-[11px] text-slate-400">
                        Resolved by {incident.resolver.full_name} on{" "}
                        {new Date(incident.resolved_at).toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                        Root Cause
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">
                        {incident.root_cause}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                        Resolution Description
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">
                        {incident.resolution_description}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section
                aria-label="Incident Comments"
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
              >
                <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
                  <MessageSquare className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-100">
                    Comments ({comments.length})
                  </h2>
                </div>

                {comments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No comments posted yet.
                  </p>
                ) : (
                  <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">
                    {comments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-100">
                              {c.author_name}
                            </span>
                            <RoleBadge role={c.author_role} />
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">
                            {new Date(c.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">
                          {c.comment}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {canMutateIncident ? (
                  <form onSubmit={handleAddComment} className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                    <label htmlFor="new-comment" className="sr-only">
                      Add investigation comment
                    </label>
                    <textarea
                      id="new-comment"
                      rows={3}
                      required
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder="Add investigation notes or status update..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isPostingComment || !newComment.trim()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isPostingComment ? "Posting..." : "Post Comment"}</span>
                      </button>
                    </div>
                  </form>
                ) : null}
              </section>

              <section
                aria-label="Uploaded Log Attachments"
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-slate-100">
                      Incident Logs ({logs.length})
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    .log / .txt · max 5 MB
                  </span>
                </div>

                {logs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No log files uploaded for this incident yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {logs.map((logItem) => (
                      <div
                        key={logItem.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-semibold text-slate-100">
                            {logItem.original_filename}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {formatBytes(logItem.file_size)} · Uploaded by{" "}
                            {logItem.uploader_name} ·{" "}
                            {new Date(logItem.uploaded_at).toLocaleString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDownloadLog(logItem)}
                          disabled={downloadingLogId === logItem.id}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 disabled:opacity-60"
                        >
                          {downloadingLogId === logItem.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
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
                    className="mt-4 space-y-3 border-t border-slate-800 pt-4"
                  >
                    <label
                      htmlFor="incident-log-upload"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Upload Diagnostic Log (.log or .txt, up to 5 MB)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        id="incident-log-upload"
                        type="file"
                        accept=".log,.txt,text/plain"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          setSelectedFile(file);
                        }}
                        className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-300 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1 file:text-xs file:font-medium file:text-slate-200"
                      />
                      <button
                        type="submit"
                        disabled={!selectedFile || isUploadingLog}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isUploadingLog ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isUploadingLog ? "Uploading..." : "Upload Log"}</span>
                      </button>
                    </div>
                  </form>
                ) : null}
              </section>
            </div>

            <section
              aria-label="Incident Audit History"
              className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-100">
                    Audit History ({history.length})
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  Immutable Audit Trail
                </span>
              </div>

              {history.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  No audit events recorded.
                </p>
              ) : (
                <ol className="mt-4 space-y-3">
                  {history.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-300">
                            {entry.action}
                          </span>
                          <span className="font-medium text-slate-100">
                            {entry.actor_name}
                          </span>
                          <RoleBadge role={entry.actor_role} />
                        </div>
                        {entry.previous_value || entry.new_value ? (
                          <p className="text-slate-300">
                            {entry.previous_value ? (
                              <span className="text-slate-400">
                                {entry.previous_value} →{" "}
                              </span>
                            ) : null}
                            <span className="text-slate-200">
                              {entry.new_value ?? ""}
                            </span>
                          </p>
                        ) : null}
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        ) : null}
      </div>

      <ConfirmActionModal
        open={confirmAssignOpen}
        title="Confirm Developer Assignment"
        description={
          selectedDevId
            ? `Assign ${incident?.incident_number ?? "this incident"} to the selected Developer?`
            : `Remove the assigned Developer from ${incident?.incident_number ?? "this incident"}?`
        }
        confirmLabel="Confirm Assignment"
        isSubmitting={isLifecycleSubmitting}
        onConfirm={() => void handleConfirmAssignment()}
        onCancel={() => {
          if (!isLifecycleSubmitting) setConfirmAssignOpen(false);
        }}
      />

      <ConfirmActionModal
        open={pendingTransition !== null}
        title={
          pendingTransition === "Closed"
            ? "Confirm Incident Closure"
            : "Start Incident Investigation"
        }
        description={
          pendingTransition === "Closed"
            ? `Close ${incident?.incident_number ?? "this incident"}? Closed incidents become read-only and cannot be modified through normal workflow actions.`
            : `Transition ${incident?.incident_number ?? "this incident"} from Open to Investigating?`
        }
        confirmLabel={
          pendingTransition === "Closed"
            ? "Close Incident"
            : "Move to Investigating"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2
                id="resolve-modal-title"
                className="text-base font-semibold text-slate-100"
              >
                Resolve Incident
              </h2>
              <button
                type="button"
                onClick={() => setResolveModalOpen(false)}
                disabled={isLifecycleSubmitting}
                aria-label="Close resolution dialog"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleResolveSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="resolve-root-cause"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Root Cause
                </label>
                <textarea
                  id="resolve-root-cause"
                  rows={3}
                  required
                  value={rootCause}
                  onChange={(e) => setRootCause(e.target.value)}
                  placeholder="Document verified root cause..."
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="resolve-desc"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Resolution Description
                </label>
                <textarea
                  id="resolve-desc"
                  rows={3}
                  required
                  value={resolutionDescription}
                  onChange={(e) => setResolutionDescription(e.target.value)}
                  placeholder="Document mitigation steps and verification..."
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => setResolveModalOpen(false)}
                  disabled={isLifecycleSubmitting}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLifecycleSubmitting}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {isLifecycleSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>Confirm Resolution</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-incident-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2
                id="edit-incident-title"
                className="text-base font-semibold text-slate-100"
              >
                Edit Incident Details
              </h2>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                disabled={isSavingEdit}
                aria-label="Close edit incident dialog"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="edit-inc-title"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Title
                </label>
                <input
                  id="edit-inc-title"
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-inc-cat"
                    className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                  >
                    Category
                  </label>
                  <input
                    id="edit-inc-cat"
                    type="text"
                    required
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-inc-sev"
                    className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                  >
                    Severity
                  </label>
                  <select
                    id="edit-inc-sev"
                    value={editSeverity}
                    onChange={(e) =>
                      setEditSeverity(e.target.value as IncidentSeverity)
                    }
                    className="mt-1.5 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  >
                    {SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label
                  htmlFor="edit-inc-svc"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Service
                </label>
                <select
                  id="edit-inc-svc"
                  value={editServiceId}
                  onChange={(e) => setEditServiceId(e.target.value)}
                  className="mt-1.5 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Application-wide / None</option>
                  {appServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name} ({svc.service_type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-inc-desc"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Description
                </label>
                <textarea
                  id="edit-inc-desc"
                  rows={4}
                  required
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  disabled={isSavingEdit}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
                >
                  {isSavingEdit ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>Save Changes</span>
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
