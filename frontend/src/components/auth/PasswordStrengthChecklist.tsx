"use client";

import { CheckCircle2, Circle } from "lucide-react";

export interface PasswordRuleResult {
  id: string;
  label: string;
  passed: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRuleResult[] {
  return [
    {
      id: "length",
      label: "8 to 128 characters",
      passed: password.length >= 8 && password.length <= 128,
    },
    {
      id: "uppercase",
      label: "At least one uppercase letter (A-Z)",
      passed: /[A-Z]/.test(password),
    },
    {
      id: "lowercase",
      label: "At least one lowercase letter (a-z)",
      passed: /[a-z]/.test(password),
    },
    {
      id: "digit",
      label: "At least one number (0-9)",
      passed: /\d/.test(password),
    },
    {
      id: "special",
      label: "At least one special character (!@#$...)",
      passed: /[^A-Za-z0-9\s]/.test(password),
    },
    {
      id: "whitespace",
      label: "No whitespace characters",
      passed: password.length > 0 && !/\s/.test(password),
    },
  ];
}

export function isPasswordStrong(password: string): boolean {
  return evaluatePasswordRules(password).every((rule) => rule.passed);
}

interface PasswordStrengthChecklistProps {
  password: string;
  confirmPassword?: string;
}

export function PasswordStrengthChecklist({
  password,
  confirmPassword,
}: PasswordStrengthChecklistProps) {
  const rules = evaluatePasswordRules(password);
  const passedCount = rules.filter((rule) => rule.passed).length;
  const strengthRatio = passedCount / rules.length;

  let barColor = "bg-surface-elevated";
  let strengthLabel = "Enter a password";
  if (password.length > 0) {
    if (strengthRatio < 0.5) {
      barColor = "bg-rose-500";
      strengthLabel = "Weak";
    } else if (strengthRatio < 1) {
      barColor = "bg-amber-400";
      strengthLabel = "Fair";
    } else {
      barColor = "bg-emerald-400";
      strengthLabel = "Strong";
    }
  }

  return (
    <div
      className="rounded-xl border border-border-subtle bg-canvas/65 p-3.5"
      aria-live="polite"
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink-muted">Password strength</span>
        <span
          className={
            strengthRatio === 1
              ? "font-semibold text-emerald-400"
              : password.length > 0
                ? "font-semibold text-ink"
                : "text-ink-muted"
          }
        >
          {strengthLabel}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
        <div
          className={`h-full transition-[width,background-color] duration-200 ${barColor}`}
          style={{ width: `${Math.round(strengthRatio * 100)}%` }}
        />
      </div>

      <ul className="mt-3 space-y-1.5">
        {rules.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-center gap-2 text-xs transition-colors duration-150 ${
              rule.passed ? "text-emerald-300" : "text-ink-muted"
            }`}
          >
            {rule.passed ? (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <Circle
                className="h-3.5 w-3.5 shrink-0 text-border-strong"
                aria-hidden="true"
              />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
        {typeof confirmPassword === "string" && confirmPassword.length > 0 ? (
          <li
            className={`flex items-center gap-2 text-xs transition-colors duration-150 ${
              password === confirmPassword ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {password === confirmPassword ? (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <Circle
                className="h-3.5 w-3.5 shrink-0 text-rose-400"
                aria-hidden="true"
              />
            )}
            <span>
              {password === confirmPassword
                ? "Passwords match"
                : "Passwords do not match"}
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
