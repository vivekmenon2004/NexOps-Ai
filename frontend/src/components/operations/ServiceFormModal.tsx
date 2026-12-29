"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import {
  FormField,
  SelectField,
  TextareaField,
} from "@/components/ui/FormField";
import { ApiRequestError } from "@/lib/auth-api";
import { createService, updateService } from "@/lib/operations-api";
import type {
  ApplicationService,
  HealthStatus,
  ServiceType,
} from "@/types/operations";

const SERVICE_TYPES: ServiceType[] = [
  "API",
  "Backend",
  "Frontend",
  "Database",
  "Worker",
  "Other",
];
const HEALTH_STATUSES: HealthStatus[] = ["Healthy", "Degraded", "Down"];

interface ServiceFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  token: string;
  applicationId: string;
  initialService?: ApplicationService | null;
  onSuccess: (service: ApplicationService) => void;
  onClose: () => void;
}

export function ServiceFormModal({
  open,
  mode,
  token,
  applicationId,
  initialService,
  onSuccess,
  onClose,
}: ServiceFormModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [serviceType, setServiceType] = useState<ServiceType>("API");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [healthStatus, setHealthStatus] = useState<HealthStatus>("Healthy");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    if (mode === "edit" && initialService) {
      setName(initialService.name);
      setDescription(initialService.description);
      setServiceType(initialService.service_type);
      setEndpointUrl(initialService.endpoint_url ?? "");
      setHealthStatus(initialService.health_status);
    } else {
      setName("");
      setDescription("");
      setServiceType("API");
      setEndpointUrl("");
      setHealthStatus("Healthy");
    }
  }, [initialService, mode, open]);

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
    const trimmedEndpoint = endpointUrl.trim();

    if (trimmedName.length < 2) {
      setErrorMessage("Service name must be at least 2 characters.");
      return;
    }
    if (trimmedDesc.length < 5) {
      setErrorMessage("Service description must be at least 5 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      let saved: ApplicationService;
      if (mode === "create") {
        saved = await createService(token, applicationId, {
          name: trimmedName,
          description: trimmedDesc,
          service_type: serviceType,
          endpoint_url: trimmedEndpoint || null,
          health_status: healthStatus,
        });
      } else if (initialService) {
        saved = await updateService(token, initialService.id, {
          name: trimmedName,
          description: trimmedDesc,
          service_type: serviceType,
          endpoint_url: trimmedEndpoint || null,
          health_status: healthStatus,
        });
      } else {
        return;
      }
      onSuccess(saved);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to save service."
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
      aria-labelledby="service-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-border-strong bg-surface p-6 shadow-overlay">
        <div className="flex items-center justify-between border-b border-border-subtle pb-4">
          <h2 id="service-modal-title" className="text-base font-medium text-ink">
            {mode === "create"
              ? "Add Service Component"
              : "Edit Service Component"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close service modal"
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
            id="service-name"
            label="Service Name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Checkout REST API"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="service-type"
              label="Service Type"
              required
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value as ServiceType)}
            >
              {SERVICE_TYPES.map((typeOption) => (
                <option key={typeOption} value={typeOption}>
                  {typeOption}
                </option>
              ))}
            </SelectField>

            <SelectField
              id="service-health"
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
          </div>

          <FormField
            id="service-endpoint"
            label="Endpoint URL"
            type="url"
            spellCheck={false}
            value={endpointUrl}
            onChange={(e) => setEndpointUrl(e.target.value)}
            placeholder="https://api.example.com/health"
            helperText="Optional HTTPS endpoint reference"
          />

          <TextareaField
            id="service-description"
            label="Description"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe service responsibilities and dependencies..."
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
                  {mode === "create" ? "Add Service" : "Save Service"}
                </span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
