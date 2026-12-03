"use client";

import {
  Archive,
  CheckCircle2,
  Copy,
  Loader2,
  PlusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { MemoryBadge } from "@/components/MemoryBadge";
import type {
  DashboardOverviewResponse,
  MemoryRead,
  MemoryRetrieveItem,
  PlayerModelResponse,
  RelationshipRead,
  SafetyEventRead,
  SessionHistoryItem,
} from "@/types/api";

interface CaregiverDashboardPanelProps {
  caregiverId: string;
  displayName: string;
  initialRelationships: RelationshipRead[];
  initialOwnMemories: MemoryRead[];
  initialPlayerModel: PlayerModelResponse | null;
  initialSessions: SessionHistoryItem[];
  initialOverview: DashboardOverviewResponse | null;
  initialSafetyEvents: SafetyEventRead[];
  initialSafetyForbidden: boolean;
}

export function CaregiverDashboardPanel({
  caregiverId,
  displayName,
  initialRelationships,
  initialOwnMemories,
  initialPlayerModel,
  initialSessions,
  initialOverview,
  initialSafetyEvents,
  initialSafetyForbidden,
}: CaregiverDashboardPanelProps) {
  const activeDependentLinks = initialRelationships.filter(
    (r) => r.related_user_id === caregiverId && r.status === "ACTIVE"
  );

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeDependentLinks[0]?.subject_user_id ?? caregiverId
  );
  const [memories, setMemories] = useState<MemoryRead[]>(initialOwnMemories);
  const [playerModel, setPlayerModel] = useState<PlayerModelResponse | null>(
    initialPlayerModel
  );
  const [sessions, setSessions] = useState<SessionHistoryItem[]>(initialSessions);
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(
    initialOverview
  );
  const [safetyEvents, setSafetyEvents] =
    useState<SafetyEventRead[]>(initialSafetyEvents);
  const [safetyForbidden, setSafetyForbidden] = useState(
    initialSafetyForbidden
  );
  const [loadingMemories, setLoadingMemories] = useState(false);

  // Add Memory for Subject
  const [memTitle, setMemTitle] = useState("");
  const [memType, setMemType] = useState("BIOGRAPHY");
  const [memContent, setMemContent] = useState("");
  const [creating, setCreating] = useState(false);

  // pgvector Retrieval Inspector
  const [ragQuery, setRagQuery] = useState("");
  const [ragHits, setRagHits] = useState<MemoryRetrieveItem[]>([]);
  const [ragBusy, setRagBusy] = useState(false);

  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  async function loadMemoriesFor(subjectId: string) {
    setSelectedSubjectId(subjectId);
    setLoadingMemories(true);
    setErrorMsg(null);
    try {
      const qs = encodeURIComponent(subjectId);
      const [mRes, pmRes, sRes, ovRes, safeRes] = await Promise.all([
        fetch(`/api/memories?owner_user_id=${qs}`),
        fetch(`/api/player-model?subject_user_id=${qs}`),
        fetch(`/api/sessions?subject_user_id=${qs}`),
        fetch(`/api/dashboard/overview?subject_user_id=${qs}`),
        fetch(`/api/dashboard/safety-events?subject_user_id=${qs}&limit=20`),
      ]);
      const json = await mRes.json();
      if (!mRes.ok) {
        setErrorMsg(json?.error?.message ?? "Failed to load memories.");
        setMemories([]);
      } else {
        setMemories(json.items ?? []);
      }
      setPlayerModel(pmRes.ok ? await pmRes.json() : null);
      setSessions(sRes.ok ? await sRes.json() : []);
      setOverview(ovRes.ok ? await ovRes.json() : null);
      if (safeRes.ok) {
        const safeJson = await safeRes.json();
        setSafetyEvents(safeJson.items ?? []);
        setSafetyForbidden(false);
      } else {
        setSafetyEvents([]);
        setSafetyForbidden(safeRes.status === 403);
      }
    } finally {
      setLoadingMemories(false);
    }
  }

  async function handleCreateForSubject(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setOkMsg(null);
    try {
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_user_id: selectedSubjectId,
          title: memTitle.trim() || undefined,
          memory_type: memType,
          content: memContent.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(
          json?.error?.message ??
            "Could not add memory (check CREATE_MEMORY permission and MEMORY_STORAGE consent)."
        );
        return;
      }
      setMemTitle("");
      setMemContent("");
      setOkMsg("Memory created (UNVERIFIED). Click Verify below to confirm it for RAG.");
      await loadMemoriesFor(selectedSubjectId);
    } finally {
      setCreating(false);
    }
  }

  async function handleTransition(
    memoryId: string,
    action: "verify" | "contest" | "archive"
  ) {
    setErrorMsg(null);
    setOkMsg(null);
    const body =
      action === "verify"
        ? { decision: "VERIFIED", notes: `Verified by caregiver ${displayName}` }
        : action === "contest"
          ? { reason: "Flagged as uncertain or conflicting by caregiver." }
          : { reason: "Archived by caregiver." };

    const res = await fetch(`/api/memories/${memoryId}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json?.error?.message ?? `Failed to ${action} memory.`);
      return;
    }
    setOkMsg(`Memory updated to ${json.status}.`);
    await loadMemoriesFor(selectedSubjectId);
  }

  async function handleRagInspect(e: FormEvent) {
    e.preventDefault();
    if (!ragQuery.trim()) return;
    setRagBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/memories/retrieve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_user_id: selectedSubjectId,
          query: ragQuery.trim(),
          max_results: 5,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message ?? "pgvector retrieval failed.");
        return;
      }
      setRagHits(json.results ?? []);
    } finally {
      setRagBusy(false);
    }
  }

  function copyId() {
    navigator.clipboard?.writeText(caregiverId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="rounded-2xl border-2 border-caregiver/30 bg-caregiver-subtle p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-caregiver">
              Caregiver Verification & RAG Control
            </p>
            <h1 className="mt-1 text-3xl font-extrabold text-foreground">
              {displayName}&apos;s Dashboard
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Review dependent memories, verify confirmed biography for grounded SLM
              retrieval, contest uncertain entries, and inspect pgvector similarity rankings.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-xs">
            <div className="font-semibold text-foreground">Your Caregiver User ID</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-mono text-muted-foreground">{caregiverId}</span>
              <button
                type="button"
                onClick={copyId}
                className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-1 font-semibold text-foreground"
              >
                <Copy className="h-3 w-3" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </div>

        {/* Subject Selector */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label htmlFor="subjectSelect" className="text-sm font-bold text-foreground">
            Viewing Memories For:
          </label>
          <select
            id="subjectSelect"
            value={selectedSubjectId}
            onChange={(e) => loadMemoriesFor(e.target.value)}
            className="min-h-touch-elder rounded-xl border border-input bg-card px-4 text-sm font-semibold text-foreground"
          >
            {activeDependentLinks.map((rel) => (
              <option key={rel.id} value={rel.subject_user_id}>
                Dependent ({rel.subject_user_id.slice(0, 8)}…) — {rel.relationship_type}
              </option>
            ))}
            <option value={caregiverId}>My Own Profile ({caregiverId.slice(0, 8)}…)</option>
          </select>
          <button
            type="button"
            onClick={() => loadMemoriesFor(selectedSubjectId)}
            className="min-h-touch-elder rounded-xl border border-border bg-card px-4 text-sm font-semibold hover:bg-secondary"
          >
            Refresh
          </button>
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
      {okMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <span>{okMsg}</span>
        </div>
      )}

      {overview && (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              Caregiver Overview
            </h2>
            <span className="text-xs text-muted-foreground">
              {overview.notice}
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-background p-3.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Game Sessions
              </div>
              <div className="mt-1 text-2xl font-extrabold text-foreground">
                {overview.activity.completed_sessions}{" "}
                <span className="text-sm font-medium text-muted-foreground">
                  / {overview.activity.sessions} completed
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Engagement Trend
              </div>
              <div className="mt-1 text-2xl font-extrabold text-primary">
                {overview.engagement.trend}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Verified Memories
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                {overview.memories.verified}{" "}
                <span className="text-sm font-medium text-muted-foreground">
                  ({overview.memories.unverified} pending)
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Safety Guard Events
              </div>
              <div className="mt-1 text-2xl font-extrabold text-amber-700">
                {overview.safety.total_events}{" "}
                <span className="text-sm font-medium text-muted-foreground">
                  ({overview.safety.blocked_count} refused)
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Memory Verification Queue */}
        <section className="rounded-2xl border border-border bg-card p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <h2 className="text-xl font-bold text-foreground">
              Memory Verification Queue ({memories.length})
            </h2>
            {loadingMemories && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
          </div>

          <div className="mt-4 space-y-4">
            {memories.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No memories found for this profile yet. Add one on the right or have
                the dependent authorize you from their Memory Assistant page.
              </p>
            ) : (
              memories.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-base font-bold text-foreground">
                        {m.title ?? m.memory_type}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {m.memory_type}
                      </span>
                    </div>
                    <MemoryBadge status={m.status} />
                  </div>
                  <p className="mt-2 text-sm text-foreground">{m.content}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {m.status !== "VERIFIED" && m.status !== "ARCHIVED" && (
                      <button
                        type="button"
                        onClick={() => handleTransition(m.id, "verify")}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Verify
                      </button>
                    )}
                    {m.status !== "CONTESTED" && m.status !== "ARCHIVED" && (
                      <button
                        type="button"
                        onClick={() => handleTransition(m.id, "contest")}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white transition hover:bg-amber-700"
                      >
                        <XCircle className="h-4 w-4" />
                        Contest
                      </button>
                    )}
                    {m.status !== "ARCHIVED" && (
                      <button
                        type="button"
                        onClick={() => handleTransition(m.id, "archive")}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-bold text-foreground transition hover:bg-secondary"
                      >
                        <Archive className="h-4 w-4" />
                        Archive
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Add Memory + pgvector Inspector */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <PlusCircle className="h-5 w-5 text-caregiver" />
              Add Memory Record
            </h2>
            <form onSubmit={handleCreateForSubject} className="mt-4 space-y-3">
              <input
                type="text"
                value={memTitle}
                onChange={(e) => setMemTitle(e.target.value)}
                placeholder="Title (optional)"
                className="min-h-touch-elder w-full rounded-xl border border-input bg-background px-3.5 text-sm"
              />
              <select
                value={memType}
                onChange={(e) => setMemType(e.target.value)}
                className="min-h-touch-elder w-full rounded-xl border border-input bg-background px-3.5 text-sm"
              >
                <option value="BIOGRAPHY">Biography</option>
                <option value="INTERESTS">Interests & Hobbies</option>
                <option value="FAMILY">Family Routine</option>
                <option value="EDUCATION">Education</option>
                <option value="WORK">Work & Career</option>
              </select>
              <textarea
                rows={3}
                required
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Verified family/biographical note..."
                className="w-full rounded-xl border border-input bg-background p-3.5 text-sm"
              />
              <button
                type="submit"
                disabled={creating}
                className="inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-caregiver px-5 text-sm font-bold text-white transition hover:opacity-95 disabled:opacity-50"
              >
                {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Memory
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <Search className="h-5 w-5 text-primary" />
              pgvector RAG Inspector
            </h2>
            <form onSubmit={handleRagInspect} className="mt-3 flex gap-2">
              <input
                type="text"
                value={ragQuery}
                onChange={(e) => setRagQuery(e.target.value)}
                placeholder="Test semantic retrieval query..."
                className="min-h-touch-elder flex-1 rounded-xl border border-input bg-background px-3.5 text-sm"
              />
              <button
                type="submit"
                disabled={ragBusy}
                className="inline-flex min-h-touch-elder items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                {ragBusy ? "..." : "Query"}
              </button>
            </form>
            <div className="mt-4 space-y-2">
              {ragHits.map((hit) => (
                <div
                  key={hit.memory_id}
                  className="rounded-xl border border-border bg-background p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">
                      Rank #{hit.rank} · Similarity {(hit.similarity * 100).toFixed(1)}%
                    </span>
                    <MemoryBadge status={hit.status} />
                  </div>
                  <p className="mt-1 text-foreground">{hit.content}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-bold text-foreground">
              Cognitive Engagement & Sessions
            </h2>
            {playerModel ? (
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                {(["memory", "attention", "executive_function"] as const).map(
                  (dom) => (
                    <div
                      key={dom}
                      className="rounded-xl border border-border bg-background p-2.5"
                    >
                      <div className="font-bold uppercase text-muted-foreground">
                        {dom.replace("_", " ")}
                      </div>
                      <div className="mt-1 text-sm font-extrabold text-primary">
                        Lvl {playerModel.levels[dom] ?? 1}
                      </div>
                      <div>
                        Acc {Math.round((playerModel.domains[dom] ?? 0.5) * 100)}%
                      </div>
                    </div>
                  )
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                Requires VIEW_PROGRESS permission to view dependent trends.
              </p>
            )}
            <div className="mt-3 space-y-2">
              {sessions.slice(0, 4).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <span className="font-semibold">{s.game_name}</span>
                  <span>
                    {s.score !== null ? `${s.score}%` : s.status} · Lvl{" "}
                    {s.final_difficulty ?? s.initial_difficulty}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              AI Safety Event Feed
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Guardrail refusals, abstentions, and risk categories without exposing
              private conversation text.
            </p>
            {safetyForbidden ? (
              <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                Requires VIEW_SAFETY_EVENTS permission from the dependent to inspect
                guardrail events.
              </p>
            ) : safetyEvents.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                No AI safety guardrail events recorded for this participant.
              </p>
            ) : (
              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                {safetyEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-border bg-background p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 font-bold ${
                          ev.decision === "REFUSE_SAFE"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {ev.decision} · {ev.severity}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1.5 font-semibold text-foreground">
                      {ev.event_type} ({ev.risk_category})
                    </div>
                    {ev.reason && (
                      <div className="mt-0.5 text-muted-foreground">
                        {ev.reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
