"use client";

import { useRef } from "react";
import Link from "next/link";
import { EyeOff } from "lucide-react";
import { AnswerText } from "@/components/assistant/AnswerText";
import { formatDateTime, formatSourceLocation } from "@/lib/formatters";
import type { AnswerSource, ChatMessage } from "@/types/assistant";

export function QuestionBubble({
  text,
  createdAt,
}: {
  text: string;
  createdAt?: string;
}) {
  return (
    <div className="flex flex-col items-end">
      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl border border-border-strong bg-surface-elevated px-4 py-2.5 text-sm leading-relaxed text-ink">
        {text}
      </p>
      {createdAt ? (
        <time dateTime={createdAt} className="mt-1 text-xs text-ink-muted">
          {formatDateTime(createdAt)}
        </time>
      ) : null}
    </div>
  );
}

function SourceCard({ source }: { source: AnswerSource }) {
  const location = formatSourceLocation(source);
  return (
    <li
      data-source={source.number}
      tabIndex={-1}
      className="flex gap-3 rounded-lg border border-border-subtle bg-canvas p-3 focus:border-accent focus:outline-none"
    >
      <span className="font-mono text-xs text-accent">{source.number}</span>
      <div className="min-w-0">
        <Link
          href={`/dashboard/knowledge/${source.document_id}`}
          className="break-words text-xs font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {source.document_title}
        </Link>
        <p className="mt-0.5 break-words text-xs text-ink-muted">
          {source.application_name ?? "Organization-wide"}
          {location ? `, ${location}` : ""}
        </p>
        {source.is_outdated ? (
          <p className="mt-0.5 text-xs text-amber-200">
            From an earlier version. The file was replaced after this answer.
          </p>
        ) : null}
        <p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-secondary">
          {source.excerpt}
        </p>
      </div>
    </li>
  );
}

export function AnswerItem({ message }: { message: ChatMessage }) {
  const sourcesRef = useRef<HTMLUListElement>(null);

  function showSource(number: number) {
    const card = sourcesRef.current?.querySelector<HTMLElement>(
      `[data-source="${number}"]`
    );
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "nearest" });
  }

  if (message.is_withheld) {
    return (
      <p className="flex items-start gap-2 text-sm text-ink-muted">
        <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message.content}</span>
      </p>
    );
  }

  return (
    <article aria-label="Answer" className="max-w-3xl">
      {message.outcome === "Partial" ? (
        <p className="mb-3 text-xs text-amber-200">
          Your documents answer only part of this question.
        </p>
      ) : null}
      <AnswerText text={message.content} onCitationClick={showSource} />

      {message.general_guidance ? (
        <section className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/10 p-4">
          <h3 className="mb-2 text-xs font-medium text-amber-200">
            General guidance, not from your documents
          </h3>
          <AnswerText text={message.general_guidance} />
        </section>
      ) : null}

      {message.sources.length > 0 ? (
        <section className="mt-4">
          <h3 className="mb-2 text-xs font-medium text-ink-muted">Sources</h3>
          <ul ref={sourcesRef} className="space-y-2">
            {message.sources.map((source) => (
              <SourceCard key={source.number} source={source} />
            ))}
          </ul>
        </section>
      ) : null}

      <time
        dateTime={message.created_at}
        className="mt-3 block text-xs text-ink-muted"
      >
        {formatDateTime(message.created_at)}
      </time>
    </article>
  );
}
