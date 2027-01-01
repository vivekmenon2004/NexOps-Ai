"use client";

import { useEffect, useRef } from "react";
import { Loader2, SendHorizontal } from "lucide-react";
import { PRIMARY_BUTTON } from "@/components/knowledge/buttons";

const MAX_LENGTH = 2000;

interface QuestionFormProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isSending: boolean;
  isDisabled: boolean;
}

export function QuestionForm({
  value,
  onChange,
  onSubmit,
  isSending,
  isDisabled,
}: QuestionFormProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const canSend = !isSending && !isDisabled && value.trim().length >= 2;

  // Grow with the text up to the CSS maximum height.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + 2}px`;
  }, [value]);

  useEffect(() => {
    if (!isSending) inputRef.current?.focus({ preventScroll: true });
  }, [isSending]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSubmit();
      }}
    >
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          rows={1}
          aria-label="Question"
          value={value}
          maxLength={MAX_LENGTH}
          disabled={isSending || isDisabled}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (canSend) onSubmit();
            }
          }}
          placeholder="Ask about your documentation"
          className="max-h-40 min-h-[40px] flex-1 resize-none rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm leading-relaxed text-ink transition-colors duration-150 placeholder:text-ink-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!canSend}
          className={`${PRIMARY_BUTTON} h-10`}
        >
          {isSending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <SendHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Send</span>
        </button>
      </div>
      <p className="mt-2 flex justify-between gap-4 text-xs text-ink-muted">
        <span>AI answers can be wrong. Check the sources before you act.</span>
        {value.length > MAX_LENGTH * 0.8 ? (
          <span className="shrink-0 font-mono">
            {value.length}/{MAX_LENGTH}
          </span>
        ) : null}
      </p>
    </form>
  );
}
