import { NextResponse } from "next/server";

import { retrieveMemories } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function POST(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    query: string;
    subject_user_id?: string;
    max_results?: number;
  };
  return relayApiResult(await retrieveMemories(auth.token, body), 200);
}
