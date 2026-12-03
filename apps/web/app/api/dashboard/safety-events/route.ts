import { NextResponse } from "next/server";

import { fetchSafetyEvents } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function GET(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(req.url);
  const subjectId = searchParams.get("subject_user_id") ?? undefined;
  const limitParam = Number(searchParams.get("limit") ?? "30");
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 30;
  return relayApiResult(
    await fetchSafetyEvents(auth.token, subjectId, limit),
    200
  );
}
