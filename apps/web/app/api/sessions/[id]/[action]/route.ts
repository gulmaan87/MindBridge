import { NextResponse } from "next/server";

import {
  completeGameSession,
  createGameTrial,
  transitionGameSession,
} from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function POST(
  _req: Request,
  { params }: { params: { id: string; action: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;

  const { id, action } = params;
  if (action === "complete") {
    return relayApiResult(await completeGameSession(auth.token, id), 200);
  }
  if (action === "trials") {
    return relayApiResult(await createGameTrial(auth.token, id), 200);
  }
  if (
    action === "start" ||
    action === "pause" ||
    action === "resume" ||
    action === "abandon"
  ) {
    return relayApiResult(
      await transitionGameSession(auth.token, id, action),
      200
    );
  }

  return NextResponse.json(
    { error: { code: "INVALID_ACTION", message: "Unsupported session action." } },
    { status: 400 }
  );
}
