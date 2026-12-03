/**
 * Server-only HttpOnly session cookie management.
 *
 * Keeps JWT access and refresh tokens strictly in HttpOnly server-managed
 * cookies rather than browser localStorage (Engineering Rules §6).
 */

import { cookies } from "next/headers";

const ACCESS_COOKIE = "mb_access_token";
const REFRESH_COOKIE = "mb_refresh_token";
const useSecureCookie =
  process.env.COOKIE_SECURE === "true" ||
  (process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false");

export function getAccessToken(): string | undefined {
  return cookies().get(ACCESS_COOKIE)?.value;
}

export function getRefreshToken(): string | undefined {
  return cookies().get(REFRESH_COOKIE)?.value;
}

export function setSessionCookies(
  accessToken: string,
  refreshToken: string,
  expiresInSeconds = 3600
): void {
  const store = cookies();
  store.set(ACCESS_COOKIE, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookie,
    path: "/",
    maxAge: expiresInSeconds,
  });
  store.set(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookie,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearSessionCookies(): void {
  const store = cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}
