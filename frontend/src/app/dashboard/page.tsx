"use client";

import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  Boxes,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { RoleBadge } from "@/components/auth/RoleBadge";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types/auth";

const ROLE_CAPABILITIES: Record<UserRole, string[]> = {
  Administrator: [
    "Create, edit, deactivate, and assign applications across teams",
    "Manage services, manual health statuses, and user accounts",
    "Create, assign, investigate, resolve, comment on, and close incidents",
    "Upload and download incident diagnostic logs",
  ],
  Developer: [
    "View assigned applications and manage registered service components",
    "Report incidents, transition lifecycle states, comment, and upload logs",
    "Record root cause and resolution findings for assigned applications",
    "Restricted from application creation, assignment, and user administration",
  ],
  Viewer: [
    "View assigned applications, registered services, and permitted incidents",
    "Inspect incident comments, audit history, and download permitted logs",
    "Read-only access enforced across backend APIs and workspace UI",
  ],
};

function DashboardContent() {
  const { user } = useAuth();
  if (!user) return null;

  const capabilities = ROLE_CAPABILITIES[user.role];

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 text-xs font-medium text-indigo-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Authenticated Operations Workspace
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
              Welcome, {user.full_name}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Your session is verified via signed Bearer JWT and application-level RBAC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard/applications"
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors duration-200 hover:border-slate-600 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <Boxes className="h-4 w-4 text-indigo-400" aria-hidden="true" />
              <span>Applications</span>
            </Link>
            <Link
              href="/dashboard/incidents"
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <AlertOctagon className="h-4 w-4" aria-hidden="true" />
              <span>Incidents</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {user.role === "Administrator" ? (
              <Link
                href="/dashboard/users"
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2.5 text-sm font-semibold text-indigo-200 transition-colors duration-200 hover:bg-indigo-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Manage Users</span>
              </Link>
            ) : null}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section
            aria-label="Account Profile"
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <UserCheck
                  className="h-5 w-5 text-indigo-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-slate-100">
                  Account Profile
                </h2>
              </div>
              <RoleBadge role={user.role} />
            </div>

            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4 border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Full Name</dt>
                <dd className="font-medium text-slate-100">{user.full_name}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Email</dt>
                <dd className="font-mono text-xs text-slate-200">{user.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Account Status</dt>
                <dd className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{user.is_active ? "Active" : "Inactive"}</span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-slate-400">Member Since</dt>
                <dd className="font-mono text-xs text-slate-300">
                  {new Date(user.created_at).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </dd>
              </div>
            </dl>
          </section>

          <section
            aria-label="Role Permissions"
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
              <KeyRound
                className="h-5 w-5 text-indigo-400"
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold text-slate-100">
                Role Permissions ({user.role})
              </h2>
            </div>

            <ul className="mt-4 space-y-3">
              {capabilities.map((capability) => (
                <li
                  key={capability}
                  className="flex items-start gap-2.5 text-sm text-slate-300"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{capability}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  );
}
