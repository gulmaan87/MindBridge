import { NextResponse } from "next/server";

import { createRelationship, listRelationships } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function GET(): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  return relayApiResult(await listRelationships(auth.token), 200);
}

export async function POST(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    related_user_id: string;
    relationship_type?: string;
  };
  return relayApiResult(
    await createRelationship(
      auth.token,
      body.related_user_id,
      body.relationship_type ?? "CAREGIVER"
    ),
    201
  );
}
