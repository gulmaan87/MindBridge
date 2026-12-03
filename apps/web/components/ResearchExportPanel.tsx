"use client";

import {
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  TableProperties,
} from "lucide-react";
import { useState } from "react";

import type {
  ResearchDatasetDescriptor,
  ResearchDatasetExportResponse,
  ResearchDatasetName,
  ResearchDatasetsResponse,
} from "@/types/api";

interface ResearchExportPanelProps {
  userEmail: string;
  userRole: string;
  initialCatalog: ResearchDatasetsResponse | null;
  forbidden: boolean;
}

export function ResearchExportPanel({
  userEmail,
  userRole,
  initialCatalog,
  forbidden,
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
      <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-8 shadow-sm">
        <div className="flex items-start gap-4">
          <Lock className="mt-1 h-7 w-7 shrink-0 text-amber-800" />
          <div>
            <h1 className="text-2xl font-extrabold text-amber-950">
              Researcher Access Required (ADR-016)
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-amber-900">
              Signed in as <strong>{userEmail}</strong> ({userRole}). De-identified
              research CSV exports are strictly restricted to accounts holding the{" "}
              <strong>RESEARCHER</strong> or <strong>ADMIN</strong> RBAC role, and
              include only participants with active{" "}
              <code>RESEARCH_PARTICIPATION</code> consent.
            </p>
            <p className="mt-3 text-xs text-amber-800">
              Sign out and register or sign in with a Researcher account to preview
              and export pseudonymized cognitive and AI safety datasets.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const activeDescriptor: ResearchDatasetDescriptor | undefined =
    catalog.datasets.find((d) => d.dataset === selectedDataset);

  return (
    <div className="space-y-8">
      {/* Banner */}
      <section className="rounded-2xl border-2 border-primary/20 bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-primary">
              ADR-016 De-identified Research Pipeline
            </p>
            <h1 className="mt-1 text-3xl font-extrabold text-foreground">
              Privacy-Preserving Research Export
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Exports exclude non-consented users dynamically, strip all PII and
              free-text memories/conversations, and replace raw UUIDs with
              deterministic <code>{catalog.anonymization_scheme}</code> pseudonyms.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="rounded-xl border border-border bg-background px-4 py-3 text-sm">
              <div className="text-xs font-semibold text-muted-foreground">
                Consented Participants
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xl font-extrabold text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
                {catalog.consented_participant_count}
              </div>
            </div>
            <button
              type="button"
              onClick={refreshCatalog}
              className="min-h-touch-elder rounded-xl border border-border bg-background px-4 text-sm font-semibold hover:bg-secondary"
            >
              Refresh Counts
            </button>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm font-medium text-destructive"
        >
          {errorMsg}
        </div>
      )}

      {/* Dataset Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {catalog.datasets.map((ds) => {
          const isSelected = ds.dataset === selectedDataset;
          return (
            <div
              key={ds.dataset}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm transition ${
                isSelected
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-lg font-bold text-foreground">
                    <Database className="h-5 w-5 text-primary" />
                    {ds.dataset}
                  </span>
                  <span className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-bold text-foreground">
                    {ds.record_count} rows
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {ds.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {ds.columns.map((col) => (
                    <span
                      key={col}
                      className="rounded bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground ring-1 ring-border"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handlePreview(ds.dataset)}
                  className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary"
                >
                  <TableProperties className="h-4 w-4" />
                  Preview Rows
                </button>
                <a
                  href={`/api/research/export/${ds.dataset}?format=csv&limit=5000`}
                  download={`mindbridge-${ds.dataset}-deidentified.csv`}
                  className="inline-flex min-h-touch-elder items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95"
                >
                  <Download className="h-4 w-4" />
                  Download CSV
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {/* Preview Table */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              De-identified Preview: {selectedDataset}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeDescriptor?.description ?? "Select a dataset to preview rows."}
            </p>
          </div>
          {preview && (
            <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
              Showing {preview.record_count} rows · {preview.anonymization_scheme}
            </span>
          )}
        </div>

        {loadingPreview ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Loading de-identified preview…
          </p>
        ) : !preview ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Click <strong>Preview Rows</strong> on any dataset above to inspect
            HMAC-pseudonymized records before exporting CSV.
          </p>
        ) : preview.rows.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No records available for consented participants in{" "}
            <code>{preview.dataset}</code> yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="min-w-full divide-y divide-border text-left text-xs">
              <thead className="bg-secondary/60">
                <tr>
                  {preview.columns.map((col) => (
                    <th
                      key={col}
                      className="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-foreground"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background">
                {preview.rows.map((row, idx) => (
                  <tr key={idx}>
                    {preview.columns.map((col) => (
                      <td
                        key={col}
                        className="whitespace-nowrap px-3 py-2 font-mono text-muted-foreground"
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
      </section>
    </div>
  );
}
