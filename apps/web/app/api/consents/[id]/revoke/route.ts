import { NextResponse } from "next/server";

import { revokeConsent } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function POST(
  _req: Request,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  return relayApiResult(await revokeConsent(auth.token, params.id), 200);
}
