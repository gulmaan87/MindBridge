import { NextResponse } from "next/server";

import { API_INTERNAL_URL } from "@/lib/env";
import {
  clearSessionCookies,
  getAccessToken,
  getRefreshToken,
} from "@/lib/session";

export async function POST(): Promise<NextResponse> {
  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();

  if (accessToken || refreshToken) {
    try {
      await fetch(`${API_INTERNAL_URL}/api/v1/auth/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ refresh_token: refreshToken ?? null }),
        cache: "no-store",
      });
    } catch {
      // Always clear client cookies even if backend revoke call fails transiently
    }
  }

  clearSessionCookies();
  return NextResponse.json({ ok: true }, { status: 200 });
}
