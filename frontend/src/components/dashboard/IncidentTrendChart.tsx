"use client";

import { useState } from "react";
import { formatCalendarDay } from "@/lib/formatters";
import type {
  IncidentTrend,
  TrendBucket,
  TrendGranularity,
} from "@/types/analytics";

const PLOT_HEIGHT = 200;
const MIN_COLUMN_WIDTH = 5;
const MAX_AXIS_LABELS = 6;

function axisStep(max: number): number {
  const rough = Math.max(max / 4, 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const multiple = [1, 2, 5, 10].find((m) => m * magnitude >= rough) ?? 10;
  return multiple * magnitude;
}

function periodLabel(bucket: TrendBucket, granularity: TrendGranularity): string {
  if (granularity === "month") {
    return formatCalendarDay(bucket.period_start, "month");
  }
  if (granularity === "week") {
    return `${formatCalendarDay(bucket.period_start, "short")} – ${formatCalendarDay(bucket.period_end)}`;
  }
  return formatCalendarDay(bucket.period_start);
}

function incidentCount(count: number): string {
  return `${count} ${count === 1 ? "incident" : "incidents"}`;
}

export function IncidentTrendChart({ trend }: { trend: IncidentTrend }) {
  const { buckets, granularity } = trend;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const step = axisStep(Math.max(...buckets.map((b) => b.count), 1));
  const top =
    Math.ceil(Math.max(...buckets.map((b) => b.count), 1) / step) * step;
  const ticks = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, index) => index * step
  );
  const labelEvery = Math.ceil(buckets.length / MAX_AXIS_LABELS);
  // The last label needs a full interval of space, or it would overflow the plot.
  const showsLabel = (index: number) =>
    index % labelEvery === 0 && buckets.length - index >= labelEvery;
  const active = activeIndex !== null ? buckets[activeIndex] : undefined;
  const activeCenter =
    activeIndex !== null ? ((activeIndex + 0.5) / buckets.length) * 100 : 0;

  function handleKeyDown(event: React.KeyboardEvent) {
    const moves: Record<string, number> = {
      ArrowLeft: (activeIndex ?? buckets.length) - 1,
      ArrowRight: (activeIndex ?? -1) + 1,
      Home: 0,
      End: buckets.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActiveIndex(Math.min(Math.max(next, 0), buckets.length - 1));
  }

  return (
    <div>
      {showTable ? (
        <div className="max-h-[240px] overflow-y-auto rounded-lg border border-border-subtle">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-surface-elevated text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Period (UTC)
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Incidents created
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {buckets.map((bucket) => (
                <tr key={bucket.period_start}>
                  <td className="px-3 py-2 text-ink-secondary">
                    {periodLabel(bucket, granularity)}
                    {bucket.is_partial ? " (partial)" : ""}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                    {bucket.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto pb-1 pt-12">
          <div
            className="flex gap-2"
            style={{ minWidth: buckets.length * MIN_COLUMN_WIDTH + 40 }}
          >
            <div
              aria-hidden="true"
              className="relative w-8 shrink-0 font-mono text-[11px] tabular-nums text-ink-muted"
              style={{ height: PLOT_HEIGHT }}
            >
              {ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute right-0 translate-y-1/2 leading-none"
                  style={{ bottom: `${(tick / top) * 100}%` }}
                >
                  {tick}
                </span>
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <div
                role="group"
                tabIndex={0}
                aria-label={`Incidents created per ${granularity}, ${buckets.length} periods, ${incidentCount(trend.total)} in total. Use the arrow keys to read each period.`}
                onKeyDown={handleKeyDown}
                onMouseLeave={() => setActiveIndex(null)}
                onBlur={() => setActiveIndex(null)}
                className="relative rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                style={{ height: PLOT_HEIGHT }}
              >
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    aria-hidden="true"
                    className="absolute inset-x-0 h-px bg-border-subtle"
                    style={{ bottom: `${(tick / top) * 100}%` }}
                  />
                ))}
                <div aria-hidden="true" className="absolute inset-0 flex">
                  {buckets.map((bucket, index) => (
                    <div
                      key={bucket.period_start}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={`flex h-full min-w-0 flex-1 items-end justify-center px-px ${
                        index === activeIndex ? "bg-surface-elevated" : ""
                      }`}
                    >
                      <div
                        className="w-full max-w-[24px] rounded-t bg-chart-info"
                        style={{ height: `${(bucket.count / top) * 100}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div
                  role="status"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-border-strong bg-surface-elevated px-2.5 py-1.5 text-xs shadow-overlay ${
                    active ? "" : "hidden"
                  }`}
                  style={{
                    left: `${activeCenter}%`,
                    transform: `translateX(-${activeCenter}%)`,
                  }}
                >
                  {active ? (
                    <>
                      <span className="font-medium text-ink">
                        {incidentCount(active.count)}
                      </span>{" "}
                      <span className="text-ink-muted">
                        {periodLabel(active, granularity)}
                        {active.is_partial ? " (partial period)" : ""}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>

              <div
                aria-hidden="true"
                className="mt-2 flex h-4 text-[11px] text-ink-muted"
              >
                {buckets.map((bucket, index) => (
                  <div
                    key={bucket.period_start}
                    className="flex min-w-0 flex-1 justify-center"
                  >
                    {showsLabel(index) ? (
                      <span className="whitespace-nowrap">
                        {formatCalendarDay(
                          bucket.period_start,
                          granularity === "month" ? "month" : "short"
                        )}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setShowTable((prev) => !prev)}
        className="mt-3 cursor-pointer rounded text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {showTable ? "Show chart" : "Show as table"}
      </button>
    </div>
  );
}
