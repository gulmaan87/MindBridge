import { NextResponse } from "next/server";

import { fetchResearchExport } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";
import { API_INTERNAL_URL } from "@/lib/env";
import type { ResearchDatasetName } from "@/types/api";

const ALLOWED_DATASETS = new Set<ResearchDatasetName>([
  "trials",
  "sessions",
  "adaptive_decisions",
  "ai_safety",
]);

export async function GET(
  req: Request,
  context: { params: { dataset: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;

  const dataset = context.params.dataset as ResearchDatasetName;
  if (!ALLOWED_DATASETS.has(dataset)) {
    return NextResponse.json(
      { error: { code: "UNKNOWN_DATASET", message: "Invalid dataset name." } },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") === "csv" ? "csv" : "json";
  const limitParam = Number(searchParams.get("limit") ?? "500");
  const limit =
    Number.isFinite(limitParam) && limitParam >= 1 && limitParam <= 5000
      ? limitParam
      : 500;

  if (format === "csv") {
    const upstream = await fetch(
      `${API_INTERNAL_URL}/api/v1/research/export/${encodeURIComponent(dataset)}?format=csv&limit=${limit}`,
      {
        headers: { Authorization: `Bearer ${auth.token}` },
        cache: "no-store",
      }
    );
    if (!upstream.ok) {
      const text = await upstream.text();
      return new NextResponse(text, {
        status: upstream.status,
        headers: {
          "Content-Type":
            upstream.headers.get("Content-Type") ?? "application/json",
        },
      });
    }
    const csvText = await upstream.text();
    return new NextResponse(csvText, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="mindbridge-${dataset}-deidentified.csv"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return relayApiResult(
    await fetchResearchExport(auth.token, dataset, limit),
    200
  );
}
