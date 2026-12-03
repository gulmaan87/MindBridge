import { NextResponse } from "next/server";

import { listGames } from "@/lib/api-client";
import { relayApiResult } from "@/lib/bff";

export async function GET(): Promise<NextResponse> {
  return relayApiResult(await listGames(), 200);
}
