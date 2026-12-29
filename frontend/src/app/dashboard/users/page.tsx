"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, ShieldAlert, UserCheck, Users, UserX } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { AccountStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import {
  ApiRequestError,
  fetchUsers,
  updateUserRole,
  updateUserStatus,
} from "@/lib/auth-api";
import { formatDate } from "@/lib/formatters";
import type { UserProfile, UserRole } from "@/types/auth";

const ROLES: UserRole[] = ["Administrator", "Developer", "Viewer"];
const PAGE_SIZE = 10;

type PendingAction =
  | {
      type: "role";
      user: UserProfile;
      nextRole: UserRole;
    }
  | {
      type: "status";
      user: UserProfile;
      nextActive: boolean;
    };

function UserManagementContent() {
  const { token, user: currentUser, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null
  );
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  // Debounced search keeps server-side filtering responsive.
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed !== appliedSearch) {
        setPage(1);
        setAppliedSearch(trimmed);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [appliedSearch, searchInput]);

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
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Failed to load user directory."
      );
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
    setIsSubmittingAction(true);
    setErrorMessage(null);
    try {
      if (pendingAction.type === "role") {
        const updated = await updateUserRole(
          token,
          pendingAction.user.id,
          pendingAction.nextRole
        );
        setUsers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        if (updated.id === currentUser?.id) {
          await refreshUser();
        }
        showToast(
          `Updated ${updated.full_name}'s role to ${updated.role}.`,
          "success"
        );
      } else {
        const updated = await updateUserStatus(
          token,
          pendingAction.user.id,
          pendingAction.nextActive
        );
        setUsers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        showToast(
          `${updated.full_name} is now ${updated.is_active ? "active" : "inactive"}.`,
          "success"
        );
      }
      setPendingAction(null);
    } catch (error) {
      const msg =
        error instanceof ApiRequestError
          ? error.message
          : "Unable to complete requested user action.";
      setPendingAction(null);
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setIsSubmittingAction(false);
    }
  }

  const columns = useMemo<DataTableColumn<UserProfile>[]>(
    () => [
      {
        key: "user",
        header: "User",
        render: (u) => {
          const isSelf = u.id === currentUser?.id;
          return (
            <div className="flex items-center gap-3">
              <UserAvatar name={u.full_name} role={u.role} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-ink">
                    {u.full_name}
                  </span>
                  {isSelf ? (
                    <span className="rounded-md border border-sky-500/35 bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-200">
                      You
                    </span>
                  ) : null}
                </div>
                <p className="truncate font-mono text-xs text-ink-muted">
                  {u.email}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        key: "role",
        header: "Role",
        render: (u) => <StatusBadge role={u.role} />,
      },
      {
        key: "status",
        header: "Account Status",
        render: (u) => <AccountStatusBadge isActive={u.is_active} />,
      },
      {
        key: "created_at",
        header: "Joined",
        render: (u) => (
          <span className="font-mono text-xs text-ink-muted">
            {formatDate(u.created_at)}
          </span>
        ),
      },
      {
        key: "actions",
        header: "RBAC Controls",
        align: "right",
        render: (u) => (
          <div className="flex items-center justify-end gap-2">
            <label htmlFor={`role-select-${u.id}`} className="sr-only">
              Change role for {u.full_name}
            </label>
            <select
              id={`role-select-${u.id}`}
              value={u.role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                if (nextRole !== u.role) {
                  setPendingAction({ type: "role", user: u, nextRole });
                }
              }}
              disabled={isSubmittingAction}
              className="h-9 cursor-pointer rounded-lg border border-border-subtle bg-canvas/85 px-2.5 text-xs font-medium text-ink transition-colors duration-150 focus:border-accent focus:outline-none focus:ring-2 focus:ring-sky-500/25 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {ROLES.map((roleOption) => (
                <option key={roleOption} value={roleOption}>
                  {roleOption}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                setPendingAction({
                  type: "status",
                  user: u,
                  nextActive: !u.is_active,
                })
              }
              disabled={isSubmittingAction}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                u.is_active
                  ? "border-rose-500/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 focus-visible:ring-rose-400"
                  : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 focus-visible:ring-emerald-400"
              }`}
            >
              {u.is_active ? (
                <>
                  <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Deactivate</span>
                </>
              ) : (
                <>
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Activate</span>
                </>
              )}
            </button>
          </div>
        ),
      },
    ],
    [currentUser?.id, isSubmittingAction]
  );

  const modalTitle =
    pendingAction?.type === "role"
      ? "Confirm Role Assignment"
      : pendingAction?.nextActive
        ? "Activate User Account"
        : "Deactivate User Account";

  const modalDescription = (() => {
    if (!pendingAction) return "";
    if (pendingAction.type === "role") {
      const selfWarning =
        pendingAction.user.id === currentUser?.id
          ? " You are modifying your own role; Administrator permissions will be removed immediately."
          : "";
      return `Change ${pendingAction.user.full_name} (${pendingAction.user.email}) from ${pendingAction.user.role} to ${pendingAction.nextRole}?${selfWarning}`;
    }
    return pendingAction.nextActive
      ? `Restore platform access for ${pendingAction.user.full_name} (${pendingAction.user.email})?`
      : `Deactivate ${pendingAction.user.full_name} (${pendingAction.user.email})? Deactivated accounts cannot authenticate or access protected resources.`;
  })();

  const isDangerAction = Boolean(
    pendingAction &&
      ((pendingAction.type === "status" && !pendingAction.nextActive) ||
        (pendingAction.type === "role" &&
          pendingAction.user.role === "Administrator" &&
          pendingAction.nextRole !== "Administrator"))
  );

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "User Management" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          title="User management"
          description="Administer user accounts, RBAC role assignments, and platform access controls"
          badge={
            <span className="font-mono text-xs text-ink-muted">
              {total} {total === 1 ? "user" : "users"}
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={isLoading}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          }
        />

        <div className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-surface px-4 py-3 text-xs text-ink-secondary">
          <ShieldAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>
            Administrator guardrail active: the system prevents demoting or deactivating the last active Administrator account.
          </span>
        </div>

        <section
          aria-label="User Directory Controls"
          className="rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">
                Search directory
              </span>
              <SearchInput
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setAppliedSearch("");
                  setPage(1);
                }}
                ariaLabel="Search users by name or email"
                placeholder="Search name or email"
              />
            </div>

            <FilterDropdown
              id="filter-user-role"
              label="Role"
              value={roleFilter}
              allLabel="All roles"
              options={ROLES.map((r) => ({ value: r, label: r }))}
              onChange={(val) => {
                setRoleFilter(val as UserRole | "");
                setPage(1);
              }}
              className="sm:w-48"
            />
          </form>
        </section>

        {errorMessage ? (
          <ErrorState
            title="User directory error"
            message={errorMessage}
            onRetry={() => void loadUsers()}
          />
        ) : (
          <section
            aria-label="Registered Users"
            className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4 shadow-panel sm:p-5"
          >
            <DataTable
              columns={columns}
              rows={users}
              getRowKey={(u) => u.id}
              isLoading={isLoading}
              minWidthClass="min-w-[760px]"
              emptyState={
                <EmptyState
                  icon={Users}
                  title="No matching users found"
                  description="Try clearing your search query or selecting All roles."
                />
              }
            />

            <Pagination
              page={page}
              totalPages={totalPages}
              totalItems={total}
              itemLabel={total === 1 ? "user" : "users"}
              isLoading={isLoading}
              onPageChange={setPage}
            />
          </section>
        )}
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={modalTitle}
        description={modalDescription}
        confirmLabel={
          pendingAction?.type === "role"
            ? "Confirm Role Change"
            : pendingAction?.nextActive
              ? "Activate Account"
              : "Deactivate Account"
        }
        variant={isDangerAction ? "danger" : "primary"}
        isSubmitting={isSubmittingAction}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => {
          if (!isSubmittingAction) setPendingAction(null);
        }}
      />
    </DashboardShell>
  );
}

export default function UsersManagementPage() {
  return (
    <ProtectedRoute allowedRoles={["Administrator"]}>
      <UserManagementContent />
    </ProtectedRoute>
  );
}
