import {
  ApiRequestError,
  apiFetch,
  parseErrorMessage,
} from "@/lib/auth-api";
import { getPublicApiBaseUrl } from "@/lib/config";
import { downloadFile } from "@/lib/download";
import type { MessageResponse } from "@/types/auth";
import type {
  DocumentFileType,
  DocumentStatus,
  KnowledgeDocument,
  KnowledgeDocumentDetail,
  KnowledgeDocumentList,
  KnowledgeOverview,
  KnowledgeSearchResult,
} from "@/types/knowledge";

const BASE_PATH = "/api/v1/knowledge";

/** Filter value that selects documents without an application. */
export const ORGANIZATION_WIDE = "organization";

function documentPath(documentId: string, action = ""): string {
  return `${BASE_PATH}/documents/${encodeURIComponent(documentId)}${action}`;
}

export function fetchKnowledgeOverview(
  token: string
): Promise<KnowledgeOverview> {
  return apiFetch(`${BASE_PATH}/overview`, { method: "GET" }, token);
}

export interface DocumentFilters {
  search: string;
  /** Application ID, ORGANIZATION_WIDE, or empty for all. */
  application: string;
  status: DocumentStatus | "";
  fileType: DocumentFileType | "";
}

export function fetchDocuments(
  token: string,
  filters: DocumentFilters,
  page: number,
  pageSize: number
): Promise<KnowledgeDocumentList> {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (filters.search) query.set("search", filters.search);
  if (filters.application === ORGANIZATION_WIDE) {
    query.set("organization_wide", "true");
  } else if (filters.application) {
    query.set("application_id", filters.application);
  }
  if (filters.status) query.set("status", filters.status);
  if (filters.fileType) query.set("file_type", filters.fileType);
  return apiFetch(
    `${BASE_PATH}/documents?${query.toString()}`,
    { method: "GET" },
    token
  );
}

export function fetchDocument(
  token: string,
  documentId: string
): Promise<KnowledgeDocumentDetail> {
  return apiFetch(documentPath(documentId), { method: "GET" }, token);
}

/** Sends a form with XMLHttpRequest because fetch cannot report upload progress. */
function sendFile(
  token: string,
  method: "POST" | "PUT",
  path: string,
  form: FormData,
  onProgress: (percent: number) => void
): Promise<KnowledgeDocument> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, `${getPublicApiBaseUrl()}${path}`);
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onerror = () =>
      reject(
        new ApiRequestError(
          "The upload was interrupted. Check your connection and try again.",
          0
        )
      );
    request.onload = () => {
      const response = new Response(request.responseText, {
        status: request.status,
        statusText: request.statusText,
      });
      if (response.ok) {
        response.json().then(resolve, reject);
      } else {
        parseErrorMessage(response).then(
          (message) => reject(new ApiRequestError(message, response.status)),
          reject
        );
      }
    };
    request.send(form);
  });
}

export function uploadDocument(
  token: string,
  payload: { file: File; title: string; applicationId: string | null },
  onProgress: (percent: number) => void
): Promise<KnowledgeDocument> {
  const form = new FormData();
  form.append("file", payload.file);
  if (payload.title) form.append("title", payload.title);
  if (payload.applicationId) {
    form.append("application_id", payload.applicationId);
  }
  return sendFile(token, "POST", `${BASE_PATH}/documents`, form, onProgress);
}

export function replaceDocumentFile(
  token: string,
  documentId: string,
  file: File,
  onProgress: (percent: number) => void
): Promise<KnowledgeDocument> {
  const form = new FormData();
  form.append("file", file);
  return sendFile(
    token,
    "PUT",
    documentPath(documentId, "/file"),
    form,
    onProgress
  );
}

export function updateDocument(
  token: string,
  documentId: string,
  payload: { title?: string; application_id?: string | null }
): Promise<KnowledgeDocument> {
  return apiFetch(
    documentPath(documentId),
    { method: "PATCH", body: JSON.stringify(payload) },
    token
  );
}

export function retryDocument(
  token: string,
  documentId: string
): Promise<KnowledgeDocument> {
  return apiFetch(
    documentPath(documentId, "/retry"),
    { method: "POST" },
    token
  );
}

export function deleteDocument(
  token: string,
  documentId: string
): Promise<MessageResponse> {
  return apiFetch(documentPath(documentId), { method: "DELETE" }, token);
}

export function downloadDocument(
  token: string,
  document: Pick<KnowledgeDocument, "id" | "original_filename">
): Promise<void> {
  return downloadFile(
    token,
    documentPath(document.id, "/download"),
    document.original_filename
  );
}

export async function searchKnowledge(
  token: string,
  query: string,
  applicationId: string | null
): Promise<KnowledgeSearchResult[]> {
  const response = await apiFetch<{ results: KnowledgeSearchResult[] }>(
    `${BASE_PATH}/search`,
    {
      method: "POST",
      body: JSON.stringify({ query, application_id: applicationId }),
    },
    token
  );
  return response.results;
}
