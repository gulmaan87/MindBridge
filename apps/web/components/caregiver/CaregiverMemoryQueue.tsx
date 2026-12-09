"use client";

import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  PlusCircle,
  Search,
  XCircle,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { MemoryBadge } from "@/components/MemoryBadge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import type { MemoryRead, MemoryStatus } from "@/types/api";

interface CaregiverMemoryQueueProps {
  memories: MemoryRead[];
  loading: boolean;
  onTransition: (
    memoryId: string,
    action: "verify" | "contest" | "archive"
  ) => Promise<void>;
  onCreateMemory: (payload: {
    title?: string;
    memory_type: string;
    content: string;
  }) => Promise<boolean>;
}

type QueueFilter = "ALL" | MemoryStatus;

export function CaregiverMemoryQueue({
  memories,
  loading,
  onTransition,
  onCreateMemory,
}: CaregiverMemoryQueueProps) {
  const [filter, setFilter] = useState<QueueFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    memory: MemoryRead;
    action: "contest" | "archive";
  } | null>(null);

  // Add Memory form state
  const [memTitle, setMemTitle] = useState("");
  const [memType, setMemType] = useState("BIOGRAPHY");
  const [memContent, setMemContent] = useState("");
  const [creating, setCreating] = useState(false);

  const counts = useMemo(() => {
    const map: Record<QueueFilter, number> = {
      ALL: memories.length,
      UNVERIFIED: 0,
      VERIFIED: 0,
      CONTESTED: 0,
      ARCHIVED: 0,
    };
    for (const m of memories) {
      map[m.status] = (map[m.status] ?? 0) + 1;
    }
    return map;
  }, [memories]);

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (filter !== "ALL" && m.status !== filter) return false;
      if (!q) return true;
      return (
        (m.title ?? "").toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.memory_type.toLowerCase().includes(q)
      );
    });
  }, [memories, filter, searchQuery]);

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const ok = await onCreateMemory({
        title: memTitle.trim() || undefined,
        memory_type: memType,
        content: memContent.trim(),
      });
      if (ok) {
        setMemTitle("");
        setMemContent("");
      }
    } finally {
      setCreating(false);
    }
  }

  const filterTabs: Array<{ key: QueueFilter; label: string }> = [
    { key: "ALL", label: "All" },
    { key: "UNVERIFIED", label: "Needs Review" },
    { key: "VERIFIED", label: "Verified" },
    { key: "CONTESTED", label: "Contested" },
    { key: "ARCHIVED", label: "Archived" },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Verification Queue */}
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Memory Verification Queue</CardTitle>
            <CardDescription>
              {counts.UNVERIFIED > 0
                ? `${counts.UNVERIFIED} submitted note(s) waiting for review.`
                : "All submitted notes have been reviewed."}
            </CardDescription>
          </div>
          {loading && (
            <Loader2
              className="h-5 w-5 animate-spin text-primary"
              aria-label="Loading memories"
            />
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Search + Status Filters */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memory content or title..."
              aria-label="Search memory queue"
              className="min-h-touch-base w-full rounded-lg border border-input bg-background pl-10 pr-3 text-sm text-foreground"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter memory queue by status"
            className="flex flex-wrap gap-1.5"
          >
            {filterTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.key)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                    active
                      ? "border-primary bg-secondary text-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="rounded bg-card px-1.5 py-0.5 text-[11px] text-foreground">
                    {counts[tab.key]}
                  </span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading profile memories"
              className="space-y-3"
            >
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-xl border border-border bg-muted"
                />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center">
              <p className="text-sm font-medium text-foreground">
                {memories.length === 0
                  ? "No memories recorded for this profile yet."
                  : `No memories in "${filter}" state.`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Use the Add Memory form to add a note for this profile.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {visible.map((m) => {
                const showHistory = expandedHistoryId === m.id;
                return (
                  <article
                    key={m.id}
                    className="rounded-xl border border-sand/70 bg-beige/35 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-foreground">
                          {m.title ?? m.memory_type}
                        </h3>
                        <span className="text-xs text-muted-foreground">
                          {m.memory_type} &middot; Updated{" "}
                          {new Date(m.updated_at).toLocaleDateString()}
                        </span>
                      </div>
                      <MemoryBadge status={m.status} />
                    </div>

                    <p className="mt-2.5 text-sm leading-relaxed text-foreground">
                      {m.content}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {m.status !== "VERIFIED" && m.status !== "ARCHIVED" && (
                          <button
                            type="button"
                            onClick={() => void onTransition(m.id, "verify")}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:opacity-95"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            Verify
                          </button>
                        )}
                        {m.status !== "CONTESTED" && m.status !== "ARCHIVED" && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ memory: m, action: "contest" })
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-terracotta/50 bg-beige px-3 text-xs font-semibold text-earth hover:bg-sand/30"
                          >
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                            Contest
                          </button>
                        )}
                        {m.status !== "ARCHIVED" && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ memory: m, action: "archive" })
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
                          >
                            <Archive className="h-4 w-4" aria-hidden="true" />
                            Archive
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        aria-expanded={showHistory}
                        onClick={() =>
                          setExpandedHistoryId((cur) =>
                            cur === m.id ? null : m.id
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        Audit History ({m.verifications?.length ?? 0})
                        {showHistory ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {showHistory && (
                      <div className="mt-3 space-y-2 border-t border-border pt-3 text-xs">
                        {(!m.verifications || m.verifications.length === 0) ? (
                          <p className="text-muted-foreground">
                            No verification transitions recorded yet.
                          </p>
                        ) : (
                          m.verifications.map((v) => (
                            <div
                              key={v.id}
                              className="rounded-lg border border-border bg-card p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1 font-semibold">
                                <span>
                                  {v.action}: {v.previous_status} &rarr; {v.new_status}
                                </span>
                                <span className="font-normal text-muted-foreground">
                                  {new Date(v.created_at).toLocaleString()}
                                </span>
                              </div>
                              {v.reason && (
                                <p className="mt-1 text-muted-foreground">
                                  {v.reason}
                                </p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Memory Record */}
      <Card className="h-fit lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-primary" aria-hidden="true" />
            Add Memory Record
          </CardTitle>
          <CardDescription>
            Submitted entries begin as UNVERIFIED until confirmed in the queue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAddSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="cgMemTitle"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                Title (optional)
              </label>
              <input
                id="cgMemTitle"
                type="text"
                value={memTitle}
                onChange={(e) => setMemTitle(e.target.value)}
                placeholder="e.g. Former Workplace"
                className="min-h-touch-elder w-full rounded-lg border border-input bg-background px-3.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="cgMemType"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                Category
              </label>
              <select
                id="cgMemType"
                value={memType}
                onChange={(e) => setMemType(e.target.value)}
                className="min-h-touch-elder w-full rounded-lg border border-input bg-background px-3.5 text-sm text-foreground"
              >
                <option value="BIOGRAPHY">Biography</option>
                <option value="INTERESTS">Interests &amp; Hobbies</option>
                <option value="FAMILY">Family Routine</option>
                <option value="EDUCATION">Education</option>
                <option value="WORK">Work &amp; Career</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cgMemContent"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                Biographical Note
              </label>
              <textarea
                id="cgMemContent"
                rows={4}
                required
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Write a clear biographical or family note..."
                className="w-full rounded-lg border border-input bg-background p-3.5 text-sm text-foreground"
              />
            </div>

            <Button type="submit" size="lg" fullWidth disabled={creating}>
              {creating && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Save Memory
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Accessible Confirmation Dialog for Contest/Archive */}
      <Dialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.action === "contest"
            ? "Mark memory as Contested?"
            : "Archive this memory?"
        }
        description={
          confirmAction?.action === "contest"
            ? "The assistant will not state this memory as confirmed fact."
            : "Archiving hides the memory from active recall while preserving its audit trail."
        }
      >
        {confirmAction && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-background p-3 text-sm text-foreground">
              {confirmAction.memory.content}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button
                variant={confirmAction.action === "contest" ? "danger" : "primary"}
                onClick={() => {
                  const target = confirmAction;
                  setConfirmAction(null);
                  void onTransition(target.memory.id, target.action);
                }}
              >
                {confirmAction.action === "contest"
                  ? "Confirm Contest"
                  : "Confirm Archive"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
