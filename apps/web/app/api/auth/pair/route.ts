import { NextResponse } from "next/server";

import { pairDeviceWithCode } from "@/lib/api-client";
import { setSessionCookies } from "@/lib/session";

export async function POST(req: Request): Promise<NextResponse> {
  let body: { pairing_code?: string };
  try {
    body = (await req.json()) as { pairing_code?: string };
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Invalid JSON request body." } },
      { status: 400 }
    );
  }

  const cleanCode = (body.pairing_code ?? "").replace(/\D/g, "");
  if (cleanCode.length !== 6) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Please enter the 6-digit family pairing code.",
        },
      },
      { status: 400 }
    );
  }

  const res = await pairDeviceWithCode(cleanCode);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status ?? 401 });
  }

  setSessionCookies(
    res.data.access_token,
    res.data.refresh_token,
    res.data.expires_in
  );
  return NextResponse.json({ user: res.data.user }, { status: 200 });
}
