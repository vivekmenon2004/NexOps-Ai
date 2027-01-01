export type AnswerOutcome = "Answered" | "Partial" | "NoAnswer";

export interface Conversation {
  id: string;
  title: string | null;
  application_id: string | null;
  application_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationList {
  items: Conversation[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AnswerSource {
  /** Matches the [S1] markers in the answer. */
  number: number;
  document_id: string;
  document_title: string;
  chunk_id: string;
  application_id: string | null;
  application_name: string | null;
  page_start: number | null;
  page_end: number | null;
  section: string | null;
  excerpt: string;
  similarity: number;
  is_outdated: boolean;
}

export interface ChatMessage {
  id: string;
  role: "User" | "Assistant";
  content: string;
  created_at: string;
  outcome: AnswerOutcome | null;
  general_guidance: string | null;
  is_withheld: boolean;
  sources: AnswerSource[];
}

export interface ConversationDetail extends Conversation {
  messages: ChatMessage[];
}

export interface AnswerResult {
  conversation: Conversation;
  question: ChatMessage;
  answer: ChatMessage;
}
