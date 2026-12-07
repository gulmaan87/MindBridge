import Link from "next/link";
import { ArrowRight, CheckCircle2, HeartHandshake, ShieldCheck, Sparkles } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { Card, CardContent } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { fetchCurrentUser } from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Save Everyday Memories",
    body: "Record names, routines, hobbies, and family milestones with large, calm forms.",
  },
  {
    step: "02",
    title: "Caregivers Confirm Facts",
    body: "Trusted family members or caregivers review entries before the assistant relies on them.",
  },
  {
    step: "03",
    title: "Calm, Guided Support",
    body: "Ask questions by voice or text, hear gentle answers aloud, and enjoy paced brain activities.",
  },
];

export default async function HomePage() {
  const token = getAccessToken();
  const me = token ? await fetchCurrentUser(token) : null;
  const user = me?.ok ? me.data : null;
  const userEmail = user?.email;
  const displayName = user?.profiles[0]?.display_name ?? user?.email;
  const userRoles = user?.roles ?? [];
  const primaryRole = user?.profiles[0]?.profile_type ?? userRoles[0];

  const primaryHref = !user
    ? "/register"
    : userRoles.includes("RESEARCHER") || userRoles.includes("ADMIN")
      ? "/research"
      : primaryRole === "CAREGIVER"
        ? "/caregiver"
        : "/elder";

  const primaryCta = !user
    ? "Create an Account"
    : userRoles.includes("RESEARCHER") || userRoles.includes("ADMIN")
      ? "Open Research Workspace"
      : primaryRole === "CAREGIVER"
        ? "Open Caregiver Workspace"
        : "Open Memory Assistant";

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        userEmail={userEmail}
        displayName={displayName}
        userRole={primaryRole}
        userRoles={userRoles}
      />

      <div className="container flex-1 py-12 md:py-20">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 rounded-md border border-primary/25 bg-secondary px-3 py-1 text-xs font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            Caregiver-Verified Memory &amp; Cognitive Support
          </p>

          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Calm, dependable support for daily memory and connection.
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            MindBridge helps older adults revisit confirmed personal memories,
            enjoy gentle cognitive activities, and stay supported by trusted
            caregivers with clear privacy controls.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={primaryHref}
              className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground transition hover:opacity-95"
            >
              {primaryCta}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>

            {user ? (
              <Link
                href="/games"
                className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-6 text-base font-semibold text-foreground transition hover:bg-muted"
              >
                Cognitive Games
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex min-h-touch-elder items-center rounded-xl border border-border bg-card px-6 text-base font-semibold text-foreground transition hover:bg-muted"
                >
                  Sign In
                </Link>
                <Link
                  href="/pair"
                  className="inline-flex min-h-touch-elder items-center rounded-xl border border-olive bg-secondary px-6 text-base font-semibold text-foreground transition hover:opacity-90"
                >
                  Use Family Code
                </Link>
              </>
            )}
          </div>

          <Notice tone="info" className="mx-auto mt-8 max-w-2xl text-left">
            <span className="font-semibold">Care &amp; Positioning Notice:</span>{" "}
            MindBridge provides cognitive engagement and personal memory
            assistance. It does not provide medical diagnosis or clinical
            treatment.
          </Notice>
        </section>

        {/* How Verification Works */}
        <section aria-labelledby="how-heading" className="mt-16">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2
                id="how-heading"
                className="text-2xl font-semibold tracking-tight text-foreground"
              >
                Built around trusted memories
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Every shared detail follows a clear human verification path.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Unverified notes are never stated as confirmed
            </span>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <Card key={item.step}>
                <CardContent>
                  <span className="text-xs font-semibold tracking-wider text-primary">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.body}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Experiences */}
        <section aria-label="MindBridge Spaces" className="mt-12 grid gap-5 md:grid-cols-3">
          <Link href="/elder" className="group block">
            <Card className="h-full transition group-hover:border-primary/50">
              <CardContent>
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-secondary text-primary">
                  <HeartHandshake className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-foreground">
                  Memory Companion
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Voice and text conversation, read-aloud replies, adjustable text
                  sizes, and calm memory browsing.
                </p>
              </CardContent>
            </Card>
          </Link>

          <Link href="/games" className="group block">
            <Card className="h-full transition group-hover:border-primary/50">
              <CardContent>
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-secondary text-primary">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-foreground">
                  Cognitive Games
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Unrushed sequence recall, focused attention, and matching
                  exercises paced gently to your comfort.
                </p>
              </CardContent>
            </Card>
          </Link>

          <Link href="/caregiver" className="group block">
            <Card className="h-full transition group-hover:border-primary/50">
              <CardContent>
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-secondary text-primary">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-foreground">
                  Caregiver Workspace
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Review submitted memories, confirm verified details, track
                  engagement, and inspect safety events.
                </p>
              </CardContent>
            </Card>
          </Link>
        </section>
      </div>

      <footer className="border-t border-border bg-card py-6 text-xs text-muted-foreground">
        <div className="container flex flex-col items-center justify-between gap-2 sm:flex-row">
          <span>MindBridge Cognitive &amp; Memory Platform</span>
          <span>Human-verified memory support &middot; WCAG 2.2 AA oriented</span>
        </div>
      </footer>
    </div>
  );
}
