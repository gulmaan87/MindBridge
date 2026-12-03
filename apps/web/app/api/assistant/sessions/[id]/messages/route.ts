import { NextResponse } from "next/server";

import { sendAssistantMessage } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    message: string;
    max_retrieved_memories?: number;
  };
  return relayApiResult(
    await sendAssistantMessage(auth.token, params.id, body),
    200
  );
}
