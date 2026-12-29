"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function HomeHeaderActions() {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return <div className="h-9 w-28 rounded-lg bg-surface-elevated" />;
  }

  if (isAuthenticated && user) {
    return (
      <Link
        href="/dashboard"
        className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span>Open workspace</span>
        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-4">
      <Link
        href="/login"
        className="cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Sign in
      </Link>
      <Link
        href="/register"
        className="inline-flex min-h-[36px] cursor-pointer items-center rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Register
      </Link>
    </div>
  );
}
