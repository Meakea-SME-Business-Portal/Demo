import { NextResponse } from "next/server";
import { buildOpenApiSpec } from "@/lib/openapi";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestOrigin =
    url.hostname === "localhost" || url.hostname === "127.0.0.1"
      ? undefined
      : url.origin;
  const origin = process.env.APP_BASE_URL?.trim() || requestOrigin;
  const spec = buildOpenApiSpec(origin);

  return NextResponse.json(spec, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
