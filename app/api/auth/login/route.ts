import { NextResponse } from "next/server";
import { attachSessionCookie, createSessionToken } from "@/lib/auth";
import { DatabaseConfigError, findUserByUsername, toPublicUser } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { getPermissionsForRole } from "@/lib/rbac";

export async function POST(request: Request) {
  let body: { username?: unknown; password?: unknown } = {};
  try {
    body = (await request.json()) as { username?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!username || !password) {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 },
    );
  }

  let user;
  try {
    user = await findUserByUsername(username);
  } catch (error) {
    if (error instanceof DatabaseConfigError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status: 500 });
  }

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 },
    );
  }

  const publicUser = toPublicUser(user);
  const token = await createSessionToken(publicUser);
  const response = NextResponse.json({
    user: publicUser,
    permissions: getPermissionsForRole(publicUser.role),
    source: "LOCAL_COOKIE",
  });

  attachSessionCookie(response, token, request);
  return response;
}
