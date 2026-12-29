"use client";

import { useCallback, useState } from "react";
import { DashboardPanel } from "@/components/dashboard/DashboardPanel";
import { IncidentTrendChart } from "@/components/dashboard/IncidentTrendChart";
import { EmptyState } from "@/components/ui/EmptyState";
import { useApiQuery } from "@/hooks/useApiQuery";
import { fetchIncidentTrends } from "@/lib/analytics-api";
import type { AnalyticsQuery, TrendGranularity } from "@/types/analytics";

const GRANULARITIES: { value: TrendGranularity; label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
];

interface IncidentTrendPanelProps {
  token: string;
  query: AnalyticsQuery;
  refreshKey: number;
  className?: string;
}

export function IncidentTrendPanel({
  token,
  query,
  refreshKey,
  className,
}: IncidentTrendPanelProps) {
  const [granularity, setGranularity] = useState<TrendGranularity>("week");
  const load = useCallback(
    () => fetchIncidentTrends(token, query, granularity),
    [granularity, query, token]
  );
  const trendQuery = useApiQuery(load, refreshKey);

  return (
    <DashboardPanel
      title="Incidents created"
      description="Grouped by UTC day, week starting Monday, or month"
      className={className}
      query={trendQuery}
      action={
        <div
          role="group"
          aria-label="Trend interval"
          className="flex rounded-lg border border-border-subtle bg-canvas p-0.5"
        >
          {GRANULARITIES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={granularity === value}
              onClick={() => setGranularity(value)}
              className={`min-h-[28px] cursor-pointer rounded-md px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                granularity === value
                  ? "bg-surface-elevated text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {(trend) =>
        trend.total === 0 ? (
          <EmptyState
            title="No incidents in this period"
            description="Incidents created within the selected filters will be charted here"
          />
        ) : (
          <IncidentTrendChart trend={trend} />
        )
      }
    </DashboardPanel>
  );
}
