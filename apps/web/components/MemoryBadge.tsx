import { Archive, CheckCircle2, Clock, AlertCircle } from "lucide-react";

import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { MemoryStatus } from "@/types/api";

const STATUS_META: Record<
  MemoryStatus,
  {
    tone: BadgeTone;
    technicalLabel: string;
    plainLabel: string;
    icon: typeof CheckCircle2;
  }
> = {
  VERIFIED: {
    tone: "success",
    technicalLabel: "VERIFIED",
    plainLabel: "Confirmed",
    icon: CheckCircle2,
  },
  UNVERIFIED: {
    tone: "warning",
    technicalLabel: "UNVERIFIED",
    plainLabel: "Pending Review",
    icon: Clock,
  },
  CONTESTED: {
    tone: "danger",
    technicalLabel: "CONTESTED",
    plainLabel: "Needs Check",
    icon: AlertCircle,
  },
  ARCHIVED: {
    tone: "neutral",
    technicalLabel: "ARCHIVED",
    plainLabel: "Archived",
    icon: Archive,
  },
};

export function MemoryBadge({
  status,
  variant = "technical",
}: {
  status: MemoryStatus;
  variant?: "technical" | "plain";
}) {
  const meta = STATUS_META[status] ?? STATUS_META.UNVERIFIED;
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{variant === "plain" ? meta.plainLabel : meta.technicalLabel}</span>
    </Badge>
  );
}
