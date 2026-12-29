import { getInitials } from "@/lib/formatters";
import type { UserRole } from "@/types/auth";

interface UserAvatarProps {
  name: string;
  role?: UserRole;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps["size"]>, string> = {
  sm: "h-7 w-7 text-xs",
  md: "h-8 w-8 text-xs",
  lg: "h-10 w-10 text-sm",
};

const ROLE_RING: Record<UserRole, string> = {
  Administrator: "border-sky-500/30 bg-sky-500/10 text-sky-200",
  Developer: "border-border-strong bg-surface-elevated text-ink",
  Viewer: "border-border-subtle bg-canvas text-ink-muted",
};

export function UserAvatar({
  name,
  role = "Viewer",
  size = "md",
}: UserAvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border font-mono font-medium ${SIZE_CLASSES[size]} ${ROLE_RING[role]}`}
    >
      {getInitials(name)}
    </span>
  );
}
