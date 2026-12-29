const BASE =
  "inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60";

export const PRIMARY_BUTTON = `${BASE} bg-ink text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-white`;
export const SECONDARY_BUTTON = `${BASE} border border-border-subtle bg-surface-elevated text-ink-secondary hover:border-border-strong hover:text-ink`;
export const DANGER_BUTTON = `${BASE} border border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20`;
