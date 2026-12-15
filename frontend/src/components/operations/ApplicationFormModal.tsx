"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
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
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <h2 id="app-modal-title" className="text-base font-semibold text-slate-100">
            {mode === "create" ? "Register Application" : "Edit Application"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close application modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors duration-200 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="app-name"
              className="block text-xs font-medium uppercase tracking-wider text-slate-300"
            >
              Application Name
            </label>
            <input
              id="app-name"
              type="text"
              required
              disabled={isDeveloperEdit}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Payments Core API"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="app-owner"
                className="block text-xs font-medium uppercase tracking-wider text-slate-300"
              >
                Owner / Team
              </label>
              <input
                id="app-owner"
                type="text"
                required
                disabled={isDeveloperEdit}
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Platform SRE"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="app-env"
                className="block text-xs font-medium uppercase tracking-wider text-slate-300"
              >
                Environment
              </label>
              <select
                id="app-env"
                disabled={isDeveloperEdit}
                value={environment}
                onChange={(e) =>
                  setEnvironment(e.target.value as ApplicationEnvironment)
                }
                className="mt-1.5 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {ENVIRONMENTS.map((envOption) => (
                  <option key={envOption} value={envOption}>
                    {envOption}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="app-health"
                className="block text-xs font-medium uppercase tracking-wider text-slate-300"
              >
                Manual Health Status
              </label>
              <select
                id="app-health"
                value={healthStatus}
                onChange={(e) =>
                  setHealthStatus(e.target.value as HealthStatus)
                }
                className="mt-1.5 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                {HEALTH_STATUSES.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusOption}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="app-repo"
                className="block text-xs font-medium uppercase tracking-wider text-slate-300"
              >
                Repository URL (Optional)
              </label>
              <input
                id="app-repo"
                type="url"
                value={repositoryUrl}
                onChange={(e) => setRepositoryUrl(e.target.value)}
                placeholder="https://github.com/org/repo"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="app-description"
              className="block text-xs font-medium uppercase tracking-wider text-slate-300"
            >
              Description
            </label>
            <textarea
              id="app-description"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize operational scope and critical responsibilities..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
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
