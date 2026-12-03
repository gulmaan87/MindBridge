import { NextResponse } from "next/server";

import { transitionMemory } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

const ALLOWED_ACTIONS = new Set(["verify", "contest", "archive"]);

export async function POST(
  req: Request,
  { params }: { params: { id: string; action: string } }
): Promise<NextResponse> {
  if (!ALLOWED_ACTIONS.has(params.action)) {
    return NextResponse.json(
      { error: { code: "INVALID_ACTION", message: "Unsupported memory action." } },
      { status: 400 }
    );
  }
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return relayApiResult(
    await transitionMemory(
      auth.token,
      params.id,
      params.action as "verify" | "contest" | "archive",
      body
    ),
    200
  );
}
