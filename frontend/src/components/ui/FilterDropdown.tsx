"use client";

export interface FilterOption {
  label: string;
  value: string;
}

interface FilterDropdownProps {
  id: string;
  label: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  allLabel?: string;
  className?: string;
}

export function FilterDropdown({
  id,
  label,
  value,
  options,
  onChange,
  allLabel,
  className = "",
}: FilterDropdownProps) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-ink-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full cursor-pointer rounded-lg border border-border-subtle bg-canvas px-3 text-xs font-medium text-ink transition-colors duration-150 focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-accent/35"
      >
        {allLabel !== undefined ? (
          <option value="">{allLabel}</option>
        ) : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
