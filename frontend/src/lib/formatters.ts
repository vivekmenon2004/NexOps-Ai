const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const DATE_ONLY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "2-digit",
});

export function formatDateTime(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "—";
  return DATE_TIME_FORMATTER.format(parsed);
}

export function formatDate(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "—";
  return DATE_ONLY_FORMATTER.format(parsed);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getInitials(fullName: string | null | undefined): string {
  if (!fullName) return "NX";
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NX";
  const first = parts[0]?.[0] ?? "N";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}

const UTC_DAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

const UTC_FULL_DAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});

const UTC_MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
});

/** Formats a YYYY-MM-DD calendar day without shifting it to the viewer's timezone. */
export function formatCalendarDay(
  day: string,
  style: "short" | "full" | "month" = "full"
): string {
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "—";
  if (style === "short") return UTC_DAY_FORMATTER.format(parsed);
  if (style === "month") return UTC_MONTH_FORMATTER.format(parsed);
  return UTC_FULL_DAY_FORMATTER.format(parsed);
}

export function formatDuration(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 1) return "< 1m";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) {
    const rest = minutes % 60;
    return `${Math.floor(minutes / 60)}h${rest ? ` ${rest}m` : ""}`;
  }
  const hours = Math.round(minutes / 60);
  const rest = hours % 24;
  return `${Math.floor(hours / 24)}d${rest ? ` ${rest}h` : ""}`;
}

/** Describes where a passage is in its document, or returns null if that is unknown. */
export function formatSourceLocation(source: {
  page_start: number | null;
  page_end: number | null;
  section: string | null;
}): string | null {
  const parts: string[] = [];
  if (source.page_start !== null) {
    parts.push(
      source.page_end !== null && source.page_end !== source.page_start
        ? `Pages ${source.page_start}-${source.page_end}`
        : `Page ${source.page_start}`
    );
  }
  if (source.section) parts.push(`Section: ${source.section}`);
  return parts.length > 0 ? parts.join(", ") : null;
}
