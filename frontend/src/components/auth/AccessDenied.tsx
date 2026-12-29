import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import type { UserRole } from "@/types/auth";

interface AccessDeniedProps {
  currentRole?: UserRole;
  requiredRoles?: UserRole[];
}

export function AccessDenied({
  currentRole,
  requiredRoles,
}: AccessDeniedProps) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-border-strong bg-surface p-8 text-center shadow-overlay">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-status-danger">
        <ShieldAlert className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </div>
      <p className="mt-4 font-mono text-xs text-status-danger">
        HTTP 403 · Access denied
      </p>
      <h1 className="mt-1.5 text-xl font-medium text-ink">
        Insufficient permissions
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        Your current role
        {currentRole ? (
          <>
            {" "}
            (<span className="font-medium text-ink">{currentRole}</span>)
          </>
        ) : null}{" "}
        does not have authorization to view this section.
        {requiredRoles && requiredRoles.length > 0 ? (
          <>
            {" "}
            Required role:{" "}
            <span className="font-medium text-ink">
              {requiredRoles.join(", ")}
            </span>
            .
          </>
        ) : null}
      </p>
      <div className="mt-6 flex justify-center">
        <Link
          href="/dashboard"
          className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-4 py-2 text-xs font-medium text-ink transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          <span>Return to overview</span>
        </Link>
      </div>
    </div>
  );
}
