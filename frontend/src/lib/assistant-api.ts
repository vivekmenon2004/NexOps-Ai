import { apiFetch } from "@/lib/auth-api";
import type {
  AnswerResult,
  Conversation,
  ConversationDetail,
  ConversationList,
} from "@/types/assistant";
import type { MessageResponse } from "@/types/auth";

const BASE_PATH = "/api/v1/ai";

function conversationPath(conversationId: string): string {
  return `${BASE_PATH}/conversations/${encodeURIComponent(conversationId)}`;
}

export function fetchAssistantStatus(
  token: string
): Promise<{ is_configured: boolean }> {
  return apiFetch(`${BASE_PATH}/status`, { method: "GET" }, token);
}

export function fetchConversations(
  token: string,
  pageSize: number
): Promise<ConversationList> {
  return apiFetch(
    `${BASE_PATH}/conversations?page_size=${pageSize}`,
    { method: "GET" },
    token
  );
}

export function fetchConversation(
  token: string,
  conversationId: string
): Promise<ConversationDetail> {
  return apiFetch(conversationPath(conversationId), { method: "GET" }, token);
}

export function createConversation(
  token: string,
  applicationId: string | null
): Promise<Conversation> {
  return apiFetch(
    `${BASE_PATH}/conversations`,
    {
      method: "POST",
      body: JSON.stringify({ application_id: applicationId }),
    },
    token
  );
}

export function deleteConversation(
  token: string,
  conversationId: string
): Promise<MessageResponse> {
  return apiFetch(
    conversationPath(conversationId),
    { method: "DELETE" },
    token
  );
}

export function askQuestion(
  token: string,
  conversationId: string,
  question: string
): Promise<AnswerResult> {
  return apiFetch(
    `${conversationPath(conversationId)}/messages`,
    { method: "POST", body: JSON.stringify({ question }) },
    token
  );
}
