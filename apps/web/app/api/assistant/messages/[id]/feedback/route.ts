import { NextResponse } from "next/server";

import { submitAssistantFeedback } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function POST(
  req: Request,
  context: { params: { id: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;

  let body: { helpful?: boolean };
  try {
    body = (await req.json()) as { helpful?: boolean };
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Invalid JSON body." } },
      { status: 400 }
    );
  }
  if (typeof body?.helpful !== "boolean") {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "`helpful` boolean is required." } },
      { status: 400 }
    );
  }

  return relayApiResult(
    await submitAssistantFeedback(auth.token, context.params.id, body.helpful),
    200
  );
}
