"use client";

import { useState } from "react";
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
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
      aria-label="Foundation Connectivity Status"
      className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg backdrop-blur"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Foundation Connectivity
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Live verification against{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">
              {publicApiUrl}/api/v1/health/ready
            </code>
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
          />
          {isRefreshing ? "Checking..." : "Re-check"}
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Frontend
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-100">Online</p>
          <p className="mt-0.5 font-mono text-xs text-slate-400">GET /health</p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Backend API
            </span>
            {isBackendReady ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : check.reachable ? (
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            ) : (
              <XCircle className="h-4 w-4 text-rose-400" />
            )}
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-100">
            {isBackendReady
              ? "Ready"
              : check.reachable
                ? "Degraded"
                : "Unreachable"}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-400">
            /api/v1/health/ready
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              PostgreSQL
            </span>
            {isDbConnected ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <XCircle className="h-4 w-4 text-rose-400" />
            )}
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-100">
            {isDbConnected ? "Connected" : "Unavailable"}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-400">
            pgvector (pg17)
          </p>
        </div>
      </div>
    </section>
  );
}
