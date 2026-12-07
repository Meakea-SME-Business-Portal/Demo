import { NextResponse } from "next/server";
import { authorizeRequest } from "@/lib/auth";
import {
  createChannel,
  DatabaseConfigError,
  listChannels,
  WorkspaceConstraintError,
} from "@/lib/db";
import { validateCreateChannelPayload } from "@/lib/validation";

export async function GET(request: Request) {
  const authResult = await authorizeRequest(request, "read");
  if (!authResult.ok) {
    return authResult.response;
  }

  const { user } = authResult.auth;
  try {
    const channels = await listChannels({ ownerUserId: user.id });
    return NextResponse.json({ channels });
  } catch (error) {
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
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

  const validation = validateCreateChannelPayload(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const created = await createChannel(validation.data, authResult.auth.user);
    return NextResponse.json({ channel: created }, { status: 201 });
  } catch (error) {
    if (error instanceof WorkspaceConstraintError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const status = error instanceof DatabaseConfigError ? 503 : 500;
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: detail }, { status });
  }
}
