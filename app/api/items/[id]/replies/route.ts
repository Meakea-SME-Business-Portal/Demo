import { NextResponse } from "next/server";
import { authorizeRequest } from "@/lib/auth";
import {
  createItemReply,
  DatabaseConfigError,
  getItemById,
  listItemReplies,
} from "@/lib/db";
import { canAccessItem } from "@/lib/rbac";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const authResult = await authorizeRequest(request, "read");
  if (!authResult.ok) {
    return authResult.response;
  }

  const { user } = authResult.auth;
  if (user.role === "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Privacy Mode hides client topic notes and replies from Admin" },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  try {
    const item = await getItemById(id);
    if (!item) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    if (!canAccessItem(user, item)) {
      return NextResponse.json(
        { error: "Forbidden: You can only view replies in your own workspace" },
        { status: 403 },
      );
    }

    const replies = await listItemReplies(id);
    return NextResponse.json({ replies });
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}

export async function POST(request: Request, context: RouteContext) {
  const authResult = await authorizeRequest(request, "update");
  if (!authResult.ok) {
    return authResult.response;
  }

  const { user } = authResult.auth;
  const { id } = await context.params;

  let body: { body?: unknown } = {};
  try {
    body = (await request.json()) as { body?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (text.length < 1 || text.length > 1000) {
    return NextResponse.json(
      { error: "Reply body must be between 1 and 1000 characters." },
      { status: 400 },
    );
  }

  try {
    const item = await getItemById(id);
    if (!item) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    if (!canAccessItem(user, item)) {
      return NextResponse.json(
        { error: "Forbidden: You can only reply to topics in your own workspace" },
        { status: 403 },
      );
    }

    const result = await createItemReply(id, text, user);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}
