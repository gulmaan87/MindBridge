import { NextResponse } from "next/server";

import { createGameSession, listGameSessions } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function GET(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(req.url);
  const subjectId = searchParams.get("subject_user_id") ?? undefined;
  return relayApiResult(await listGameSessions(auth.token, subjectId), 200);
}

export async function POST(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    game_id: string;
    idempotency_key?: string;
  };
  return relayApiResult(
    await createGameSession(auth.token, body.game_id, body.idempotency_key),
    201
  );
}
