import React from "react";

interface BaseFieldProps {
  id: string;
  label: string;
  required?: boolean;
  helperText?: string;
  error?: string | null;
}

type FormFieldProps = BaseFieldProps &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "id"> & {
    leadingIcon?: React.ReactNode;
    trailingAction?: React.ReactNode;
  };

export function FormField({
  id,
  label,
  required,
  helperText,
  error,
  leadingIcon,
  trailingAction,
  className = "",
  ...inputProps
}: FormFieldProps) {
  const describedBy = error
    ? `${id}-error`
    : helperText
      ? `${id}-helper`
      : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="flex items-center gap-1 text-xs font-medium text-ink-secondary"
      >
        <span>{label}</span>
        {required ? (
          <span aria-hidden="true" className="text-status-danger">
            *
          </span>
        ) : null}
      </label>
      <div className="relative">
        {leadingIcon ? (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">
            {leadingIcon}
          </span>
        ) : null}
        <input
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`h-9 w-full rounded-lg border bg-canvas text-sm text-ink placeholder:text-ink-muted/70 transition-colors duration-150 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
            error
              ? "border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/25"
              : "border-border-subtle focus:border-border-strong focus:ring-accent/35"
          } ${leadingIcon ? "pl-9" : "px-3"} ${
            trailingAction ? "pr-10" : leadingIcon ? "pr-3" : ""
          } ${className}`}
          {...inputProps}
        />
        {trailingAction ? (
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2">
            {trailingAction}
          </span>
        ) : null}
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-helper`} className="text-xs text-ink-muted">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

type SelectFieldProps = BaseFieldProps &
  Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "id"> & {
    children: React.ReactNode;
  };

export function SelectField({
  id,
  label,
  required,
  helperText,
  error,
  children,
  className = "",
  ...selectProps
}: SelectFieldProps) {
  const describedBy = error
    ? `${id}-error`
    : helperText
      ? `${id}-helper`
      : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="flex items-center gap-1 text-xs font-medium text-ink-secondary"
      >
        <span>{label}</span>
        {required ? (
          <span aria-hidden="true" className="text-status-danger">
            *
          </span>
        ) : null}
      </label>
      <select
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`h-9 w-full cursor-pointer rounded-lg border bg-canvas px-3 text-sm text-ink transition-colors duration-150 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          error
            ? "border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/25"
            : "border-border-subtle focus:border-border-strong focus:ring-accent/35"
        } ${className}`}
        {...selectProps}
      >
        {children}
      </select>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-helper`} className="text-xs text-ink-muted">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

type TextareaFieldProps = BaseFieldProps &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "id">;

export function TextareaField({
  id,
  label,
  required,
  helperText,
  error,
  className = "",
  ...textareaProps
}: TextareaFieldProps) {
  const describedBy = error
    ? `${id}-error`
    : helperText
      ? `${id}-helper`
      : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="flex items-center gap-1 text-xs font-medium text-ink-secondary"
      >
        <span>{label}</span>
        {required ? (
          <span aria-hidden="true" className="text-status-danger">
            *
          </span>
        ) : null}
      </label>
      <textarea
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full rounded-lg border bg-canvas px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted/70 transition-colors duration-150 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          error
            ? "border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/25"
            : "border-border-subtle focus:border-border-strong focus:ring-accent/35"
        } ${className}`}
        {...textareaProps}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-helper`} className="text-xs text-ink-muted">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
