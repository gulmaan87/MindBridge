/**
 * Shared BFF Route Handler helpers for forwarding authenticated requests to FastAPI.
 */

import { NextResponse } from "next/server";

import { getAccessToken } from "@/lib/session";
import type { ApiResult } from "@/types/api";

export function requireAuthToken():
  | { token: string }
  | { response: NextResponse } {
  const token = getAccessToken();
  if (!token) {
    return {
      response: NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please sign in first." } },
        { status: 401 }
      ),
    };
  }
  return { token };
}

export function relayApiResult<T>(
  result: ApiResult<T>,
  successStatus = 200
): NextResponse {
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status ?? 400 }
    );
  }
  return NextResponse.json(result.data, { status: successStatus });
}
