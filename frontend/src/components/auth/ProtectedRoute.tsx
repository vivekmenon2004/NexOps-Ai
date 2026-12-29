"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types/auth";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const nextParam =
        pathname && pathname.startsWith("/")
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
      router.replace(`/login${nextParam}`);
    }
  }, [isAuthenticated, isLoading, pathname, router]);

  if (isLoading || !isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
        <div className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface/90 px-5 py-3.5 text-sm text-ink-secondary shadow-panel">
          <Loader2
            className="h-4 w-4 animate-spin text-accent"
            aria-hidden="true"
          />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6 py-12">
        <AccessDenied currentRole={user.role} requiredRoles={allowedRoles} />
      </div>
    );
  }

  return <>{children}</>;
}
