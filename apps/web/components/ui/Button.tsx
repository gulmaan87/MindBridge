import type { ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-primary-foreground border border-primary hover:opacity-95",
  secondary:
    "bg-secondary text-secondary-foreground border border-border hover:bg-secondary/80",
  outline:
    "bg-card text-foreground border border-border hover:bg-muted/70",
  ghost:
    "bg-transparent text-foreground border border-transparent hover:bg-muted",
  danger:
    "bg-destructive text-destructive-foreground border border-destructive hover:opacity-95",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-[40px] px-3 text-xs font-semibold rounded-lg",
  md: "min-h-touch-base px-4 text-sm font-semibold rounded-lg",
  lg: "min-h-touch-elder px-5 text-base font-semibold rounded-xl",
};

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  type = "button",
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
