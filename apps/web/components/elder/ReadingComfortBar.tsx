"use client";

import { Contrast, Focus, Type, Volume2, VolumeX } from "lucide-react";

export type TextScale = "normal" | "large" | "xlarge";

interface ReadingComfortBarProps {
  textScale: TextScale;
  onChangeTextScale: (next: TextScale) => void;
  dyslexiaAid: boolean;
  onToggleDyslexiaAid: () => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
}

const SCALE_OPTIONS: Array<{ value: TextScale; label: string }> = [
  { value: "normal", label: "Standard" },
  { value: "large", label: "Large" },
  { value: "xlarge", label: "Extra Large" },
];

export function ReadingComfortBar({
  textScale,
  onChangeTextScale,
  dyslexiaAid,
  onToggleDyslexiaAid,
  highContrast,
  onToggleHighContrast,
  focusMode,
  onToggleFocusMode,
  autoSpeak,
  onToggleAutoSpeak,
}: ReadingComfortBarProps) {
  return (
    <div
      role="region"
      aria-label="Comfort and accessibility settings"
      className="space-y-4 rounded-xl border border-border bg-background p-4"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Type className="h-4 w-4 text-primary" aria-hidden="true" />
          Text Size:
        </span>
        <div role="group" aria-label="Text size" className="flex flex-wrap gap-2">
          {SCALE_OPTIONS.map((opt) => {
            const active = textScale === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeTextScale(opt.value)}
                className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          role="switch"
          aria-checked={focusMode}
          onClick={onToggleFocusMode}
          className={`flex min-h-touch-elder items-center justify-between gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
            focusMode
              ? "border-primary bg-secondary text-foreground"
              : "border-border bg-card text-foreground hover:bg-muted"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Focus className="h-4 w-4 text-primary" aria-hidden="true" />
            Calm Focus Mode
          </span>
          <span>{focusMode ? "ON" : "OFF"}</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={dyslexiaAid}
          onClick={onToggleDyslexiaAid}
          className={`flex min-h-touch-elder items-center justify-between gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
            dyslexiaAid
              ? "border-primary bg-secondary text-foreground"
              : "border-border bg-card text-foreground hover:bg-muted"
          }`}
        >
          <span>Easy-Read Spacing</span>
          <span>{dyslexiaAid ? "ON" : "OFF"}</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={highContrast}
          onClick={onToggleHighContrast}
          className={`flex min-h-touch-elder items-center justify-between gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
            highContrast
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-card text-foreground hover:bg-muted"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Contrast className="h-4 w-4" aria-hidden="true" />
            High Contrast
          </span>
          <span>{highContrast ? "ON" : "OFF"}</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={autoSpeak}
          onClick={onToggleAutoSpeak}
          className={`flex min-h-touch-elder items-center justify-between gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
            autoSpeak
              ? "border-primary bg-secondary text-foreground"
              : "border-border bg-card text-foreground hover:bg-muted"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {autoSpeak ? (
              <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            Read Replies Aloud
          </span>
          <span>{autoSpeak ? "ON" : "OFF"}</span>
        </button>
      </div>
    </div>
  );
}
