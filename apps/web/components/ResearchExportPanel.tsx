"use client";

import {
  Activity,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  Server,
  ShieldCheck,
  TableProperties,
} from "lucide-react";
import { useState } from "react";

import type { ResearchView } from "@/app/research/page";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { ProgressBar } from "@/components/ui/ProgressBar";
import type {
  ApiHealthResponse,
  AssistantHealthResponse,
  ReadinessResponse,
  ResearchDatasetDescriptor,
  ResearchDatasetExportResponse,
  ResearchDatasetName,
  ResearchDatasetsResponse,
} from "@/types/api";

interface ResearchExportPanelProps {
  userEmail: string;
  userRole: string;
  initialView: ResearchView;
  initialCatalog: ResearchDatasetsResponse | null;
  forbidden: boolean;
  readiness: ReadinessResponse | null;
  apiHealth: ApiHealthResponse | null;
  assistantHealth: AssistantHealthResponse | null;
}

export function ResearchExportPanel({
  userEmail,
  userRole,
  initialView,
  initialCatalog,
  forbidden,
  readiness,
  apiHealth,
  assistantHealth,
}: ResearchExportPanelProps) {
  const [catalog, setCatalog] = useState<ResearchDatasetsResponse | null>(
    initialCatalog
  );
  const [selectedDataset, setSelectedDataset] =
    useState<ResearchDatasetName>("trials");
  const [preview, setPreview] =
    useState<ResearchDatasetExportResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshCatalog() {
    setErrorMsg(null);
    const res = await fetch("/api/research/datasets");
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      setErrorMsg(err?.error?.message ?? "Unable to refresh datasets.");
      return;
    }
    setCatalog(await res.json());
  }

  async function handlePreview(dataset: ResearchDatasetName) {
    setSelectedDataset(dataset);
    setLoadingPreview(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/research/export/${dataset}?format=json&limit=50`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error?.message ?? "Failed to load preview.");
        setPreview(null);
        return;
      }
      setPreview(json as ResearchDatasetExportResponse);
    } finally {
      setLoadingPreview(false);
    }
  }

  if (forbidden || !catalog) {
    return (
      <Card className="border-sand bg-beige/70">
        <CardContent className="sm:p-8">
          <div className="flex items-start gap-4">
            <Lock className="mt-1 h-7 w-7 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <h1 className="text-2xl font-semibold text-foreground">
                Researcher Access Required (ADR-016)
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Signed in as <strong className="text-foreground">{userEmail}</strong>{" "}
                ({userRole}). De-identified research exports and technical system
                diagnostics are restricted to accounts holding the{" "}
                <strong className="text-foreground">RESEARCHER</strong> or{" "}
                <strong className="text-foreground">ADMIN</strong> role and exclude
                any participant without active{" "}
                <code>RESEARCH_PARTICIPATION</code> consent.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const activeDescriptor: ResearchDatasetDescriptor | undefined =
    catalog.datasets.find((d) => d.dataset === selectedDataset);
  const totalRecords = catalog.datasets.reduce(
    (sum, ds) => sum + ds.record_count,
    0
  );

  return (
    <div className="space-y-6">
      {/* Analytical Header */}
      <Card>
        <CardContent className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Research &amp; Diagnostics Workspace
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
              {initialView === "explorer"
                ? "Dataset Explorer & CSV Export"
                : initialView === "evaluation"
                  ? "AI Grounding & Safety Evaluation"
                  : initialView === "diagnostics"
                    ? "System & Model Diagnostics"
                    : initialView === "settings"
                      ? "Research Governance & Settings"
                      : "De-identified Research Overview"}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Dynamic opt-in filtering, zero PII exposure, and deterministic{" "}
              <code>{catalog.anonymization_scheme}</code> pseudonymization.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-border bg-background px-4 py-2.5 text-sm">
              <div className="text-xs text-muted-foreground">
                Consented Participants
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xl font-semibold text-success">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                {catalog.consented_participant_count}
              </div>
            </div>
            <Button variant="outline" onClick={() => void refreshCatalog()}>
              Refresh Counts
            </Button>
          </div>
        </CardContent>
      </Card>

      {errorMsg && <Notice tone="error">{errorMsg}</Notice>}

      {/* VIEW: OVERVIEW */}
      {initialView === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent>
                <div className="text-xs font-semibold text-muted-foreground">
                  Consented Cohorts
                </div>
                <div className="mt-1 text-2xl font-semibold text-foreground">
                  {catalog.consented_participant_count} participants
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="text-xs font-semibold text-muted-foreground">
                  Exportable Records
                </div>
                <div className="mt-1 text-2xl font-semibold text-foreground">
                  {totalRecords} rows
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="text-xs font-semibold text-muted-foreground">
                  SLM Runtime Status
                </div>
                <div className="mt-1 text-2xl font-semibold text-primary">
                  {assistantHealth
                    ? assistantHealth.healthy
                      ? "Healthy"
                      : "Degraded"
                    : "Unavailable"}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-primary" aria-hidden="true" />
                Real Dataset Volume Distribution
              </CardTitle>
              <CardDescription>
                Actual non-empty row counts per pseudonymized dataset table.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {totalRecords === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No consented participant records have been generated yet.
                </p>
              ) : (
                catalog.datasets.map((ds) => (
                  <ProgressBar
                    key={ds.dataset}
                    label={`${ds.dataset} (${ds.record_count} rows)`}
                    value={ds.record_count}
                    max={Math.max(1, totalRecords)}
                    tone="info"
                    showValue
                  />
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* VIEW: DIAGNOSTICS */}
      {initialView === "diagnostics" && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Server className="h-5 w-5 text-primary" aria-hidden="true" />
                Backend &amp; Infrastructure Health
              </CardTitle>
              <CardDescription>
                Live checks from <code>/health/ready</code> and{" "}
                <code>/api/v1/health</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {apiHealth ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-xs text-muted-foreground">Service</div>
                    <div className="mt-1 font-semibold">{apiHealth.service}</div>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-xs text-muted-foreground">
                      Environment / Version
                    </div>
                    <div className="mt-1 font-semibold">
                      {apiHealth.environment} &middot; v{apiHealth.version}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">
                  API health metadata unavailable.
                </p>
              )}

              {readiness ? (
                <div className="space-y-2 rounded-lg border border-border bg-background p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Readiness Status</span>
                    <Badge
                      tone={readiness.status === "ready" ? "success" : "warning"}
                    >
                      {readiness.status}
                    </Badge>
                  </div>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {Object.entries(readiness.checks).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span className="font-mono">{k}</span>
                        <span className="font-semibold text-foreground">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">
                  Readiness checks unavailable.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Cpu className="h-5 w-5 text-primary" aria-hidden="true" />
                AI Gateway &amp; Model Status
              </CardTitle>
              <CardDescription>
                Live telemetry from <code>/api/v1/assistant/health</code>.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {assistantHealth ? (
                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between rounded-lg border border-border bg-background px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Provider</dt>
                    <dd className="font-semibold font-mono">
                      {assistantHealth.provider}
                    </dd>
                  </div>
                  <div className="flex justify-between rounded-lg border border-border bg-background px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Model</dt>
                    <dd className="font-semibold font-mono text-xs">
                      {assistantHealth.model_version}
                    </dd>
                  </div>
                  <div className="flex justify-between rounded-lg border border-border bg-background px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Compute Device</dt>
                    <dd className="font-semibold font-mono">
                      {assistantHealth.device}
                    </dd>
                  </div>
                  <div className="flex justify-between rounded-lg border border-border bg-background px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Detail</dt>
                    <dd className="font-medium text-xs text-right">
                      {assistantHealth.detail}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Assistant runtime telemetry unavailable.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* VIEW: SETTINGS */}
      {initialView === "settings" && (
        <Card>
          <CardHeader>
            <CardTitle>Researcher Governance</CardTitle>
            <CardDescription>
              De-identification policy and role configuration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg border border-border bg-background p-4">
              <div className="text-xs text-muted-foreground">Active Account</div>
              <div className="mt-1 font-semibold">
                {userEmail} ({userRole})
              </div>
            </div>
            <Notice tone="info">
              Exports exclude free-text personal memories and dialogue transcripts
              and hash participant UUIDs via{" "}
              <code>{catalog.anonymization_scheme}</code>.
            </Notice>
          </CardContent>
        </Card>
      )}

      {/* VIEWS: EXPLORER OR EVALUATION */}
      {(initialView === "explorer" || initialView === "evaluation") && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {catalog.datasets
              .filter((ds) =>
                initialView === "evaluation"
                  ? ds.dataset === "ai_safety" ||
                    ds.dataset === "adaptive_decisions"
                  : true
              )
              .map((ds) => {
                const isSelected = ds.dataset === selectedDataset;
                return (
                  <Card
                    key={ds.dataset}
                    className={
                      isSelected ? "border-primary bg-secondary/20" : undefined
                    }
                  >
                    <CardContent className="flex h-full flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-lg font-semibold text-foreground">
                            <Database
                              className="h-5 w-5 text-primary"
                              aria-hidden="true"
                            />
                            {ds.dataset}
                          </span>
                          <Badge tone="neutral">{ds.record_count} rows</Badge>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">
                          {ds.description}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {ds.columns.map((col) => (
                            <span
                              key={col}
                              className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                            >
                              {col}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-5 flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() => void handlePreview(ds.dataset)}
                        >
                          <TableProperties className="h-4 w-4" aria-hidden="true" />
                          Preview Rows
                        </Button>
                        <a
                          href={`/api/research/export/${ds.dataset}?format=csv&limit=5000`}
                          download={`mindbridge-${ds.dataset}-deidentified.csv`}
                          className="inline-flex min-h-touch-base items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95"
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          Download CSV
                        </a>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
          </div>

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <FileSpreadsheet
                    className="h-5 w-5 text-primary"
                    aria-hidden="true"
                  />
                  De-identified Preview: {selectedDataset}
                </CardTitle>
                <CardDescription>
                  {activeDescriptor?.description ??
                    "Select a dataset to preview rows."}
                </CardDescription>
              </div>
              {preview && (
                <Badge tone="success">
                  {preview.record_count} rows &middot;{" "}
                  {preview.anonymization_scheme}
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              {loadingPreview ? (
                <p className="text-sm text-muted-foreground">
                  Loading de-identified preview...
                </p>
              ) : !preview ? (
                <p className="text-sm text-muted-foreground">
                  Select <strong>Preview Rows</strong> above to inspect
                  pseudonymized records before exporting CSV.
                </p>
              ) : preview.rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No records available for consented participants in{" "}
                  <code>{preview.dataset}</code> yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="min-w-full divide-y divide-border text-left text-xs">
                    <thead className="bg-muted/70">
                      <tr>
                        {preview.columns.map((col) => (
                          <th
                            key={col}
                            className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-foreground"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {preview.rows.map((row, idx) => (
                        <tr key={idx}>
                          {preview.columns.map((col) => (
                            <td
                              key={col}
                              className="whitespace-nowrap px-3 py-2 font-mono text-foreground"
                            >
                              {row[col] === null || row[col] === undefined
                                ? "—"
                                : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
