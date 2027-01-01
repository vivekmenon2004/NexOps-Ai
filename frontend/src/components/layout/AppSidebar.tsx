"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  BookOpen,
  Boxes,
  LayoutDashboard,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { NexOpsBrand } from "@/components/auth/NexOpsBrand";
import type { UserRole } from "@/types/auth";

interface AppSidebarProps {
  userRole: UserRole;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
}

const OPERATIONS_ITEMS: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, exact: true },
  { label: "Applications", href: "/dashboard/applications", icon: Boxes },
  { label: "Incidents", href: "/dashboard/incidents", icon: AlertOctagon },
  { label: "Knowledge Base", href: "/dashboard/knowledge", icon: BookOpen },
  { label: "AI Assistant", href: "/dashboard/assistant", icon: MessagesSquare },
];

const UPCOMING_ITEMS = [
  { label: "AI Investigation", icon: Sparkles },
] as const;

export function AppSidebar({
  userRole,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: AppSidebarProps) {
  const pathname = usePathname();

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseMobile();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  function isItemActive(item: NavItem): boolean {
    if (item.exact) return pathname === item.href;
    if (item.href === "/") return pathname === "/";
    return pathname.startsWith(item.href);
  }

  function renderNavContent(isMobileDrawer: boolean) {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col justify-between">
        <div>
          <div
            className={`flex h-14 items-center border-b border-border-subtle px-4 ${
              isCompact ? "justify-center" : "justify-between"
            }`}
          >
            <NexOpsBrand
              href="/dashboard"
              subtitle={isCompact ? undefined : "Operations console"}
              compact={isCompact}
            />
            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation drawer"
                className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <nav
            aria-label={
              isMobileDrawer ? "Mobile sidebar navigation" : "Sidebar navigation"
            }
            className="px-3 py-4"
          >
            <div>
              {!isCompact ? (
                <p className="mb-2 px-2.5 text-xs font-medium text-ink-muted">
                  Operations
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {OPERATIONS_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(item);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={isMobileDrawer ? onCloseMobile : undefined}
                        title={isCompact ? item.label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`group flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          isCompact ? "justify-center" : ""
                        } ${
                          active
                            ? "border-border-strong bg-surface-elevated text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                            : "border-transparent text-ink-secondary hover:bg-surface-elevated/60 hover:text-ink"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? "text-accent"
                              : "text-ink-muted group-hover:text-ink"
                          }`}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        {!isCompact ? (
                          <span className="truncate">{item.label}</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {userRole === "Administrator" ? (
              <div className="mt-6">
                {!isCompact ? (
                  <p className="mb-2 px-2.5 text-xs font-medium text-ink-muted">
                    Administration
                  </p>
                ) : null}
                <ul className="space-y-0.5">
                  <li>
                    <Link
                      href="/dashboard/users"
                      onClick={isMobileDrawer ? onCloseMobile : undefined}
                      title={isCompact ? "User management" : undefined}
                      aria-current={
                        pathname.startsWith("/dashboard/users")
                          ? "page"
                          : undefined
                      }
                      className={`group flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        isCompact ? "justify-center" : ""
                      } ${
                        pathname.startsWith("/dashboard/users")
                          ? "border-border-strong bg-surface-elevated text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                          : "border-transparent text-ink-secondary hover:bg-surface-elevated/60 hover:text-ink"
                      }`}
                    >
                      <Users
                        className={`h-4 w-4 shrink-0 ${
                          pathname.startsWith("/dashboard/users")
                            ? "text-accent"
                            : "text-ink-muted group-hover:text-ink"
                        }`}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      {!isCompact ? (
                        <span className="truncate">User Management</span>
                      ) : null}
                    </Link>
                  </li>
                </ul>
              </div>
            ) : null}

            <div className="mt-6">
              {!isCompact ? (
                <p className="mb-2 px-2.5 text-xs font-medium text-ink-muted">
                  Upcoming modules
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {UPCOMING_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.label}>
                      <div
                        aria-disabled="true"
                        title={
                          isCompact
                            ? `${item.label} (Available in a future release)`
                            : "Available in a future release"
                        }
                        className={`flex h-9 cursor-not-allowed items-center justify-between rounded-lg border border-transparent px-2.5 text-xs font-medium text-ink-muted/70 select-none ${
                          isCompact ? "justify-center" : ""
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon
                            className="h-4 w-4 shrink-0"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          {!isCompact ? (
                            <span className="truncate">{item.label}</span>
                          ) : null}
                        </span>
                        {!isCompact ? (
                          <span className="font-mono text-[11px] text-ink-muted/80">
                            Soon
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </nav>
        </div>

        <div className="space-y-1.5 border-t border-border-subtle px-3 py-3">
          <Link
            href="/"
            onClick={isMobileDrawer ? onCloseMobile : undefined}
            title={isCompact ? "Platform health" : undefined}
            className={`flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-elevated/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              isCompact ? "justify-center" : ""
            }`}
          >
            <Activity
              className="h-4 w-4 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            {!isCompact ? <span>Platform health</span> : null}
          </Link>

          {!isMobileDrawer ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={`flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border-subtle bg-canvas/60 px-2.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                isCompact ? "justify-center" : ""
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : (
                <>
                  <PanelLeftClose
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>Collapse sidebar</span>
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <>
      <aside
        className={`hidden shrink-0 border-r border-border-subtle bg-surface transition-[width] duration-200 md:block ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">
          {renderNavContent(false)}
        </div>
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-border-strong bg-surface shadow-overlay">
            {renderNavContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
