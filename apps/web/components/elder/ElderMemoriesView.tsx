"use client";

import Link from "next/link";
import { ArrowLeft, Loader2, PlusCircle } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { CategoryIllustration } from "@/components/elder/CategoryIllustration";
import { MemoryBadge } from "@/components/MemoryBadge";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import type { MemoryRead } from "@/types/api";

interface ElderMemoriesViewProps {
  memories: MemoryRead[];
  hasStorageConsent: boolean;
  onCreateMemory: (payload: {
    title?: string;
    memory_type: string;
    content: string;
  }) => Promise<boolean>;
}

const CATEGORY_LABELS: Record<string, string> = {
  BIOGRAPHY: "Life Story",
  INTERESTS: "Hobbies & Garden",
  FAMILY: "Family",
  EDUCATION: "School Days",
  WORK: "Work & Career",
};

export function ElderMemoriesView({
  memories,
  hasStorageConsent,
  onCreateMemory,
}: ElderMemoriesViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [filter, setFilter] = useState<"ALL" | "VERIFIED" | "UNVERIFIED">("ALL");

  const [memTitle, setMemTitle] = useState("");
  const [memType, setMemType] = useState("FAMILY");
  const [memContent, setMemContent] = useState("");
  const [memSubmitting, setMemSubmitting] = useState(false);

  const visible = useMemo(() => {
    if (filter === "ALL") return memories;
    return memories.filter((m) => m.status === filter);
  }, [memories, filter]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMemSubmitting(true);
    try {
      const ok = await onCreateMemory({
        title: memTitle.trim() || undefined,
        memory_type: memType,
        content: memContent.trim(),
      });
      if (ok) {
        setMemTitle("");
        setMemContent("");
        setShowAddForm(false);
      }
    } finally {
      setMemSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/elder"
          className="inline-flex min-h-touch-base items-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-semibold text-foreground transition hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          Back Home
        </Link>

        <Button
          size="lg"
          variant={showAddForm ? "outline" : "primary"}
          onClick={() => setShowAddForm((prev) => !prev)}
        >
          <PlusCircle className="h-5 w-5" aria-hidden="true" />
          {showAddForm ? "Close Form" : "Add a New Memory"}
        </Button>
      </div>

      {/* Header */}
      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          My Memories
        </h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Familiar family stories and notes. Only notes marked{" "}
          <strong className="text-foreground">Confirmed</strong> are verified by
          your caregiver.
        </p>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter memories">
          {(["ALL", "VERIFIED", "UNVERIFIED"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition ${
                filter === key
                  ? "border-primary bg-secondary text-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {key === "ALL"
                ? `All (${memories.length})`
                : key === "VERIFIED"
                  ? "Confirmed"
                  : "Waiting Review"}
            </button>
          ))}
        </div>
      </section>

      {/* Collapsible Guided Memory Capture */}
      {showAddForm && (
        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="text-2xl font-semibold text-foreground">
            Save a New Memory
          </h2>
          <p className="mt-1 text-base text-muted-foreground">
            New notes start as <strong>Pending Review</strong> until your
            caregiver confirms them.
          </p>

          {!hasStorageConsent && (
            <Notice tone="warning" className="mt-4">
              Memory storage permission is turned off. Turn it on in Settings or
              Help before saving.
            </Notice>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="elderMemTitle"
                className="mb-1.5 block text-base font-medium text-foreground"
              >
                Memory Title
              </label>
              <input
                id="elderMemTitle"
                type="text"
                value={memTitle}
                onChange={(e) => setMemTitle(e.target.value)}
                placeholder="e.g. Sunday Roses in the Garden"
                className="min-h-touch-elder w-full rounded-xl border border-input bg-background px-4 text-lg text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="elderMemType"
                className="mb-1.5 block text-base font-medium text-foreground"
              >
                Category
              </label>
              <select
                id="elderMemType"
                value={memType}
                onChange={(e) => setMemType(e.target.value)}
                className="min-h-touch-elder w-full rounded-xl border border-input bg-background px-4 text-lg text-foreground"
              >
                <option value="FAMILY">Family</option>
                <option value="INTERESTS">Hobbies &amp; Garden</option>
                <option value="BIOGRAPHY">Life Story</option>
                <option value="WORK">Work &amp; Career</option>
                <option value="EDUCATION">School Days</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="elderMemContent"
                className="mb-1.5 block text-base font-medium text-foreground"
              >
                What happened?
              </label>
              <textarea
                id="elderMemContent"
                rows={4}
                required
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Write a calm, clear note in your own words..."
                className="w-full rounded-xl border border-input bg-background p-4 text-lg leading-relaxed text-foreground"
              />
            </div>

            <Button
              type="submit"
              size="lg"
              fullWidth
              disabled={memSubmitting || !hasStorageConsent}
            >
              {memSubmitting && (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              )}
              Save Memory Note
            </Button>
          </form>
        </section>
      )}

      {/* Photo-Album Inspired Memory Collection */}
      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <p className="text-lg font-medium text-foreground">
            {memories.length === 0
              ? "No saved memories yet."
              : "No memories in this view."}
          </p>
          <p className="mt-2 text-base text-muted-foreground">
            {memories.length === 0
              ? 'Tap "Add a New Memory" above whenever you would like to keep one.'
              : "Choose All above to see every saved memory."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {visible.map((m) => (
            <article
              key={m.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-sand/70 bg-card"
            >
              <CategoryIllustration
                category={m.memory_type}
                className="h-32 w-full"
              />
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-xl font-semibold text-foreground">
                      {m.title ??
                        CATEGORY_LABELS[m.memory_type] ??
                        m.memory_type}
                    </h2>
                    <MemoryBadge status={m.status} variant="plain" />
                  </div>
                  <p className="mt-1 text-xs font-medium text-earth">
                    {CATEGORY_LABELS[m.memory_type] ?? m.memory_type}
                  </p>
                  <p className="mt-3 text-base leading-relaxed text-foreground">
                    {m.content}
                  </p>
                </div>

                {m.status === "UNVERIFIED" && (
                  <p className="mt-4 border-t border-border pt-3 text-xs font-medium text-warning">
                    Not yet confirmed — your caregiver can confirm this memory.
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
