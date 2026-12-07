import { NextResponse } from "next/server";

import { caregiverCreatePatient } from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export async function POST(req: Request): Promise<NextResponse> {
  const token = getAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
      { status: 401 }
    );
  }

  let body: {
    display_name?: string;
    profile_type?: "ELDER" | "CHILD";
    relationship_type?: "CAREGIVER" | "PARENT" | "GUARDIAN";
    grant_default_consents?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Invalid JSON request body." } },
      { status: 400 }
    );
  }

  if (!body.display_name?.trim()) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Patient name is required." } },
      { status: 400 }
    );
  }

  const res = await caregiverCreatePatient(token, {
    display_name: body.display_name.trim(),
    profile_type: body.profile_type ?? "ELDER",
    relationship_type: body.relationship_type ?? "CAREGIVER",
    grant_default_consents: body.grant_default_consents ?? true,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status ?? 400 });
  }
  return NextResponse.json(res.data, { status: 201 });
}
