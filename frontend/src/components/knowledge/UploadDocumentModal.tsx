"use client";

import { useState } from "react";
import { DocumentModal } from "@/components/knowledge/DocumentModal";
import { FileDropzone } from "@/components/knowledge/FileDropzone";
import { FormField, SelectField } from "@/components/ui/FormField";
import { ApiRequestError } from "@/lib/auth-api";
import {
  ORGANIZATION_WIDE,
  replaceDocumentFile,
  uploadDocument,
} from "@/lib/knowledge-api";
import type { KnowledgeDocument } from "@/types/knowledge";
import type { Application } from "@/types/operations";

interface UploadDocumentModalProps {
  token: string;
  maxBytes: number;
  /** Applications the user may upload to; not needed when replacing a file. */
  applications?: Application[];
  allowOrganizationWide?: boolean;
  /** When set, the upload becomes a new version of this document. */
  replacing?: KnowledgeDocument;
  onSuccess: (document: KnowledgeDocument) => void;
  onClose: () => void;
}

export function UploadDocumentModal({
  token,
  maxBytes,
  applications = [],
  allowOrganizationWide = false,
  replacing,
  onSuccess,
  onClose,
}: UploadDocumentModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!file) return;
    setError(null);
    setProgress(0);
    try {
      const saved = replacing
        ? await replaceDocumentFile(token, replacing.id, file, setProgress)
        : await uploadDocument(
            token,
            {
              file,
              title: title.trim(),
              applicationId: target === ORGANIZATION_WIDE ? null : target,
            },
            setProgress
          );
      onSuccess(saved);
    } catch (caught) {
      setError(
        caught instanceof ApiRequestError
          ? caught.message
          : "Unable to upload the file."
      );
      setProgress(null);
    }
  }

  const isSubmitting = progress !== null;
  return (
    <DocumentModal
      title={replacing ? "Replace file" : "Upload document"}
      error={error}
      submitLabel={replacing ? "Replace file" : "Upload"}
      submittingLabel="Uploading..."
      canSubmit={file !== null && (replacing !== undefined || target !== "")}
      isSubmitting={isSubmitting}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
    >
      <FileDropzone
        file={file}
        maxBytes={maxBytes}
        disabled={isSubmitting}
        progress={progress}
        onSelect={(selected, problem) => {
          setFile(selected);
          setError(problem);
        }}
      />
      {replacing ? (
        <p className="text-xs leading-relaxed text-ink-muted">
          This creates version {replacing.version + 1} of &quot;
          {replacing.title}&quot;. The current file is deleted, and the document
          can be searched again once processing finishes.
        </p>
      ) : (
        <>
          <SelectField
            id="document-application"
            label="Application"
            required
            value={target}
            disabled={isSubmitting}
            onChange={(event) => setTarget(event.target.value)}
            helperText={
              allowOrganizationWide
                ? "Everyone assigned to the application can read the document. Organization-wide documents are visible to anyone with at least one assigned application."
                : applications.length > 0
                  ? "Everyone assigned to the application can read the document."
                  : "Ask an Administrator to assign you to an active application first."
            }
          >
            <option value="">Select an application</option>
            {allowOrganizationWide ? (
              <option value={ORGANIZATION_WIDE}>Organization-wide</option>
            ) : null}
            {applications.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name} ({app.environment})
              </option>
            ))}
          </SelectField>
          <FormField
            id="document-title"
            label="Title"
            value={title}
            maxLength={200}
            disabled={isSubmitting}
            onChange={(event) => setTitle(event.target.value)}
            helperText="Optional. The file name is used if this is empty."
          />
        </>
      )}
      <p className="text-xs leading-relaxed text-ink-muted">
        The document&apos;s text is sent to the Google Gemini API to make it
        searchable. Scanned PDFs without selectable text are not supported.
      </p>
    </DocumentModal>
  );
}
