import {
  AlertOctagon,
  AlertTriangle,
  ArrowUp,
  Minus,
} from "lucide-react";
import type { IncidentSeverity } from "@/types/operations";

const SEVERITY_MAP: Record<
  IncidentSeverity,
  { classes: string; icon: typeof AlertOctagon }
> = {
  Critical: {
    classes: "border-rose-500/30 bg-rose-500/10 text-rose-200",
    icon: AlertOctagon,
  },
  High: {
    classes: "border-amber-500/30 bg-amber-500/10 text-amber-200",
    icon: AlertTriangle,
  },
  Medium: {
    classes: "border-sky-500/25 bg-sky-500/10 text-sky-200",
    icon: ArrowUp,
  },
  Low: {
    classes: "border-border-strong bg-surface-elevated text-ink-secondary",
    icon: Minus,
  },
};

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const cfg = SEVERITY_MAP[severity];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{severity}</span>
    </span>
  );
}
