"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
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
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <h2 id="service-modal-title" className="text-base font-semibold text-slate-100">
            {mode === "create" ? "Add Service Component" : "Edit Service Component"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close service modal"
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
              htmlFor="service-name"
              className="block text-xs font-medium uppercase tracking-wider text-slate-300"
            >
              Service Name
            </label>
            <input
              id="service-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Checkout REST API"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="service-type"
                className="block text-xs font-medium uppercase tracking-wider text-slate-300"
              >
                Service Type
              </label>
              <select
                id="service-type"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value as ServiceType)}
                className="mt-1.5 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                {SERVICE_TYPES.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>
                    {typeOption}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="service-health"
                className="block text-xs font-medium uppercase tracking-wider text-slate-300"
              >
                Manual Health Status
              </label>
              <select
                id="service-health"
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
          </div>

          <div>
            <label
              htmlFor="service-endpoint"
              className="block text-xs font-medium uppercase tracking-wider text-slate-300"
            >
              Endpoint URL (Optional)
            </label>
            <input
              id="service-endpoint"
              type="url"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder="https://api.example.com/health"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div>
            <label
              htmlFor="service-description"
              className="block text-xs font-medium uppercase tracking-wider text-slate-300"
            >
              Description
            </label>
            <textarea
              id="service-description"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe service responsibilities and dependencies..."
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
                <span>{mode === "create" ? "Add Service" : "Save Service"}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
