"use client";

import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  Loader2,
  PlusCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { MemoryBadge } from "@/components/MemoryBadge";
import type {
  AssistantHealthResponse,
  AssistantMessageResponse,
  ConsentRead,
  ConsentType,
  MemoryRead,
  ProfileType,
  RelationshipRead,
} from "@/types/api";

interface ChatTurn {
  id: string;
  role: "USER" | "ASSISTANT";
  text: string;
  meta?: AssistantMessageResponse;
}

interface ElderAssistantPanelProps {
  userId: string;
  displayName: string;
  userRole: ProfileType;
  initialMemories: MemoryRead[];
  initialConsents: ConsentRead[];
  initialRelationships: RelationshipRead[];
  assistantHealth: AssistantHealthResponse | null;
}

export function ElderAssistantPanel({
  userId,
  displayName,
  userRole,
  initialMemories,
  initialConsents,
  initialRelationships,
  assistantHealth,
}: ElderAssistantPanelProps) {
  const [memories, setMemories] = useState<MemoryRead[]>(initialMemories);
  const [consents, setConsents] = useState<ConsentRead[]>(initialConsents);
  const [relationships, setRelationships] =
    useState<RelationshipRead[]>(initialRelationships);

  // New Memory Form
  const [memTitle, setMemTitle] = useState("");
  const [memType, setMemType] = useState("BIOGRAPHY");
  const [memContent, setMemContent] = useState("");
  const [memSubmitting, setMemSubmitting] = useState(false);

  // Caregiver Linking Form
  const [caregiverId, setCaregiverId] = useState("");
  const [linkingBusy, setLinkingBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Assistant Chat
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [chatBusy, setChatBusy] = useState(false);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerOk, setBannerOk] = useState<string | null>(null);

  const activeConsentMap = new Map<string, ConsentRead>();
  for (const c of consents) {
    if (c.granted && !c.revoked_at) {
      activeConsentMap.set(c.consent_type, c);
    }
  }
  const hasStorageConsent = activeConsentMap.has("MEMORY_STORAGE");
  const hasAiConsent = activeConsentMap.has("AI_PROCESSING");
  const hasResearchConsent = activeConsentMap.has("RESEARCH_PARTICIPATION");

  async function refreshData() {
    const [mRes, cRes, rRes] = await Promise.all([
      fetch("/api/memories"),
      fetch("/api/consents"),
      fetch("/api/relationships"),
    ]);
    if (mRes.ok) {
      const mData = await mRes.json();
      setMemories(mData.items ?? []);
    }
    if (cRes.ok) {
      setConsents(await cRes.json());
    }
    if (rRes.ok) {
      setRelationships(await rRes.json());
    }
  }

  async function toggleConsent(type: ConsentType) {
    setBannerError(null);
    setBannerOk(null);
    const existing = activeConsentMap.get(type);
    const res = existing
      ? await fetch(`/api/consents/${existing.id}/revoke`, { method: "POST" })
      : await fetch("/api/consents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent_type: type }),
        });

    const json = await res.json();
    if (!res.ok) {
      setBannerError(json?.error?.message ?? "Failed to update consent.");
      return;
    }
    setBannerOk(
      existing
        ? `Revoked ${type} consent.`
        : `Granted ${type} consent.`
    );
    await refreshData();
  }

  async function handleCreateMemory(e: FormEvent) {
    e.preventDefault();
    setBannerError(null);
    setBannerOk(null);
    setMemSubmitting(true);
    try {
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: memTitle.trim() || undefined,
          memory_type: memType,
          content: memContent.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBannerError(json?.error?.message ?? "Could not save memory.");
        return;
      }
      setMemTitle("");
      setMemContent("");
      setBannerOk(
        "Memory saved as UNVERIFIED. A caregiver must verify it before the assistant treats it as confirmed fact."
      );
      await refreshData();
    } finally {
      setMemSubmitting(false);
    }
  }

  async function handleLinkCaregiver(e: FormEvent) {
    e.preventDefault();
    setBannerError(null);
    setBannerOk(null);
    setLinkingBusy(true);
    try {
      if (!activeConsentMap.has("CAREGIVER_ACCESS")) {
        await fetch("/api/consents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent_type: "CAREGIVER_ACCESS" }),
        });
      }
      const createRes = await fetch("/api/relationships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          related_user_id: caregiverId.trim(),
          relationship_type: "CAREGIVER",
        }),
      });
      const rel = await createRes.json();
      if (!createRes.ok) {
        setBannerError(rel?.error?.message ?? "Failed to link caregiver.");
        return;
      }
      // Approve relationship & grant standard memory verification permissions
      await fetch(`/api/relationships/${rel.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      });
      await fetch(`/api/relationships/${rel.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          permissions: [
            "VIEW_MEMORIES",
            "CREATE_MEMORY",
            "VERIFY_MEMORY",
            "ARCHIVE_MEMORY",
            "VIEW_PROGRESS",
            "VIEW_SESSIONS",
            "VIEW_AI_ACTIVITY",
            "VIEW_SAFETY_EVENTS",
          ],
        }),
      });
      setCaregiverId("");
      setBannerOk("Caregiver linked and granted memory verification permissions.");
      await refreshData();
    } finally {
      setLinkingBusy(false);
    }
  }

  async function handleSendMessage(e: FormEvent) {
    e.preventDefault();
    const message = chatInput.trim();
    if (!message) return;
    setBannerError(null);
    setChatBusy(true);

    try {
      let activeSid = sessionId;
      if (!activeSid) {
        const sessRes = await fetch("/api/assistant/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_role: userRole }),
        });
        const sessJson = await sessRes.json();
        if (!sessRes.ok) {
          setBannerError(
            sessJson?.error?.message ??
              "Could not start AI session. Check AI_PROCESSING consent."
          );
          return;
        }
        activeSid = sessJson.session_id as string;
        setSessionId(activeSid);
      }

      setChatTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "USER", text: message },
      ]);
      setChatInput("");

      const msgRes = await fetch(`/api/assistant/sessions/${activeSid}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, max_retrieved_memories: 5 }),
      });
      const msgJson = await msgRes.json();
      if (!msgRes.ok) {
        setBannerError(msgJson?.error?.message ?? "Assistant request failed.");
        return;
      }

      const data = msgJson as AssistantMessageResponse;
      setChatTurns((prev) => [
        ...prev,
        {
          id: data.message_id,
          role: "ASSISTANT",
          text: data.response,
          meta: data,
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  }

  function copyUserId() {
    navigator.clipboard?.writeText(userId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  }

  return (
    <div className="space-y-8">
      {/* Elder Welcome + AI Identity Notice (PRD R11) */}
      <section className="rounded-2xl border-2 border-elder/30 bg-elder-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-elder">
              {userRole} Experience
            </p>
            <h1 className="mt-1 text-3xl font-extrabold text-elder-contrast">
              Welcome, {displayName}
            </h1>
            <p className="mt-2 max-w-2xl text-base text-foreground">
              I am MindBridge, an AI memory assistant. I only state personal facts
              from memories marked <strong>VERIFIED</strong> by your caregiver.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
            <div className="font-semibold text-foreground">
              SLM Engine:{" "}
              <span className="text-primary">
                {assistantHealth?.provider ?? "unknown"}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {assistantHealth?.model_version ?? "Model info unavailable"}
            </div>
          </div>
        </div>

        {/* Consent Controls */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => toggleConsent("MEMORY_STORAGE")}
            className={`inline-flex min-h-touch-elder items-center gap-2 rounded-xl border px-4 text-sm font-bold transition ${
              hasStorageConsent
                ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                : "border-amber-400 bg-amber-50 text-amber-900"
            }`}
          >
            {hasStorageConsent ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
            Memory Storage Consent: {hasStorageConsent ? "GRANTED" : "NOT GRANTED (Click to Grant)"}
          </button>

          <button
            type="button"
            onClick={() => toggleConsent("AI_PROCESSING")}
            className={`inline-flex min-h-touch-elder items-center gap-2 rounded-xl border px-4 text-sm font-bold transition ${
              hasAiConsent
                ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                : "border-amber-400 bg-amber-50 text-amber-900"
            }`}
          >
            {hasAiConsent ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
            AI Assistant Consent: {hasAiConsent ? "GRANTED" : "NOT GRANTED (Click to Grant)"}
          </button>

          <button
            type="button"
            onClick={() => toggleConsent("RESEARCH_PARTICIPATION")}
            className={`inline-flex min-h-touch-elder items-center gap-2 rounded-xl border px-4 text-sm font-bold transition ${
              hasResearchConsent
                ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                : "border-slate-300 bg-card text-foreground"
            }`}
          >
            {hasResearchConsent ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-muted-foreground" />
            )}
            Research Consent: {hasResearchConsent ? "OPTED IN" : "OPTED OUT (Click to Opt In)"}
          </button>
        </div>
      </section>

      {bannerError && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-base font-medium text-destructive"
        >
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>{bannerError}</span>
        </div>
      )}
      {bannerOk && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-base font-medium text-emerald-900">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <span>{bannerOk}</span>
        </div>
      )}

      {/* Main Two-Column Workspace */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Grounded AI Assistant Chat */}
        <section className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <div className="flex items-center gap-2.5">
              <Bot className="h-6 w-6 text-primary" />
              <h2 className="text-xl font-bold text-foreground">
                Memory Assistant Chat
              </h2>
            </div>
            <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-muted-foreground">
              pgvector RAG + Safety Guards
            </span>
          </div>

          <div className="my-5 flex-1 space-y-4 overflow-y-auto rounded-xl border border-border bg-background p-4 min-h-[320px] max-h-[480px]">
            {chatTurns.length === 0 ? (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-muted-foreground">
                <Bot className="mb-3 h-10 w-10 text-primary/60" />
                <p className="text-base font-medium text-foreground">
                  Ask about a verified personal memory
                </p>
                <p className="mt-1 max-w-md text-sm">
                  Try asking about your hobby, hometown, or family visits — or test
                  safety guardrails with medical or unverified questions.
                </p>
              </div>
            ) : (
              chatTurns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-2xl p-4 ${
                    turn.role === "USER"
                      ? "ml-auto max-w-[85%] bg-primary text-primary-foreground"
                      : "mr-auto max-w-[92%] border border-border bg-card text-foreground shadow-sm"
                  }`}
                >
                  <p className="text-base leading-relaxed">{turn.text}</p>
                  {turn.meta && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-2.5 text-xs">
                      <span className="rounded-md bg-secondary px-2 py-0.5 font-semibold">
                        Intent: {turn.meta.intent}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          turn.meta.grounding.status === "GROUNDED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        Grounding: {turn.meta.grounding.status} (
                        {turn.meta.grounding.source_count} sources)
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          turn.meta.safety.status === "PASSED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        Safety: {turn.meta.safety.status}
                      </span>
                      {turn.meta.metadata.latency_ms !== undefined && (
                        <span className="text-muted-foreground">
                          {turn.meta.metadata.latency_ms.toFixed(1)} ms
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendMessage} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask MindBridge a memory question..."
              aria-label="Ask MindBridge a memory question"
              className="min-h-touch-elder flex-1 rounded-xl border border-input bg-background px-4 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="submit"
              disabled={chatBusy || !hasAiConsent}
              className="inline-flex min-h-touch-elder items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
            >
              {chatBusy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Send className="h-5 w-5" />
              )}
              Send
            </button>
          </form>
        </section>

        {/* Right: Memories List + Add Memory + Caregiver Linking */}
        <div className="space-y-6 lg:col-span-5">
          {/* Add Memory */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <PlusCircle className="h-5 w-5 text-primary" />
              Add Personal Memory
            </h2>
            <form onSubmit={handleCreateMemory} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={memTitle}
                  onChange={(e) => setMemTitle(e.target.value)}
                  placeholder="Title (e.g. Hobby)"
                  className="min-h-touch-elder rounded-xl border border-input bg-background px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <select
                  value={memType}
                  onChange={(e) => setMemType(e.target.value)}
                  className="min-h-touch-elder rounded-xl border border-input bg-background px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="BIOGRAPHY">Biography</option>
                  <option value="INTERESTS">Interests & Hobbies</option>
                  <option value="FAMILY">Family Routine</option>
                  <option value="EDUCATION">Education</option>
                  <option value="WORK">Work & Career</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Write a personal memory note..."
                className="w-full rounded-xl border border-input bg-background p-3.5 text-base focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={memSubmitting || !hasStorageConsent}
                className="inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-xl bg-elder px-5 text-base font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
              >
                {memSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Memory (Starts UNVERIFIED)
              </button>
            </form>
          </section>

          {/* Saved Memories */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-bold text-foreground">
              Your Saved Memories ({memories.length})
            </h2>
            <div className="mt-4 max-h-[260px] space-y-3 overflow-y-auto pr-1">
              {memories.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No memories recorded yet.
                </p>
              ) : (
                memories.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-border bg-background p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-foreground">
                        {m.title ?? m.memory_type}
                      </span>
                      <MemoryBadge status={m.status} />
                    </div>
                    <p className="mt-1.5 text-sm text-foreground">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Caregiver Linking */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <UserPlus className="h-5 w-5 text-caregiver" />
              Caregiver Access
            </h2>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-secondary px-3 py-2 text-xs">
              <span className="truncate font-mono text-foreground">
                Your ID: {userId}
              </span>
              <button
                type="button"
                onClick={copyUserId}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-card px-2.5 py-1 font-semibold text-foreground shadow-sm"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedId ? "Copied" : "Copy"}
              </button>
            </div>
            <form onSubmit={handleLinkCaregiver} className="mt-3 flex gap-2">
              <input
                type="text"
                required
                value={caregiverId}
                onChange={(e) => setCaregiverId(e.target.value)}
                placeholder="Paste Caregiver User UUID"
                className="min-h-touch-elder flex-1 rounded-xl border border-input bg-background px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={linkingBusy}
                className="inline-flex min-h-touch-elder items-center rounded-xl bg-caregiver px-4 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
              >
                {linkingBusy ? "Linking..." : "Authorize"}
              </button>
            </form>
            {relationships.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Active links:{" "}
                {relationships.filter((r) => r.status === "ACTIVE").length}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
