"use client";

import { useState } from "react";
import { DocumentModal } from "@/components/knowledge/DocumentModal";
import { FormField, SelectField } from "@/components/ui/FormField";
import { ApiRequestError } from "@/lib/auth-api";
import { ORGANIZATION_WIDE, updateDocument } from "@/lib/knowledge-api";
import type { KnowledgeDocument } from "@/types/knowledge";
import type { Application } from "@/types/operations";

interface EditDocumentModalProps {
  token: string;
  document: KnowledgeDocument;
  /** Active applications, or null if the user may not move documents. */
  applications: Application[] | null;
  onSuccess: () => void;
  onClose: () => void;
}

export function EditDocumentModal({
  token,
  document,
  applications,
  onSuccess,
  onClose,
}: EditDocumentModalProps) {
  const originalTarget = document.application_id ?? ORGANIZATION_WIDE;
  const [title, setTitle] = useState(document.title);
  const [target, setTarget] = useState(originalTarget);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanTitle = title.trim();
  const isChanged = cleanTitle !== document.title || target !== originalTarget;

  async function handleSubmit() {
    setError(null);
    setIsSubmitting(true);
    try {
      await updateDocument(token, document.id, {
        title: cleanTitle,
        ...(target !== originalTarget
          ? { application_id: target === ORGANIZATION_WIDE ? null : target }
          : {}),
      });
      onSuccess();
    } catch (caught) {
      setError(
        caught instanceof ApiRequestError
          ? caught.message
          : "Unable to save the document."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <DocumentModal
      title="Edit document"
      error={error}
      submitLabel="Save changes"
      submittingLabel="Saving..."
      canSubmit={cleanTitle.length >= 2 && isChanged}
      isSubmitting={isSubmitting}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
    >
      <FormField
        id="edit-document-title"
        label="Title"
        required
        value={title}
        maxLength={200}
        onChange={(event) => setTitle(event.target.value)}
      />
      {applications ? (
        <SelectField
          id="edit-document-application"
          label="Application"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          helperText="Changing the application changes who can read this document."
        >
          <option value={ORGANIZATION_WIDE}>Organization-wide</option>
          {document.application_id &&
          !applications.some((app) => app.id === document.application_id) ? (
            <option value={document.application_id}>
              {document.application_name}
            </option>
          ) : null}
          {applications.map((app) => (
            <option key={app.id} value={app.id}>
              {app.name} ({app.environment})
            </option>
          ))}
        </SelectField>
      ) : null}
    </DocumentModal>
  );
}
