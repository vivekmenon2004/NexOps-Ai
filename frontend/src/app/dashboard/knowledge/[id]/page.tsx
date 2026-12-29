"use client";

import { useCallback, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Download, Pencil, RotateCw, Trash2, Upload } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import {
  DANGER_BUTTON,
  SECONDARY_BUTTON,
} from "@/components/knowledge/buttons";
import {
  DocumentStatusBadge,
  FILE_TYPE_LABELS,
} from "@/components/knowledge/DocumentBadges";
import { EditDocumentModal } from "@/components/knowledge/EditDocumentModal";
import { UploadDocumentModal } from "@/components/knowledge/UploadDocumentModal";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { usePolling } from "@/hooks/usePolling";
import { ApiRequestError } from "@/lib/auth-api";
import { formatBytes, formatDateTime } from "@/lib/formatters";
import {
  deleteDocument,
  downloadDocument,
  fetchDocument,
  fetchKnowledgeOverview,
  retryDocument,
} from "@/lib/knowledge-api";
import { fetchApplications } from "@/lib/operations-api";
import type { KnowledgeDocumentDetail } from "@/types/knowledge";
import type { Application } from "@/types/operations";

type OpenDialog =
  | { kind: "replace"; maxBytes: number }
  | { kind: "edit"; applications: Application[] | null }
  | { kind: "delete" };

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right text-ink-secondary">
        {value}
      </dd>
    </div>
  );
}

function describePreview(document: KnowledgeDocumentDetail): string {
  if (document.status === "Failed") {
    return "No text is available because processing failed.";
  }
  if (document.status === "Completed") return "No preview is available.";
  return "The text will appear here after processing.";
}

function DocumentContent({
  token,
  isAdmin,
  documentId,
}: {
  token: string;
  isAdmin: boolean;
  documentId: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  const load = useCallback(
    () => fetchDocument(token, documentId),
    [documentId, token]
  );
  const { data: document, error, retry } = useApiQuery(load, refreshKey);
  usePolling(
    document?.status === "Pending" || document?.status === "Processing",
    refresh
  );

  async function runAction(action: () => Promise<void>) {
    setIsBusy(true);
    try {
      await action();
    } catch (caught) {
      showToast(
        caught instanceof ApiRequestError
          ? caught.message
          : "The action could not be completed.",
        "error"
      );
    } finally {
      setIsBusy(false);
    }
  }

  function finishDialog(message: string) {
    closeDialog();
    showToast(message, "success");
    refresh();
  }

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Knowledge Base", href: "/dashboard/knowledge" },
        { label: document?.title ?? "Document" },
      ]}
    >
      {error ? (
        <ErrorState
          title="Unable to load document"
          message={error}
          onRetry={retry}
        />
      ) : !document ? (
        <LoadingSkeleton variant="panel" />
      ) : (
        <div className="space-y-6">
          <PageHeader
            title={document.title}
            description={document.original_filename}
            badge={<DocumentStatusBadge status={document.status} />}
            actions={
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void runAction(() => downloadDocument(token, document))
                  }
                  className={SECONDARY_BUTTON}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download</span>
                </button>
                {document.can_manage ? (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(async () => {
                          const applications = isAdmin
                            ? await fetchApplications(token, {
                                pageSize: 100,
                                isActive: true,
                              })
                            : null;
                          setDialog({
                            kind: "edit",
                            applications: applications?.items ?? null,
                          });
                        })
                      }
                      className={SECONDARY_BUTTON}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(async () => {
                          const overview = await fetchKnowledgeOverview(token);
                          setDialog({
                            kind: "replace",
                            maxBytes: overview.max_file_bytes,
                          });
                        })
                      }
                      className={SECONDARY_BUTTON}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Replace file</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDialog({ kind: "delete" })}
                      className={DANGER_BUTTON}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </>
                ) : null}
              </>
            }
          />

          {document.status === "Failed" || document.can_retry ? (
            <div
              role="status"
              className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200 sm:flex-row sm:items-center"
            >
              <p>
                {document.processing_error ??
                  "This document was processed with a different embedding model and is not included in search. Process it again to include it."}
              </p>
              {document.can_retry ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void runAction(async () => {
                      await retryDocument(token, document.id);
                      showToast("Processing has been queued.", "success");
                      refresh();
                    })
                  }
                  className={`${SECONDARY_BUTTON} shrink-0`}
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Process again</span>
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-3">
            <section
              aria-label="Text preview"
              className="min-w-0 rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6 lg:col-span-2"
            >
              <h2 className="text-sm font-medium text-ink">Text preview</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                The first passage of the extracted text
              </p>
              {document.content_preview ? (
                <pre className="mt-4 max-h-[480px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border-subtle bg-canvas p-4 font-mono text-xs leading-relaxed text-ink-secondary">
                  {document.content_preview}
                </pre>
              ) : (
                <p className="mt-4 text-xs text-ink-muted">
                  {describePreview(document)}
                </p>
              )}
            </section>

            <section
              aria-label="Document details"
              className="min-w-0 rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6"
            >
              <h2 className="text-sm font-medium text-ink">Details</h2>
              <dl className="mt-4 space-y-3.5 text-xs">
                <DetailRow
                  label="Application"
                  value={document.application_name ?? "Organization-wide"}
                />
                <DetailRow
                  label="File"
                  value={`${FILE_TYPE_LABELS[document.file_type]}, ${formatBytes(document.file_size)}`}
                />
                <DetailRow label="Version" value={document.version} />
                <DetailRow label="Uploaded by" value={document.uploader_name} />
                <DetailRow
                  label="Uploaded"
                  value={formatDateTime(document.created_at)}
                />
                <DetailRow
                  label="Processed"
                  value={formatDateTime(document.processed_at)}
                />
                <DetailRow label="Pages" value={document.page_count ?? "—"} />
                <DetailRow
                  label="Characters"
                  value={document.extracted_characters?.toLocaleString() ?? "—"}
                />
                <DetailRow label="Chunks" value={document.chunk_count} />
                <DetailRow
                  label="Embedding"
                  value={
                    document.embedding_model
                      ? `${document.embedding_model}, ${document.embedding_dimension} dimensions`
                      : "—"
                  }
                />
              </dl>
            </section>
          </div>
        </div>
      )}

      {document && dialog?.kind === "replace" ? (
        <UploadDocumentModal
          token={token}
          maxBytes={dialog.maxBytes}
          replacing={document}
          onClose={closeDialog}
          onSuccess={() =>
            finishDialog("File replaced. Processing has been queued.")
          }
        />
      ) : null}
      {document && dialog?.kind === "edit" ? (
        <EditDocumentModal
          token={token}
          document={document}
          applications={dialog.applications}
          onClose={closeDialog}
          onSuccess={() => finishDialog("Document updated.")}
        />
      ) : null}
      <ConfirmDialog
        open={document !== null && dialog?.kind === "delete"}
        title="Delete document"
        description={`Permanently delete "${document?.title ?? ""}", its file, and its search index? This cannot be undone.`}
        confirmLabel="Delete document"
        variant="danger"
        isSubmitting={isBusy}
        onCancel={closeDialog}
        onConfirm={() =>
          void runAction(async () => {
            await deleteDocument(token, documentId);
            showToast("Document deleted.", "success");
            router.push("/dashboard/knowledge");
          })
        }
      />
    </DashboardShell>
  );
}

function DocumentPageContent() {
  const { token, user } = useAuth();
  const { id } = useParams<{ id: string }>();
  return token && user ? (
    <DocumentContent
      token={token}
      isAdmin={user.role === "Administrator"}
      documentId={id}
    />
  ) : null;
}

export default function DocumentPage() {
  return (
    <ProtectedRoute>
      <DocumentPageContent />
    </ProtectedRoute>
  );
}
