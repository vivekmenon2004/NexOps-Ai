"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  FolderKanban,
  Loader2,
  Send,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  FormField,
  SelectField,
  TextareaField,
} from "@/components/ui/FormField";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { ApiRequestError } from "@/lib/auth-api";
import {
  createIncident,
  fetchApplications,
  fetchApplicationServices,
} from "@/lib/operations-api";
import type {
  Application,
  ApplicationService,
  IncidentSeverity,
} from "@/types/operations";

const SEVERITIES: IncidentSeverity[] = ["Low", "Medium", "High", "Critical"];
const SUGGESTED_CATEGORIES = [
  "Availability",
  "Performance",
  "Database",
  "Network",
  "Security",
  "Deployment",
  "Configuration",
  "Application",
];

function CreateIncidentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedAppId = searchParams.get("applicationId") ?? "";

  const { token, user } = useAuth();
  const { showToast } = useToast();

  const [applications, setApplications] = useState<Application[]>([]);
  const [services, setServices] = useState<ApplicationService[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(true);
  const [isLoadingServices, setIsLoadingServices] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [applicationId, setApplicationId] = useState(preselectedAppId);
  const [serviceId, setServiceId] = useState("");
  const [category, setCategory] = useState("Availability");
  const [severity, setSeverity] = useState<IncidentSeverity>("Medium");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setIsLoadingApps(true);
    void fetchApplications(token, { page: 1, pageSize: 100, isActive: true })
      .then((res) => {
        setApplications(res.items);
        if (!preselectedAppId && res.items[0]) {
          setApplicationId(res.items[0].id);
        }
      })
      .catch((error) => {
        setErrorMessage(
          error instanceof ApiRequestError
            ? error.message
            : "Unable to load accessible applications."
        );
      })
      .finally(() => setIsLoadingApps(false));
  }, [preselectedAppId, token]);

  useEffect(() => {
    if (!token || !applicationId) {
      setServices([]);
      setServiceId("");
      return;
    }
    setIsLoadingServices(true);
    setServiceId("");
    void fetchApplicationServices(token, applicationId, false)
      .then((list) => setServices(list))
      .catch(() => setServices([]))
      .finally(() => setIsLoadingServices(false));
  }, [applicationId, token]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedCategory = category.trim();

    if (trimmedTitle.length < 3) {
      setErrorMessage("Incident title must be at least 3 characters.");
      return;
    }
    if (trimmedDesc.length < 5) {
      setErrorMessage("Description must be at least 5 characters.");
      return;
    }
    if (!applicationId) {
      setErrorMessage("Please select an affected application.");
      return;
    }
    if (trimmedCategory.length < 2) {
      setErrorMessage("Category must be at least 2 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createIncident(token, {
        title: trimmedTitle,
        description: trimmedDesc,
        application_id: applicationId,
        service_id: serviceId || null,
        category: trimmedCategory,
        severity,
      });
      showToast(
        `Incident ${created.incident_number} created in Open status.`,
        "success"
      );
      router.push(`/dashboard/incidents/${created.id}`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError
          ? error.message
          : "Unable to create incident."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <DashboardShell
      breadcrumbs={[
        { label: "Overview", href: "/dashboard" },
        { label: "Incidents", href: "/dashboard/incidents" },
        { label: "Report Incident" },
      ]}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/dashboard/incidents"
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Incidents</span>
          </Link>
        </div>

        <PageHeader
          title="Report new incident"
          description="New incidents start in Open status with a unique NEX-INC tracking identifier"
        />

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {isLoadingApps ? (
          <LoadingSkeleton variant="panel" rows={4} />
        ) : applications.length === 0 ? (
          <div className="rounded-xl border border-border-subtle bg-surface p-6 shadow-panel">
            <EmptyState
              icon={FolderKanban}
              title="No active applications available"
              description="An active application assignment is required before reporting an incident"
              action={
                user?.role === "Administrator" ? (
                  <Link
                    href="/dashboard/applications"
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white"
                  >
                    <span>Manage applications</span>
                  </Link>
                ) : null
              }
            />
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-6 rounded-xl border border-border-subtle bg-surface p-6 shadow-panel sm:p-7"
          >
            <div className="space-y-4">
              <div className="border-b border-border-subtle pb-3">
                <h2 className="text-sm font-semibold text-ink">
                  Scope & Classification
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Identify the affected system, optional service component, and severity level.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  id="incident-application"
                  label="Application"
                  required
                  value={applicationId}
                  onChange={(e) => setApplicationId(e.target.value)}
                >
                  {applications.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.name} ({app.environment})
                    </option>
                  ))}
                </SelectField>

                <SelectField
                  id="incident-service"
                  label="Service (Optional)"
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  disabled={!applicationId || isLoadingServices}
                  helperText={
                    isLoadingServices
                      ? "Loading registered services..."
                      : services.length === 0
                        ? "No active services registered for this application."
                        : undefined
                  }
                >
                  <option value="">Application-wide (No specific service)</option>
                  {services.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name} ({svc.service_type})
                    </option>
                  ))}
                </SelectField>

                <div className="space-y-2">
                  <SelectField
                    id="incident-severity"
                    label="Severity"
                    required
                    value={severity}
                    onChange={(e) =>
                      setSeverity(e.target.value as IncidentSeverity)
                    }
                  >
                    {SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev}
                      </option>
                    ))}
                  </SelectField>
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <span>Selected indicator:</span>
                    <SeverityBadge severity={severity} />
                  </div>
                </div>

                <div className="space-y-2">
                  <FormField
                    id="incident-category"
                    label="Category"
                    required
                    type="text"
                    maxLength={80}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Availability, Database, Security"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTED_CATEGORIES.map((cat) => {
                      const active = category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategory(cat)}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            active
                              ? "border-accent/50 bg-sky-500/15 text-sky-200"
                              : "border-border-subtle bg-canvas/70 text-ink-muted hover:border-border-strong hover:text-ink"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="border-b border-border-subtle pb-3">
                <h2 className="text-sm font-semibold text-ink">
                  Incident Details
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Provide a concise operational summary and observable symptoms for responders.
                </p>
              </div>

              <FormField
                id="incident-title"
                label="Incident Title"
                required
                type="text"
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Checkout API HTTP 503 spike after cache eviction"
                helperText="Minimum 3 characters. Include affected capability and primary symptom."
              />

              <TextareaField
                id="incident-description"
                label="Operational Impact & Symptoms"
                required
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe observable symptoms, impacted endpoints or user workflows, and start time..."
                helperText="Minimum 5 characters. Diagnostic logs (.log/.txt) can be uploaded immediately after creation."
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-5">
              <Link
                href="/dashboard/incidents"
                className="inline-flex min-h-[40px] cursor-pointer items-center rounded-lg border border-border-subtle bg-surface-elevated px-4 py-2 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg bg-ink px-5 py-2 text-xs font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Submit Incident</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </DashboardShell>
  );
}

export default function NewIncidentPage() {
  return (
    <ProtectedRoute allowedRoles={["Administrator", "Developer"]}>
      <Suspense
        fallback={
          <DashboardShell
            breadcrumbs={[
              { label: "Overview", href: "/dashboard" },
              { label: "Incidents", href: "/dashboard/incidents" },
              { label: "Report Incident" },
            ]}
          >
            <div className="rounded-xl border border-border-subtle bg-surface/80 p-8 text-center text-sm text-ink-muted">
              Loading incident form...
            </div>
          </DashboardShell>
        }
      >
        <CreateIncidentContent />
      </Suspense>
    </ProtectedRoute>
  );
}
