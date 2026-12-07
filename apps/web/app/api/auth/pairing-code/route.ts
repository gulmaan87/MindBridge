import { NextResponse } from "next/server";

import { createPairingCode } from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export async function POST(req: Request): Promise<NextResponse> {
  const token = getAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
      { status: 401 }
    );
  }

  let body: { subject_user_id?: string };
  try {
    body = (await req.json()) as { subject_user_id?: string };
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Invalid JSON request body." } },
      { status: 400 }
    );
  }

  if (!body.subject_user_id) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "subject_user_id is required." } },
      { status: 400 }
    );
  }

  const res = await createPairingCode(token, body.subject_user_id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status ?? 400 });
  }
  return NextResponse.json(res.data, { status: 201 });
}
