"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Copy, Heart, ShieldAlert } from "lucide-react";
import { useState } from "react";

import type { CaregiverView } from "@/app/caregiver/page";
import { CaregiverMemoryQueue } from "@/components/caregiver/CaregiverMemoryQueue";
import { CaregiverProgressView } from "@/components/caregiver/CaregiverProgressView";
import { CaregiverSafetyConsentView } from "@/components/caregiver/CaregiverSafetyConsentView";
import { PatientPairingCard } from "@/components/caregiver/PatientPairingCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import type {
  ConsentRead,
  ConsentType,
  DashboardOverviewResponse,
  MemoryRead,
  PlayerModelResponse,
  RelationshipRead,
  SafetyEventRead,
  SessionHistoryItem,
  UserAdaptationSummaryResponse,
} from "@/types/api";

interface CaregiverDashboardPanelProps {
  caregiverId: string;
  caregiverEmail: string;
  displayName: string;
  initialView: CaregiverView;
  initialRelationships: RelationshipRead[];
  initialConsents: ConsentRead[];
  initialOwnMemories: MemoryRead[];
  initialPlayerModel: PlayerModelResponse | null;
  initialSessions: SessionHistoryItem[];
  initialOverview: DashboardOverviewResponse | null;
  initialSafetyEvents: SafetyEventRead[];
  initialSafetyForbidden: boolean;
  initialAdaptation: UserAdaptationSummaryResponse | null;
}

export function CaregiverDashboardPanel({
  caregiverId,
  caregiverEmail,
  displayName,
  initialView,
  initialRelationships,
  initialConsents,
  initialOwnMemories,
  initialPlayerModel,
  initialSessions,
  initialOverview,
  initialSafetyEvents,
  initialSafetyForbidden,
  initialAdaptation,
}: CaregiverDashboardPanelProps) {
  const [relationships, setRelationships] =
    useState<RelationshipRead[]>(initialRelationships);
  const [consents, setConsents] = useState<ConsentRead[]>(initialConsents);
  const activeDependentLinks = relationships.filter(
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
  const [adaptation, setAdaptation] =
    useState<UserAdaptationSummaryResponse | null>(initialAdaptation);
  const [loadingMemories, setLoadingMemories] = useState(false);

  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  async function loadMemoriesFor(subjectId: string) {
    setSelectedSubjectId(subjectId);
    setLoadingMemories(true);
    setErrorMsg(null);
    try {
      const qs = encodeURIComponent(subjectId);
      const [mRes, pmRes, sRes, ovRes, safeRes, adRes, cRes] = await Promise.all([
        fetch(`/api/memories?owner_user_id=${qs}`),
        fetch(`/api/player-model?subject_user_id=${qs}`),
        fetch(`/api/sessions?subject_user_id=${qs}`),
        fetch(`/api/dashboard/overview?subject_user_id=${qs}`),
        fetch(`/api/dashboard/safety-events?subject_user_id=${qs}&limit=25`),
        fetch(`/api/dashboard/adaptation?subject_user_id=${qs}`),
        fetch("/api/consents"),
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
      setAdaptation(adRes.ok ? await adRes.json() : null);
      if (cRes.ok) setConsents(await cRes.json());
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

  async function handleRefresh(preferredSubjectId?: string) {
    setLoadingMemories(true);
    let targetSubject = preferredSubjectId ?? selectedSubjectId;
    try {
      const rRes = await fetch("/api/relationships");
      if (rRes.ok) {
        const nextRels = (await rRes.json()) as RelationshipRead[];
        setRelationships(nextRels);
        if (!preferredSubjectId) {
          const firstActive = nextRels.find(
            (r) => r.related_user_id === caregiverId && r.status === "ACTIVE"
          );
          if (selectedSubjectId === caregiverId && firstActive) {
            targetSubject = firstActive.subject_user_id;
          }
        }
      }
    } finally {
      await loadMemoriesFor(targetSubject);
    }
  }

  async function handleCreateForSubject(payload: {
    title?: string;
    memory_type: string;
    content: string;
  }): Promise<boolean> {
    setErrorMsg(null);
    setOkMsg(null);
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_user_id: selectedSubjectId,
        ...payload,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(
        json?.error?.message ??
          "Could not add memory (check CREATE_MEMORY permission and MEMORY_STORAGE consent)."
      );
      return false;
    }
    setOkMsg("Memory created (UNVERIFIED). Confirm it in the queue when ready.");
    await loadMemoriesFor(selectedSubjectId);
    return true;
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

  async function handleToggleConsent(type: ConsentType) {
    setErrorMsg(null);
    setOkMsg(null);
    const activeConsent = consents.find(
      (c) => c.consent_type === type && c.granted && !c.revoked_at
    );
    const res = activeConsent
      ? await fetch(`/api/consents/${activeConsent.id}/revoke`, {
          method: "POST",
        })
      : await fetch("/api/consents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent_type: type }),
        });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      setErrorMsg(json?.error?.message ?? "Failed to update consent.");
      return;
    }
    setOkMsg(
      activeConsent ? `Revoked ${type} consent.` : `Granted ${type} consent.`
    );
    await loadMemoriesFor(selectedSubjectId);
  }

  function copyId() {
    navigator.clipboard?.writeText(caregiverId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const activeRel = activeDependentLinks.find(
    (r) => r.subject_user_id === selectedSubjectId
  );

  return (
    <div className="space-y-6">
      {/* Workspace Header & Active Profile Selector */}
      <Card>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Caregiver Workspace
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
                {displayName}&apos;s Dashboard
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                Confirm submitted memories, review cognitive participation, and
                oversee communication preferences.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-background px-4 py-3 text-xs">
              <div className="font-semibold text-foreground">
                Your Caregiver User ID
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="max-w-[180px] truncate font-mono text-muted-foreground">
                  {caregiverId}
                </span>
                <button
                  type="button"
                  onClick={copyId}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-border bg-card px-2.5 font-semibold text-foreground hover:bg-muted"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <label
              htmlFor="subjectSelect"
              className="text-sm font-semibold text-foreground"
            >
              Viewing Profile:
            </label>
            <select
              id="subjectSelect"
              value={selectedSubjectId}
              onChange={(e) => void loadMemoriesFor(e.target.value)}
              className="min-h-touch-base rounded-lg border border-input bg-background px-3.5 text-sm font-medium text-foreground"
            >
              {activeDependentLinks.map((rel) => (
                <option key={rel.id} value={rel.subject_user_id}>
                  Dependent ({rel.subject_user_id.slice(0, 8)}…) —{" "}
                  {rel.relationship_type}
                </option>
              ))}
              <option value={caregiverId}>
                My Own Profile ({caregiverId.slice(0, 8)}…)
              </option>
            </select>
            <Button variant="outline" onClick={() => void handleRefresh()}>
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {errorMsg && <Notice tone="error">{errorMsg}</Notice>}
      {okMsg && <Notice tone="success">{okMsg}</Notice>}

      {/* View Content */}
      {initialView === "verification" ? (
        <CaregiverMemoryQueue
          memories={memories}
          loading={loadingMemories}
          onTransition={handleTransition}
          onCreateMemory={handleCreateForSubject}
        />
      ) : initialView === "progress" ? (
        <CaregiverProgressView playerModel={playerModel} sessions={sessions} />
      ) : initialView === "safety" ? (
        <CaregiverSafetyConsentView
          selectedSubjectId={selectedSubjectId}
          activeRelationship={activeRel}
          safetyEvents={safetyEvents}
          safetyForbidden={safetyForbidden}
          consents={consents}
          onToggleConsent={handleToggleConsent}
          onError={setErrorMsg}
        />
      ) : initialView === "settings" ? (
        <div className="space-y-6">
          <PatientPairingCard
            caregiverId={caregiverId}
            selectedSubjectId={selectedSubjectId}
            onPatientCreated={async (newPatientId) => {
              setOkMsg(
                "Patient profile created. Use the 6-digit pairing code on their device."
              );
              await handleRefresh(newPatientId);
            }}
            onError={setErrorMsg}
          />
          <Card>
            <CardHeader>
              <CardTitle>Caregiver Profile &amp; Connections</CardTitle>
              <CardDescription>
                Account details and connected dependent profiles.
              </CardDescription>
            </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-background p-4 text-sm">
                <div className="text-xs font-semibold text-muted-foreground">
                  Account Email
                </div>
                <div className="mt-1 font-semibold text-foreground">
                  {caregiverEmail}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-4 text-sm">
                <div className="text-xs font-semibold text-muted-foreground">
                  Active Dependent Links
                </div>
                <div className="mt-1 font-semibold text-foreground">
                  {activeDependentLinks.length}
                </div>
              </div>
            </div>
            {activeDependentLinks.length === 0 ? (
              <Notice tone="info">
                No dependent accounts linked yet. Share your Caregiver User ID
                with a dependent so they can connect from their Settings screen.
              </Notice>
            ) : (
              <div className="space-y-2.5">
                {activeDependentLinks.map((rel) => (
                  <div
                    key={rel.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3.5 text-sm"
                  >
                    <div>
                      <span className="font-mono text-xs text-muted-foreground">
                        {rel.subject_user_id}
                      </span>
                      <div className="font-semibold">
                        {rel.relationship_type}
                      </div>
                    </div>
                    <Badge tone="success">{rel.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      ) : (
        /* OVERVIEW VIEW */
        <div className="space-y-6">
          {overview && (
            <section aria-label="Overview metrics" className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardContent>
                    <div className="text-xs font-semibold text-muted-foreground">
                      Completed Sessions
                    </div>
                    <div className="mt-1 text-2xl font-semibold text-foreground">
                      {overview.activity.completed_sessions}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        / {overview.activity.sessions}
                      </span>
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-secondary/40">
                  <CardContent>
                    <div className="text-xs font-semibold text-muted-foreground">
                      Engagement Trend
                    </div>
                    <div className="mt-1 text-2xl font-semibold text-primary">
                      {overview.engagement.trend}
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-sand/70 bg-beige/40">
                  <CardContent>
                    <div className="text-xs font-semibold text-earth">
                      Confirmed Memories
                    </div>
                    <div className="mt-1 text-2xl font-semibold text-success">
                      {overview.memories.verified}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        ({overview.memories.unverified} pending)
                      </span>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent>
                    <div className="text-xs font-semibold text-muted-foreground">
                      Safety Events
                    </div>
                    <div className="mt-1 text-2xl font-semibold text-warning">
                      {overview.safety.total_events}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        ({overview.safety.blocked_count} refused)
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>
              <p className="text-xs text-muted-foreground">{overview.notice}</p>
            </section>
          )}

          {overview && overview.memories.unverified > 0 && (
            <Notice tone="warning">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {overview.memories.unverified} submitted memory note(s) need
                  caregiver review before the assistant can share them.
                </span>
                <Link
                  href="/caregiver?view=verification"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
                >
                  Review Queue
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </Notice>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Personalization & Emotional Adaptation */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Heart className="h-5 w-5 text-primary" aria-hidden="true" />
                  Personalization &amp; Communication
                </CardTitle>
                <CardDescription>
                  Observed conversation tone, pace, and comfort themes.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {adaptation ? (
                  <div className="space-y-4 text-sm">
                    <div className="grid grid-cols-3 gap-2.5 text-center">
                      <div className="rounded-lg border border-border bg-background p-3">
                        <div className="text-xs text-muted-foreground">Mood</div>
                        <div className="mt-1 font-semibold text-primary">
                          {adaptation.dominant_mood}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-background p-3">
                        <div className="text-xs text-muted-foreground">Tone</div>
                        <div className="mt-1 font-semibold text-foreground">
                          {adaptation.preferred_tone}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-background p-3">
                        <div className="text-xs text-muted-foreground">Voice Pace</div>
                        <div className="mt-1 font-semibold text-foreground">
                          {adaptation.preferred_speech_rate.toFixed(2)}x
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-lg border border-olive/60 bg-secondary/50 p-3 text-xs">
                        <span className="font-semibold text-success">
                          Comfort Topics:
                        </span>{" "}
                        {Object.keys(adaptation.comfort_categories).length > 0
                          ? Object.entries(adaptation.comfort_categories)
                              .map(([k, v]) => `${k} (${v})`)
                              .join(", ")
                          : "Learning"}
                      </div>
                      <div className="rounded-lg border border-terracotta/40 bg-beige/60 p-3 text-xs">
                        <span className="font-semibold text-earth">
                          Handle Gently:
                        </span>{" "}
                        {Object.keys(adaptation.sensitive_categories).length > 0
                          ? Object.entries(adaptation.sensitive_categories)
                              .map(([k, v]) => `${k} (${v})`)
                              .join(", ")
                          : "None noted"}
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
                      <span>Repeated questions: {adaptation.repeated_query_count}</span>
                      <span>Evening checks: {adaptation.evening_confusion_count}</span>
                      <span>
                        Feedback: +{adaptation.positive_feedback_count} / -
                        {adaptation.negative_feedback_count}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Requires VIEW_PROGRESS permission to display communication
                    personalization.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Quick Navigation & Pending Summary */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
                  Caregiver Actions
                </CardTitle>
                <CardDescription>
                  Jump directly to verification, progress, or safety alerts.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Link
                  href="/caregiver?view=verification"
                  className="flex min-h-touch-elder items-center justify-between rounded-xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted/70"
                >
                  <span>Memory Verification Queue ({memories.length} items)</span>
                  <ArrowRight className="h-4 w-4 text-primary" aria-hidden="true" />
                </Link>
                <Link
                  href="/caregiver?view=progress"
                  className="flex min-h-touch-elder items-center justify-between rounded-xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted/70"
                >
                  <span>Cognitive Progress &amp; Sessions ({sessions.length})</span>
                  <ArrowRight className="h-4 w-4 text-primary" aria-hidden="true" />
                </Link>
                <Link
                  href="/caregiver?view=safety"
                  className="flex min-h-touch-elder items-center justify-between rounded-xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted/70"
                >
                  <span className="inline-flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
                    Safety Alerts &amp; Consent ({safetyEvents.length})
                  </span>
                  <ArrowRight className="h-4 w-4 text-primary" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          </div>

          <PatientPairingCard
            caregiverId={caregiverId}
            selectedSubjectId={selectedSubjectId}
            onPatientCreated={async (newPatientId) => {
              setOkMsg(
                "Patient profile created. Use the 6-digit pairing code on their device."
              );
              await handleRefresh(newPatientId);
            }}
            onError={setErrorMsg}
          />
        </div>
      )}
    </div>
  );
}
