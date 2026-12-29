"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import { NexOpsBrand } from "@/components/auth/NexOpsBrand";
import { FormField } from "@/components/ui/FormField";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/auth-api";

function resolveSafeNextPath(nextParam: string | null): string {
  if (!nextParam || !nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/dashboard";
  }
  return nextParam;
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const justRegistered = searchParams.get("registered") === "1";
  const nextPath = resolveSafeNextPath(searchParams.get("next"));

  useEffect(() => {
    if (!isAuthLoading && isAuthenticated) {
      router.replace(nextPath);
    }
  }, [isAuthLoading, isAuthenticated, nextPath, router]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMessage("Please enter both your email address and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: trimmedEmail,
        password,
        remember_me: rememberMe,
      });
      router.replace(nextPath);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to sign in right now. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas px-4 py-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <NexOpsBrand href="/" subtitle="IT operations control plane" />
        <Link
          href="/"
          className="cursor-pointer rounded px-2 py-1 text-xs font-medium text-ink-muted transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          System status
        </Link>
      </div>

      <main className="mx-auto my-8 w-full max-w-md">
        <div className="rounded-2xl border border-border-strong bg-surface p-6 shadow-panel sm:p-8">
          <div>
            <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink">
              Sign in to NexOps AI
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              Enter your account credentials to continue
            </p>
          </div>

          {justRegistered ? (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-status-success"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>
                Account created with default <strong>Viewer</strong> access.
                Sign in below to continue.
              </span>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-status-danger"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <FormField
              id="login-email"
              name="email"
              label="Email address"
              type="email"
              autoComplete="email"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              leadingIcon={
                <Mail className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              }
            />

            <FormField
              id="login-password"
              name="password"
              label="Password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              leadingIcon={
                <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              }
              trailingAction={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </button>
              }
            />

            <label
              htmlFor="remember-me"
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs text-ink-secondary select-none"
            >
              <input
                id="remember-me"
                name="remember_me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 cursor-pointer rounded border-border-strong bg-canvas text-accent focus:ring-2 focus:ring-accent/35"
              />
              <span>Keep signed in for 7 days</span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign in</span>
              )}
            </button>
          </form>

          <p className="mt-6 border-t border-border-subtle pt-5 text-center text-xs text-ink-muted">
            Need workspace access?{" "}
            <Link
              href="/register"
              className="cursor-pointer font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Register an account
            </Link>
          </p>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-md text-center font-mono text-[11px] text-ink-muted">
        NexOps AI · JWT Bearer authentication &amp; RBAC
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas">
          <Loader2
            className="h-5 w-5 animate-spin text-accent"
            aria-hidden="true"
          />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
