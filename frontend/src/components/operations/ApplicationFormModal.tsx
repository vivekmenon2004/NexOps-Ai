"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import {
  FormField,
  SelectField,
  TextareaField,
} from "@/components/ui/FormField";
import { ApiRequestError } from "@/lib/auth-api";
import {
  createApplication,
  updateApplication,
} from "@/lib/operations-api";
import type { UserRole } from "@/types/auth";
import type {
  Application,
  ApplicationEnvironment,
  HealthStatus,
} from "@/types/operations";

const ENVIRONMENTS: ApplicationEnvironment[] = [
  "Development",
  "Testing",
  "Staging",
  "Production",
];
const HEALTH_STATUSES: HealthStatus[] = ["Healthy", "Degraded", "Down"];

interface ApplicationFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  token: string;
  userRole: UserRole;
  initialApplication?: Application | null;
  onSuccess: (application: Application) => void;
  onClose: () => void;
}

export function ApplicationFormModal({
  open,
  mode,
  token,
  userRole,
  initialApplication,
  onSuccess,
  onClose,
}: ApplicationFormModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [owner, setOwner] = useState("");
  const [environment, setEnvironment] =
    useState<ApplicationEnvironment>("Production");
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [healthStatus, setHealthStatus] = useState<HealthStatus>("Healthy");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isDeveloperEdit = mode === "edit" && userRole === "Developer";

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    if (mode === "edit" && initialApplication) {
      setName(initialApplication.name);
      setDescription(initialApplication.description);
      setOwner(initialApplication.owner);
      setEnvironment(initialApplication.environment);
      setRepositoryUrl(initialApplication.repository_url ?? "");
      setHealthStatus(initialApplication.health_status);
    } else {
      setName("");
      setDescription("");
      setOwner("");
      setEnvironment("Production");
      setRepositoryUrl("");
      setHealthStatus("Healthy");
    }
  }, [initialApplication, mode, open]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose, open]);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const trimmedOwner = owner.trim();
    const trimmedRepo = repositoryUrl.trim();

    if (!isDeveloperEdit && trimmedName.length < 2) {
      setErrorMessage("Application name must be at least 2 characters.");
      return;
    }
    if (trimmedDesc.length < 5) {
      setErrorMessage("Description must be at least 5 characters.");
      return;
    }
    if (!isDeveloperEdit && trimmedOwner.length < 2) {
      setErrorMessage("Owner must be at least 2 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      let saved: Application;
      if (mode === "create") {
        saved = await createApplication(token, {
          name: trimmedName,
          description: trimmedDesc,
          owner: trimmedOwner,
          environment,
          repository_url: trimmedRepo || null,
          health_status: healthStatus,
        });
      } else if (initialApplication) {
        saved = await updateApplication(
          token,
          initialApplication.id,
          isDeveloperEdit
            ? {
                description: trimmedDesc,
                repository_url: trimmedRepo || null,
                health_status: healthStatus,
              }
            : {
                name: trimmedName,
                description: trimmedDesc,
                owner: trimmedOwner,
                environment,
                repository_url: trimmedRepo || null,
                health_status: healthStatus,
              }
        );
      } else {
        return;
      }
      onSuccess(saved);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to save application."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-border-strong bg-surface p-6 shadow-overlay">
        <div className="flex items-center justify-between border-b border-border-subtle pb-4">
          <h2 id="app-modal-title" className="text-base font-medium text-ink">
            {mode === "create" ? "Register Application" : "Edit Application"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close application modal"
            className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <FormField
            id="app-name"
            label="Application Name"
            required
            disabled={isDeveloperEdit}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Payments Core API"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="app-owner"
              label="Owner / Team"
              required
              disabled={isDeveloperEdit}
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="Platform SRE"
            />

            <SelectField
              id="app-env"
              label="Environment"
              required
              disabled={isDeveloperEdit}
              value={environment}
              onChange={(e) =>
                setEnvironment(e.target.value as ApplicationEnvironment)
              }
            >
              {ENVIRONMENTS.map((envOption) => (
                <option key={envOption} value={envOption}>
                  {envOption}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="app-health"
              label="Manual Health Status"
              required
              value={healthStatus}
              onChange={(e) =>
                setHealthStatus(e.target.value as HealthStatus)
              }
            >
              {HEALTH_STATUSES.map((statusOption) => (
                <option key={statusOption} value={statusOption}>
                  {statusOption}
                </option>
              ))}
            </SelectField>

            <FormField
              id="app-repo"
              label="Repository URL"
              type="url"
              spellCheck={false}
              value={repositoryUrl}
              onChange={(e) => setRepositoryUrl(e.target.value)}
              placeholder="https://github.com/org/repo"
              helperText="Optional HTTPS source repository"
            />
          </div>

          <TextareaField
            id="app-description"
            label="Description"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Summarize operational scope and critical responsibilities..."
          />

          <div className="flex items-center justify-end gap-3 border-t border-border-subtle pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[38px] cursor-pointer rounded-lg border border-border-subtle bg-surface-elevated px-4 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>
                  {mode === "create" ? "Create Application" : "Save Changes"}
                </span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
