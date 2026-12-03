import type { MemoryStatus } from "@/types/api";

const STATUS_STYLES: Record<MemoryStatus, string> = {
  VERIFIED: "border-emerald-300 bg-emerald-50 text-emerald-800",
  UNVERIFIED: "border-amber-300 bg-amber-50 text-amber-800",
  CONTESTED: "border-rose-300 bg-rose-50 text-rose-800",
  ARCHIVED: "border-border bg-secondary text-muted-foreground",
};

export function MemoryBadge({ status }: { status: MemoryStatus }) {
  const cls = STATUS_STYLES[status] ?? STATUS_STYLES.UNVERIFIED;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wide ${cls}`}
    >
      {status}
    </span>
  );
}
