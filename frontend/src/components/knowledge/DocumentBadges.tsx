import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { DocumentFileType, DocumentStatus } from "@/types/knowledge";

const STATUS_MAP: Record<
  DocumentStatus,
  { classes: string; icon: typeof Clock }
> = {
  Pending: {
    classes: "border-border-strong bg-surface-elevated text-ink-secondary",
    icon: Clock,
  },
  Processing: {
    classes: "border-sky-500/25 bg-sky-500/10 text-sky-200",
    icon: Loader2,
  },
  Completed: {
    classes: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
    icon: CheckCircle2,
  },
  Failed: {
    classes: "border-rose-500/25 bg-rose-500/10 text-rose-300",
    icon: XCircle,
  },
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const { classes, icon: Icon } = STATUS_MAP[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${classes}`}
    >
      <Icon
        className={`h-3.5 w-3.5 shrink-0 ${
          status === "Processing" ? "motion-safe:animate-spin" : ""
        }`}
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}

export const FILE_TYPE_LABELS: Record<DocumentFileType, string> = {
  pdf: "PDF",
  txt: "Text",
  md: "Markdown",
};

export function FileTypeBadge({ fileType }: { fileType: DocumentFileType }) {
  return (
    <span className="inline-flex items-center rounded-md border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-xs text-ink-secondary">
      {FILE_TYPE_LABELS[fileType]}
    </span>
  );
}
