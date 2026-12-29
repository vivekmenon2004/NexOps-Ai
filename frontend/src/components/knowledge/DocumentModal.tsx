"use client";

import { useEffect } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/components/knowledge/buttons";

interface DocumentModalProps {
  title: string;
  error: string | null;
  submitLabel: string;
  submittingLabel: string;
  canSubmit: boolean;
  isSubmitting: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

/** Dialog with a form, shared by the document upload, replace, and edit actions. */
export function DocumentModal({
  title,
  error,
  submitLabel,
  submittingLabel,
  canSubmit,
  isSubmitting,
  onSubmit,
  onClose,
  children,
}: DocumentModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isSubmitting) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-modal-title"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit && !isSubmitting) onSubmit();
        }}
        className="w-full max-w-lg rounded-2xl border border-border-strong bg-surface p-6 shadow-overlay"
      >
        <div className="flex items-center justify-between border-b border-border-subtle pb-4">
          <h2
            id="document-modal-title"
            className="text-base font-medium text-ink"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="mt-4 space-y-4">{children}</div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className={SECONDARY_BUTTON}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit || isSubmitting}
            className={PRIMARY_BUTTON}
          >
            {isSubmitting ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : null}
            <span>{isSubmitting ? submittingLabel : submitLabel}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
