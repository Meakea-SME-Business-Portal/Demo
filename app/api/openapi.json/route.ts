import { NextResponse } from "next/server";
import { buildOpenApiSpec } from "@/lib/openapi";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = process.env.APP_BASE_URL?.trim() || url.origin;
  const spec = buildOpenApiSpec(origin);

  return NextResponse.json(spec, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
