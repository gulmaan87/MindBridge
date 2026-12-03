"use client";

import {
  Award,
  CheckCircle2,
  Eye,
  Gamepad2,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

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
  Blue: "border-blue-500 bg-blue-100 text-blue-900",
  Amber: "border-amber-500 bg-amber-100 text-amber-900",
  Green: "border-emerald-500 bg-emerald-100 text-emerald-900",
  Coral: "border-rose-500 bg-rose-100 text-rose-900",
};

const SHAPE_GLYPHS: Record<string, string> = {
  Circle: "●",
  Square: "■",
  Triangle: "▲",
  Diamond: "◆",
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

  // Interactive game state
  const [previewVisible, setPreviewVisible] = useState(false);
  const [seqSelected, setSeqSelected] = useState<string[]>([]);
  const [attSelected, setAttSelected] = useState<number[]>([]);
  const trialStartRef = useRef<number>(Date.now());

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!trial || trial.stimulus.type !== "memory_sequence" || !previewVisible) {
      return;
    }
    const ms = trial.stimulus.display_ms ?? 3000;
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
    if (pmRes.ok) {
      setPlayerModel(await pmRes.json());
    }
    if (histRes.ok) {
      setHistory(await histRes.json());
    }
  }

  async function fetchNextTrial(activeSessionId: string) {
    const tRes = await fetch(`/api/sessions/${activeSessionId}/trials`, {
      method: "POST",
    });
    const tJson = await tRes.json();
    if (!tRes.ok) {
      setErrorMsg(tJson?.error?.message ?? "Could not load next trial.");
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
        setErrorMsg(created?.error?.message ?? "Could not create session.");
        return;
      }

      const startRes = await fetch(`/api/sessions/${created.id}/start`, {
        method: "POST",
      });
      const started = await startRes.json();
      if (!startRes.ok) {
        setErrorMsg(started?.error?.message ?? "Could not start session.");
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
        setErrorMsg(json?.error?.message ?? `Failed to ${action} session.`);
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
        setErrorMsg(json?.error?.message ?? "Failed to complete session.");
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
        setErrorMsg(json?.error?.message ?? "Failed to submit response.");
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
    <div className="space-y-8">
      {/* Header + Player Model Overview */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-primary">
              {userRole} Cognitive Activities
            </p>
            <h1 className="mt-1 text-3xl font-extrabold text-foreground">
              Adaptive Cognitive Games for {displayName}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Server-authoritative cognitive activities across Memory, Attention,
              and Executive Function. Difficulty adapts deterministically using{" "}
              <span className="font-mono font-semibold">
                {playerModel?.model_version ?? "rules-v1"}
              </span>{" "}
              (engagement tracking only, not clinical diagnosis).
            </p>
          </div>

          {playerModel && (
            <div className="grid grid-cols-3 gap-3">
              {(["memory", "attention", "executive_function"] as const).map(
                (dom) => (
                  <div
                    key={dom}
                    className="rounded-xl border border-border bg-background px-4 py-3 text-center"
                  >
                    <div className="text-xs font-bold uppercase text-muted-foreground">
                      {dom.replace("_", " ")}
                    </div>
                    <div className="mt-1 text-xl font-extrabold text-primary">
                      Lvl {playerModel.levels[dom] ?? 1}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Acc {Math.round((playerModel.domains[dom] ?? 0.5) * 100)}%
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm font-medium text-destructive"
        >
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Completed Session Card */}
      {completedSummary && (
        <section className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-6 text-emerald-950">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Award className="h-8 w-8 text-emerald-700" />
              <div>
                <h2 className="text-2xl font-extrabold">Session Complete!</h2>
                <p className="text-sm">
                  Score: <strong>{completedSummary.score}%</strong> ·{" "}
                  {completedSummary.correct_trials}/
                  {completedSummary.total_trials} trials correct · Difficulty:{" "}
                  <strong>
                    Level {completedSummary.difficulty_start} → Level{" "}
                    {completedSummary.difficulty_end}
                  </strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCompletedSummary(null)}
              className="min-h-touch-elder rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white"
            >
              Choose Another Activity
            </button>
          </div>
        </section>
      )}

      {/* Active Game Arena OR Game Picker */}
      {session && trial ? (
        <section className="rounded-2xl border-2 border-primary/30 bg-card p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
            <div>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                {session.domain} · Level {session.difficulty}/8
              </span>
              <h2 className="mt-2 text-2xl font-extrabold text-foreground">
                {session.game_name} — Trial #{trial.trial_number}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePauseResume}
                disabled={busy}
                className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-semibold"
              >
                {session.status === "PAUSED" ? (
                  <>
                    <Play className="h-4 w-4" /> Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" /> Pause
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleCompleteSession()}
                disabled={busy}
                className="inline-flex min-h-touch-elder items-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"
              >
                Finish Early
              </button>
              <button
                type="button"
                onClick={handleAbandonSession}
                disabled={busy}
                className="inline-flex min-h-touch-elder items-center rounded-xl border border-border px-4 text-sm font-semibold text-muted-foreground hover:text-destructive"
              >
                Exit
              </button>
            </div>
          </div>

          {lastFeedback && (
            <div
              className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm font-semibold ${
                lastFeedback.correct
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              }`}
            >
              <div className="flex items-center gap-2">
                {lastFeedback.correct ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                ) : (
                  <XCircle className="h-5 w-5 text-amber-700" />
                )}
                <span>
                  Previous trial:{" "}
                  {lastFeedback.correct
                    ? "Correct!"
                    : `Recorded ${lastFeedback.errors} mismatch(es)`}{" "}
                  ({lastFeedback.response_time_ms} ms)
                </span>
              </div>
              {lastFeedback.adaptation && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card px-3 py-1 text-xs font-bold text-primary shadow-sm">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Adaptive: {lastFeedback.adaptation.decision} (Lvl{" "}
                  {lastFeedback.adaptation.previous_difficulty} →{" "}
                  {lastFeedback.adaptation.new_difficulty} ·{" "}
                  {lastFeedback.adaptation.reason})
                </span>
              )}
            </div>
          )}

          {session.status === "PAUSED" ? (
            <div className="py-16 text-center">
              <Pause className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
              <p className="text-lg font-bold text-foreground">
                Activity Paused
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Take your time. Click Resume whenever you are ready.
              </p>
            </div>
          ) : (
            <div className="mt-6">
              {/* 1. MEMORY SEQUENCE */}
              {trial.stimulus.type === "memory_sequence" && (
                <div className="space-y-6">
                  {previewVisible ? (
                    <div className="rounded-2xl border border-elder/30 bg-elder-surface p-6 text-center">
                      <p className="text-base font-bold text-elder">
                        Remember this sequence in order:
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-3">
                        {(trial.stimulus.items ?? []).map((item, idx) => (
                          <span
                            key={`${item}-${idx}`}
                            className="inline-flex min-h-touch-elder items-center rounded-xl border-2 border-elder bg-card px-5 text-xl font-extrabold text-elder-contrast shadow-sm"
                          >
                            {idx + 1}. {item}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewVisible(false);
                          trialStartRef.current = Date.now();
                        }}
                        className="mt-6 inline-flex min-h-touch-elder items-center gap-2 rounded-xl bg-elder px-6 text-base font-bold text-white"
                      >
                        <Eye className="h-5 w-5" /> I&apos;m Ready to Recall
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="rounded-xl border border-border bg-background p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-foreground">
                            Your Sequence ({seqSelected.length}/
                            {(trial.stimulus.items ?? []).length}):
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewVisible(true)}
                              className="rounded-lg border border-border px-3 py-1 text-xs font-semibold"
                            >
                              Show Hint Again
                            </button>
                            <button
                              type="button"
                              onClick={() => setSeqSelected([])}
                              className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1 text-xs font-semibold"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Clear
                            </button>
                          </div>
                        </div>
                        <div className="mt-3 flex min-h-[48px] flex-wrap gap-2">
                          {seqSelected.map((tok, i) => (
                            <span
                              key={`${tok}-${i}`}
                              className="inline-flex items-center rounded-xl bg-primary px-4 py-2 text-base font-bold text-primary-foreground"
                            >
                              {i + 1}. {tok}
                            </span>
                          ))}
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
                              className="min-h-touch-elder rounded-xl border-2 border-border bg-card px-4 py-3 text-lg font-bold text-foreground transition hover:border-primary disabled:opacity-40"
                            >
                              {choice}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        disabled={
                          busy ||
                          seqSelected.length !==
                            (trial.stimulus.items ?? []).length
                        }
                        onClick={() =>
                          submitResponse({ sequence: seqSelected })
                        }
                        className="inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-bold text-primary-foreground disabled:opacity-50"
                      >
                        {busy && <Loader2 className="h-5 w-5 animate-spin" />}
                        Submit Sequence
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 2. ATTENTION TARGET */}
              {trial.stimulus.type === "attention_target" && (
                <div className="space-y-5">
                  <div className="rounded-xl border border-child/30 bg-secondary/40 p-4 text-center">
                    <p className="text-base font-bold text-foreground">
                      Tap every{" "}
                      <span className="mx-1 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-2xl text-primary-foreground">
                        {trial.stimulus.target}
                      </span>{" "}
                      ({trial.stimulus.target_count} targets)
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
                          onClick={() =>
                            setAttSelected((prev) =>
                              prev.includes(idx)
                                ? prev.filter((x) => x !== idx)
                                : [...prev, idx]
                            )
                          }
                          className={`min-h-[64px] rounded-2xl border-2 text-3xl font-bold transition ${
                            picked
                              ? "border-primary bg-primary/15 text-primary shadow-sm"
                              : "border-border bg-card text-foreground hover:border-primary/50"
                          }`}
                        >
                          {sym}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={busy || attSelected.length === 0}
                    onClick={() =>
                      submitResponse({ selected_indices: attSelected })
                    }
                    className="inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-bold text-primary-foreground disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-5 w-5 animate-spin" />}
                    Submit Selection ({attSelected.length} selected)
                  </button>
                </div>
              )}

              {/* 3. RULE SWITCHING */}
              {trial.stimulus.type === "rule_switching" &&
                trial.stimulus.prompt_card && (
                  <div className="space-y-6">
                    <div className="rounded-2xl border border-border bg-secondary/40 p-5 text-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1 text-sm font-extrabold uppercase tracking-wider text-primary-foreground">
                        <Sparkles className="h-4 w-4" />
                        Active Rule: Match by {trial.stimulus.active_rule}
                      </span>
                      <div className="mt-4 flex justify-center">
                        <div
                          className={`inline-flex min-h-[80px] min-w-[180px] flex-col items-center justify-center rounded-2xl border-2 px-6 py-4 text-xl font-extrabold ${
                            COLOR_STYLES[trial.stimulus.prompt_card.color] ??
                            "border-border bg-card"
                          }`}
                        >
                          <span className="text-3xl">
                            {SHAPE_GLYPHS[trial.stimulus.prompt_card.shape] ??
                              "●"}
                          </span>
                          <span className="mt-1 text-sm">
                            {trial.stimulus.prompt_card.color}{" "}
                            {trial.stimulus.prompt_card.shape}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                      {(trial.stimulus.options ?? []).map((opt, idx) => (
                        <button
                          key={`${opt.color}-${opt.shape}-${idx}`}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            submitResponse({ selected_index: idx })
                          }
                          className={`flex min-h-[92px] flex-col items-center justify-center rounded-2xl border-2 p-4 text-lg font-bold transition hover:scale-[1.02] ${
                            COLOR_STYLES[opt.color] ?? "border-border bg-card"
                          }`}
                        >
                          <span className="text-3xl">
                            {SHAPE_GLYPHS[opt.shape] ?? "●"}
                          </span>
                          <span className="mt-1 text-sm">
                            {opt.color} {opt.shape}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}
        </section>
      ) : (
        <section className="grid gap-6 md:grid-cols-3">
          {games.map((g) => (
            <div
              key={g.id}
              className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                    {g.domain}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">
                    v{g.version}
                  </span>
                </div>
                <h2 className="mt-4 flex items-center gap-2 text-xl font-extrabold text-foreground">
                  <Gamepad2 className="h-5 w-5 text-primary" />
                  {g.name}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {g.description}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStartGame(g)}
                className="mt-6 inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-bold text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Start Activity
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Session History */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Recent Activity Sessions ({history.length})
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No completed game sessions yet. Start any cognitive activity above!
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-4">Activity</th>
                  <th className="py-2 pr-4">Domain</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Difficulty</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2">Trials</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-border/60">
                    <td className="py-2.5 pr-4 font-semibold">{h.game_name}</td>
                    <td className="py-2.5 pr-4 text-xs">{h.domain}</td>
                    <td className="py-2.5 pr-4 text-xs font-bold">{h.status}</td>
                    <td className="py-2.5 pr-4">
                      Lvl {h.initial_difficulty}
                      {h.final_difficulty ? ` → ${h.final_difficulty}` : ""}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold">
                      {h.score !== null ? `${h.score}%` : "—"}
                    </td>
                    <td className="py-2.5">{h.total_trials}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
