import { createHash } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DatabaseConfigError, findUserById, toPublicUser, type PublicUser } from "./db";
import { MeakeaAuthError, resolveMeakeaRequestIdentity } from "./meakea";
import { getPermissionsForRole, hasPermission, type PermissionAction, type RolePermissions } from "./rbac";

export const SESSION_COOKIE_NAME = "msd_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

type GlobalSecretState = typeof globalThis & {
  __msdJwtSecret?: Uint8Array;
};

function getSessionSecret(): Uint8Array {
  const globalState = globalThis as GlobalSecretState;
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return new TextEncoder().encode(configured);
  }
  if (!globalState.__msdJwtSecret) {
    // Deterministic dev-only secret derived from cwd so Next workers share the key locally
    const derived = createHash("sha256")
      .update(`management-system-demo:${process.cwd()}:dev-session-secret`)
      .digest();
    globalState.__msdJwtSecret = new Uint8Array(derived);
  }
  return globalState.__msdJwtSecret;
}

export async function createSessionToken(user: PublicUser): Promise<string> {
  return new SignJWT({
    username: user.username,
    role: user.role,
    authProvider: user.authProvider,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSessionSecret());
}

export async function verifySessionToken(token: string): Promise<PublicUser | null> {
  let sub: string | undefined;
  try {
    const { payload } = await jwtVerify(token, getSessionSecret(), {
      algorithms: ["HS256"],
    });
    sub = payload.sub ? String(payload.sub) : undefined;
  } catch {
    return null;
  }

  if (!sub) {
    return null;
  }
  const dbUser = await findUserById(sub);
  return dbUser ? toPublicUser(dbUser) : null;
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  request?: Request,
): void {
  const forwardedProto = request?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isHttps =
    forwardedProto === "https" ||
    request?.url.startsWith("https://") ||
    process.env.FORCE_SECURE_COOKIE === "true";

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(isHttps),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export interface AuthContext {
  user: PublicUser;
  permissions: RolePermissions;
  source: "LOCAL_COOKIE" | "MEAKEA_GATEWAY" | "MEAKEA_SSO_COOKIE";
}

export async function getSessionUserFromCookies(): Promise<PublicUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return verifySessionToken(token);
}

/**
 * Resolves the authenticated caller from either:
 * 1. MEAKEA API Gateway headers / Bearer JWKS token (Client role)
 * 2. Signed HTTP-only session cookie (Local Admin/Staff or MEAKEA SSO Client)
 */
export async function authenticateRequest(request: Request): Promise<
  | { ok: true; auth: AuthContext }
  | { ok: false; response: NextResponse }
> {
  try {
    const meakeaUser = await resolveMeakeaRequestIdentity(request.headers);
    if (meakeaUser) {
      return {
        ok: true,
        auth: {
          user: meakeaUser,
          permissions: getPermissionsForRole(meakeaUser.role),
          source: "MEAKEA_GATEWAY",
        },
      };
    }
  } catch (error) {
    if (error instanceof DatabaseConfigError) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: error.message },
          { status: 503 },
        ),
      };
    }
    if (error instanceof MeakeaAuthError) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: error.message },
          { status: error.status },
        ),
      };
    }
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Blocked: MEAKEA authentication verification failed" },
        { status: 403 },
      ),
    };
  }

  const cookieHeader = request.headers.get("cookie") || "";
  const cookieMatch = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  const token = cookieMatch
    ? decodeURIComponent(cookieMatch.slice(SESSION_COOKIE_NAME.length + 1))
    : "";

  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      ),
    };
  }

  let user: PublicUser | null;
  try {
    user = await verifySessionToken(token);
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return {
      ok: false,
      response: NextResponse.json({ error: detail }, { status }),
    };
  }
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Session expired or invalid" },
        { status: 401 },
      ),
    };
  }

  return {
    ok: true,
    auth: {
      user,
      permissions: getPermissionsForRole(user.role),
      source: user.authProvider === "MEAKEA_SSO" ? "MEAKEA_SSO_COOKIE" : "LOCAL_COOKIE",
    },
  };
}

export async function authorizeRequest(
  request: Request,
  action: PermissionAction,
): Promise<
  | { ok: true; auth: AuthContext }
  | { ok: false; response: NextResponse }
> {
  const authResult = await authenticateRequest(request);
  if (!authResult.ok) {
    return authResult;
  }

  if (!hasPermission(authResult.auth.user.role, action)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Forbidden: Role ${authResult.auth.user.role} is not permitted to ${action} records`,
          role: authResult.auth.user.role,
          requiredAction: action,
        },
        { status: 403 },
      ),
    };
  }

  return authResult;
}
