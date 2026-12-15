"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertOctagon,
  ArrowLeft,
  Loader2,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { useAuth } from "@/context/AuthContext";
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

  const { token } = useAuth();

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
    <DashboardShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          href="/dashboard/incidents"
          className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-400 transition-colors duration-200 hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Incidents</span>
        </Link>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-xl sm:p-8">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
              <AlertOctagon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-50">
                Report New Incident
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                New incidents are initialized in Open status with a unique NEX-INC identifier.
              </p>
            </div>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {isLoadingApps ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
              <span>Loading accessible applications...</span>
            </div>
          ) : applications.length === 0 ? (
            <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
              No active applications are available for incident reporting. Ask an Administrator to create or assign an active application first.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div>
                <label
                  htmlFor="inc-title"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Incident Title
                </label>
                <input
                  id="inc-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Intermittent 503 errors on Checkout API"
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inc-app"
                    className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                  >
                    Application
                  </label>
                  <select
                    id="inc-app"
                    required
                    value={applicationId}
                    onChange={(e) => setApplicationId(e.target.value)}
                    className="mt-2 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  >
                    <option value="">Select application...</option>
                    {applications.map((app) => (
                      <option key={app.id} value={app.id}>
                        {app.name} ({app.environment})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inc-service"
                    className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                  >
                    Affected Service (Optional)
                  </label>
                  <select
                    id="inc-service"
                    disabled={isLoadingServices || !applicationId}
                    value={serviceId}
                    onChange={(e) => setServiceId(e.target.value)}
                    className="mt-2 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
                  >
                    <option value="">
                      {isLoadingServices
                        ? "Loading services..."
                        : "Application-wide / None"}
                    </option>
                    {services.map((svc) => (
                      <option key={svc.id} value={svc.id}>
                        {svc.name} ({svc.service_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inc-category"
                    className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                  >
                    Category
                  </label>
                  <input
                    id="inc-category"
                    list="incident-categories"
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Database"
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                  <datalist id="incident-categories">
                    {SUGGESTED_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="inc-severity"
                    className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                  >
                    Severity
                  </label>
                  <select
                    id="inc-severity"
                    value={severity}
                    onChange={(e) =>
                      setSeverity(e.target.value as IncidentSeverity)
                    }
                    className="mt-2 w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  >
                    {SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="inc-description"
                  className="block text-xs font-medium uppercase tracking-wider text-slate-300"
                >
                  Description &amp; Observed Symptoms
                </label>
                <textarea
                  id="inc-description"
                  rows={5}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe impact, timeline, error symptoms, and affected components..."
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-5">
                <Link
                  href="/dashboard/incidents"
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-slate-700"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>Create Incident</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}

export default function CreateIncidentPage() {
  return (
    <ProtectedRoute allowedRoles={["Administrator", "Developer"]}>
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-slate-950">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" aria-hidden="true" />
          </div>
        }
      >
        <CreateIncidentContent />
      </Suspense>
    </ProtectedRoute>
  );
}
