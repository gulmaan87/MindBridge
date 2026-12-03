import { NextResponse } from "next/server";

import { grantConsent, listConsents } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";
import type { ConsentType } from "@/types/api";

export async function GET(): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  return relayApiResult(await listConsents(auth.token), 200);
}

export async function POST(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as { consent_type: ConsentType };
  return relayApiResult(await grantConsent(auth.token, body.consent_type), 201);
}
