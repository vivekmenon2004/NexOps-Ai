import type {
  ApplicationEnvironment,
  HealthStatus,
  IncidentSeverity,
  IncidentStatus,
  ServiceType,
} from "@/types/operations";

const ENV_STYLES: Record<ApplicationEnvironment, string> = {
  Production: "border-rose-500/35 bg-rose-500/15 text-rose-200",
  Staging: "border-amber-500/35 bg-amber-500/15 text-amber-200",
  Testing: "border-sky-500/35 bg-sky-500/15 text-sky-200",
  Development: "border-slate-700 bg-slate-800/80 text-slate-300",
};

const HEALTH_STYLES: Record<HealthStatus, { badge: string; dot: string }> = {
  Healthy: {
    badge: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
    dot: "bg-emerald-400",
  },
  Degraded: {
    badge: "border-amber-500/35 bg-amber-500/10 text-amber-300",
    dot: "bg-amber-400",
  },
  Down: {
    badge: "border-rose-500/35 bg-rose-500/10 text-rose-300",
    dot: "bg-rose-400",
  },
};

const SEVERITY_STYLES: Record<IncidentSeverity, string> = {
  Critical: "border-rose-500/40 bg-rose-500/15 text-rose-200",
  High: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  Medium: "border-sky-500/40 bg-sky-500/15 text-sky-200",
  Low: "border-slate-700 bg-slate-800/80 text-slate-300",
};

const INCIDENT_STATUS_STYLES: Record<IncidentStatus, string> = {
  Open: "border-rose-500/35 bg-rose-500/10 text-rose-200",
  Investigating: "border-amber-500/35 bg-amber-500/10 text-amber-200",
  Resolved: "border-emerald-500/35 bg-emerald-500/10 text-emerald-200",
  Closed: "border-slate-700 bg-slate-800/80 text-slate-300",
};

export function EnvironmentBadge({
  environment,
}: {
  environment: ApplicationEnvironment;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ENV_STYLES[environment]}`}
    >
      {environment}
    </span>
  );
}

export function HealthStatusBadge({ status }: { status: HealthStatus }) {
  const style = HEALTH_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <span>{status}</span>
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLES[severity]}`}
    >
      {severity}
    </span>
  );
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${INCIDENT_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function ServiceTypeBadge({ serviceType }: { serviceType: ServiceType }) {
  return (
    <span className="inline-flex items-center rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-200">
      {serviceType}
    </span>
  );
}
