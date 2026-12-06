import type {
  ChannelStatus,
  CreateChannelInput,
  CreateItemInput,
  ItemCategory,
  ItemPriority,
  ItemStatus,
  UpdateChannelInput,
  UpdateItemInput,
} from "./db";

export const ITEM_CATEGORIES: readonly ItemCategory[] = [
  "Operations",
  "Finance",
  "Compliance",
  "Customer",
  "Infrastructure",
] as const;

export const ITEM_STATUSES: readonly ItemStatus[] = [
  "ACTIVE",
  "IN_REVIEW",
  "COMPLETED",
  "ARCHIVED",
] as const;

export const ITEM_PRIORITIES: readonly ItemPriority[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
] as const;

export const CHANNEL_STATUSES: readonly ChannelStatus[] = ["Open", "Archived"] as const;

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

export function validateCreateChannelPayload(
  body: Record<string, unknown>,
): { ok: true; data: CreateChannelInput } | { ok: false; error: string } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: "Channel name must be between 2 and 100 characters." };
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  const status = body.status ?? "Open";
  if (!isOneOf(status, CHANNEL_STATUSES)) {
    return { ok: false, error: `Invalid status. Must be one of: ${CHANNEL_STATUSES.join(", ")}.` };
  }

  const rawMembers = body.memberCount ?? 1;
  const memberCount = typeof rawMembers === "number" ? rawMembers : Number(rawMembers);
  if (!Number.isFinite(memberCount) || memberCount < 1) {
    return { ok: false, error: "Member count must be at least 1." };
  }

  return {
    ok: true,
    data: { name, description, status, memberCount },
  };
}

export function validateUpdateChannelPayload(
  body: Record<string, unknown>,
): { ok: true; data: UpdateChannelInput } | { ok: false; error: string } {
  const data: UpdateChannelInput = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 100) {
      return { ok: false, error: "Channel name must be between 2 and 100 characters." };
    }
    data.name = name;
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      return { ok: false, error: "Description must be text." };
    }
    data.description = body.description.trim();
  }

  if (body.status !== undefined) {
    if (!isOneOf(body.status, CHANNEL_STATUSES)) {
      return { ok: false, error: `Invalid status. Must be one of: ${CHANNEL_STATUSES.join(", ")}.` };
    }
    data.status = body.status;
  }

  if (body.memberCount !== undefined) {
    const memberCount = typeof body.memberCount === "number" ? body.memberCount : Number(body.memberCount);
    if (!Number.isFinite(memberCount) || memberCount < 1) {
      return { ok: false, error: "Member count must be at least 1." };
    }
    data.memberCount = memberCount;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: "Provide at least one field to update." };
  }

  return { ok: true, data };
}

export function validateCreateItemPayload(
  body: Record<string, unknown>,
  defaultOwner: string,
): { ok: true; data: CreateItemInput } | { ok: false; error: string } {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 2 || title.length > 160) {
    return { ok: false, error: "Title must be between 2 and 160 characters." };
  }

  const category = body.category ?? "Operations";
  if (!isOneOf(category, ITEM_CATEGORIES)) {
    return { ok: false, error: `Invalid category. Must be one of: ${ITEM_CATEGORIES.join(", ")}.` };
  }

  const status = body.status ?? "ACTIVE";
  if (!isOneOf(status, ITEM_STATUSES)) {
    return { ok: false, error: `Invalid status. Must be one of: ${ITEM_STATUSES.join(", ")}.` };
  }

  const priority = body.priority ?? "MEDIUM";
  if (!isOneOf(priority, ITEM_PRIORITIES)) {
    return { ok: false, error: `Invalid priority. Must be one of: ${ITEM_PRIORITIES.join(", ")}.` };
  }

  const owner = typeof body.owner === "string" && body.owner.trim() ? body.owner.trim() : defaultOwner;
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const channelId = typeof body.channelId === "string" && body.channelId.trim() ? body.channelId.trim() : null;
  const rawBudget = body.budgetUsd ?? 0;
  const budgetUsd = typeof rawBudget === "number" ? rawBudget : Number(rawBudget);
  if (!Number.isFinite(budgetUsd) || budgetUsd < 0) {
    return { ok: false, error: "Budget must be a non-negative number." };
  }

  return {
    ok: true,
    data: {
      title,
      category,
      status,
      priority,
      channelId,
      owner,
      description,
      budgetUsd,
    },
  };
}

export function validateUpdateItemPayload(
  body: Record<string, unknown>,
): { ok: true; data: UpdateItemInput } | { ok: false; error: string } {
  const data: UpdateItemInput = {};

  if (body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (title.length < 2 || title.length > 160) {
      return { ok: false, error: "Title must be between 2 and 160 characters." };
    }
    data.title = title;
  }

  if (body.category !== undefined) {
    if (!isOneOf(body.category, ITEM_CATEGORIES)) {
      return { ok: false, error: `Invalid category. Must be one of: ${ITEM_CATEGORIES.join(", ")}.` };
    }
    data.category = body.category;
  }

  if (body.status !== undefined) {
    if (!isOneOf(body.status, ITEM_STATUSES)) {
      return { ok: false, error: `Invalid status. Must be one of: ${ITEM_STATUSES.join(", ")}.` };
    }
    data.status = body.status;
  }

  if (body.priority !== undefined) {
    if (!isOneOf(body.priority, ITEM_PRIORITIES)) {
      return { ok: false, error: `Invalid priority. Must be one of: ${ITEM_PRIORITIES.join(", ")}.` };
    }
    data.priority = body.priority;
  }

  if (body.channelId !== undefined) {
    data.channelId =
      typeof body.channelId === "string" && body.channelId.trim()
        ? body.channelId.trim()
        : null;
  }

  if (body.owner !== undefined) {
    const owner = typeof body.owner === "string" ? body.owner.trim() : "";
    if (!owner) {
      return { ok: false, error: "Owner cannot be empty." };
    }
    data.owner = owner;
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      return { ok: false, error: "Description must be text." };
    }
    data.description = body.description.trim();
  }

  if (body.budgetUsd !== undefined) {
    const budgetUsd = typeof body.budgetUsd === "number" ? body.budgetUsd : Number(body.budgetUsd);
    if (!Number.isFinite(budgetUsd) || budgetUsd < 0) {
      return { ok: false, error: "Budget must be a non-negative number." };
    }
    data.budgetUsd = budgetUsd;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: "Provide at least one field to update." };
  }

  return { ok: true, data };
}
