import {
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Clock,
  Lock,
  SearchCheck,
  XCircle,
} from "lucide-react";
import type { UserRole } from "@/types/auth";
import type {
  ApplicationEnvironment,
  HealthStatus,
  IncidentStatus,
  ServiceType,
} from "@/types/operations";

const HEALTH_MAP: Record<
  HealthStatus,
  { classes: string; icon: typeof CheckCircle2 }
> = {
  Healthy: {
    classes: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
    icon: CheckCircle2,
  },
  Degraded: {
    classes: "border-amber-500/25 bg-amber-500/10 text-amber-300",
    icon: AlertTriangle,
  },
  Down: {
    classes: "border-rose-500/25 bg-rose-500/10 text-rose-300",
    icon: XCircle,
  },
};

const INCIDENT_STATUS_MAP: Record<
  IncidentStatus,
  { classes: string; icon: typeof CircleDot }
> = {
  Open: {
    classes: "border-rose-500/25 bg-rose-500/10 text-rose-200",
    icon: CircleDot,
  },
  Investigating: {
    classes: "border-amber-500/25 bg-amber-500/10 text-amber-200",
    icon: Clock,
  },
  Resolved: {
    classes: "border-emerald-500/25 bg-emerald-500/10 text-emerald-200",
    icon: SearchCheck,
  },
  Closed: {
    classes: "border-border-strong bg-surface-elevated text-ink-muted",
    icon: Lock,
  },
};

const ENV_MAP: Record<ApplicationEnvironment, string> = {
  Production: "border-border-strong bg-surface-elevated text-ink",
  Staging: "border-border-subtle bg-canvas text-ink-secondary",
  Testing: "border-border-subtle bg-canvas text-ink-secondary",
  Development: "border-border-subtle bg-canvas text-ink-muted",
};

const ROLE_MAP: Record<UserRole, string> = {
  Administrator: "border-sky-500/25 bg-sky-500/10 text-sky-200",
  Developer: "border-border-strong bg-surface-elevated text-ink",
  Viewer: "border-border-subtle bg-canvas text-ink-muted",
};

export function HealthStatusBadge({ status }: { status: HealthStatus }) {
  const cfg = HEALTH_MAP[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const cfg = INCIDENT_STATUS_MAP[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function EnvironmentBadge({
  environment,
}: {
  environment: ApplicationEnvironment;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-normal ${ENV_MAP[environment]}`}
    >
      {environment}
    </span>
  );
}

export function ServiceTypeBadge({
  serviceType,
}: {
  serviceType: ServiceType;
}) {
  return (
    <span className="inline-flex items-center rounded-md border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-xs font-normal text-ink-secondary">
      {serviceType}
    </span>
  );
}

export function AccountStatusBadge({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>Active</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-xs font-medium text-rose-300">
      <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>Inactive</span>
    </span>
  );
}

export function StatusBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${ROLE_MAP[role]}`}
    >
      {role}
    </span>
  );
}
