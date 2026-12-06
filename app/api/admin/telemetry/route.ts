import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { DatabaseConfigError, getAdminTelemetry } from "@/lib/db";

export async function GET(request: Request) {
  const authResult = await authenticateRequest(request);
  if (!authResult.ok) {
    return authResult.response;
  }

  if (authResult.auth.user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Admin telemetry is restricted to Tenant Admin" },
      { status: 403 },
    );
  }

  try {
    const telemetry = await getAdminTelemetry();
    return NextResponse.json(telemetry);
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}
