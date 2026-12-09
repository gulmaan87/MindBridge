"use client";

import { Check, Copy, KeyRound, Loader2, Smartphone, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import type { PairingCodeResponse } from "@/types/api";

interface PatientPairingCardProps {
  caregiverId: string;
  selectedSubjectId: string;
  onPatientCreated: (newPatientId: string) => Promise<void>;
  onError: (msg: string | null) => void;
}

export function PatientPairingCard({
  caregiverId,
  selectedSubjectId,
  onPatientCreated,
  onError,
}: PatientPairingCardProps) {
  const [patientName, setPatientName] = useState("");
  const [profileType, setProfileType] = useState<"ELDER" | "CHILD">("ELDER");
  const [grantDefaults, setGrantDefaults] = useState(true);
  const [creating, setCreating] = useState(false);
  const [issuing, setIssuing] = useState(false);

  const [pairingInfo, setPairingInfo] = useState<PairingCodeResponse | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const viewingDependent = selectedSubjectId !== caregiverId;

  async function handleCreatePatient(e: FormEvent) {
    e.preventDefault();
    if (!patientName.trim()) return;
    setCreating(true);
    onError(null);
    try {
      const res = await fetch("/api/auth/caregiver/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: patientName.trim(),
          profile_type: profileType,
          relationship_type: "CAREGIVER",
          grant_default_consents: grantDefaults,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Could not create patient profile.");
        return;
      }
      const created = json as PairingCodeResponse;
      setPairingInfo(created);
      setPatientName("");
      await onPatientCreated(created.subject_user_id);
    } finally {
      setCreating(false);
    }
  }

  async function handleIssueForDependent() {
    if (!viewingDependent) return;
    setIssuing(true);
    onError(null);
    try {
      const res = await fetch("/api/auth/pairing-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject_user_id: selectedSubjectId }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Could not issue pairing code.");
        return;
      }
      setPairingInfo(json as PairingCodeResponse);
    } finally {
      setIssuing(false);
    }
  }

  function getPairLink(code: string): string {
    if (typeof window === "undefined") return `/pair?code=${code}`;
    return `${window.location.origin}/pair?code=${code}`;
  }

  function copyCode() {
    if (!pairingInfo) return;
    navigator.clipboard?.writeText(pairingInfo.pairing_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  function copyLink() {
    if (!pairingInfo) return;
    navigator.clipboard?.writeText(getPairLink(pairingInfo.pairing_code));
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  return (
    <Card className="border-olive/70">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Smartphone className="h-5 w-5 text-primary" aria-hidden="true" />
          Patient Onboarding &amp; Device Pairing
        </CardTitle>
        <CardDescription>
          Create a patient profile or generate a one-time 6-digit code so a
          tablet or phone signs in without email or passwords.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {pairingInfo && (
          <Notice tone="success">
            <div className="space-y-2.5">
              <p className="font-semibold text-foreground">
                One-time pairing code for{" "}
                <strong>{pairingInfo.subject_display_name}</strong> (expires in 15
                minutes):
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <span
                  data-testid="pairing-code-value"
                  className="rounded-lg border border-olive bg-card px-4 py-2 font-mono text-2xl font-bold tracking-[0.25em] text-foreground"
                >
                  {pairingInfo.pairing_code}
                </span>
                <Button size="sm" variant="outline" onClick={copyCode}>
                  {copiedCode ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copiedCode ? "Copied" : "Copy Code"}
                </Button>
                <Button size="sm" variant="secondary" onClick={copyLink}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {copiedLink ? "Link Copied" : "Copy /pair Link"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Open <code>/pair</code> on the patient&apos;s tablet or phone and
                enter these 6 digits. Each code works once.
              </p>
            </div>
          </Notice>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          {/* Create Managed Patient */}
          <form
            onSubmit={handleCreatePatient}
            className="space-y-3 rounded-xl border border-border bg-background p-4"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
              Create New Patient Profile
            </h3>
            <div>
              <label
                htmlFor="newPatientName"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                Patient Display Name
              </label>
              <input
                id="newPatientName"
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Arthur"
                className="min-h-touch-base w-full rounded-lg border border-input bg-card px-3.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="newPatientRole"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                Experience Type
              </label>
              <select
                id="newPatientRole"
                value={profileType}
                onChange={(e) =>
                  setProfileType(e.target.value as "ELDER" | "CHILD")
                }
                className="min-h-touch-base w-full rounded-lg border border-input bg-card px-3.5 text-sm text-foreground"
              >
                <option value="ELDER">Elder (Calm Memory Companion)</option>
                <option value="CHILD">Child (Guided Cognitive Support)</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={grantDefaults}
                onChange={(e) => setGrantDefaults(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
              />
              <span>
                Enable Voice, Memory Storage, and Assistant permissions during
                setup (research remains optional off).
              </span>
            </label>

            <Button type="submit" fullWidth disabled={creating}>
              {creating && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Create Patient &amp; Get Code
            </Button>
          </form>

          {/* Pair Existing Dependent Device */}
          <div className="flex flex-col justify-between rounded-xl border border-border bg-background p-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                Connect Another Device
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {viewingDependent
                  ? "Generate a fresh 6-digit pairing code for the currently selected dependent profile so you can sign in their tablet or phone."
                  : "Select a linked dependent profile above (or create one on the left) to issue a passwordless device pairing code."}
              </p>
            </div>

            <Button
              variant="secondary"
              fullWidth
              className="mt-4"
              disabled={!viewingDependent || issuing}
              onClick={() => void handleIssueForDependent()}
            >
              {issuing && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Issue Pairing Code for Selected Dependent
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
