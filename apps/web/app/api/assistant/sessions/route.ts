import { NextResponse } from "next/server";

import { createAssistantSession } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";
import type { ProfileType } from "@/types/api";

export async function POST(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    user_role: ProfileType;
    subject_user_id?: string;
  };
  return relayApiResult(await createAssistantSession(auth.token, body), 201);
}
