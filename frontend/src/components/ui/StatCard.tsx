import Link from "next/link";
import type { LucideIcon } from "lucide-react";

type StatTone = "neutral" | "accent" | "success" | "warning" | "danger";

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  href?: string;
}

const INDICATOR_DOT: Record<StatTone, string> = {
  neutral: "bg-ink-muted",
  accent: "bg-accent",
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
};

export function StatCard({
  label,
  value,
  helper,
  tone = "neutral",
  href,
}: StatCardProps) {
  const content = (
    <div className="flex h-full flex-col justify-between rounded-xl border border-border-subtle bg-surface p-5 shadow-panel transition-colors duration-150 hover:border-border-strong">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">{label}</span>
        {tone !== "neutral" ? (
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${INDICATOR_DOT[tone]}`}
          />
        ) : null}
      </div>
      <div className="mt-4">
        <p className="font-mono text-[28px] font-medium leading-none tabular-nums text-ink">
          {value}
        </p>
        {helper ? (
          <p className="mt-2 text-xs text-ink-muted">{helper}</p>
        ) : null}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {content}
      </Link>
    );
  }

  return content;
}
