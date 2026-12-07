import { NextResponse } from "next/server";

import { refreshAuthSession } from "@/lib/api-client";
import {
  clearSessionCookies,
  getRefreshToken,
  setSessionCookies,
} from "@/lib/session";

export async function POST(): Promise<NextResponse> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    return NextResponse.json(
      { error: { code: "NO_REFRESH_TOKEN", message: "No active session to refresh." } },
      { status: 401 }
    );
  }

  const res = await refreshAuthSession(refreshToken);
  if (!res.ok) {
    clearSessionCookies();
    return NextResponse.json({ error: res.error }, { status: res.status ?? 401 });
  }

  setSessionCookies(
    res.data.access_token,
    res.data.refresh_token,
    res.data.expires_in
  );
  return NextResponse.json({ ok: true, expires_in: res.data.expires_in });
}
