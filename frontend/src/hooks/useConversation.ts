import { useCallback, useEffect, useRef, useState } from "react";
import {
  askQuestion,
  createConversation,
  fetchConversation,
} from "@/lib/assistant-api";
import { ApiRequestError } from "@/lib/auth-api";
import type { ChatMessage, Conversation } from "@/types/assistant";

function describeError(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError ? error.message : fallback;
}

interface ConversationState {
  conversation: Conversation | null;
  messages: ChatMessage[];
  isLoading: boolean;
  loadError: string | null;
  /** Question that is being answered. */
  pendingQuestion: string | null;
  sendError: string | null;
}

const EMPTY: ConversationState = {
  conversation: null,
  messages: [],
  isLoading: false,
  loadError: null,
  pendingQuestion: null,
  sendError: null,
};

/**
 * Loads the conversation `conversationId` and sends questions to it. With null, the first
 * question creates a conversation, and `onAnswered` reports its ID.
 */
export function useConversation(
  token: string,
  conversationId: string | null,
  onAnswered: (conversationId: string, isStillOpen: boolean) => void
) {
  const [state, setState] = useState(EMPTY);
  const [reloadCount, setReloadCount] = useState(0);
  // Identifies what is on screen, so that late responses for something else are ignored.
  const viewRef = useRef(0);
  const shownIdRef = useRef<string | null>(null);

  useEffect(() => {
    // A conversation that was just created here is already on screen.
    if (conversationId !== null && conversationId === shownIdRef.current) return;
    const view = ++viewRef.current;
    shownIdRef.current = null;
    if (conversationId === null) {
      setState(EMPTY);
      return;
    }
    setState({ ...EMPTY, isLoading: true });
    fetchConversation(token, conversationId).then(
      ({ messages, ...conversation }) => {
        if (view !== viewRef.current) return;
        shownIdRef.current = conversationId;
        setState({ ...EMPTY, conversation, messages });
      },
      (error: unknown) => {
        if (view !== viewRef.current) return;
        setState({
          ...EMPTY,
          loadError: describeError(error, "Unable to load the conversation."),
        });
      }
    );
  }, [conversationId, reloadCount, token]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);

  /** Resolves to whether an answer was saved. */
  async function send(
    question: string,
    applicationId: string | null
  ): Promise<boolean> {
    const view = viewRef.current;
    const update = (change: (prev: ConversationState) => ConversationState) => {
      if (view === viewRef.current) setState(change);
    };
    update((prev) => ({ ...prev, pendingQuestion: question, sendError: null }));
    try {
      const target =
        state.conversation ?? (await createConversation(token, applicationId));
      // Keep it after a failure, so that a retry does not create another one.
      update((prev) => ({ ...prev, conversation: target }));
      const result = await askQuestion(token, target.id, question);
      const isStillOpen = view === viewRef.current;
      if (isStillOpen) shownIdRef.current = target.id;
      update((prev) => ({
        ...prev,
        conversation: result.conversation,
        messages: [...prev.messages, result.question, result.answer],
        pendingQuestion: null,
      }));
      onAnswered(target.id, isStillOpen);
      return true;
    } catch (error) {
      update((prev) => ({
        ...prev,
        pendingQuestion: null,
        sendError: describeError(error, "Unable to get an answer. Try again."),
      }));
      return false;
    }
  }

  /** Drops an unused conversation, for example after the scope was changed. */
  const discardUnused = useCallback(() => {
    setState((prev) => (prev.messages.length === 0 ? EMPTY : prev));
  }, []);

  return { ...state, reload, send, discardUnused };
}
