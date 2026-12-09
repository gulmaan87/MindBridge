"use client";

import { Activity } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { ProgressBar } from "@/components/ui/ProgressBar";
import type { PlayerModelResponse, SessionHistoryItem } from "@/types/api";

interface CaregiverProgressViewProps {
  playerModel: PlayerModelResponse | null;
  sessions: SessionHistoryItem[];
}

export function CaregiverProgressView({
  playerModel,
  sessions,
}: CaregiverProgressViewProps) {
  return (
    <div className="space-y-6">
      <Notice tone="info">
        <span className="font-semibold">Engagement Guidance:</span> Cognitive game
        scores reflect practice pacing and session participation only. They do
        not represent a medical diagnosis or measure clinical progression.
      </Notice>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" aria-hidden="true" />
            Cognitive Domain Levels
          </CardTitle>
          <CardDescription>
            Adaptive practice pacing across Memory, Attention, and Executive
            Function.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {playerModel ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {(["memory", "attention", "executive_function"] as const).map(
                (dom) => {
                  const acc = Math.round((playerModel.domains[dom] ?? 0.5) * 100);
                  const level = playerModel.levels[dom] ?? 1;
                  return (
                    <div
                      key={dom}
                      className="rounded-xl border border-border bg-background p-4"
                    >
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {dom.replace("_", " ")}
                        </span>
                        <span className="text-base font-semibold text-primary">
                          Level {level}
                        </span>
                      </div>
                      <div className="mt-3">
                        <ProgressBar
                          label="Recent accuracy"
                          value={acc}
                          max={100}
                          showValue
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Requires active VIEW_PROGRESS permission to inspect dependent
              domain trends.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Session History ({sessions.length})</CardTitle>
          <CardDescription>
            Recent cognitive practice sessions recorded for this profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No completed or in-progress game sessions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="py-2.5 pr-4">Activity</th>
                    <th className="py-2.5 pr-4">Domain</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Difficulty</th>
                    <th className="py-2.5 pr-4">Score</th>
                    <th className="py-2.5">Trials</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id} className="border-b border-border/70">
                      <td className="py-3 pr-4 font-semibold">{s.game_name}</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {s.domain}
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold">
                        {s.status}
                      </td>
                      <td className="py-3 pr-4">
                        Lvl {s.initial_difficulty}
                        {s.final_difficulty ? ` → ${s.final_difficulty}` : ""}
                      </td>
                      <td className="py-3 pr-4 font-semibold">
                        {s.score !== null ? `${s.score}%` : "—"}
                      </td>
                      <td className="py-3">{s.total_trials}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
