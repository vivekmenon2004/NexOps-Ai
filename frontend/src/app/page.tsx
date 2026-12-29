import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  Boxes,
  FileSearch,
  Layers,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { HomeHeaderActions } from "@/components/auth/HomeHeaderActions";
import { NexOpsBrand } from "@/components/auth/NexOpsBrand";
import { SystemHealthPanel } from "@/components/SystemHealthPanel";
import { fetchServerBackendReadiness } from "@/lib/api";
import { getPublicApiBaseUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

const PLATFORM_CAPABILITIES = [
  {
    title: "Application & service catalog",
    description:
      "Track managed applications, environment boundaries, service dependencies, and user assignments.",
    status: "Active",
    icon: Boxes,
  },
  {
    title: "Incident lifecycle control",
    description:
      "Enforce structured triage from Open through Investigating, Resolved, and Closed with immutable history.",
    status: "Active",
    icon: AlertOctagon,
  },
  {
    title: "Role-based access control",
    description:
      "Object-level enforcement across Administrator, Developer, and Viewer workspaces with Bearer JWT.",
    status: "Active",
    icon: ShieldCheck,
  },
  {
    title: "Diagnostic log vault",
    description:
      "Upload and retrieve plain-text .log and .txt incident attachments with strict size and path guards.",
    status: "Active",
    icon: Terminal,
  },
  {
    title: "Knowledge base retrieval",
    description:
      "Semantic runbook and postmortem indexing backed by PostgreSQL pgvector.",
    status: "Planned",
    icon: FileSearch,
  },
  {
    title: "AI investigation & MCP",
    description:
      "Root-cause correlation and Model Context Protocol connectors across services.",
    status: "Planned",
    icon: Layers,
  },
] as const;

export default async function HomePage() {
  const initialCheck = await fetchServerBackendReadiness();
  const publicApiUrl = getPublicApiBaseUrl();

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas">
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <NexOpsBrand href="/" subtitle="IT operations control plane" />
          <HomeHeaderActions />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:py-20">
        <section
          aria-label="Operations Overview Hero"
          className="grid gap-10 lg:grid-cols-12 lg:items-center"
        >
          <div className="space-y-6 lg:col-span-6">
            <h1 className="text-3xl font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-5xl">
              Incident control for engineering operations
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-ink-secondary sm:text-base">
              NexOps AI unifies application ownership, service topology,
              auditable incident lifecycles, and object-level RBAC on FastAPI
              and PostgreSQL. Sign in to triage active incidents or check live
              system readiness alongside.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href="/login"
                className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span>Open console</span>
                <ArrowRight
                  className="h-4 w-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
              <Link
                href="#connectivity"
                className="cursor-pointer rounded-md px-2 py-2 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Check readiness
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <SystemHealthPanel
              initialCheck={initialCheck}
              publicApiUrl={publicApiUrl}
            />
          </div>
        </section>

        <section aria-label="Platform Capabilities" className="mt-16 lg:mt-24">
          <div className="flex items-baseline justify-between border-b border-border-subtle pb-3">
            <h2 className="text-sm font-medium text-ink">Platform modules</h2>
            <span className="font-mono text-xs text-ink-muted">
              4 active · 2 planned
            </span>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_CAPABILITIES.map((capability) => {
              const Icon = capability.icon;
              const isPlanned = capability.status === "Planned";
              return (
                <div
                  key={capability.title}
                  className="rounded-xl border border-border-subtle bg-surface p-5 shadow-panel"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className="h-4 w-4 shrink-0 text-ink-muted"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-medium text-ink">
                        {capability.title}
                      </h3>
                    </div>
                    <span
                      className={`font-mono text-[11px] ${
                        isPlanned ? "text-ink-muted" : "text-status-success"
                      }`}
                    >
                      {capability.status}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
                    {capability.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-border-subtle py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-6">
          <span>NexOps AI · Enterprise IT operations control plane</span>
          <span className="font-mono">
            /health · /api/v1/health/ready
          </span>
        </div>
      </footer>
    </div>
  );
}
