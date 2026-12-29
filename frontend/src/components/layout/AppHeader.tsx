"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
} from "lucide-react";
import {
  type BreadcrumbItem,
  Breadcrumbs,
} from "@/components/ui/Breadcrumbs";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth } from "@/context/AuthContext";

interface AppHeaderProps {
  breadcrumbs?: BreadcrumbItem[];
  onOpenMobileMenu: () => void;
}

function buildDefaultBreadcrumbs(pathname: string): BreadcrumbItem[] {
  if (pathname === "/dashboard") {
    return [{ label: "Overview" }];
  }
  const items: BreadcrumbItem[] = [{ label: "Overview", href: "/dashboard" }];
  if (pathname.startsWith("/dashboard/applications")) {
    items.push({
      label: "Applications",
      href:
        pathname === "/dashboard/applications"
          ? undefined
          : "/dashboard/applications",
    });
    if (pathname !== "/dashboard/applications") {
      items.push({ label: "Application details" });
    }
  } else if (pathname.startsWith("/dashboard/incidents")) {
    items.push({
      label: "Incidents",
      href:
        pathname === "/dashboard/incidents"
          ? undefined
          : "/dashboard/incidents",
    });
    if (pathname === "/dashboard/incidents/new") {
      items.push({ label: "Report incident" });
    } else if (pathname !== "/dashboard/incidents") {
      items.push({ label: "Incident details" });
    }
  } else if (pathname.startsWith("/dashboard/users")) {
    items.push({ label: "User management" });
  }
  return items;
}

export function AppHeader({ breadcrumbs, onOpenMobileMenu }: AppHeaderProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const resolvedBreadcrumbs =
    breadcrumbs && breadcrumbs.length > 0
      ? breadcrumbs
      : buildDefaultBreadcrumbs(pathname);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
      setMenuOpen(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95">
      <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg border border-border-subtle bg-canvas text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:hidden"
          >
            <Menu className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <Breadcrumbs items={resolvedBreadcrumbs} />
        </div>

        {user ? (
          <div className="relative" ref={menuContainerRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-left transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <UserAvatar name={user.full_name} role={user.role} size="sm" />
              <div className="hidden min-w-0 sm:block">
                <p className="max-w-[140px] truncate text-xs font-medium text-ink">
                  {user.full_name}
                </p>
                <p className="text-[11px] text-ink-muted">{user.role}</p>
              </div>
              <ChevronDown
                className={`h-3.5 w-3.5 text-ink-muted transition-transform duration-150 ${
                  menuOpen ? "rotate-180" : ""
                }`}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                aria-label="Account menu"
                className="absolute right-0 mt-2 w-64 rounded-xl border border-border-strong bg-surface p-2 shadow-overlay"
              >
                <div className="border-b border-border-subtle px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-medium text-ink">
                      {user.full_name}
                    </p>
                    <StatusBadge role={user.role} />
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">
                    {user.email}
                  </p>
                </div>

                <div className="pt-1">
                  <Link
                    href="/dashboard"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface-elevated hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <LayoutDashboard
                      className="h-3.5 w-3.5"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>Operations overview</span>
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-300 transition-colors duration-150 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:opacity-60"
                  >
                    <LogOut
                      className="h-3.5 w-3.5"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
