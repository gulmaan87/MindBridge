import { NextResponse } from "next/server";

import { createMemory, listMemories } from "@/lib/api-client";
import { relayApiResult, requireAuthToken } from "@/lib/bff";

export async function GET(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(req.url);
  const owner_user_id = searchParams.get("owner_user_id") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  return relayApiResult(
    await listMemories(auth.token, { owner_user_id, status, page_size: 50 }),
    200
  );
}

export async function POST(req: Request): Promise<NextResponse> {
  const auth = requireAuthToken();
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as {
    content: string;
    memory_type: string;
    title?: string;
    owner_user_id?: string;
  };
  return relayApiResult(await createMemory(auth.token, body), 201);
}
