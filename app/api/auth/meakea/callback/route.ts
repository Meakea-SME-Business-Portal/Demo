import { NextResponse } from "next/server";
import { attachSessionCookie, createSessionToken } from "@/lib/auth";
import { exchangeMeakeaSsoCode, MeakeaAuthError } from "@/lib/meakea";
import { getPermissionsForRole } from "@/lib/rbac";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const appId = url.searchParams.get("appId");
  const wantsJson =
    url.searchParams.get("format") === "json" ||
    (request.headers.get("accept") || "").includes("application/json");

  if (!code.trim()) {
    if (wantsJson) {
      return NextResponse.json({ error: "Missing MEAKEA SSO code" }, { status: 400 });
    }
    const redirectUrl = new URL("/", url.origin);
    redirectUrl.searchParams.set("ssoError", "Missing MEAKEA SSO launch code.");
    return NextResponse.redirect(redirectUrl);
  }

  try {
    const result = await exchangeMeakeaSsoCode(code, appId);
    const token = await createSessionToken(result.user);

    if (wantsJson) {
      const response = NextResponse.json({
        user: result.user,
        permissions: getPermissionsForRole(result.user.role),
        appId: result.appId,
        source: "MEAKEA_SSO_COOKIE",
      });
      attachSessionCookie(response, token, request);
      return response;
    }

    const redirectUrl = new URL("/", url.origin);
    const response = NextResponse.redirect(redirectUrl);
    attachSessionCookie(response, token, request);
    return response;
  } catch (error) {
    const status = error instanceof MeakeaAuthError ? error.status : 403;
    const message =
      error instanceof Error ? error.message : "Blocked: MEAKEA SSO verification failed";

    if (wantsJson) {
      return NextResponse.json({ error: message }, { status });
    }

    const redirectUrl = new URL("/", url.origin);
    redirectUrl.searchParams.set("ssoError", message);
    return NextResponse.redirect(redirectUrl);
  }
}
