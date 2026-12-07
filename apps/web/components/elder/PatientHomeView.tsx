"use client";

import Link from "next/link";
import { ArrowRight, HelpCircle, Loader2, Mic, MicOff, Send } from "lucide-react";
import { type FormEvent } from "react";

import { CategoryIllustration } from "@/components/elder/CategoryIllustration";
import { Button } from "@/components/ui/Button";
import type { MemoryRead } from "@/types/api";

interface PatientHomeViewProps {
  displayName: string;
  listening: boolean;
  chatBusy: boolean;
  chatInput: string;
  onChangeInput: (val: string) => void;
  onVoiceToggle: () => void;
  onSubmitAndOpenTalk: (raw: string) => Promise<void>;
  verifiedMemories: MemoryRead[];
}

export function PatientHomeView({
  displayName,
  listening,
  chatBusy,
  chatInput,
  onChangeInput,
  onVoiceToggle,
  onSubmitAndOpenTalk,
  verifiedMemories,
}: PatientHomeViewProps) {
  const firstName = displayName.split(/\s+/)[0] || displayName;

  async function handleQuickAsk(e: FormEvent) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    await onSubmitAndOpenTalk(chatInput);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 py-2 sm:py-4">
      {/* Gentle Greeting */}
      <section className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Hello, {firstName}!
        </h1>
        <p className="mt-3 text-lg text-muted-foreground sm:text-xl">
          I&apos;m here with you. What would you like to do today?
        </p>
      </section>

      {/* Primary Action 1: Talk to Me (Most Prominent) */}
      <section
        aria-label="Talk to Me"
        className="rounded-2xl border border-border bg-secondary p-6 text-center sm:p-8"
      >
        <div className="mx-auto max-w-lg space-y-5">
          <button
            type="button"
            onClick={onVoiceToggle}
            disabled={chatBusy}
            aria-label={listening ? "Stop listening" : "Talk to Me using voice"}
            className={`mx-auto inline-flex min-h-[72px] w-full max-w-sm items-center justify-center gap-3.5 rounded-2xl px-8 text-xl font-semibold transition disabled:opacity-60 ${
              listening
                ? "bg-destructive text-destructive-foreground"
                : "bg-primary text-primary-foreground hover:opacity-95"
            }`}
          >
            {chatBusy ? (
              <>
                <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
                Thinking...
              </>
            ) : listening ? (
              <>
                <MicOff className="h-7 w-7" aria-hidden="true" />
                Listening... Tap to Stop
              </>
            ) : (
              <>
                <Mic className="h-7 w-7" aria-hidden="true" />
                Talk to Me
              </>
            )}
          </button>

          <p className="text-base text-foreground/85">
            {listening
              ? "I am listening. Speak calmly whenever you are ready."
              : "Tap above to speak, or write a question below."}
          </p>

          <form
            onSubmit={handleQuickAsk}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => onChangeInput(e.target.value)}
              placeholder="Write a question instead..."
              aria-label="Write a question for your memory companion"
              className="min-h-touch-elder flex-1 rounded-xl border border-input bg-card px-4 text-base text-foreground"
            />
            <Button type="submit" size="lg" disabled={chatBusy || !chatInput.trim()}>
              <Send className="h-5 w-5" aria-hidden="true" />
              Ask
            </Button>
          </form>

          <div>
            <Link
              href="/elder?view=talk"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Open full conversation screen
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Primary Action 2 & 3: Play a Game + My Memories */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Primary Action 2: Play a Game */}
        <section
          aria-label="Play a Game"
          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6"
        >
          <div>
            <CategoryIllustration category="GAME" className="h-32 w-full" />
            <h2 className="mt-5 text-2xl font-semibold text-foreground">
              Play a Game
            </h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              Gentle shape matching and calm memory puzzles at your own pace.
            </p>
          </div>

          <Link
            href="/games"
            className="mt-6 inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-lg font-semibold text-primary-foreground transition hover:opacity-95"
          >
            Start
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </section>

        {/* Primary Action 3: My Memories */}
        <section
          aria-label="My Memories"
          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6"
        >
          <div>
            <CategoryIllustration
              category={verifiedMemories[0]?.memory_type ?? "BIOGRAPHY"}
              className="h-32 w-full"
            />
            <h2 className="mt-5 text-2xl font-semibold text-foreground">
              My Memories
            </h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              {verifiedMemories.length > 0
                ? `${verifiedMemories.length} caregiver-confirmed ${
                    verifiedMemories.length === 1 ? "memory" : "memories"
                  } ready to view.`
                : "Look through saved family stories and favorite moments."}
            </p>
          </div>

          <Link
            href="/elder?view=memories"
            className="mt-6 inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl border border-sand bg-beige px-6 text-lg font-semibold text-earth transition hover:opacity-90"
          >
            Open My Memories
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </section>
      </div>

      {/* Clear, Calm Help Option */}
      <section aria-label="Help and Caregiver Support" className="text-center">
        <Link
          href="/elder?view=help"
          className="inline-flex min-h-touch-elder items-center justify-center gap-2.5 rounded-xl border border-border bg-card px-8 text-base font-semibold text-foreground transition hover:bg-muted"
        >
          <HelpCircle className="h-5 w-5 text-primary" aria-hidden="true" />
          I need help.
        </Link>
      </section>
    </div>
  );
}
