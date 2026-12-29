"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { fetchPublicBackendReadiness } from "@/lib/api";
import type { BackendCheckResult } from "@/types/health";

interface SystemHealthPanelProps {
  initialCheck: BackendCheckResult;
  publicApiUrl: string;
}

export function SystemHealthPanel({
  initialCheck,
  publicApiUrl,
}: SystemHealthPanelProps) {
  const [check, setCheck] = useState<BackendCheckResult>(initialCheck);
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      const result = await fetchPublicBackendReadiness();
      setCheck(result);
    } finally {
      setIsRefreshing(false);
    }
  }

  const isBackendReady = check.reachable && check.data?.status === "ready";
  const isDbConnected = check.data?.database === "connected";

  return (
    <section
      id="connectivity"
      aria-label="Platform Connectivity Status"
      className="rounded-2xl border border-border-strong bg-surface p-5 shadow-panel sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                isBackendReady && isDbConnected
                  ? "bg-status-success"
                  : check.reachable
                    ? "bg-status-warning"
                    : "bg-status-danger"
              }`}
            />
            <h2 className="text-sm font-medium text-ink">System readiness</h2>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-ink-muted">
            {publicApiUrl}/api/v1/health/ready
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{isRefreshing ? "Checking..." : "Re-check"}</span>
        </button>
      </div>

      <div className="mt-4 divide-y divide-border-subtle rounded-lg border border-border-subtle bg-canvas/60">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs font-medium text-ink">Frontend shell</p>
            <p className="font-mono text-[11px] text-ink-muted">GET /health</p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-status-success">
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Online</span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs font-medium text-ink">FastAPI backend</p>
            <p className="font-mono text-[11px] text-ink-muted">
              /api/v1/health/ready
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-xs ${
              isBackendReady
                ? "text-status-success"
                : check.reachable
                  ? "text-status-warning"
                  : "text-status-danger"
            }`}
          >
            {isBackendReady ? (
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : check.reachable ? (
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>
              {isBackendReady
                ? "Ready"
                : check.reachable
                  ? "Degraded"
                  : "Unreachable"}
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs font-medium text-ink">PostgreSQL store</p>
            <p className="font-mono text-[11px] text-ink-muted">
              pgvector (pg17)
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-xs ${
              isDbConnected ? "text-status-success" : "text-status-danger"
            }`}
          >
            {isDbConnected ? (
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{isDbConnected ? "Connected" : "Unavailable"}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
