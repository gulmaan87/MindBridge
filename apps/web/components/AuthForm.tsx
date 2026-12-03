"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Lock, Mail, User } from "lucide-react";
import { useState, type FormEvent } from "react";

import type { ProfileType } from "@/types/api";

interface AuthFormProps {
  mode: "login" | "register";
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [profileType, setProfileType] = useState<ProfileType>("ELDER");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isRegister = mode === "register";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const payload = isRegister
        ? {
            email: email.trim(),
            password,
            display_name: displayName.trim(),
            profile_type: profileType,
          }
        : {
            email: email.trim(),
            password,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok) {
        setErrorMsg(
          json?.error?.message ?? "Authentication failed. Please check your details."
        );
        return;
      }

      if (isRegister && profileType === "CAREGIVER") {
        router.push("/caregiver");
      } else {
        router.push("/elder");
      }
      router.refresh();
    } catch {
      setErrorMsg("Unable to reach the MindBridge server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
      <h1 className="text-2xl font-bold text-foreground">
        {isRegister ? "Create MindBridge Account" : "Sign In to MindBridge"}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {isRegister
          ? "Choose your experience role to configure memory & safety controls."
          : "Access your verified memories, AI assistant, or caregiver dashboard."}
      </p>

      {errorMsg && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {isRegister && (
          <>
            <div>
              <label
                htmlFor="displayName"
                className="mb-1.5 block text-sm font-semibold text-foreground"
              >
                Display Name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" />
                <input
                  id="displayName"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Arthur Elder or Clara Caregiver"
                  className="min-h-touch-elder w-full rounded-xl border border-input bg-background pl-11 pr-4 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profileType"
                className="mb-1.5 block text-sm font-semibold text-foreground"
              >
                Account Role
              </label>
              <select
                id="profileType"
                value={profileType}
                onChange={(e) => setProfileType(e.target.value as ProfileType)}
                className="min-h-touch-elder w-full rounded-xl border border-input bg-background px-4 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="ELDER">Elder (High-Contrast Memory Assistant)</option>
                <option value="CAREGIVER">Caregiver (Verify Memories & Manage Dependents)</option>
                <option value="CHILD">Child (Guided Activity & Support)</option>
              </select>
            </div>
          </>
        )}

        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-sm font-semibold text-foreground"
          >
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" />
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-touch-elder w-full rounded-xl border border-input bg-background pl-11 pr-4 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1.5 block text-sm font-semibold text-foreground"
          >
            Password {isRegister && "(min 8 characters)"}
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" />
            <input
              id="password"
              type="password"
              required
              minLength={isRegister ? 8 : 1}
              autoComplete={isRegister ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-touch-elder w-full rounded-xl border border-input bg-background pl-11 pr-4 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
          {isRegister ? "Create Account" : "Sign In"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {isRegister ? (
          <>
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Sign In
            </Link>
          </>
        ) : (
          <>
            New to MindBridge?{" "}
            <Link href="/register" className="font-semibold text-primary hover:underline">
              Create an Account
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
