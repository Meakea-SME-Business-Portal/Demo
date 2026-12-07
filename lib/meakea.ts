import { createRemoteJWKSet, jwtVerify } from "jose";
import { toPublicUser, upsertMeakeaClientUser, type PublicUser } from "./db";

export interface MeakeaConfig {
  gatewayUrl: string;
  tenantAppKeyConfigured: boolean;
  appId: string;
  trustGatewayHeaders: boolean;
  jwksUrl: string;
  ssoExchangeUrl: string;
}

export function getMeakeaConfig(): MeakeaConfig {
  const gatewayUrl = (process.env.MEAKEA_GATEWAY_URL || "https://sit-meakea.site").replace(
    /\/+$/,
    "",
  );
  return {
    gatewayUrl,
    tenantAppKeyConfigured: Boolean(process.env.MEAKEA_TENANT_APP_KEY?.trim()),
    appId: process.env.MEAKEA_APP_ID?.trim() || "management-system-demo",
    trustGatewayHeaders: process.env.MEAKEA_TRUST_GATEWAY_HEADERS !== "false",
    jwksUrl: `${gatewayUrl}/.well-known/jwks.json`,
    ssoExchangeUrl: `${gatewayUrl}/api/v1/auth/sso/exchange`,
  };
}

let cachedJwksUrl: string | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteJwks(jwksUrl: string): ReturnType<typeof createRemoteJWKSet> {
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
    cachedJwksUrl = jwksUrl;
  }
  return cachedJwks;
}

export class MeakeaAuthError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface SsoExchangePayload {
  valid?: boolean;
  userId?: string;
  email?: string;
  username?: string;
  userType?: string;
  clientRole?: string;
  roles?: string[];
  message?: string;
  error?: string;
  data?: SsoExchangePayload;
}

/**
 * MEAKEA Collaboration Steps 2 & 3:
 * Exchanges single-use ?code=...&appId=... via MEAKEA Gateway /api/v1/auth/sso/exchange
 * and maps a verified CLIENT user into the local Supabase database.
 */
export async function exchangeMeakeaSsoCode(
  code: string,
  appId?: string | null,
): Promise<{ user: PublicUser; appId: string }> {
  const trimmedCode = code.trim();
  if (!trimmedCode) {
    throw new MeakeaAuthError("Missing MEAKEA SSO launch code", 400);
  }

  const config = getMeakeaConfig();
  const tenantAppKey = process.env.MEAKEA_TENANT_APP_KEY?.trim();
  const explicitAppId = appId?.trim() || process.env.MEAKEA_APP_ID?.trim() || "";
  const targetAppId = explicitAppId || config.appId;

  const requestHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (tenantAppKey) {
    requestHeaders["X-Tenant-App-Key"] = tenantAppKey;
  }

  const requestBody: { code: string; appId?: string } = { code: trimmedCode };
  if (appId?.trim()) {
    requestBody.appId = appId.trim();
  }

  let response: Response;
  try {
    response = await fetch(config.ssoExchangeUrl, {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify(requestBody),
      cache: "no-store",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Network error";
    throw new MeakeaAuthError(`Failed to reach MEAKEA SSO exchange endpoint: ${detail}`, 502);
  }

  let rawData: SsoExchangePayload = {};
  try {
    rawData = (await response.json()) as SsoExchangePayload;
  } catch {
    rawData = {};
  }
  const data: SsoExchangePayload =
    rawData && typeof rawData.data === "object" && rawData.data !== null
      ? { ...rawData, ...rawData.data }
      : rawData;

  if (!response.ok) {
    const reason = data.message || data.error || `MEAKEA returned HTTP ${response.status}`;
    throw new MeakeaAuthError(
      `Blocked: MEAKEA SSO verification failed (${reason})`,
      response.status === 401 || response.status === 403 ? 403 : response.status,
    );
  }

  const normalizedRoles = Array.isArray(data.roles)
    ? data.roles.map((r) => String(r).trim().toUpperCase())
    : [];
  const isClient =
    data.clientRole?.trim().toUpperCase() === "CLIENT" ||
    data.userType?.trim().toUpperCase() === "CLIENT" ||
    normalizedRoles.includes("CLIENT");

  if (!data.valid || !data.userId || !isClient) {
    throw new MeakeaAuthError(
      "Blocked: Only verified MEAKEA CLIENT accounts can access this app via SSO",
      403,
    );
  }

  const user = await upsertMeakeaClientUser({
    verified: true,
    userId: String(data.userId),
    email: data.email ? String(data.email) : undefined,
    username: data.username ? String(data.username) : undefined,
    clientRole: "CLIENT",
  });

  return { user: toPublicUser(user), appId: targetAppId };
}

/**
 * MEAKEA Collaboration Step 4:
 * Verifies Gateway-injected X-Meakea-* headers or optional RS256 Bearer JWT via JWKS.
 */
export async function resolveMeakeaRequestIdentity(
  headers: Headers,
): Promise<PublicUser | null> {
  const config = getMeakeaConfig();

  const hasGatewayHeaders =
    headers.has("x-meakea-verified") ||
    headers.has("x-meakea-user-id") ||
    headers.has("x-meakea-client-role");

  if (hasGatewayHeaders) {
    if (!config.trustGatewayHeaders) {
      throw new MeakeaAuthError(
        "Blocked: Direct X-Meakea-* gateway headers are disabled",
        403,
      );
    }

    const verified = headers.get("x-meakea-verified")?.trim().toLowerCase() === "true";
    const userId = headers.get("x-meakea-user-id")?.trim() || "";
    const email = headers.get("x-meakea-email")?.trim() || undefined;
    const username = headers.get("x-meakea-username")?.trim() || undefined;
    const rawClientRole = headers.get("x-meakea-client-role")?.trim().toUpperCase() || "";
    const rawRoles = (headers.get("x-meakea-roles") || "")
      .split(",")
      .map((r) => r.trim().toUpperCase())
      .filter(Boolean);
    const isClient = rawClientRole === "CLIENT" || (!rawClientRole && rawRoles.includes("CLIENT"));

    if (!verified || !userId || !isClient) {
      throw new MeakeaAuthError(
        "Blocked: Valid verified MEAKEA CLIENT gateway headers required",
        403,
      );
    }

    const user = await upsertMeakeaClientUser({
      verified: true,
      userId,
      email,
      username,
      clientRole: "CLIENT",
      authProvider: "MEAKEA_GATEWAY",
    });
    return toPublicUser(user);
  }

  const authHeader = headers.get("authorization");
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      throw new MeakeaAuthError("Blocked: Empty Bearer token", 401);
    }

    let verifiedIdentity: {
      userId: string;
      email?: string;
      username?: string;
    };

    try {
      const jwks = getRemoteJwks(config.jwksUrl);
      const { payload } = await jwtVerify(token, jwks, { algorithms: ["RS256"] });
      const userId = payload.sub ? String(payload.sub) : "";
      const roles = Array.isArray(payload.roles) ? payload.roles.map(String) : [];
      const clientRole =
        payload.clientRole === "CLIENT" || roles.includes("CLIENT") ? "CLIENT" : "";

      if (!userId || clientRole !== "CLIENT") {
        throw new MeakeaAuthError(
          "Blocked: MEAKEA token does not carry CLIENT role",
          403,
        );
      }

      verifiedIdentity = {
        userId,
        email: payload.email ? String(payload.email) : undefined,
        username:
          typeof payload.username === "string"
            ? payload.username
            : typeof payload.preferred_username === "string"
              ? payload.preferred_username
              : undefined,
      };
    } catch (error) {
      if (error instanceof MeakeaAuthError) {
        throw error;
      }
      throw new MeakeaAuthError("Blocked: Invalid or untrusted MEAKEA JWT token", 403);
    }

    const user = await upsertMeakeaClientUser({
      verified: true,
      userId: verifiedIdentity.userId,
      email: verifiedIdentity.email,
      username: verifiedIdentity.username,
      clientRole: "CLIENT",
    });
    return toPublicUser(user);
  }

  return null;
}
