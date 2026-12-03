import { NextResponse } from "next/server";

import {
  replaceRelationshipPermissions,
  updateRelationshipStatus,
} from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    status: "ACTIVE" | "REJECTED" | "REVOKED";
  };
  return relayApiResult(
    await updateRelationshipStatus(auth.token, params.id, body.status),
    200
  );
}

export async function PUT(
  req: Request,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as { permissions: string[] };
  return relayApiResult(
    await replaceRelationshipPermissions(
      auth.token,
      params.id,
      body.permissions
    ),
    200
  );
}
