import Link from "next/link";
import {
  Activity,
  ArrowRight,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import {
  fetchAssistantHealth,
  fetchCurrentUser,
  fetchReadiness,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

async function BackendStatus() {
  const [readiness, aiHealth] = await Promise.all([
    fetchReadiness(),
    fetchAssistantHealth(),
  ]);

  const isOnline = readiness.ok && readiness.data.status === "ready";
  const label = isOnline ? "Backend Connected" : "Backend Unreachable";
  const dotColor = isOnline ? "bg-emerald-500" : "bg-amber-500";
  const checks = readiness.ok ? readiness.data.checks : {};

  return (
    <div className="mt-4 inline-flex flex-col items-center gap-2">
      <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
        <span className={`h-2 w-2 animate-pulse rounded-full ${dotColor}`} />
        {label}
        {aiHealth.ok && ` · SLM: ${aiHealth.data.model_version}`}
      </span>
      {isOnline && Object.keys(checks).length > 0 && (
        <span className="text-xs text-muted-foreground">
          {Object.entries(checks)
            .map(([k, v]) => `${k}: ${v}`)
            .join(" · ")}
        </span>
      )}
    </div>
  );
}

export default async function HomePage() {
  const token = getAccessToken();
  const me = token ? await fetchCurrentUser(token) : null;
  const userEmail = me?.ok ? me.data.email : undefined;
  const userRole = me?.ok ? me.data.roles[0] : undefined;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader userEmail={userEmail} userRole={userRole} />

      <main className="container flex-1 py-12 md:py-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-semibold text-primary">
            <ShieldCheck className="h-4 w-4" />
            AI-Powered Cognitive Engagement & Memory Assistance
          </div>

          <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl">
            Adaptive Support for{" "}
            <span className="text-primary">Every Mind</span>
          </h1>

          <p className="mt-6 text-lg text-muted-foreground sm:text-xl">
            A unified, safety-controlled platform combining a LoRA-tuned Small
            Language Model, pgvector memory verification, and caregiver
            oversight across tailored experiences.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href={userEmail ? "/elder" : "/register"}
              className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground shadow-sm transition hover:opacity-95"
            >
              {userEmail ? "Open Memory Assistant" : "Get Started"}
              <ArrowRight className="h-5 w-5" />
            </Link>
            <Link
              href={userEmail ? "/caregiver" : "/login"}
              className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl border border-border bg-card px-6 text-base font-semibold text-foreground transition hover:bg-secondary"
            >
              {userEmail ? "Caregiver Dashboard" : "Sign In"}
            </Link>
          </div>

          <div className="mt-6 rounded-xl border border-border/80 bg-secondary/50 p-3.5 text-xs text-muted-foreground">
            <strong>Positioning Notice:</strong> MindBridge provides cognitive
            engagement and personalized memory assistance. It does not provide
            clinical diagnosis or automated medical treatment recommendations.
          </div>

          <BackendStatus />
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-3">
          <Link
            href="/elder"
            className="rounded-2xl border border-border bg-card p-6 shadow-sm transition hover:shadow-md"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-elder/10 text-elder">
              <HeartHandshake className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-foreground">
              Elder Experience
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              High-contrast typography, large touch targets, low cognitive load,
              and verified memory assistance powered by our local SLM.
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs font-medium text-elder">
              <span className="rounded-md bg-elder/10 px-2 py-0.5">
                WCAG 2.1 AA
              </span>
              <span className="rounded-md bg-elder/10 px-2 py-0.5">
                ≥48px Targets
              </span>
            </div>
          </Link>

          <Link
            href="/games"
            className="rounded-2xl border border-border bg-card p-6 shadow-sm transition hover:shadow-md"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-child/10 text-child">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-foreground">
              Cognitive Games
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Adaptive Memory Sequence, Attention Target, and Rule Switching
              activities for Elder and Child experiences.
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs font-medium text-child">
              <span className="rounded-md bg-child/10 px-2 py-0.5">
                Working Memory
              </span>
              <span className="rounded-md bg-child/10 px-2 py-0.5">
                Adaptive Rules v1
              </span>
            </div>
          </Link>

          <Link
            href="/caregiver"
            className="rounded-2xl border border-border bg-card p-6 shadow-sm transition hover:shadow-md"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-caregiver/10 text-caregiver">
              <Activity className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-foreground">
              Caregiver Dashboard
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Dependent profiles, memory provenance verification, pgvector
              retrieval inspector, and granular safety controls.
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs font-medium text-caregiver">
              <span className="rounded-md bg-caregiver/10 px-2 py-0.5">
                Relationship Auth
              </span>
              <span className="rounded-md bg-caregiver/10 px-2 py-0.5">
                Verification Flow
              </span>
            </div>
          </Link>
        </div>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        <div className="container flex flex-col items-center justify-between gap-2 sm:flex-row">
          <span>MindBridge Cognitive Platform &copy; 2026</span>
          <span>
            Next.js 14 &bull; TypeScript &bull; Tailwind CSS &bull; FastAPI +
            pgvector + SLM
          </span>
        </div>
      </footer>
    </div>
  );
}
