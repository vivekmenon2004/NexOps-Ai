import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas/50 px-6 py-10 text-center">
      {Icon ? (
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle bg-surface-elevated text-ink-muted">
          <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </div>
      ) : null}
      <p
        className={`${Icon ? "mt-3" : ""} text-sm font-medium text-ink`}
      >
        {title}
      </p>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
