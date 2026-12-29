import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";

interface DashboardPanelProps<T> {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  skeleton?: "table" | "panel";
  query: {
    data: T | null;
    error: string | null;
    isLoading: boolean;
    retry: () => void;
  };
  children: (data: T) => React.ReactNode;
}

/** Dashboard section that owns the loading, refreshing, and error states of one query. */
export function DashboardPanel<T>({
  title,
  description,
  action,
  className = "",
  skeleton = "panel",
  query,
  children,
}: DashboardPanelProps<T>) {
  return (
    <section
      aria-label={title}
      aria-busy={query.isLoading}
      className={`min-w-0 rounded-xl border border-border-subtle bg-surface p-5 shadow-panel sm:p-6 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-ink">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
          ) : null}
        </div>
        {action}
      </div>
      {query.error ? (
        <ErrorState message={query.error} onRetry={query.retry} />
      ) : query.data !== null ? (
        <div
          className={`transition-opacity duration-150 ${
            query.isLoading ? "opacity-50" : ""
          }`}
        >
          {children(query.data)}
        </div>
      ) : (
        <LoadingSkeleton variant={skeleton} />
      )}
    </section>
  );
}
