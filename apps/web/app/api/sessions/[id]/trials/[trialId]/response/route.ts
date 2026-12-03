import { NextResponse } from "next/server";

import { submitGameTrialResponse } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function POST(
  req: Request,
  { params }: { params: { id: string; trialId: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    response: Record<string, unknown>;
    client_response_time_ms: number;
  };
  return relayApiResult(
    await submitGameTrialResponse(
      auth.token,
      params.id,
      params.trialId,
      body
    ),
    200
  );
}
