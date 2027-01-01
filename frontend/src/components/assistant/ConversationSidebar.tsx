import { Plus, Trash2 } from "lucide-react";
import { SECONDARY_BUTTON } from "@/components/knowledge/buttons";
import { ErrorState } from "@/components/ui/ErrorState";
import { formatDateTime } from "@/lib/formatters";
import type { Conversation, ConversationList } from "@/types/assistant";

interface ConversationSidebarProps {
  query: {
    data: ConversationList | null;
    error: string | null;
    retry: () => void;
  };
  activeId: string | null;
  canShowMore: boolean;
  onShowMore: () => void;
  onNew: () => void;
  onSelect: (conversationId: string) => void;
  onDelete: (conversation: Conversation) => void;
}

export function ConversationSidebar({
  query,
  activeId,
  canShowMore,
  onShowMore,
  onNew,
  onSelect,
  onDelete,
}: ConversationSidebarProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <button
        type="button"
        onClick={onNew}
        className={`${SECONDARY_BUTTON} w-full justify-center`}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>New conversation</span>
      </button>

      <nav
        aria-label="Conversations"
        className="mt-3 min-h-0 flex-1 overflow-y-auto"
      >
        {query.error ? (
          <ErrorState message={query.error} onRetry={query.retry} />
        ) : query.data === null ? (
          <p role="status" className="px-2 text-xs text-ink-muted">
            Loading conversations
          </p>
        ) : query.data.items.length === 0 ? (
          <p className="px-2 text-xs leading-relaxed text-ink-muted">
            Your conversations are listed here. Only you can see them.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {query.data.items.map((conversation) => {
              const isActive = conversation.id === activeId;
              return (
                <li
                  key={conversation.id}
                  className={`group flex items-center rounded-lg border transition-colors duration-150 ${
                    isActive
                      ? "border-border-strong bg-surface-elevated"
                      : "border-transparent hover:bg-surface-elevated"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(conversation.id)}
                    aria-current={isActive ? "true" : undefined}
                    className="min-w-0 flex-1 cursor-pointer rounded-lg px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="block truncate text-xs font-medium text-ink">
                      {conversation.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-muted">
                      {conversation.application_name
                        ? `${conversation.application_name}, `
                        : ""}
                      {formatDateTime(conversation.updated_at)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(conversation)}
                    aria-label={`Delete conversation: ${conversation.title}`}
                    className="mr-1 shrink-0 cursor-pointer rounded-lg p-2 text-ink-muted transition-colors duration-150 hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {canShowMore ? (
          <button
            type="button"
            onClick={onShowMore}
            className="mt-2 w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Show older conversations
          </button>
        ) : null}
      </nav>
    </div>
  );
}
