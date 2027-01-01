"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { History, Loader2, MessagesSquare } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import {
  AnswerItem,
  QuestionBubble,
} from "@/components/assistant/ChatMessageItem";
import { ConversationSidebar } from "@/components/assistant/ConversationSidebar";
import { QuestionForm } from "@/components/assistant/QuestionForm";
import { SECONDARY_BUTTON } from "@/components/knowledge/buttons";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConversation } from "@/hooks/useConversation";
import {
  deleteConversation,
  fetchAssistantStatus,
  fetchConversations,
} from "@/lib/assistant-api";
import { ApiRequestError } from "@/lib/auth-api";
import { fetchApplications } from "@/lib/operations-api";
import type { Conversation } from "@/types/assistant";

const PAGE_PATH = "/dashboard/assistant";
const PAGE_SIZE = 20;
const MAX_LISTED = 100;

function AssistantContent({ token }: { token: string }) {
  const router = useRouter();
  const conversationId = useSearchParams().get("conversation");
  const { showToast } = useToast();

  const [listSize, setListSize] = useState(PAGE_SIZE);
  const [listVersion, setListVersion] = useState(0);
  const [isListOpen, setIsListOpen] = useState(false);
  const [deleting, setDeleting] = useState<Conversation | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastQuestionRef = useRef<HTMLDivElement>(null);

  const loadStatus = useCallback(() => fetchAssistantStatus(token), [token]);
  const loadApplications = useCallback(
    () => fetchApplications(token, { pageSize: 100 }),
    [token]
  );
  const loadList = useCallback(
    () => fetchConversations(token, listSize),
    [listSize, token]
  );
  const status = useApiQuery(loadStatus);
  const applications = useApiQuery(loadApplications);
  const list = useApiQuery(loadList, listVersion);

  const handleAnswered = useCallback(
    (answeredId: string, isStillOpen: boolean) => {
      setListVersion((version) => version + 1);
      if (isStillOpen) {
        router.replace(`${PAGE_PATH}?conversation=${answeredId}`, {
          scroll: false,
        });
      }
    },
    [router]
  );
  const chat = useConversation(token, conversationId, handleAnswered);
  const { conversation, messages, pendingQuestion } = chat;
  const hasStarted = messages.length > 0;

  // Show the latest question at the top, so that its answer is read from the beginning.
  useEffect(() => {
    const container = scrollRef.current;
    const target = lastQuestionRef.current;
    if (container && target) {
      container.scrollTop = target.offsetTop - container.offsetTop;
    }
  }, [messages, pendingQuestion]);

  function open(nextId: string | null) {
    setIsListOpen(false);
    setQuestion("");
    if (nextId === null) {
      setScope("");
      chat.discardUnused();
    }
    router.push(nextId ? `${PAGE_PATH}?conversation=${nextId}` : PAGE_PATH, {
      scroll: false,
    });
  }

  async function handleSend() {
    if (await chat.send(question.trim(), scope || null)) setQuestion("");
  }

  async function handleDelete() {
    if (!deleting) return;
    setIsDeleting(true);
    try {
      await deleteConversation(token, deleting.id);
      showToast("Conversation deleted.", "success");
      if (deleting.id === conversationId) open(null);
      setListVersion((version) => version + 1);
    } catch (error) {
      showToast(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to delete the conversation.",
        "error"
      );
    } finally {
      setDeleting(null);
      setIsDeleting(false);
    }
  }

  const isUnavailable = status.data?.is_configured === false;
  const lastQuestionIndex = pendingQuestion
    ? -1
    : messages.findLastIndex((message) => message.role === "User");

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "AI Assistant" },
      ]}
    >
      <div className="flex h-[calc(100dvh-105px)] min-h-[480px] gap-5">
        <aside
          className={`${
            isListOpen ? "block w-full" : "hidden"
          } shrink-0 lg:block lg:w-64`}
        >
          <ConversationSidebar
            query={list}
            activeId={conversationId}
            canShowMore={
              list.data !== null &&
              list.data.total > list.data.items.length &&
              listSize < MAX_LISTED
            }
            onShowMore={() => setListSize((size) => size + PAGE_SIZE)}
            onNew={() => open(null)}
            onSelect={open}
            onDelete={setDeleting}
          />
        </aside>

        <section
          aria-label="Conversation"
          className={`${
            isListOpen ? "hidden" : "flex"
          } min-w-0 flex-1 flex-col rounded-xl border border-border-subtle bg-surface shadow-panel lg:flex`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <h1 className="truncate text-sm font-medium text-ink">
                {conversation?.title ?? "AI Assistant"}
              </h1>
              <p className="mt-0.5 truncate text-xs text-ink-muted">
                {hasStarted
                  ? `Searches ${conversation?.application_name ?? "all documents you can read"}`
                  : "Answers from the documents you can read, with sources"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsListOpen(true)}
              className={`${SECONDARY_BUTTON} lg:hidden`}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Conversations</span>
            </button>
          </header>

          <div
            ref={scrollRef}
            className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-5"
          >
            {chat.loadError ? (
              <ErrorState
                title="Unable to open the conversation"
                message={chat.loadError}
                onRetry={chat.reload}
              />
            ) : chat.isLoading ? (
              <LoadingSkeleton variant="panel" />
            ) : !hasStarted && !pendingQuestion ? (
              <EmptyState
                icon={MessagesSquare}
                title="Ask a technical question"
                description="The assistant searches your knowledge base, answers from what it finds, and shows the sources."
              />
            ) : null}

            {messages.map((message, index) =>
              message.role === "User" ? (
                <div
                  key={message.id}
                  ref={index === lastQuestionIndex ? lastQuestionRef : null}
                >
                  <QuestionBubble
                    text={message.content}
                    createdAt={message.created_at}
                  />
                </div>
              ) : (
                <AnswerItem key={message.id} message={message} />
              )
            )}
            {pendingQuestion ? (
              <>
                <div ref={lastQuestionRef}>
                  <QuestionBubble text={pendingQuestion} />
                </div>
                <p
                  role="status"
                  className="flex items-center gap-2 text-xs text-ink-muted"
                >
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  Searching your documents and writing an answer. This can take
                  up to a minute.
                </p>
              </>
            ) : null}
          </div>

          <footer className="space-y-3 border-t border-border-subtle px-4 py-4 sm:px-5">
            {isUnavailable ? (
              <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-200">
                The assistant is unavailable until an Administrator sets
                GEMINI_API_KEY on the server.
              </p>
            ) : null}
            {chat.sendError ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs leading-relaxed text-rose-200"
              >
                {chat.sendError} Your question was not saved.
              </p>
            ) : null}
            {!hasStarted && !conversationId ? (
              <FilterDropdown
                id="assistant-scope"
                label="Search in"
                value={scope}
                allLabel="All documents I can read"
                options={(applications.data?.items ?? []).map((app) => ({
                  label: `${app.name} (${app.environment})`,
                  value: app.id,
                }))}
                onChange={(value) => {
                  setScope(value);
                  chat.discardUnused();
                }}
                className="sm:w-72"
              />
            ) : null}
            <QuestionForm
              value={question}
              onChange={setQuestion}
              onSubmit={() => void handleSend()}
              isSending={pendingQuestion !== null}
              isDisabled={
                isUnavailable || chat.isLoading || chat.loadError !== null
              }
            />
          </footer>
        </section>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete conversation"
        description={`Permanently delete "${deleting?.title ?? ""}" and all its messages? This cannot be undone.`}
        confirmLabel="Delete conversation"
        variant="danger"
        isSubmitting={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />
    </DashboardShell>
  );
}

function AssistantPageContent() {
  const { token } = useAuth();
  return token ? <AssistantContent token={token} /> : null;
}

export default function AssistantPage() {
  return (
    <ProtectedRoute>
      <Suspense>
        <AssistantPageContent />
      </Suspense>
    </ProtectedRoute>
  );
}
