"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  LogOut,
  Mic,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";

import {
  ReadingComfortBar,
  type TextScale,
} from "@/components/elder/ReadingComfortBar";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import type { ConsentType } from "@/types/api";

interface ElderSettingsViewProps {
  displayName: string;
  textScale: TextScale;
  onChangeTextScale: (next: TextScale) => void;
  dyslexiaAid: boolean;
  onToggleDyslexiaAid: () => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  hasStorageConsent: boolean;
  hasAiConsent: boolean;
  hasVoiceConsent: boolean;
  hasResearchConsent: boolean;
  onToggleConsent: (type: ConsentType) => Promise<void>;
}

export function ElderSettingsView({
  displayName,
  textScale,
  onChangeTextScale,
  dyslexiaAid,
  onToggleDyslexiaAid,
  highContrast,
  onToggleHighContrast,
  focusMode,
  onToggleFocusMode,
  autoSpeak,
  onToggleAutoSpeak,
  hasStorageConsent,
  hasAiConsent,
  hasVoiceConsent,
  hasResearchConsent,
  onToggleConsent,
}: ElderSettingsViewProps) {
  const router = useRouter();
  const [busyConsent, setBusyConsent] = useState<ConsentType | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  async function handleConsentClick(type: ConsentType) {
    setBusyConsent(type);
    try {
      await onToggleConsent(type);
    } finally {
      setBusyConsent(null);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const consentItems: Array<{
    type: ConsentType;
    title: string;
    description: string;
    active: boolean;
  }> = [
    {
      type: "MEMORY_STORAGE",
      title: "Save My Memories",
      description: "Stores your personal memories so you can read them anytime.",
      active: hasStorageConsent,
    },
    {
      type: "AI_PROCESSING",
      title: "Memory Companion",
      description: "Lets MindBridge answer questions from your confirmed memories.",
      active: hasAiConsent,
    },
    {
      type: "VOICE_PROCESSING",
      title: "Voice Microphone",
      description: "Lets you press Talk to Me instead of typing.",
      active: hasVoiceConsent,
    },
    {
      type: "RESEARCH_PARTICIPATION",
      title: "Optional Study Support",
      description: "Completely optional — all everyday features work without this.",
      active: hasResearchConsent,
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/elder"
          className="inline-flex min-h-touch-base items-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-semibold text-foreground transition hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          Back Home
        </Link>
      </div>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          Comfort &amp; Settings
        </h1>
        <p className="mt-1.5 text-lg text-muted-foreground">
          Tailored display, voice, and privacy options for {displayName}.
        </p>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Display, Focus &amp; Sound</CardTitle>
          <CardDescription>
            Turn on Calm Focus Mode to reduce extra prompts and keep one thing
            on screen at a time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReadingComfortBar
            textScale={textScale}
            onChangeTextScale={onChangeTextScale}
            dyslexiaAid={dyslexiaAid}
            onToggleDyslexiaAid={onToggleDyslexiaAid}
            highContrast={highContrast}
            onToggleHighContrast={onToggleHighContrast}
            focusMode={focusMode}
            onToggleFocusMode={onToggleFocusMode}
            autoSpeak={autoSpeak}
            onToggleAutoSpeak={onToggleAutoSpeak}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            Privacy &amp; Permissions
          </CardTitle>
          <CardDescription>
            Tap any option below to turn it on or off.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {consentItems.map((item) => (
            <button
              key={item.type}
              type="button"
              role="switch"
              aria-checked={item.active}
              disabled={busyConsent === item.type}
              onClick={() => void handleConsentClick(item.type)}
              className={`flex min-h-touch-elder w-full items-start justify-between gap-4 rounded-xl border p-4 text-left transition disabled:opacity-60 ${
                item.active
                  ? "border-success/40 bg-success/10 text-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted/60"
              }`}
            >
              <div>
                <div className="flex items-center gap-2 text-base font-semibold">
                  {item.active ? (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : item.type === "VOICE_PROCESSING" ? (
                    <Mic
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                  )}
                  {item.title}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {item.description}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-lg px-3 py-1 text-xs font-semibold ${
                  item.active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-foreground"
                }`}
              >
                {item.active ? "On" : "Off"}
              </span>
            </button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">Account</h2>
            <p className="text-sm text-muted-foreground">
              Need a caregiver to sign in on this device?
            </p>
          </div>
          <Button
            variant="outline"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {signingOut ? "Signing out..." : "Sign Out"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
