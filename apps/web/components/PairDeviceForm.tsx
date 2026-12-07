"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";

export function PairDeviceForm({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode.replace(/\D/g, "").slice(0, 6));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = code.replace(/\D/g, "");
    if (clean.length !== 6) {
      setErrorMsg("Please enter the 6-digit code shared by your caregiver.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairing_code: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(
          json?.error?.message ??
            "That code was not recognized or has expired. Ask your caregiver for a new 6-digit code."
        );
        return;
      }
      router.push("/elder");
      router.refresh();
    } catch {
      setErrorMsg("Unable to reach MindBridge right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md border-olive/70">
      <CardContent className="text-center sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary">
          <KeyRound className="h-7 w-7" aria-hidden="true" />
        </div>

        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-foreground">
          Connect This Device
        </h1>
        <p className="mt-2.5 text-base leading-relaxed text-muted-foreground">
          Enter the 6-digit family code from your caregiver. No email or
          password is needed.
        </p>

        {errorMsg && (
          <Notice tone="error" className="mt-5 text-left">
            {errorMsg}
          </Notice>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="text-left">
            <label
              htmlFor="pairingCodeInput"
              className="mb-1.5 block text-sm font-semibold text-foreground"
            >
              6-Digit Family Code
            </label>
            <input
              id="pairingCodeInput"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="123456"
              className="min-h-[60px] w-full rounded-xl border border-input bg-background px-4 text-center font-mono text-3xl font-bold tracking-[0.35em] text-foreground"
            />
          </div>

          <Button
            type="submit"
            size="lg"
            fullWidth
            disabled={busy || code.replace(/\D/g, "").length !== 6}
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            )}
            {busy ? "Connecting..." : "Connect Device"}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          Caregiver or Researcher?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Sign in with email
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
