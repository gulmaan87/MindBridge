"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Brain, LogOut, ShieldCheck } from "lucide-react";
import { useState } from "react";

interface AppHeaderProps {
  userEmail?: string;
  userRole?: string;
}

export function AppHeader({ userEmail, userRole }: AppHeaderProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <div className="container flex min-h-[68px] flex-wrap items-center justify-between gap-3 py-2">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Brain className="h-6 w-6" />
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight">MindBridge</span>
            <span className="ml-2 hidden rounded-md bg-secondary px-2 py-0.5 text-xs font-semibold text-muted-foreground sm:inline-block">
              SLM + pgvector
            </span>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-2">
          <Link
            href="/games"
            className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-secondary"
          >
            Cognitive Games
          </Link>
          <Link
            href="/elder"
            className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-secondary"
          >
            Memory Assistant
          </Link>
          <Link
            href="/caregiver"
            className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-secondary"
          >
            Caregiver Dashboard
          </Link>
          <Link
            href="/research"
            className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-secondary"
          >
            Research Export
          </Link>

          {userEmail ? (
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-2 text-xs font-semibold text-primary md:inline-flex">
                <ShieldCheck className="h-4 w-4" />
                {userEmail} ({userRole ?? "USER"})
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={signingOut}
                className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {signingOut ? "Signing out..." : "Sign Out"}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="inline-flex min-h-touch-elder items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-secondary"
              >
                Register
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
