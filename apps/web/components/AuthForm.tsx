"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  HeartHandshake,
  Loader2,
  Lock,
  Mail,
  Shield,
  Sparkles,
  User,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import type { ProfileType } from "@/types/api";

interface AuthFormProps {
  mode: "login" | "register";
}

const ROLE_OPTIONS: Array<{
  value: ProfileType;
  label: string;
  hint: string;
  icon: typeof HeartHandshake;
}> = [
  {
    value: "ELDER",
    label: "Elder",
    hint: "Calm memory companion and larger controls",
    icon: HeartHandshake,
  },
  {
    value: "CAREGIVER",
    label: "Caregiver",
    hint: "Review memories, permissions, and progress",
    icon: Shield,
  },
  {
    value: "CHILD",
    label: "Child",
    hint: "Guided cognitive activities and support",
    icon: Sparkles,
  },
];

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
          json?.error?.message ??
            "Authentication failed. Please check your details."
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
    <Card className="mx-auto w-full max-w-md">
      <CardContent className="sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {isRegister ? "Create MindBridge Account" : "Sign In to MindBridge"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {isRegister
            ? "Choose who will use this account so MindBridge prepares the right workspace."
            : "Access your memory companion, activities, or caregiver tools."}
        </p>

        {errorMsg && (
          <Notice tone="error" className="mt-5">
            {errorMsg}
          </Notice>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {isRegister && (
            <>
              <div>
                <label
                  htmlFor="displayName"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Display Name
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    id="displayName"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Arthur Elder"
                    className="min-h-touch-elder w-full rounded-lg border border-input bg-background pl-11 pr-4 text-base text-foreground"
                  />
                </div>
              </div>

              <fieldset>
                <legend className="mb-2 block text-sm font-medium text-foreground">
                  Account Role
                </legend>
                <div
                  role="radiogroup"
                  aria-label="Account Role"
                  className="grid gap-2"
                >
                  {ROLE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = profileType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setProfileType(opt.value)}
                        className={`flex min-h-touch-elder items-center gap-3 rounded-lg border p-3 text-left transition ${
                          active
                            ? "border-primary bg-secondary/70 text-foreground"
                            : "border-border bg-background text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : "bg-card text-muted-foreground"
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">
                            {opt.label}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {opt.hint}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-touch-elder w-full rounded-lg border border-input bg-background pl-11 pr-4 text-base text-foreground"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Password {isRegister && "(at least 8 characters)"}
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={isRegister ? 8 : 1}
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="min-h-touch-elder w-full rounded-lg border border-input bg-background pl-11 pr-12 text-base text-foreground"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1.5 top-1 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" size="lg" fullWidth disabled={submitting}>
            {submitting && (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            )}
            {isRegister ? "Create Account" : "Sign In"}
          </Button>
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
              <Link
                href="/register"
                className="font-semibold text-primary hover:underline"
              >
                Create an Account
              </Link>
            </>
          )}
        </p>

        {!isRegister && (
          <div className="mt-5 rounded-xl border border-olive/70 bg-secondary/50 p-4 text-center">
            <p className="text-sm font-medium text-foreground">
              Setting up a tablet or phone for a loved one?
            </p>
            <Link
              href="/pair"
              className="mt-2.5 inline-flex min-h-touch-base items-center justify-center rounded-lg border border-primary/30 bg-card px-4 text-sm font-semibold text-primary hover:bg-muted"
            >
              Connect with a 6-Digit Family Code
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
