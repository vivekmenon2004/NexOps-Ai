import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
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
    <div className="mx-auto max-w-lg rounded-2xl border border-rose-500/30 bg-slate-900/80 p-8 text-center shadow-xl backdrop-blur">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="mt-4 font-mono text-xs uppercase tracking-widest text-rose-400">
        HTTP 403 · Access Denied
      </p>
      <h1 className="mt-2 text-xl font-semibold text-slate-100">
        Insufficient Permissions
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">
        Your current role
        {currentRole ? (
          <>
            {" "}
            (<span className="font-semibold text-slate-100">{currentRole}</span>)
          </>
        ) : null}{" "}
        does not have authorization to view this section.
        {requiredRoles && requiredRoles.length > 0 ? (
          <>
            {" "}
            Required role:{" "}
            <span className="font-semibold text-indigo-300">
              {requiredRoles.join(", ")}
            </span>
            .
          </>
        ) : null}
      </p>
      <div className="mt-6 flex justify-center">
        <Link
          href="/dashboard"
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 transition-colors duration-200 hover:border-slate-600 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
}
