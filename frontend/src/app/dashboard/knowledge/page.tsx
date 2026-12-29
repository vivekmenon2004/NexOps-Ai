"use client";

import { useCallback, useState } from "react";
import { RefreshCw, Upload } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import {
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "@/components/knowledge/buttons";
import { DocumentLibrary } from "@/components/knowledge/DocumentLibrary";
import { KnowledgeSearchPanel } from "@/components/knowledge/KnowledgeSearchPanel";
import { UploadDocumentModal } from "@/components/knowledge/UploadDocumentModal";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { usePolling } from "@/hooks/usePolling";
import { fetchKnowledgeOverview } from "@/lib/knowledge-api";
import { fetchApplications } from "@/lib/operations-api";
import type { UserRole } from "@/types/auth";

function KnowledgeContent({ token, role }: { token: string; role: UserRole }) {
  const { showToast } = useToast();
  const [refreshKey, setRefreshKey] = useState(0);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);
  const closeUpload = useCallback(() => setIsUploadOpen(false), []);

  const loadOverview = useCallback(() => fetchKnowledgeOverview(token), [token]);
  const loadApplications = useCallback(
    () => fetchApplications(token, { pageSize: 100 }),
    [token]
  );
  const overview = useApiQuery(loadOverview, refreshKey);
  const applications = useApiQuery(loadApplications);
  const totals = overview.data;
  const applicationList = applications.data?.items ?? [];

  const inProgress = totals
    ? totals.pending_documents + totals.processing_documents
    : 0;
  usePolling(inProgress > 0, refresh);

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Knowledge Base" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          title="Knowledge Base"
          description="Technical documents for your applications, searchable by meaning"
          actions={
            <>
              <button
                type="button"
                onClick={refresh}
                className={SECONDARY_BUTTON}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
              {role !== "Viewer" ? (
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(true)}
                  disabled={!totals || !applications.data}
                  className={PRIMARY_BUTTON}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload document</span>
                </button>
              ) : null}
            </>
          }
        />

        {overview.error ? (
          <ErrorState message={overview.error} onRetry={overview.retry} />
        ) : totals ? (
          <section
            aria-label="Knowledge base totals"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <StatCard
              label="Total documents"
              value={totals.total_documents}
              helper="That you can read"
            />
            <StatCard
              label="Processed"
              value={totals.completed_documents}
              helper="Available in search"
              tone="success"
            />
            <StatCard
              label="In progress"
              value={inProgress}
              helper={`${totals.pending_documents} waiting, ${totals.processing_documents} processing`}
              tone="accent"
            />
            <StatCard
              label="Failed"
              value={totals.failed_documents}
              helper="Open a document to see why"
              tone="danger"
            />
          </section>
        ) : (
          <LoadingSkeleton variant="cards" />
        )}

        {applications.error ? (
          <ErrorState
            title="Unable to load applications"
            message={applications.error}
            onRetry={applications.retry}
          />
        ) : null}

        {totals ? (
          <KnowledgeSearchPanel
            token={token}
            applications={applicationList}
            isConfigured={totals.embedding_configured}
          />
        ) : null}

        <DocumentLibrary
          token={token}
          applications={applicationList}
          refreshKey={refreshKey}
        />
      </div>

      {isUploadOpen && totals ? (
        <UploadDocumentModal
          token={token}
          maxBytes={totals.max_file_bytes}
          applications={applicationList.filter((app) => app.is_active)}
          allowOrganizationWide={role === "Administrator"}
          onClose={closeUpload}
          onSuccess={(document) => {
            closeUpload();
            showToast(
              `Uploaded "${document.title}". Processing has been queued.`,
              "success"
            );
            refresh();
          }}
        />
      ) : null}
    </DashboardShell>
  );
}

function KnowledgePageContent() {
  const { token, user } = useAuth();
  return token && user ? (
    <KnowledgeContent token={token} role={user.role} />
  ) : null;
}

export default function KnowledgePage() {
  return (
    <ProtectedRoute>
      <KnowledgePageContent />
    </ProtectedRoute>
  );
}
