export interface DistributionRow {
  key: string;
  label: React.ReactNode;
  name: string;
  count: number;
  barClass: string;
}

/** Labelled horizontal bars. Each row states its count and share, so colour is never the only cue. */
export function DistributionBars({ rows }: { rows: DistributionRow[] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const max = Math.max(...rows.map((row) => row.count), 1);

  return (
    <ul className="space-y-1">
      {rows.map((row) => {
        const share = total > 0 ? Math.round((row.count / total) * 100) : 0;
        return (
          <li
            key={row.key}
            className="group relative grid grid-cols-[7.5rem_1fr_2.5rem_3rem] items-center gap-3 rounded-lg px-2 py-2 text-xs transition-colors duration-150 hover:bg-surface-elevated"
          >
            <span>{row.label}</span>
            <span aria-hidden="true" className="relative block h-3.5">
              <span
                className={`block h-full rounded-r ${row.barClass}`}
                style={{ width: `${(row.count / max) * 100}%` }}
              />
              <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-2 hidden whitespace-nowrap rounded-lg border border-border-strong bg-surface-elevated px-2.5 py-1.5 text-ink shadow-overlay group-hover:block">
                {row.name}: {row.count} of {total}{" "}
                {total === 1 ? "incident" : "incidents"} ({share}%)
              </span>
            </span>
            <span className="text-right font-mono tabular-nums text-ink">
              {row.count}
            </span>
            <span className="text-right font-mono tabular-nums text-ink-muted">
              {share}%
            </span>
          </li>
        );
      })}
    </ul>
  );
}
