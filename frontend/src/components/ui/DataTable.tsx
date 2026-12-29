import React from "react";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  className?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  isLoading?: boolean;
  emptyState: React.ReactNode;
  minWidthClass?: string;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  isLoading = false,
  emptyState,
  minWidthClass = "min-w-[720px]",
}: DataTableProps<T>) {
  if (isLoading) {
    return <LoadingSkeleton rows={5} variant="table" />;
  }

  if (rows.length === 0) {
    return <>{emptyState}</>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border-subtle bg-canvas/50">
      <table className={`w-full ${minWidthClass} border-collapse text-left text-sm`}>
        <thead>
          <tr className="border-b border-border-subtle bg-surface-elevated/60 text-xs font-medium text-ink-muted">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-2.5 font-medium ${
                  col.align === "right" ? "text-right" : "text-left"
                } ${col.className ?? ""}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              className="transition-colors duration-150 hover:bg-surface-elevated/50"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3 align-middle ${
                    col.align === "right" ? "text-right" : "text-left"
                  } ${col.className ?? ""}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
