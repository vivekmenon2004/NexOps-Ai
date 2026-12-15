import Link from "next/link";
import { Activity } from "lucide-react";

interface NexOpsBrandProps {
  href?: string;
  subtitle?: string;
}

export function NexOpsBrand({ href = "/", subtitle }: NexOpsBrandProps) {
  return (
    <Link
      href={href}
      className="inline-flex cursor-pointer items-center gap-3 rounded-lg transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-500/15 text-indigo-400">
        <Activity className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <span className="block text-base font-semibold tracking-tight text-slate-100">
          NexOps AI
        </span>
        {subtitle ? (
          <span className="block font-mono text-[11px] text-slate-400">
            {subtitle}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
