"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { NexOpsBrand } from "@/components/auth/NexOpsBrand";
import {
  isPasswordStrong,
  PasswordStrengthChecklist,
} from "@/components/auth/PasswordStrengthChecklist";
import { FormField } from "@/components/ui/FormField";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, registerAccount } from "@/lib/auth-api";

export default function RegisterPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthLoading && isAuthenticated) {
      router.replace("/dashboard");
    }
  }, [isAuthLoading, isAuthenticated, router]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const cleanedName = fullName.trim().replace(/\s+/g, " ");
    const cleanedEmail = email.trim().toLowerCase();

    if (cleanedName.length < 2) {
      setErrorMessage("Full name must be at least 2 characters long.");
      return;
    }
    if (!cleanedEmail) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }
    if (!isPasswordStrong(password)) {
      setErrorMessage("Please satisfy all password security requirements.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("Password confirmation does not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      await registerAccount({
        full_name: cleanedName,
        email: cleanedEmail,
        password,
      });
      router.push("/login?registered=1");
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to complete registration. Please try again.");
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
          href="/login"
          className="cursor-pointer rounded px-2 py-1 text-xs font-medium text-ink-muted transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Sign in
        </Link>
      </div>

      <main className="mx-auto my-8 w-full max-w-md">
        <div className="rounded-2xl border border-border-strong bg-surface p-6 shadow-panel sm:p-8">
          <div>
            <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink">
              Create an account
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              Register for read-only Viewer workspace access
            </p>
          </div>

          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-border-subtle bg-canvas/70 p-3 text-xs text-ink-secondary">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-accent"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>
              Public registrations receive <strong>Viewer</strong> permissions by
              default. An Administrator grants Developer or Administrator roles.
            </span>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-status-danger"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <FormField
              id="register-full-name"
              name="full_name"
              label="Full name"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Rivera"
              leadingIcon={
                <User className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              }
            />

            <FormField
              id="register-email"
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
              id="register-password"
              name="password"
              label="Password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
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

            <FormField
              id="register-confirm-password"
              name="confirm_password"
              label="Confirm password"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              leadingIcon={
                <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              }
              trailingAction={
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-elevated hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </button>
              }
            />

            <PasswordStrengthChecklist
              password={password}
              confirmPassword={confirmPassword}
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-canvas shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Creating account...</span>
                </>
              ) : (
                <span>Create account</span>
              )}
            </button>
          </form>

          <p className="mt-6 border-t border-border-subtle pt-5 text-center text-xs text-ink-muted">
            Already registered?{" "}
            <Link
              href="/login"
              className="cursor-pointer font-medium text-ink transition-colors duration-150 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Sign in
            </Link>
          </p>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-md text-center font-mono text-[11px] text-ink-muted">
        NexOps AI · Argon2id protected credentials
      </footer>
    </div>
  );
}
