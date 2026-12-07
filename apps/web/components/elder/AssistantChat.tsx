"use client";

import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Send,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useRef, type FormEvent, type RefObject } from "react";

import { Button } from "@/components/ui/Button";
import type { AssistantMessageResponse, MemoryRead } from "@/types/api";

export interface ChatTurn {
  id: string;
  role: "USER" | "ASSISTANT";
  text: string;
  meta?: AssistantMessageResponse;
}

function pickContextualSuggestions(verifiedMemories: MemoryRead[]): string[] {
  const suggestions: string[] = [];
  const seen = new Set<string>();

  const add = (prompt: string) => {
    if (!seen.has(prompt) && suggestions.length < 2) {
      seen.add(prompt);
      suggestions.push(prompt);
    }
  };

  for (const m of verifiedMemories) {
    const cat = m.memory_type.toUpperCase();
    if (cat === "FAMILY") add("Tell me about my family.");
    else if (cat === "INTERESTS") add("What hobbies do I enjoy?");
    else if (cat === "WORK") add("Tell me about my work.");
    else if (cat === "EDUCATION") add("Where did I go to school?");
    else add("Show me a happy memory.");
  }

  add("Tell me about my family.");
  add("Show me a happy memory.");
  return suggestions.slice(0, 2);
}

interface AssistantChatProps {
  verifiedMemories: MemoryRead[];
  chatTurns: ChatTurn[];
  chatInput: string;
  onChangeInput: (val: string) => void;
  chatBusy: boolean;
  hasAiConsent: boolean;
  listening: boolean;
  speakingTurnId: string | null;
  feedbackMap: Record<string, boolean>;
  inputRef?: RefObject<HTMLInputElement>;
  onSubmitPrompt: (raw: string) => Promise<void>;
  onVoiceToggle: () => void;
  onSpeakText: (text: string, turnId: string) => void;
  onFeedback: (messageId: string, helpful: boolean) => Promise<void>;
}

export function AssistantChat({
  verifiedMemories,
  chatTurns,
  chatInput,
  onChangeInput,
  chatBusy,
  hasAiConsent,
  listening,
  speakingTurnId,
  feedbackMap,
  inputRef,
  onSubmitPrompt,
  onVoiceToggle,
  onSpeakText,
  onFeedback,
}: AssistantChatProps) {
  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const localInputRef = useRef<HTMLInputElement>(null);
  const resolvedInputRef = inputRef ?? localInputRef;

  const suggestions = useMemo(
    () => pickContextualSuggestions(verifiedMemories),
    [verifiedMemories]
  );

  useEffect(() => {
    const el = scrollBoxRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [chatTurns.length, chatBusy]);

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    await onSubmitPrompt(chatInput);
    resolvedInputRef.current?.focus();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/elder"
          className="inline-flex min-h-touch-base items-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-semibold text-foreground transition hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          Back Home
        </Link>
      </div>

      {/* Welcoming Intro + Large Microphone Action */}
      <section className="rounded-2xl border border-border bg-secondary p-6 text-center sm:p-7">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          Memory Assistant
        </h1>
        <p className="mt-2 text-lg text-foreground/85">
          Tap the microphone to speak, or choose a question below.
        </p>

        <button
          type="button"
          onClick={onVoiceToggle}
          disabled={chatBusy}
          className={`mt-5 inline-flex min-h-[64px] w-full max-w-sm items-center justify-center gap-3 rounded-2xl px-8 text-xl font-semibold transition disabled:opacity-60 ${
            listening
              ? "bg-destructive text-destructive-foreground"
              : "bg-primary text-primary-foreground hover:opacity-95"
          }`}
        >
          {chatBusy ? (
            <>
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              Thinking...
            </>
          ) : listening ? (
            <>
              <MicOff className="h-6 w-6" aria-hidden="true" />
              Listening... Tap to Stop
            </>
          ) : (
            <>
              <Mic className="h-6 w-6" aria-hidden="true" />
              Talk to Me
            </>
          )}
        </button>

        {/* Maximum Two Contextual Suggestions */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {suggestions.map((q) => (
            <button
              key={q}
              type="button"
              disabled={chatBusy || !hasAiConsent}
              onClick={() => void onSubmitPrompt(q)}
              className="flex min-h-touch-elder items-center justify-center rounded-xl border border-border bg-card px-4 py-3 text-base font-semibold text-foreground transition hover:border-primary/60 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* Conversation History (Only shown prominently as messages grow, calm spacing) */}
      <section
        aria-label="Conversation history"
        className="rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div
          ref={scrollBoxRef}
          aria-live="polite"
          className="max-h-[440px] min-h-[160px] space-y-4 overflow-y-auto pr-1"
        >
          {chatTurns.length === 0 ? (
            <p className="py-8 text-center text-base text-muted-foreground">
              Your conversation will appear right here.
            </p>
          ) : (
            chatTurns.map((turn) => {
              const isGrounded = turn.meta?.grounding.status === "GROUNDED";
              const isUser = turn.role === "USER";
              return (
                <div
                  key={turn.id}
                  className={`rounded-2xl p-4 sm:p-5 ${
                    isUser
                      ? "ml-auto max-w-[85%] bg-primary text-primary-foreground"
                      : "mr-auto max-w-[94%] border border-border bg-background text-foreground"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-lg leading-relaxed">{turn.text}</p>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => onSpeakText(turn.text, turn.id)}
                        aria-label={
                          speakingTurnId === turn.id
                            ? "Stop reading aloud"
                            : "Read reply aloud"
                        }
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-sm font-semibold text-foreground hover:bg-muted"
                      >
                        {speakingTurnId === turn.id ? (
                          <>
                            <VolumeX
                              className="h-4 w-4 text-destructive"
                              aria-hidden="true"
                            />
                            Stop
                          </>
                        ) : (
                          <>
                            <Volume2
                              className="h-4 w-4 text-primary"
                              aria-hidden="true"
                            />
                            Listen
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {!isUser && turn.meta && (
                    <div className="mt-3 border-t border-border pt-3 text-sm">
                      {isGrounded ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-success">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Confirmed by your caregiver
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-warning">
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          I don&apos;t have that memory confirmed yet. Let&apos;s
                          ask your caregiver.
                        </span>
                      )}
                    </div>
                  )}

                  {!isUser && (
                    <div className="focus-optional mt-3 flex flex-wrap items-center gap-2">
                      <span className="text-sm text-muted-foreground">
                        Was this clear?
                      </span>
                      <button
                        type="button"
                        onClick={() => void onFeedback(turn.id, true)}
                        className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${
                          feedbackMap[turn.id] === true
                            ? "border-success/40 bg-success/10 text-success"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                        Helpful
                      </button>
                      <button
                        type="button"
                        onClick={() => void onFeedback(turn.id, false)}
                        className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${
                          feedbackMap[turn.id] === false
                            ? "border-terracotta/50 bg-beige text-earth"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                        Not clear
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {chatBusy && (
            <div
              role="status"
              className="mr-auto inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-3 text-base text-muted-foreground"
            >
              <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
              Checking your confirmed memories...
            </div>
          )}
        </div>

        {/* Text Alternative */}
        <form
          onSubmit={handleFormSubmit}
          className="mt-5 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row"
        >
          <input
            ref={resolvedInputRef}
            type="text"
            value={chatInput}
            onChange={(e) => onChangeInput(e.target.value)}
            placeholder="Write a question here..."
            aria-label="Ask MindBridge a memory question"
            className="min-h-touch-elder flex-1 rounded-xl border border-input bg-background px-4 text-lg text-foreground"
          />
          <Button
            type="submit"
            size="lg"
            disabled={chatBusy || !hasAiConsent || !chatInput.trim()}
          >
            <Send className="h-5 w-5" aria-hidden="true" />
            Send
          </Button>
        </form>
      </section>
    </div>
  );
}
