"use client";

import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  HelpCircle,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import type { RelationshipRead } from "@/types/api";

interface ElderHelpViewProps {
  userId: string;
  relationships: RelationshipRead[];
  needsSetup: boolean;
  enablingEssentials: boolean;
  onEnableEssentials: () => Promise<void>;
  onLinkCaregiver: (caregiverId: string) => Promise<boolean>;
}

export function ElderHelpView({
  userId,
  relationships,
  needsSetup,
  enablingEssentials,
  onEnableEssentials,
  onLinkCaregiver,
}: ElderHelpViewProps) {
  const [caregiverId, setCaregiverId] = useState("");
  const [linkingBusy, setLinkingBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const activeCaregivers = relationships.filter(
    (r) => r.status === "ACTIVE"
  ).length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLinkingBusy(true);
    try {
      const ok = await onLinkCaregiver(caregiverId.trim());
      if (ok) setCaregiverId("");
    } finally {
      setLinkingBusy(false);
    }
  }

  function copyUserId() {
    navigator.clipboard?.writeText(userId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/elder"
          className="inline-flex min-h-touch-base items-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-semibold text-foreground transition hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          Back Home
        </Link>
      </div>

      <section className="rounded-2xl border border-border bg-secondary p-6 text-center sm:p-7">
        <HelpCircle
          className="mx-auto h-10 w-10 text-primary"
          aria-hidden="true"
        />
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
          I Need Help
        </h1>
        <p className="mt-2 text-lg text-foreground/85">
          Take your time. Here are simple ways to get support right now.
        </p>
      </section>

      {needsSetup && (
        <Card className="border-sand bg-beige/70">
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                Turn on Talk &amp; Memory Saving
              </h2>
              <p className="mt-1 text-base text-muted-foreground">
                Tap below so you can talk with MindBridge and save your memories.
              </p>
            </div>
            <Button
              size="lg"
              disabled={enablingEssentials}
              onClick={() => void onEnableEssentials()}
            >
              {enablingEssentials ? "Turning on..." : "Turn On Now"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <UserCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            Caregiver Support
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {activeCaregivers > 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-success/35 bg-success/10 p-4 text-base font-medium text-foreground">
              <CheckCircle2
                className="h-6 w-6 shrink-0 text-success"
                aria-hidden="true"
              />
              <span>
                You have {activeCaregivers} connected{" "}
                {activeCaregivers === 1 ? "caregiver" : "caregivers"} who can
                confirm your memories and help from their screen.
              </span>
            </div>
          ) : (
            <p className="text-base text-muted-foreground">
              Ask a trusted family member or caregiver for their Caregiver ID, or
              share your code below with them.
            </p>
          )}

          <div className="rounded-xl border border-border bg-background p-4">
            <div className="text-sm font-semibold text-foreground">
              Share this code with your caregiver:
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="truncate font-mono text-sm text-muted-foreground">
                {userId}
              </span>
              <Button size="sm" variant="outline" onClick={copyUserId}>
                <Copy className="h-4 w-4" aria-hidden="true" />
                {copiedId ? "Copied!" : "Copy Code"}
              </Button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <label
              htmlFor="helpCaregiverUuid"
              className="block text-base font-medium text-foreground"
            >
              Connect a Caregiver by ID
            </label>
            <input
              id="helpCaregiverUuid"
              type="text"
              required
              value={caregiverId}
              onChange={(e) => setCaregiverId(e.target.value)}
              placeholder="Paste Caregiver ID here"
              className="min-h-touch-elder w-full rounded-xl border border-input bg-background px-4 text-sm font-mono text-foreground"
            />
            <Button type="submit" size="lg" fullWidth disabled={linkingBusy}>
              {linkingBusy ? "Connecting..." : "Connect Caregiver"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="text-center">
        <Link
          href="/elder?view=settings"
          className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl border border-border bg-card px-6 text-base font-semibold text-foreground transition hover:bg-muted"
        >
          <SlidersHorizontal className="h-5 w-5 text-primary" aria-hidden="true" />
          Open Text Size &amp; Comfort Settings
        </Link>
      </div>
    </div>
  );
}
