import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

type NoticeTone = "info" | "success" | "warning" | "error";

interface NoticeProps {
  tone?: NoticeTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

const STYLES: Record<NoticeTone, string> = {
  info: "border-info/30 bg-info/5 text-foreground",
  success: "border-success/35 bg-success/10 text-foreground",
  warning: "border-warning/40 bg-beige text-foreground",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
};

const ICON_COLORS: Record<NoticeTone, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  error: "text-destructive",
};

const ICONS: Record<NoticeTone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: ShieldAlert,
};

export function Notice({
  tone = "info",
  title,
  children,
  className = "",
}: NoticeProps) {
  const Icon = ICONS[tone];
  const role = tone === "error" || tone === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm leading-relaxed ${STYLES[tone]} ${className}`}
    >
      <Icon
        className={`mt-0.5 h-5 w-5 shrink-0 ${ICON_COLORS[tone]}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
