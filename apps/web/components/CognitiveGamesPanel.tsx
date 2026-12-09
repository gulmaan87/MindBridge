"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CategoryIllustration } from "@/components/elder/CategoryIllustration";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import type {
  GameRead,
  GameSessionRead,
  PlayerModelResponse,
  ProfileType,
  SessionCompleteResponse,
  SessionHistoryItem,
  TrialCreateResponse,
  TrialSubmitResponse,
} from "@/types/api";

interface CognitiveGamesPanelProps {
  displayName: string;
  userRole: ProfileType;
  initialGames: GameRead[];
  initialPlayerModel: PlayerModelResponse | null;
  initialHistory: SessionHistoryItem[];
}

const COLOR_STYLES: Record<string, string> = {
  Blue: "border-info/60 bg-info/10 text-foreground",
  Amber: "border-sand bg-beige text-earth",
  Green: "border-primary/60 bg-secondary text-foreground",
  Coral: "border-terracotta/70 bg-terracotta/15 text-earth",
};

const SHAPE_GLYPHS: Record<string, string> = {
  Circle: "●",
  Square: "■",
  Triangle: "▲",
  Diamond: "◆",
};

const FRIENDLY_TIPS: Record<string, string> = {
  memory: "Look at the items together, then tap them in order.",
  attention: "Find the matching shapes calmly at your own pace.",
  executive_function: "Tap the card that matches by color or shape.",
};

export function CognitiveGamesPanel({
  displayName,
  userRole,
  initialGames,
  initialPlayerModel,
  initialHistory,
}: CognitiveGamesPanelProps) {
  const [games] = useState<GameRead[]>(initialGames);
  const [playerModel, setPlayerModel] = useState<PlayerModelResponse | null>(
    initialPlayerModel
  );
  const [history, setHistory] = useState<SessionHistoryItem[]>(initialHistory);

  const [session, setSession] = useState<GameSessionRead | null>(null);
  const [trial, setTrial] = useState<TrialCreateResponse | null>(null);
  const [lastFeedback, setLastFeedback] = useState<TrialSubmitResponse | null>(
    null
  );
  const [completedSummary, setCompletedSummary] =
    useState<SessionCompleteResponse | null>(null);

  const [showHistory, setShowHistory] = useState(false);

  // Interactive game state (no stressful countdowns)
  const [previewVisible, setPreviewVisible] = useState(false);
  const [seqSelected, setSeqSelected] = useState<string[]>([]);
  const [attSelected, setAttSelected] = useState<number[]>([]);
  const trialStartRef = useRef<number>(Date.now());

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isPatient = userRole === "ELDER" || userRole === "CHILD";
  const backHref = isPatient ? "/elder" : "/caregiver";

  useEffect(() => {
    if (!trial || trial.stimulus.type !== "memory_sequence" || !previewVisible) {
      return;
    }
    const ms = trial.stimulus.display_ms ?? 3500;
    const timer = setTimeout(() => {
      setPreviewVisible(false);
      trialStartRef.current = Date.now();
    }, ms);
    return () => clearTimeout(timer);
  }, [trial, previewVisible]);

  async function refreshProgress() {
    const [pmRes, histRes] = await Promise.all([
      fetch("/api/player-model"),
      fetch("/api/sessions"),
    ]);
    if (pmRes.ok) setPlayerModel(await pmRes.json());
    if (histRes.ok) setHistory(await histRes.json());
  }

  async function fetchNextTrial(activeSessionId: string) {
    const tRes = await fetch(`/api/sessions/${activeSessionId}/trials`, {
      method: "POST",
    });
    const tJson = await tRes.json();
    if (!tRes.ok) {
      setErrorMsg(tJson?.error?.message ?? "Could not load the next round.");
      return;
    }
    const nextTrial = tJson as TrialCreateResponse;
    setTrial(nextTrial);
    setSeqSelected([]);
    setAttSelected([]);
    if (nextTrial.stimulus.type === "memory_sequence") {
      setPreviewVisible(true);
    } else {
      setPreviewVisible(false);
      trialStartRef.current = Date.now();
    }
  }

  async function handleStartGame(game: GameRead) {
    setBusy(true);
    setErrorMsg(null);
    setCompletedSummary(null);
    setLastFeedback(null);
    try {
      const createRes = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game_id: game.id,
          idempotency_key:
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : `${Date.now()}`,
        }),
      });
      const created = await createRes.json();
      if (!createRes.ok) {
        setErrorMsg(created?.error?.message ?? "Could not start this game.");
        return;
      }

      const startRes = await fetch(`/api/sessions/${created.id}/start`, {
        method: "POST",
      });
      const started = await startRes.json();
      if (!startRes.ok) {
        setErrorMsg(started?.error?.message ?? "Could not begin session.");
        return;
      }
      setSession(started as GameSessionRead);
      await fetchNextTrial(started.id as string);
    } finally {
      setBusy(false);
    }
  }

  async function handlePauseResume() {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const action = session.status === "PAUSED" ? "resume" : "pause";
      const res = await fetch(`/api/sessions/${session.id}/${action}`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message ?? `Could not ${action} session.`);
        return;
      }
      setSession(json as GameSessionRead);
      if (action === "resume") {
        trialStartRef.current = Date.now();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteSession(targetId?: string) {
    const sid = targetId ?? session?.id;
    if (!sid) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sessions/${sid}/complete`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message ?? "Could not finish activity.");
        return;
      }
      setCompletedSummary(json as SessionCompleteResponse);
      setSession(null);
      setTrial(null);
      await refreshProgress();
    } finally {
      setBusy(false);
    }
  }

  async function handleAbandonSession() {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await fetch(`/api/sessions/${session.id}/abandon`, { method: "POST" });
      setSession(null);
      setTrial(null);
      setLastFeedback(null);
      await refreshProgress();
    } finally {
      setBusy(false);
    }
  }

  async function submitResponse(responsePayload: Record<string, unknown>) {
    if (!session || !trial) return;
    setBusy(true);
    setErrorMsg(null);
    const rtMs = Math.max(100, Date.now() - trialStartRef.current);
    try {
      const res = await fetch(
        `/api/sessions/${session.id}/trials/${trial.trial_id}/response`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            response: responsePayload,
            client_response_time_ms: rtMs,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message ?? "Could not save your answer.");
        return;
      }
      const feedback = json as TrialSubmitResponse;
      setLastFeedback(feedback);
      setSession((prev) =>
        prev ? { ...prev, difficulty: feedback.current_difficulty } : prev
      );

      if (feedback.next_action === "COMPLETE_SESSION") {
        await handleCompleteSession(session.id);
      } else {
        await fetchNextTrial(session.id);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {!session && (
        <div className="flex items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex min-h-touch-base items-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-semibold text-foreground transition hover:bg-muted"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            Back Home
          </Link>
        </div>
      )}

      {/* Calm Invitation Header */}
      {!session && (
        <section className="rounded-2xl border border-border bg-card p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                Play a Game
              </h1>
              <p className="mt-2 text-lg text-muted-foreground">
                Hello, {displayName.split(/\s+/)[0]}! Choose any gentle game
                below and go at your own pace.
              </p>
            </div>
            {!isPatient && playerModel && (
              <Badge tone="sage">
                Practice Comfort Tracked
              </Badge>
            )}
          </div>
        </section>
      )}

      {errorMsg && <Notice tone="error">{errorMsg}</Notice>}

      {/* Calm Session Completion Banner */}
      {completedSummary && (
        <Card className="border-olive bg-secondary">
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Award className="h-9 w-9 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h2 className="text-2xl font-semibold text-foreground">
                  Well done!
                </h2>
                <p className="mt-1 text-base text-muted-foreground">
                  You completed {completedSummary.total_trials} calm rounds.
                  Take a rest or choose another game whenever you like.
                </p>
              </div>
            </div>
            <Button size="lg" onClick={() => setCompletedSummary(null)}>
              Choose Another Game
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Active Game Arena OR Game Cards */}
      {session && trial ? (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                Step {trial.trial_number} &middot; Go at your own pace
              </p>
              <h2 className="mt-1 text-2xl font-semibold text-foreground">
                {session.game_name}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => void handlePauseResume()}
                disabled={busy}
              >
                {session.status === "PAUSED" ? (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" /> Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" /> Pause
                  </>
                )}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleCompleteSession()}
                disabled={busy}
              >
                Finish
              </Button>
              <Button
                variant="ghost"
                onClick={() => void handleAbandonSession()}
                disabled={busy}
              >
                Exit
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {lastFeedback && (
              <div
                role="status"
                aria-live="polite"
                className={`flex items-center gap-2.5 rounded-xl border p-4 text-base font-medium ${
                  lastFeedback.correct
                    ? "border-success/35 bg-secondary text-foreground"
                    : "border-border bg-muted/60 text-foreground"
                }`}
              >
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  {lastFeedback.correct
                    ? "Nice work!"
                    : "Good try — let's take the next one calmly."}
                </span>
              </div>
            )}

            {session.status === "PAUSED" ? (
              <div className="py-14 text-center">
                <Pause
                  className="mx-auto mb-3 h-10 w-10 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="text-xl font-semibold text-foreground">
                  Game Paused
                </p>
                <p className="mt-2 text-base text-muted-foreground">
                  Take your time. Tap Resume whenever you feel ready.
                </p>
              </div>
            ) : (
              <div>
                {/* 1. MEMORY SEQUENCE */}
                {trial.stimulus.type === "memory_sequence" && (
                  <div className="space-y-6">
                    {previewVisible ? (
                      <div className="rounded-2xl border border-border bg-secondary p-6 text-center">
                        <p className="text-xl font-semibold text-foreground">
                          Remember these items in order:
                        </p>
                        <div className="mt-6 flex flex-wrap justify-center gap-3">
                          {(trial.stimulus.items ?? []).map((item, idx) => (
                            <span
                              key={`${item}-${idx}`}
                              className="inline-flex min-h-[56px] items-center rounded-xl border border-primary/40 bg-card px-5 text-xl font-semibold text-foreground"
                            >
                              {idx + 1}. {item}
                            </span>
                          ))}
                        </div>
                        <Button
                          size="lg"
                          className="mt-6"
                          onClick={() => {
                            setPreviewVisible(false);
                            trialStartRef.current = Date.now();
                          }}
                        >
                          <Eye className="h-5 w-5" aria-hidden="true" />
                          I&apos;m Ready
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        <div className="rounded-xl border border-border bg-background p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-base font-semibold text-foreground">
                              Your Choices ({seqSelected.length} of{" "}
                              {(trial.stimulus.items ?? []).length}):
                            </span>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setPreviewVisible(true)}
                              >
                                Show Again
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setSeqSelected([])}
                              >
                                <RotateCcw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Start Over
                              </Button>
                            </div>
                          </div>
                          <div className="mt-3 flex min-h-[52px] flex-wrap gap-2">
                            {seqSelected.length === 0 ? (
                              <span className="text-base text-muted-foreground">
                                Tap the items below in order.
                              </span>
                            ) : (
                              seqSelected.map((tok, i) => (
                                <button
                                  key={`${tok}-${i}`}
                                  type="button"
                                  aria-label={`Remove ${tok} from position ${i + 1}`}
                                  onClick={() =>
                                    setSeqSelected((prev) =>
                                      prev.filter((_, idx) => idx !== i)
                                    )
                                  }
                                  className="inline-flex min-h-[48px] items-center rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground hover:opacity-90"
                                >
                                  {i + 1}. {tok} &times;
                                </button>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                          {(trial.stimulus.choices ?? []).map((choice) => {
                            const used = seqSelected.includes(choice);
                            return (
                              <button
                                key={choice}
                                type="button"
                                disabled={used || busy}
                                onClick={() =>
                                  setSeqSelected((prev) => [...prev, choice])
                                }
                                className="min-h-[56px] rounded-xl border border-border bg-card px-4 py-3 text-lg font-semibold text-foreground transition hover:border-primary disabled:opacity-40"
                              >
                                {choice}
                              </button>
                            );
                          })}
                        </div>

                        <Button
                          size="lg"
                          fullWidth
                          disabled={
                            busy ||
                            seqSelected.length !==
                              (trial.stimulus.items ?? []).length
                          }
                          onClick={() =>
                            void submitResponse({ sequence: seqSelected })
                          }
                        >
                          {busy && (
                            <Loader2
                              className="h-5 w-5 animate-spin"
                              aria-hidden="true"
                            />
                          )}
                          Done
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. ATTENTION TARGET */}
                {trial.stimulus.type === "attention_target" && (
                  <div className="space-y-5">
                    <div className="rounded-xl border border-border bg-secondary p-5 text-center">
                      <p className="text-lg font-semibold text-foreground">
                        Tap every{" "}
                        <span className="mx-1.5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-2xl text-primary-foreground">
                          {trial.stimulus.target}
                        </span>
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                      {(trial.stimulus.grid ?? []).map((sym, idx) => {
                        const picked = attSelected.includes(idx);
                        return (
                          <button
                            key={`${sym}-${idx}`}
                            type="button"
                            disabled={busy}
                            aria-pressed={picked}
                            aria-label={`Symbol ${sym}, tile ${idx + 1}${
                              picked ? ", selected" : ""
                            }`}
                            onClick={() =>
                              setAttSelected((prev) =>
                                prev.includes(idx)
                                  ? prev.filter((x) => x !== idx)
                                  : [...prev, idx]
                              )
                            }
                            className={`min-h-[68px] rounded-xl border-2 text-3xl font-bold transition ${
                              picked
                                ? "border-primary bg-secondary text-foreground"
                                : "border-border bg-card text-foreground hover:border-primary/50"
                            }`}
                          >
                            {sym}
                          </button>
                        );
                      })}
                    </div>

                    <Button
                      size="lg"
                      fullWidth
                      disabled={busy || attSelected.length === 0}
                      onClick={() =>
                        void submitResponse({ selected_indices: attSelected })
                      }
                    >
                      {busy && (
                        <Loader2
                          className="h-5 w-5 animate-spin"
                          aria-hidden="true"
                        />
                      )}
                      Done ({attSelected.length} selected)
                    </Button>
                  </div>
                )}

                {/* 3. RULE SWITCHING */}
                {trial.stimulus.type === "rule_switching" &&
                  trial.stimulus.prompt_card && (
                    <div className="space-y-6">
                      <div className="rounded-xl border border-border bg-secondary p-5 text-center">
                        <Badge tone="sage">
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                          Match by {trial.stimulus.active_rule}
                        </Badge>
                        <div className="mt-4 flex justify-center">
                          <div
                            className={`inline-flex min-h-[88px] min-w-[180px] flex-col items-center justify-center rounded-xl border-2 px-6 py-4 text-xl font-semibold ${
                              COLOR_STYLES[trial.stimulus.prompt_card.color] ??
                              "border-border bg-card"
                            }`}
                          >
                            <span className="text-3xl">
                              {SHAPE_GLYPHS[trial.stimulus.prompt_card.shape] ??
                                "●"}
                            </span>
                            <span className="mt-1 text-base">
                              {trial.stimulus.prompt_card.color}{" "}
                              {trial.stimulus.prompt_card.shape}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-4">
                        {(trial.stimulus.options ?? []).map((opt, idx) => (
                          <button
                            key={`${opt.color}-${opt.shape}-${idx}`}
                            type="button"
                            disabled={busy}
                            aria-label={`Option ${idx + 1}: ${opt.color} ${opt.shape}`}
                            onClick={() =>
                              void submitResponse({ selected_index: idx })
                            }
                            className={`flex min-h-[100px] flex-col items-center justify-center rounded-xl border-2 p-4 text-lg font-semibold transition hover:border-primary ${
                              COLOR_STYLES[opt.color] ?? "border-border bg-card"
                            }`}
                          >
                            <span className="text-3xl">
                              {SHAPE_GLYPHS[opt.shape] ?? "●"}
                            </span>
                            <span className="mt-1 text-base">
                              {opt.color} {opt.shape}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        /* Large, Recognizable Illustrated Game Cards */
        <section
          aria-label="Choose a game"
          className="grid gap-6 md:grid-cols-3"
        >
          {games.map((g) => (
            <article
              key={g.id}
              className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card p-6"
            >
              <div>
                <CategoryIllustration category="GAME" className="h-28 w-full" />
                <h2 className="mt-5 text-2xl font-semibold text-foreground">
                  {g.name}
                </h2>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                  {FRIENDLY_TIPS[g.domain.toLowerCase()] ?? g.description}
                </p>
              </div>

              <Button
                size="lg"
                fullWidth
                className="mt-6"
                disabled={busy}
                onClick={() => void handleStartGame(g)}
              >
                <Play className="h-5 w-5" aria-hidden="true" />
                Start
              </Button>
            </article>
          ))}
        </section>
      )}

      {/* Collapsible Past Activities (Hidden by default to reduce dashboard clutter) */}
      {!session && history.length > 0 && (
        <div className="focus-optional text-center">
          <button
            type="button"
            aria-expanded={showHistory}
            onClick={() => setShowHistory((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border bg-card px-5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <span>Past Activities ({history.length})</span>
            {showHistory ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {showHistory && (
            <Card className="mt-4 text-left">
              <CardHeader>
                <CardTitle className="text-base">Completed Games</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {history.slice(0, 6).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-background px-4 py-2.5 text-sm"
                  >
                    <span className="font-semibold text-foreground">
                      {h.game_name}
                    </span>
                    <span className="text-muted-foreground">{h.status}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
