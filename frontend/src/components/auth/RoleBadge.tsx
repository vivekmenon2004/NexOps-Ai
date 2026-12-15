import type { UserRole } from "@/types/auth";

const ROLE_STYLES: Record<UserRole, string> = {
  Administrator:
    "border-indigo-500/40 bg-indigo-500/15 text-indigo-300",
  Developer:
    "border-sky-500/40 bg-sky-500/15 text-sky-300",
  Viewer:
    "border-slate-700 bg-slate-800/80 text-slate-300",
};

export function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}
