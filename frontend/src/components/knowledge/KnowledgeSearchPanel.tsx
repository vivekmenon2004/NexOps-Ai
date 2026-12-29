"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Loader2, SearchX } from "lucide-react";
import { FileTypeBadge } from "@/components/knowledge/DocumentBadges";
import { PRIMARY_BUTTON } from "@/components/knowledge/buttons";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { SearchInput } from "@/components/ui/SearchInput";
import { ApiRequestError } from "@/lib/auth-api";
import { searchKnowledge } from "@/lib/knowledge-api";
import type { KnowledgeSearchResult } from "@/types/knowledge";
import type { Application } from "@/types/operations";

interface KnowledgeSearchPanelProps {
  token: string;
  applications: Application[];
  isConfigured: boolean;
}

function describeLocation(result: KnowledgeSearchResult): string | null {
  const parts: string[] = [];
  if (result.page_start !== null) {
    parts.push(
      result.page_end !== null && result.page_end !== result.page_start
        ? `Pages ${result.page_start}-${result.page_end}`
        : `Page ${result.page_start}`
    );
  }
  if (result.section) parts.push(`Section: ${result.section}`);
  return parts.length > 0 ? parts.join(", ") : null;
}

function SearchResult({ result }: { result: KnowledgeSearchResult }) {
  const location = describeLocation(result);
  return (
    <li className="rounded-lg border border-border-subtle bg-canvas p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <Link
            href={`/dashboard/knowledge/${result.document_id}`}
            className="break-words text-sm font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {result.document_title}
          </Link>
          <p className="mt-0.5 break-words text-xs text-ink-muted">
            {result.application_name ?? "Organization-wide"}
            {location ? `, ${location}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <FileTypeBadge fileType={result.file_type} />
          <span
            className="font-mono text-xs text-ink-secondary"
            title="Cosine similarity to your query. Higher is closer."
          >
            {result.similarity.toFixed(2)} similarity
          </span>
        </div>
      </div>
      <p className="mt-3 max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-secondary">
        {result.content}
      </p>
    </li>
  );
}

export function KnowledgeSearchPanel({
  token,
  applications,
  isConfigured,
}: KnowledgeSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const [results, setResults] = useState<KnowledgeSearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const latestRequest = useRef(0);

  function reset() {
    latestRequest.current += 1;
    setResults(null);
    setError(null);
    setIsSearching(false);
  }

  async function runSearch() {
    const text = query.trim();
    if (text.length < 2) return;
    const request = ++latestRequest.current;
    setError(null);
    setIsSearching(true);
    try {
      const found = await searchKnowledge(token, text, applicationId || null);
      if (request === latestRequest.current) setResults(found);
    } catch (caught) {
      if (request !== latestRequest.current) return;
      setResults(null);
      setError(
        caught instanceof ApiRequestError ? caught.message : "Search failed."
      );
    } finally {
      if (request === latestRequest.current) setIsSearching(false);
    }
  }

  return (
    <section
      aria-label="Search knowledge"
      className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6"
    >
      <h2 className="text-sm font-medium text-ink">Search knowledge</h2>
      <p className="mt-0.5 text-xs text-ink-muted">
        Finds passages by meaning in the processed documents you can read
      </p>

      {isConfigured ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch();
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <SearchInput
            ariaLabel="Search knowledge"
            value={query}
            onChange={(value) => setQuery(value.slice(0, 1000))}
            onClear={() => {
              setQuery("");
              reset();
            }}
            placeholder="How do I restart the payment gateway?"
            className="flex-1"
          />
          <FilterDropdown
            id="knowledge-search-application"
            label="Search in"
            value={applicationId}
            allLabel="All my documents"
            options={applications.map((app) => ({
              label: `${app.name} (${app.environment})`,
              value: app.id,
            }))}
            onChange={(value) => {
              setApplicationId(value);
              reset();
            }}
            className="sm:w-56"
          />
          <button
            type="submit"
            disabled={isSearching || query.trim().length < 2}
            className={PRIMARY_BUTTON}
          >
            {isSearching ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : null}
            <span>{isSearching ? "Searching..." : "Search"}</span>
          </button>
        </form>
      ) : (
        <p className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-200">
          Search and document processing are unavailable until an Administrator
          sets GEMINI_API_KEY on the server. Uploaded documents are kept and can
          be processed later.
        </p>
      )}

      <div aria-live="polite" className={error || results ? "mt-4" : ""}>
        {error ? (
          <ErrorState
            title="Search failed"
            message={error}
            onRetry={() => void runSearch()}
          />
        ) : results && results.length > 0 ? (
          <>
            <p className="mb-3 text-xs text-ink-muted">
              {results.length === 1
                ? "1 passage"
                : `The ${results.length} closest passages`}
              . Results with low similarity may be unrelated.
            </p>
            <ol className={`space-y-3 ${isSearching ? "opacity-50" : ""}`}>
              {results.map((result) => (
                <SearchResult key={result.chunk_id} result={result} />
              ))}
            </ol>
          </>
        ) : results ? (
          <EmptyState
            icon={SearchX}
            title="No processed documents to search"
            description="Passages appear here once a document you can read has been processed."
          />
        ) : null}
      </div>
    </section>
  );
}
