"use client";

import { CheckCircle2, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { MemoryBadge } from "@/components/MemoryBadge";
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
  MemoryRetrieveItem,
  RelationshipRead,
  SafetyEventRead,
} from "@/types/api";

interface CaregiverSafetyConsentViewProps {
  selectedSubjectId: string;
  activeRelationship: RelationshipRead | undefined;
  safetyEvents: SafetyEventRead[];
  safetyForbidden: boolean;
  consents: ConsentRead[];
  onToggleConsent: (type: ConsentType) => Promise<void>;
  onError: (msg: string | null) => void;
}

export function CaregiverSafetyConsentView({
  selectedSubjectId,
  activeRelationship,
  safetyEvents,
  safetyForbidden,
  consents,
  onToggleConsent,
  onError,
}: CaregiverSafetyConsentViewProps) {
  const [ragQuery, setRagQuery] = useState("");
  const [ragHits, setRagHits] = useState<MemoryRetrieveItem[]>([]);
  const [ragBusy, setRagBusy] = useState(false);
  const [ragSearched, setRagSearched] = useState(false);
  const [busyConsent, setBusyConsent] = useState<ConsentType | null>(null);

  const activeConsentSet = new Set(
    consents.filter((c) => c.granted && !c.revoked_at).map((c) => c.consent_type)
  );

  async function handleRagInspect(e: FormEvent) {
    e.preventDefault();
    if (!ragQuery.trim()) return;
    setRagBusy(true);
    onError(null);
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
        onError(json?.error?.message ?? "Semantic memory lookup failed.");
        return;
      }
      setRagHits(json.results ?? []);
      setRagSearched(true);
    } finally {
      setRagBusy(false);
    }
  }

  async function handleToggle(type: ConsentType) {
    setBusyConsent(type);
    try {
      await onToggleConsent(type);
    } finally {
      setBusyConsent(null);
    }
  }

  const ownConsents: Array<{ type: ConsentType; title: string; detail: string }> = [
    {
      type: "MEMORY_STORAGE",
      title: "Memory Storage",
      detail: "Allows saving memories on your own profile.",
    },
    {
      type: "AI_PROCESSING",
      title: "AI Memory Assistant",
      detail: "Allows conversational lookup over confirmed memories.",
    },
    {
      type: "VOICE_PROCESSING",
      title: "Voice Input",
      detail: "Optional browser speech recognition.",
    },
    {
      type: "RESEARCH_PARTICIPATION",
      title: "Research Participation (Optional)",
      detail: "Optional de-identified study contribution; never required for product use.",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Safety Event Feed */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-warning" aria-hidden="true" />
              Safety &amp; Guardrail Alerts
            </CardTitle>
            <CardDescription>
              Refusals, unconfirmed memory abstentions, and risk categories
              without exposing private conversation transcripts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {safetyForbidden ? (
              <Notice tone="warning">
                Requires VIEW_SAFETY_EVENTS permission from the dependent to
                view guardrail alerts.
              </Notice>
            ) : safetyEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No safety guardrail events recorded for this profile yet.
              </p>
            ) : (
              <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                {safetyEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-border bg-background p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        tone={ev.decision === "REFUSE_SAFE" ? "danger" : "warning"}
                      >
                        {ev.decision} &middot; {ev.severity}
                      </Badge>
                      <span className="text-muted-foreground">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-semibold text-foreground">
                      {ev.event_type} ({ev.risk_category})
                    </div>
                    {ev.reason && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ev.reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Semantic Retrieval Verification Check */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-5 w-5 text-primary" aria-hidden="true" />
              Verified Memory Lookup
            </CardTitle>
            <CardDescription>
              Test how natural questions rank verified memories before the
              elder asks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRagInspect} className="flex gap-2">
              <input
                type="text"
                aria-label="Test question against verified memories"
                value={ragQuery}
                onChange={(e) => setRagQuery(e.target.value)}
                placeholder="e.g. Where did Harold work?"
                className="min-h-touch-base flex-1 rounded-lg border border-input bg-background px-3.5 text-sm text-foreground"
              />
              <Button type="submit" disabled={ragBusy}>
                {ragBusy ? "..." : "Test"}
              </Button>
            </form>

            <div className="mt-4 space-y-2.5">
              {ragSearched && ragHits.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No verified memories matched this query.
                </p>
              ) : (
                ragHits.map((hit) => (
                  <div
                    key={hit.memory_id}
                    className="rounded-lg border border-sand/70 bg-beige/40 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        Rank #{hit.rank} &middot;{" "}
                        {(hit.similarity * 100).toFixed(1)}% match
                      </span>
                      <MemoryBadge status={hit.status} />
                    </div>
                    <p className="mt-1.5 text-foreground">{hit.content}</p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Consent & Relationship Permissions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            Consent &amp; Relationship Permissions
          </CardTitle>
          <CardDescription>
            {activeRelationship
              ? `Active ${activeRelationship.relationship_type} link grants ${activeRelationship.permissions.filter((p) => p.granted).length} caregiver permissions.`
              : "Viewing your own profile consents. Dependent consents remain controlled directly by the dependent's account."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {activeRelationship && (
            <div className="rounded-xl border border-border bg-background p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Granted Dependent Relationship Permissions
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {activeRelationship.permissions
                  .filter((p) => p.granted)
                  .map((p) => (
                    <Badge key={p.id} tone="sage">
                      {p.permission}
                    </Badge>
                  ))}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {ownConsents.map((item) => {
              const active = activeConsentSet.has(item.type);
              return (
                <button
                  key={item.type}
                  type="button"
                  role="switch"
                  aria-checked={active}
                  disabled={busyConsent === item.type}
                  onClick={() => void handleToggle(item.type)}
                  className={`flex min-h-touch-elder items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-success/40 bg-success/10"
                      : "border-border bg-background hover:bg-muted/60"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      {active && (
                        <CheckCircle2
                          className="h-4 w-4 text-success"
                          aria-hidden="true"
                        />
                      )}
                      {item.title}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>
                  <Badge tone={active ? "success" : "neutral"}>
                    {active ? "Granted" : "Off"}
                  </Badge>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
