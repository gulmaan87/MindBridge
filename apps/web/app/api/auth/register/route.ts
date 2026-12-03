import { NextResponse } from "next/server";

import { registerUser } from "@/lib/api-client";
import { setSessionCookies } from "@/lib/session";
import type { ProfileType } from "@/types/api";

export async function POST(req: Request): Promise<NextResponse> {
  let body: {
    email?: string;
    password?: string;
    display_name?: string;
    profile_type?: ProfileType;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Invalid JSON request body." } },
      { status: 400 }
    );
  }
  if (!body?.email || !body?.password || !body?.display_name || !body?.profile_type) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "All registration fields are required.",
        },
      },
      { status: 400 }
    );
  }

  const res = await registerUser({
    email: body.email,
    password: body.password,
    display_name: body.display_name,
    profile_type: body.profile_type,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status ?? 400 });
  }
  setSessionCookies(
    res.data.access_token,
    res.data.refresh_token,
    res.data.expires_in
  );
  return NextResponse.json({ user: res.data.user }, { status: 201 });
}
