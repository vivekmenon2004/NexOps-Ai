"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import {
  DocumentStatusBadge,
  FILE_TYPE_LABELS,
  FileTypeBadge,
} from "@/components/knowledge/DocumentBadges";
import { SECONDARY_BUTTON } from "@/components/knowledge/buttons";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useQueryPage } from "@/hooks/useQueryPage";
import { formatBytes, formatDateTime } from "@/lib/formatters";
import {
  fetchDocuments,
  ORGANIZATION_WIDE,
  type DocumentFilters,
} from "@/lib/knowledge-api";
import type {
  DocumentFileType,
  DocumentStatus,
  KnowledgeDocument,
} from "@/types/knowledge";
import type { Application } from "@/types/operations";

const PAGE_SIZE = 10;
const STATUSES: DocumentStatus[] = [
  "Pending",
  "Processing",
  "Completed",
  "Failed",
];
const NO_FILTERS: DocumentFilters = {
  search: "",
  application: "",
  status: "",
  fileType: "",
};

const COLUMNS: DataTableColumn<KnowledgeDocument>[] = [
  {
    key: "title",
    header: "Document",
    render: (doc) => (
      <div className="min-w-0 max-w-xs">
        <Link
          href={`/dashboard/knowledge/${doc.id}`}
          className="line-clamp-2 break-words font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {doc.title}
        </Link>
        <p
          className="mt-0.5 truncate font-mono text-xs text-ink-muted"
          title={doc.original_filename}
        >
          {doc.original_filename}
        </p>
      </div>
    ),
  },
  {
    key: "type",
    header: "Type",
    render: (doc) => (
      <div className="whitespace-nowrap">
        <FileTypeBadge fileType={doc.file_type} />
        <p className="mt-1 font-mono text-xs text-ink-muted">
          {formatBytes(doc.file_size)}
        </p>
      </div>
    ),
  },
  {
    key: "application",
    header: "Application",
    render: (doc) => (
      <span className="text-xs text-ink-secondary">
        {doc.application_name ?? "Organization-wide"}
      </span>
    ),
  },
  {
    key: "uploaded",
    header: "Uploaded",
    render: (doc) => (
      <div className="whitespace-nowrap text-xs">
        <p className="text-ink-secondary">{doc.uploader_name}</p>
        <p className="mt-0.5 text-ink-muted">{formatDateTime(doc.created_at)}</p>
      </div>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (doc) => (
      <div className="max-w-[220px]">
        <DocumentStatusBadge status={doc.status} />
        {doc.processing_error ? (
          <p
            className="mt-1 line-clamp-2 text-xs text-ink-muted"
            title={doc.processing_error}
          >
            {doc.processing_error}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "chunks",
    header: "Chunks",
    align: "right",
    render: (doc) => (
      <span className="font-mono text-xs text-ink-secondary">
        {doc.chunk_count}
      </span>
    ),
  },
];

interface DocumentLibraryProps {
  token: string;
  applications: Application[];
  refreshKey: number;
}

export function DocumentLibrary({
  token,
  applications,
  refreshKey,
}: DocumentLibraryProps) {
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useQueryPage(filters);

  const load = useCallback(
    () => fetchDocuments(token, filters, page, PAGE_SIZE),
    [filters, page, token]
  );
  const { data, error, isLoading, retry } = useApiQuery(load, refreshKey);
  const isFiltered = Object.values(filters).some(Boolean);

  return (
    <section
      aria-label="Documents"
      className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setFilters({ ...filters, search: searchInput.trim() });
          }}
          className="flex flex-1 items-center gap-2"
        >
          <SearchInput
            ariaLabel="Search documents by title or filename"
            value={searchInput}
            onChange={(value) => setSearchInput(value.slice(0, 120))}
            onClear={() => {
              setSearchInput("");
              setFilters({ ...filters, search: "" });
            }}
            placeholder="Search title or filename"
            className="flex-1 sm:max-w-xs"
          />
          <button type="submit" className={SECONDARY_BUTTON}>
            Search
          </button>
        </form>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:flex">
          <FilterDropdown
            id="document-application-filter"
            label="Application"
            value={filters.application}
            allLabel="All documents"
            options={[
              { label: "Organization-wide", value: ORGANIZATION_WIDE },
              ...applications.map((app) => ({
                label: `${app.name} (${app.environment})`,
                value: app.id,
              })),
            ]}
            onChange={(value) => setFilters({ ...filters, application: value })}
            className="xl:w-48"
          />
          <FilterDropdown
            id="document-status-filter"
            label="Status"
            value={filters.status}
            allLabel="All statuses"
            options={STATUSES.map((value) => ({ label: value, value }))}
            onChange={(value) =>
              setFilters({ ...filters, status: value as DocumentStatus | "" })
            }
            className="xl:w-36"
          />
          <FilterDropdown
            id="document-type-filter"
            label="File type"
            value={filters.fileType}
            allLabel="All types"
            options={Object.entries(FILE_TYPE_LABELS).map(([value, label]) => ({
              label,
              value,
            }))}
            onChange={(value) =>
              setFilters({
                ...filters,
                fileType: value as DocumentFileType | "",
              })
            }
            className="xl:w-36"
          />
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={retry} />
      ) : (
        <>
          <DataTable
            columns={COLUMNS}
            rows={data?.items ?? []}
            getRowKey={(doc) => doc.id}
            isLoading={data === null}
            minWidthClass="min-w-[900px]"
            emptyState={
              <EmptyState
                icon={FileText}
                title="No documents found"
                description={
                  isFiltered
                    ? "No documents match these filters."
                    : "Documents for your applications will be listed here."
                }
              />
            }
          />
          {data ? (
            <Pagination
              page={page}
              totalPages={data.total_pages}
              totalItems={data.total}
              itemLabel={data.total === 1 ? "document" : "documents"}
              isLoading={isLoading}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}
    </section>
  );
}
