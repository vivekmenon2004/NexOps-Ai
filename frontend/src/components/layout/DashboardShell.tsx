"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  Boxes,
  LayoutDashboard,
  LogOut,
  Users,
  Menu,
  X,
} from "lucide-react";
import { NexOpsBrand } from "@/components/auth/NexOpsBrand";
import { RoleBadge } from "@/components/auth/RoleBadge";
import { useAuth } from "@/context/AuthContext";

interface DashboardShellProps {
  children: React.ReactNode;
}

export function DashboardShell({ children }: DashboardShellProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  }

  const navItems = [
    {
      label: "Overview",
      href: "/dashboard",
      icon: LayoutDashboard,
      visible: true,
    },
    {
      label: "Applications",
      href: "/dashboard/applications",
      icon: Boxes,
      visible: true,
    },
    {
      label: "Incidents",
      href: "/dashboard/incidents",
      icon: AlertOctagon,
      visible: true,
    },
    {
      label: "User Management",
      href: "/dashboard/users",
      icon: Users,
      visible: user?.role === "Administrator",
    },
    {
      label: "Platform Health",
      href: "/",
      icon: Activity,
      visible: true,
    },
  ].filter((item) => item.visible);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/25 via-slate-950 to-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-6">
            <NexOpsBrand href="/dashboard" subtitle="Operations & Incident Control" />

            <nav aria-label="Dashboard Navigation" className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isActive
                        ? "border border-indigo-500/30 bg-indigo-500/15 text-indigo-200"
                        : "border border-transparent text-slate-300 hover:bg-slate-900 hover:text-slate-100"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <div className="hidden items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5 sm:flex">
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-100">
                    {user.full_name}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {user.email}
                  </p>
                </div>
                <RoleBadge role={user.role} />
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="hidden cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:inline-flex"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 transition-colors duration-200 hover:bg-slate-800 hover:text-slate-100 md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-slate-800 bg-slate-950 px-4 py-4 md:hidden">
            {user ? (
              <div className="mb-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    {user.full_name}
                  </p>
                  <p className="font-mono text-xs text-slate-400">
                    {user.email}
                  </p>
                </div>
                <RoleBadge role={user.role} />
              </div>
            ) : null}
            <nav aria-label="Mobile Navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-900"
                  >
                    <Icon className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-300 transition-colors duration-200 hover:bg-rose-500/10 disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
              </button>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
