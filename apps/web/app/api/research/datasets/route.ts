import { NextResponse } from "next/server";

import { fetchResearchDatasets } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function GET(): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  return relayApiResult(await fetchResearchDatasets(auth.token), 200);
}
