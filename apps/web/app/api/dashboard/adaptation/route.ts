import { NextResponse } from "next/server";

import { fetchAdaptationSummary } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function GET(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(req.url);
  const subjectId = searchParams.get("subject_user_id") ?? undefined;
  return relayApiResult(
    await fetchAdaptationSummary(auth.token, subjectId),
    200
  );
}
