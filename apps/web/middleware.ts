import { NextResponse, type NextRequest } from "next/server";

const ACCESS_COOKIE = "mb_access_token";
const REFRESH_COOKIE = "mb_refresh_token";

function decodeJwtExpSeconds(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

function needsSilentRefresh(accessToken: string | undefined): boolean {
  if (!accessToken) return true;
  const exp = decodeJwtExpSeconds(accessToken);
  if (!exp) return true;
  const nowSeconds = Math.floor(Date.now() / 1000);
  // Refresh if expired or within 2 minutes of expiry
  return exp - nowSeconds <= 120;
}

function buildUpdatedCookieHeader(
  rawCookieHeader: string | null,
  updates: Record<string, string>
): string {
  const map = new Map<string, string>();
  if (rawCookieHeader) {
    for (const piece of rawCookieHeader.split(";")) {
      const idx = piece.indexOf("=");
      if (idx > 0) {
        const k = piece.slice(0, idx).trim();
        const v = piece.slice(idx + 1).trim();
        if (k) map.set(k, v);
      }
    }
  }
  for (const [k, v] of Object.entries(updates)) {
    map.set(k, v);
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

export async function middleware(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  if (!refreshToken || !needsSilentRefresh(accessToken)) {
    return NextResponse.next();
  }

  const apiBase =
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:8000";
  const useSecureCookie =
    process.env.COOKIE_SECURE === "true" ||
    (process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false");

  try {
    const res = await fetch(`${apiBase}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });

    if (!res.ok) {
      const next = NextResponse.next();
      if (res.status === 401) {
        next.cookies.delete(ACCESS_COOKIE);
        next.cookies.delete(REFRESH_COOKIE);
      }
      return next;
    }

    const tokens = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in?: number;
    };

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(
      "cookie",
      buildUpdatedCookieHeader(request.headers.get("cookie"), {
        [ACCESS_COOKIE]: tokens.access_token,
        [REFRESH_COOKIE]: tokens.refresh_token,
      })
    );

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });

    response.cookies.set(ACCESS_COOKIE, tokens.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: useSecureCookie,
      path: "/",
      maxAge: tokens.expires_in ?? 3600,
    });
    response.cookies.set(REFRESH_COOKIE, tokens.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: useSecureCookie,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    "/elder/:path*",
    "/games/:path*",
    "/caregiver/:path*",
    "/research/:path*",
    "/api/memories/:path*",
    "/api/consents/:path*",
    "/api/relationships/:path*",
    "/api/assistant/:path*",
    "/api/sessions/:path*",
    "/api/dashboard/:path*",
    "/api/player-model/:path*",
    "/api/research/:path*",
  ],
};
