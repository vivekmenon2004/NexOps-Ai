interface LoadingSkeletonProps {
  rows?: number;
  variant?: "table" | "cards" | "panel";
}

export function LoadingSkeleton({
  rows = 4,
  variant = "table",
}: LoadingSkeletonProps) {
  if (variant === "cards") {
    return (
      <div
        role="status"
        aria-label="Loading content"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-28 rounded-xl border border-border-subtle bg-surface p-5"
          >
            <div className="h-3 w-24 rounded bg-surface-elevated" />
            <div className="mt-4 h-7 w-16 rounded bg-surface-elevated" />
            <div className="mt-2 h-2.5 w-28 rounded bg-surface-elevated" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === "panel") {
    return (
      <div
        role="status"
        aria-label="Loading details"
        className="space-y-4 rounded-xl border border-border-subtle bg-surface p-6"
      >
        <div className="h-5 w-48 rounded bg-surface-elevated" />
        <div className="h-4 w-full rounded bg-surface-elevated" />
        <div className="h-4 w-3/4 rounded bg-surface-elevated" />
        <div className="grid gap-4 pt-2 sm:grid-cols-3">
          <div className="h-16 rounded-lg bg-surface-elevated" />
          <div className="h-16 rounded-lg bg-surface-elevated" />
          <div className="h-16 rounded-lg bg-surface-elevated" />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Loading table"
      className="space-y-2 py-2"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex h-12 items-center justify-between gap-4 rounded-lg border border-border-subtle bg-surface px-4"
        >
          <div className="h-3.5 w-1/4 rounded bg-surface-elevated" />
          <div className="h-3.5 w-1/5 rounded bg-surface-elevated" />
          <div className="h-3.5 w-16 rounded bg-surface-elevated" />
          <div className="h-3.5 w-20 rounded bg-surface-elevated" />
        </div>
      ))}
    </div>
  );
}
