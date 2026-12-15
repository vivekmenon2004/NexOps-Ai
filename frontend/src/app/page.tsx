import {
  Activity,
  Database,
  FileSearch,
  Layers,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { HomeHeaderActions } from "@/components/auth/HomeHeaderActions";
import { SystemHealthPanel } from "@/components/SystemHealthPanel";
import { fetchServerBackendReadiness } from "@/lib/api";
import { getPublicApiBaseUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

const PLANNED_CAPABILITIES = [
  {
    title: "Failure Investigation",
    description:
      "Structured root-cause workflows for application outages and service degradations.",
    icon: ShieldAlert,
  },
  {
    title: "Technical Log Analysis",
    description:
      "Automated parsing and correlation across distributed application and infrastructure logs.",
    icon: Terminal,
  },
  {
    title: "RAG Knowledge Retrieval",
    description:
      "Semantic runbook and postmortem retrieval backed by PostgreSQL pgvector.",
    icon: FileSearch,
  },
  {
    title: "MCP Tool Integrations",
    description:
      "Standardised Model Context Protocol connectors for external observability and ticketing.",
    icon: Layers,
  },
] as const;

export default async function HomePage() {
  const initialCheck = await fetchServerBackendReadiness();
  const publicApiUrl = getPublicApiBaseUrl();

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/30 via-slate-950 to-slate-950">
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-500/15 text-indigo-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-slate-100">
                NexOps AI
              </span>
              <span className="ml-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                Under Development
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden font-mono text-xs text-slate-400 md:inline">
              Phase 2 · Auth &amp; RBAC
            </span>
            <HomeHeaderActions />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 text-xs font-medium text-indigo-300">
            <Database className="h-3.5 w-3.5" />
            AI-Powered IT Operations &amp; Incident Management
          </p>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
            NexOps AI Platform Foundation
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-300">
            This environment is currently running the initial engineering
            foundation for NexOps AI. Core infrastructure—Next.js App Router,
            FastAPI backend, PostgreSQL 17 with{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-sm text-indigo-300">
              pgvector
            </code>
            , and Docker Compose orchestration—is active. Operational modules
            will be delivered in upcoming phases.
          </p>
        </div>

        <div className="mt-10">
          <SystemHealthPanel
            initialCheck={initialCheck}
            publicApiUrl={publicApiUrl}
          />
        </div>

        <section aria-label="Planned Capabilities" className="mt-12">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Planned Platform Modules (Upcoming Phases)
            </h2>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {PLANNED_CAPABILITIES.map((capability) => {
              const Icon = capability.icon;
              return (
                <div
                  key={capability.title}
                  className="rounded-xl border border-slate-800/90 bg-slate-900/40 p-5"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-indigo-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {capability.title}
                    </h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-400">
                    {capability.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-6">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-2 px-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <span>NexOps AI · Enterprise IT Operations Foundation</span>
          <span className="font-mono">
            Frontend /health · Backend /api/v1/health/ready
          </span>
        </div>
      </footer>
    </div>
  );
}
