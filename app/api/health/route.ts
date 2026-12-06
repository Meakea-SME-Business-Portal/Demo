import { NextResponse } from "next/server";
import { ensureDbReady, isSupabaseConfigured } from "@/lib/db";
import { getMeakeaConfig } from "@/lib/meakea";

export async function GET() {
  const meakea = getMeakeaConfig();
  const configured = isSupabaseConfigured();

  let dbReady = false;
  let dbError: string | null = null;

  if (configured) {
    try {
      await ensureDbReady();
      dbReady = true;
    } catch (error) {
      dbError = error instanceof Error ? error.message : "Database initialization failed";
    }
  } else {
    dbError = "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env";
  }

  return NextResponse.json({
    status: "ok",
    service: "management-system-demo",
    timestamp: new Date().toISOString(),
    database: {
      provider: "supabase",
      configured,
      ready: dbReady,
      error: dbError,
    },
    meakea: {
      gatewayUrl: meakea.gatewayUrl,
      appId: meakea.appId,
      tenantAppKeyConfigured: meakea.tenantAppKeyConfigured,
    },
  });
}
