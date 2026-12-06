import { NextResponse } from "next/server";
import { authorizeRequest } from "@/lib/auth";
import {
  DatabaseConfigError,
  deleteChannel,
  getChannelById,
  updateChannel,
  type ChannelRecord,
} from "@/lib/db";
import { canAccessItem, type PermissionAction } from "@/lib/rbac";
import { validateUpdateChannelPayload } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function authorizeOwnedChannel(
  request: Request,
  context: RouteContext,
  action: PermissionAction,
): Promise<
  | { ok: true; channel: ChannelRecord }
  | { ok: false; response: NextResponse }
> {
  const authResult = await authorizeRequest(request, action);
  if (!authResult.ok) {
    return authResult;
  }

  const { id } = await context.params;
  let channel: ChannelRecord | null;
  try {
    channel = await getChannelById(id);
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return {
      ok: false,
      response: NextResponse.json({ error: detail }, { status }),
    };
  }

  if (!channel) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Channel not found" }, { status: 404 }),
    };
  }

  if (!canAccessItem(authResult.auth.user, channel)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: You can only manage channels in your own workspace" },
        { status: 403 },
      ),
    };
  }

  return { ok: true, channel };
}

export async function GET(request: Request, context: RouteContext) {
  const result = await authorizeOwnedChannel(request, context, "read");
  if (!result.ok) {
    return result.response;
  }
  return NextResponse.json({ channel: result.channel });
}

async function handleUpdate(request: Request, context: RouteContext) {
  const result = await authorizeOwnedChannel(request, context, "update");
  if (!result.ok) {
    return result.response;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const validation = validateUpdateChannelPayload(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const updated = await updateChannel(result.channel.id, validation.data);
    return NextResponse.json({ channel: updated });
  } catch (error) {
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
  const result = await authorizeOwnedChannel(request, context, "delete");
  if (!result.ok) {
    return result.response;
  }

  try {
    await deleteChannel(result.channel.id);
    return NextResponse.json({ deleted: true, id: result.channel.id });
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}
