"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { RoleBadge } from "@/components/auth/RoleBadge";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ConfirmActionModal } from "@/components/users/ConfirmActionModal";
import { useAuth } from "@/context/AuthContext";
import {
  ApiRequestError,
  fetchUsers,
  updateUserRole,
  updateUserStatus,
} from "@/lib/auth-api";
import type { UserProfile, UserRole } from "@/types/auth";

const ALL_ROLES: UserRole[] = ["Administrator", "Developer", "Viewer"];
const PAGE_SIZE = 10;

type PendingAction =
  | {
      type: "role";
      targetUser: UserProfile;
      nextRole: UserRole;
    }
  | {
      type: "status";
      targetUser: UserProfile;
      nextStatus: boolean;
    };

function UsersManagementContent() {
  const { token, user: currentUser, refreshUser } = useAuth();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetchUsers(token, {
        page,
        pageSize: PAGE_SIZE,
        search: appliedSearch,
        role: roleFilter,
      });
      setUsers(response.items);
      setTotal(response.total);
      setTotalPages(response.total_pages);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Failed to load registered users.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [appliedSearch, page, roleFilter, token]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  async function handleConfirmAction() {
    if (!token || !pendingAction) return;
    setIsMutating(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      if (pendingAction.type === "role") {
        const updated = await updateUserRole(
          token,
          pendingAction.targetUser.id,
          pendingAction.nextRole
        );
        setUsers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        setFeedbackMessage(
          `Updated ${updated.full_name}'s role to ${updated.role}.`
        );
        if (currentUser && updated.id === currentUser.id) {
          await refreshUser();
        }
      } else {
        const updated = await updateUserStatus(
          token,
          pendingAction.targetUser.id,
          pendingAction.nextStatus
        );
        setUsers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        setFeedbackMessage(
          `${updated.full_name}'s account is now ${updated.is_active ? "active" : "inactive"}.`
        );
      }
      setPendingAction(null);
    } catch (error) {
      setPendingAction(null);
      if (error instanceof ApiRequestError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Administrative action failed. Please try again.");
      }
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Administrator Only
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-50">
              User Management
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Review registered accounts, assign RBAC roles, and manage account activation.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={isLoading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        {feedbackMessage ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>{feedbackMessage}</span>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <section
          aria-label="User Directory Controls"
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 shadow-lg sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-1 items-center gap-2"
            >
              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search users by name or email"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name or email..."
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
              <button
                type="submit"
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Search
              </button>
            </form>

            <div className="flex items-center gap-3">
              <label
                htmlFor="role-filter"
                className="text-xs font-medium text-slate-400"
              >
                Role:
              </label>
              <select
                id="role-filter"
                value={roleFilter}
                onChange={(e) => {
                  setPage(1);
                  setRoleFilter(e.target.value as UserRole | "");
                }}
                className="cursor-pointer rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <option value="">All roles</option>
                {ALL_ROLES.map((roleOption) => (
                  <option key={roleOption} value={roleOption}>
                    {roleOption}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-slate-400">
                <Loader2
                  className="h-4 w-4 animate-spin text-indigo-400"
                  aria-hidden="true"
                />
                <span>Loading registered users...</span>
              </div>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-12 text-center">
                <Users
                  className="h-8 w-8 text-slate-600"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  No matching users found
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Adjust your search query or role filter to see results.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-3 py-3">User</th>
                    <th className="px-3 py-3">Role</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Change Role</th>
                    <th className="px-3 py-3 text-right">Account Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {users.map((item) => {
                    const isSelf = currentUser?.id === item.id;
                    return (
                      <tr
                        key={item.id}
                        className="transition-colors duration-150 hover:bg-slate-800/30"
                      >
                        <td className="px-3 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-100">
                              {item.full_name}
                            </span>
                            {isSelf ? (
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                                You
                              </span>
                            ) : null}
                          </div>
                          <p className="font-mono text-xs text-slate-400">
                            {item.email}
                          </p>
                        </td>

                        <td className="px-3 py-3.5">
                          <RoleBadge role={item.role} />
                        </td>

                        <td className="px-3 py-3.5">
                          {item.is_active ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                              Inactive
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-3.5">
                          <select
                            aria-label={`Change role for ${item.full_name}`}
                            value={item.role}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              if (nextRole !== item.role) {
                                setPendingAction({
                                  type: "role",
                                  targetUser: item,
                                  nextRole,
                                });
                              }
                            }}
                            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          >
                            {ALL_ROLES.map((roleOption) => (
                              <option key={roleOption} value={roleOption}>
                                {roleOption}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-3 py-3.5 text-right">
                          {item.is_active ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({
                                  type: "status",
                                  targetUser: item,
                                  nextStatus: false,
                                })
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors duration-200 hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                            >
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Deactivate</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({
                                  type: "status",
                                  targetUser: item,
                                  nextStatus: true,
                                })
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition-colors duration-200 hover:bg-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                            >
                              <UserCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Activate</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {total > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
              <span>
                Showing page <strong className="text-slate-200">{page}</strong> of{" "}
                <strong className="text-slate-200">{Math.max(totalPages, 1)}</strong>{" "}
                ({total} {total === 1 ? "user" : "users"} total)
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={page <= 1 || isLoading}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPage((prev) =>
                      totalPages > 0 ? Math.min(totalPages, prev + 1) : prev
                    )
                  }
                  disabled={page >= totalPages || isLoading}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <ConfirmActionModal
        open={pendingAction !== null}
        title={
          pendingAction?.type === "role"
            ? "Confirm Role Change"
            : pendingAction?.nextStatus
              ? "Confirm Account Activation"
              : "Confirm Account Deactivation"
        }
        description={
          pendingAction?.type === "role"
            ? `Change ${pendingAction.targetUser.full_name} (${pendingAction.targetUser.email}) from ${pendingAction.targetUser.role} to ${pendingAction.nextRole}?`
            : pendingAction
              ? `${pendingAction.nextStatus ? "Activate" : "Deactivate"} the account for ${pendingAction.targetUser.full_name} (${pendingAction.targetUser.email})? ${
                  pendingAction.nextStatus
                    ? "They will be permitted to sign in again."
                    : "Their active sessions will be blocked immediately."
                }`
              : ""
        }
        confirmLabel={
          pendingAction?.type === "role"
            ? `Assign ${pendingAction.nextRole}`
            : pendingAction?.nextStatus
              ? "Activate Account"
              : "Deactivate Account"
        }
        variant={
          pendingAction?.type === "status" && !pendingAction.nextStatus
            ? "danger"
            : "primary"
        }
        isSubmitting={isMutating}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => {
          if (!isMutating) setPendingAction(null);
        }}
      />
    </DashboardShell>
  );
}

export default function UsersManagementPage() {
  return (
    <ProtectedRoute allowedRoles={["Administrator"]}>
      <UsersManagementContent />
    </ProtectedRoute>
  );
}
