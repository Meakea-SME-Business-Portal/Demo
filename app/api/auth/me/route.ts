import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { getMeakeaConfig } from "@/lib/meakea";

export async function GET(request: Request) {
  const authResult = await authenticateRequest(request);
  if (!authResult.ok) {
    return authResult.response;
  }

  return NextResponse.json({
    ...authResult.auth,
    meakea: getMeakeaConfig(),
  });
}
