import { NextResponse } from "next/server";
import { authorizeRequest } from "@/lib/auth";
import {
  DatabaseConfigError,
  deleteItem,
  getItemById,
  updateItem,
  WorkspaceConstraintError,
  type ManagementItem,
} from "@/lib/db";
import { canAccessItem, type PermissionAction } from "@/lib/rbac";
import { validateUpdateItemPayload } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function authorizeOwnedItem(
  request: Request,
  context: RouteContext,
  action: PermissionAction,
): Promise<
  | { ok: true; item: ManagementItem; user: { id: string; username: string; role: "ADMIN" | "CLIENT" } }
  | { ok: false; response: NextResponse }
> {
  const authResult = await authorizeRequest(request, action);
  if (!authResult.ok) {
    return authResult;
  }

  const { id } = await context.params;
  let item: ManagementItem | null;
  try {
    item = await getItemById(id);
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return {
      ok: false,
      response: NextResponse.json({ error: detail }, { status }),
    };
  }

  if (!item) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Record not found" }, { status: 404 }),
    };
  }

  if (!canAccessItem(authResult.auth.user, item)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: You can only manage records in your own workspace" },
        { status: 403 },
      ),
    };
  }

  return { ok: true, item, user: authResult.auth.user };
}

export async function GET(request: Request, context: RouteContext) {
  const result = await authorizeOwnedItem(request, context, "read");
  if (!result.ok) {
    return result.response;
  }

  return NextResponse.json({ item: result.item });
}

async function handleUpdate(request: Request, context: RouteContext) {
  const result = await authorizeOwnedItem(request, context, "update");
  if (!result.ok) {
    return result.response;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const validation = validateUpdateItemPayload(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const updated = await updateItem(result.item.id, validation.data, result.user);
    return NextResponse.json({ item: updated });
  } catch (error) {
    if (error instanceof WorkspaceConstraintError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}

export async function PUT(request: Request, context: RouteContext) {
  return handleUpdate(request, context);
}

export async function PATCH(request: Request, context: RouteContext) {
  return handleUpdate(request, context);
}

export async function DELETE(request: Request, context: RouteContext) {
  const result = await authorizeOwnedItem(request, context, "delete");
  if (!result.ok) {
    return result.response;
  }

  try {
    await deleteItem(result.item.id);
    return NextResponse.json({ deleted: true, id: result.item.id });
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}
