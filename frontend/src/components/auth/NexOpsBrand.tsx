import Link from "next/link";
import { Activity } from "lucide-react";

interface NexOpsBrandProps {
  href?: string;
  subtitle?: string;
  compact?: boolean;
}

export function NexOpsBrand({
  href = "/",
  subtitle,
  compact = false,
}: NexOpsBrandProps) {
  return (
    <Link
      href={href}
      title={compact ? "NexOps AI" : undefined}
      className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <Activity className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-canvas bg-accent"
        />
      </div>
      {!compact ? (
        <div className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">
            NexOps AI
          </span>
          {subtitle ? (
            <span className="block truncate text-xs text-ink-muted">
              {subtitle}
            </span>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
}
