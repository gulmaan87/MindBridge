interface ProgressBarProps {
  value: number;
  max?: number;
  label: string;
  showValue?: boolean;
  tone?: "primary" | "success" | "warning" | "info";
}

const FILL_CLASSES = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  info: "bg-info",
};

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = false,
  tone = "primary",
}: ProgressBarProps) {
  const safeMax = max <= 0 ? 100 : max;
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)));

  return (
    <div>
      {showValue && (
        <div className="mb-1 flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span>{label}</span>
          <span className="font-semibold text-foreground">{pct}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={Math.min(safeMax, Math.max(0, value))}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full transition-all duration-200 ${FILL_CLASSES[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
