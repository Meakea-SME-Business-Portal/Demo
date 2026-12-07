import { NextResponse } from "next/server";
import { authorizeRequest } from "@/lib/auth";
import {
  createItem,
  DatabaseConfigError,
  listItems,
  WorkspaceConstraintError,
} from "@/lib/db";
import { validateCreateItemPayload } from "@/lib/validation";

export async function GET(request: Request) {
  const authResult = await authorizeRequest(request, "read");
  if (!authResult.ok) {
    return authResult.response;
  }

  const { user } = authResult.auth;
  const url = new URL(request.url);

  try {
    const items = await listItems({
      q: url.searchParams.get("q") || undefined,
      category: url.searchParams.get("category") || undefined,
      status: url.searchParams.get("status") || undefined,
      channelId: url.searchParams.get("channelId") || undefined,
      ownerUserId: user.id,
    });

    return NextResponse.json({
      items,
      user,
      permissions: authResult.auth.permissions,
      source: authResult.auth.source,
    });
  } catch (error) {
    if (error instanceof DatabaseConfigError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authResult = await authorizeRequest(request, "create");
  if (!authResult.ok) {
    return authResult.response;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const { user } = authResult.auth;
  const validation = validateCreateItemPayload(body, user.username);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const created = await createItem(validation.data, user);
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (error) {
    if (error instanceof WorkspaceConstraintError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof DatabaseConfigError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
