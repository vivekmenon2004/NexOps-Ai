export type DocumentStatus = "Pending" | "Processing" | "Completed" | "Failed";
export type DocumentFileType = "pdf" | "txt" | "md";

export interface KnowledgeOverview {
  total_documents: number;
  pending_documents: number;
  processing_documents: number;
  completed_documents: number;
  failed_documents: number;
  embedding_configured: boolean;
  max_file_bytes: number;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  original_filename: string;
  file_type: DocumentFileType;
  file_size: number;
  version: number;
  application_id: string | null;
  application_name: string | null;
  uploaded_by: string;
  uploader_name: string;
  status: DocumentStatus;
  processing_error: string | null;
  extracted_characters: number | null;
  page_count: number | null;
  chunk_count: number;
  embedding_model: string | null;
  embedding_dimension: number | null;
  created_at: string;
  updated_at: string;
  processed_at: string | null;
  can_manage: boolean;
  can_retry: boolean;
}

export interface KnowledgeDocumentDetail extends KnowledgeDocument {
  content_preview: string | null;
}

export interface KnowledgeDocumentList {
  items: KnowledgeDocument[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface KnowledgeSearchResult {
  chunk_id: string;
  chunk_index: number;
  content: string;
  similarity: number;
  page_start: number | null;
  page_end: number | null;
  section: string | null;
  document_id: string;
  document_title: string;
  original_filename: string;
  file_type: DocumentFileType;
  application_id: string | null;
  application_name: string | null;
}
