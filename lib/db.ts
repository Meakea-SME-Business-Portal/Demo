import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { hashPassword } from "./password";
import type { AppRole } from "./rbac";

export type AuthProvider = "LOCAL" | "MEAKEA_SSO" | "MEAKEA_GATEWAY";

export interface UserRecord {
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  passwordHash: string | null;
  role: AppRole;
  authProvider: AuthProvider;
  meakeaUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<UserRecord, "passwordHash">;

export type ChannelStatus = "Open" | "Archived";

export interface ChannelRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  status: ChannelStatus;
  ownerUserId: string;
  memberCount: number;
  topicCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateChannelInput {
  name: string;
  description: string;
  status: ChannelStatus;
  memberCount?: number;
}

export type UpdateChannelInput = Partial<CreateChannelInput>;

export type ItemCategory =
  | "Operations"
  | "Finance"
  | "Compliance"
  | "Customer"
  | "Infrastructure";

export type ItemStatus = "ACTIVE" | "IN_REVIEW" | "COMPLETED" | "ARCHIVED";

export type ItemPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface ManagementItem {
  id: string;
  code: string;
  title: string;
  category: ItemCategory;
  status: ItemStatus;
  priority: ItemPriority;
  channelId: string | null;
  ownerUserId: string;
  owner: string;
  description: string;
  budgetUsd: number;
  replyCount: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateItemInput {
  title: string;
  category: ItemCategory;
  status: ItemStatus;
  priority: ItemPriority;
  channelId?: string | null;
  owner: string;
  description: string;
  budgetUsd: number;
}

export type UpdateItemInput = Partial<CreateItemInput>;

export interface ItemReply {
  id: string;
  itemId: string;
  authorUserId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface AdminTelemetry {
  kpis: {
    totalJoinedUsers: number;
    joinedThisWeek: number;
    activeChannels: number;
    meakeaSsoLoginPercent: number;
  };
  momGrowthPercent: number;
  joinVelocity: Array<{
    monthKey: string;
    label: string;
    cumulativeUsers: number;
    joinsInMonth: number;
  }>;
  usersByChannel: Array<{
    id: string;
    code: string;
    name: string;
    memberCount: number;
    topicCount: number;
  }>;
  recentUsers: Array<{
    id: string;
    username: string;
    displayName: string;
    email: string | null;
    role: AppRole;
    authProvider: AuthProvider;
    meakeaUserId: string | null;
    joinedAt: string;
    channelCount: number;
    topicCount: number;
  }>;
}

export interface MeakeaIdentityInput {
  verified: boolean;
  userId?: string;
  email?: string;
  username?: string;
  clientRole?: string;
  authProvider?: "MEAKEA_SSO" | "MEAKEA_GATEWAY";
}

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

type GlobalSupabaseState = typeof globalThis & {
  __msdSupabase?: SupabaseClient;
  __msdSupabaseUrl?: string;
  __msdSupabaseSeedPromise?: Promise<void>;
  __msdSupabaseSeedKey?: string;
};

const globalState = globalThis as GlobalSupabaseState;

function cleanEnv(value: string | undefined): string {
  return (value || "").trim().replace(/^["']|["']$/g, "");
}

function getSupabaseEnv(): { url: string; serviceRoleKey: string } {
  const url =
    cleanEnv(process.env.SUPABASE_URL) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!url || !serviceRoleKey) {
    throw new DatabaseConfigError(
      "Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.",
    );
  }
  return { url, serviceRoleKey };
}

export function isSupabaseConfigured(): boolean {
  const url =
    cleanEnv(process.env.SUPABASE_URL) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return Boolean(url && key);
}

function getSupabaseClient(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseEnv();
  if (!globalState.__msdSupabase || globalState.__msdSupabaseUrl !== url) {
    globalState.__msdSupabase = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    globalState.__msdSupabaseUrl = url;
    globalState.__msdSupabaseSeedPromise = undefined;
  }
  return globalState.__msdSupabase;
}

function wrapSupabaseError(
  error: { message: string; code?: string } | null,
  context: string,
): Error {
  if (!error) {
    return new Error(`Unknown Supabase error during ${context}`);
  }
  if (error.code === "42501" || error.message.toLowerCase().includes("permission denied")) {
    return new DatabaseConfigError(
      "Supabase permission denied (42501). Re-run the latest supabase/schema.sql (including the GRANT statements to service_role) in Supabase SQL Editor, and confirm SUPABASE_SERVICE_ROLE_KEY is your secret/service_role key.",
    );
  }
  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST205" ||
    error.message.includes("Could not find the table") ||
    error.message.includes("column")
  ) {
    return new DatabaseConfigError(
      `Supabase schema mismatch (${error.message}). Run the latest supabase/schema.sql in your Supabase SQL Editor.`,
    );
  }
  return new Error(`Supabase error during ${context}: ${error.message}`);
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    authProvider: user.authProvider,
    meakeaUserId: user.meakeaUserId,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function mapUserRow(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    username: String(row.username),
    email: row.email ? String(row.email) : null,
    displayName: String(row.display_name),
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    role: String(row.role) as AppRole,
    authProvider: String(row.auth_provider) as AuthProvider,
    meakeaUserId: row.meakea_user_id ? String(row.meakea_user_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapChannelRow(row: Record<string, unknown>, topicCount = 0): ChannelRecord {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    description: String(row.description ?? ""),
    status: (row.status === "Archived" ? "Archived" : "Open") as ChannelStatus,
    ownerUserId: String(row.owner_user_id ?? ""),
    memberCount: Number(row.member_count ?? 1),
    topicCount,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapItemRow(row: Record<string, unknown>): ManagementItem {
  return {
    id: String(row.id),
    code: String(row.code),
    title: String(row.title),
    category: String(row.category) as ItemCategory,
    status: String(row.status) as ItemStatus,
    priority: String(row.priority) as ItemPriority,
    channelId: row.channel_id ? String(row.channel_id) : null,
    ownerUserId: String(row.owner_user_id ?? ""),
    owner: String(row.owner),
    description: String(row.description ?? ""),
    budgetUsd: Number(row.budget_usd ?? 0),
    replyCount: Number(row.reply_count ?? 0),
    createdBy: String(row.created_by),
    updatedBy: String(row.updated_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapReplyRow(row: Record<string, unknown>): ItemReply {
  return {
    id: String(row.id),
    itemId: String(row.item_id),
    authorUserId: String(row.author_user_id),
    authorName: String(row.author_name),
    body: String(row.body),
    createdAt: String(row.created_at),
  };
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

async function seedInitialData(client: SupabaseClient): Promise<void> {
  const now = new Date().toISOString();

  const coreSeeds: Array<{
    username: string;
    email: string;
    displayName: string;
    password: string;
    role: AppRole;
    authProvider: AuthProvider;
    createdAt: string;
  }> = [
    {
      username: "seavlang",
      email: "seavlang@demo.local",
      displayName: "Seavlang K.",
      password: "@STRONGPASSWORd1",
      role: "ADMIN",
      authProvider: "LOCAL",
      createdAt: daysAgoIso(180),
    },
    {
      username: "seavlang.client",
      email: "seavlang.client@demo.local",
      displayName: "Seavlang Client",
      password: "@STRONGPASSWORd1",
      role: "CLIENT",
      authProvider: "MEAKEA_SSO",
      createdAt: daysAgoIso(1),
    },
  ];

  const seededIds: Record<string, string> = {};

  for (const seed of coreSeeds) {
    const { data: existing, error: selectErr } = await client
      .from("users")
      .select("id")
      .eq("username", seed.username)
      .maybeSingle();

    if (selectErr) {
      throw wrapSupabaseError(selectErr, `lookup seed user ${seed.username}`);
    }

    const passwordHash = hashPassword(seed.password);

    if (existing?.id) {
      seededIds[seed.username] = String(existing.id);
      const { error: updateErr } = await client
        .from("users")
        .update({
          role: seed.role,
          display_name: seed.displayName,
          password_hash: passwordHash,
          updated_at: now,
        })
        .eq("id", existing.id);

      if (updateErr) {
        throw wrapSupabaseError(updateErr, `update seed user ${seed.username}`);
      }
    } else {
      const id = randomUUID();
      seededIds[seed.username] = id;
      const { error: insertErr } = await client.from("users").insert({
        id,
        username: seed.username,
        email: seed.email,
        display_name: seed.displayName,
        password_hash: passwordHash,
        role: seed.role,
        auth_provider: seed.authProvider,
        meakea_user_id: null,
        created_at: seed.createdAt,
        updated_at: now,
      });

      if (insertErr) {
        throw wrapSupabaseError(insertErr, `insert seed user ${seed.username}`);
      }
    }
  }

  // Seed historical demo client accounts only when users table only has the 2 core seeds
  const { data: allUsersCheck, error: checkUsersErr } = await client
    .from("users")
    .select("id, username");

  if (checkUsersErr) {
    throw wrapSupabaseError(checkUsersErr, "checking existing user directory");
  }

  if ((allUsersCheck ?? []).length <= 2) {
    const historicalClients = [
      { username: "elena.vance", display_name: "Elena Vance", email: "elena.vance@atelier.test", auth_provider: "MEAKEA_GATEWAY", daysAgo: 2 },
      { username: "kenji.sato", display_name: "Kenji Sato", email: "kenji.sato@atelier.test", auth_provider: "LOCAL", daysAgo: 4 },
      { username: "marc.dupont", display_name: "Marc Dupont", email: "marc.dupont@atelier.test", auth_provider: "MEAKEA_SSO", daysAgo: 18 },
      { username: "sophia.lin", display_name: "Sophia Lin", email: "sophia.lin@atelier.test", auth_provider: "MEAKEA_SSO", daysAgo: 35 },
      { username: "lucas.meyer", display_name: "Lucas Meyer", email: "lucas.meyer@atelier.test", auth_provider: "MEAKEA_GATEWAY", daysAgo: 62 },
      { username: "aria.chen", display_name: "Aria Chen", email: "aria.chen@atelier.test", auth_provider: "MEAKEA_SSO", daysAgo: 94 },
      { username: "david.keller", display_name: "David Keller", email: "david.keller@atelier.test", auth_provider: "MEAKEA_SSO", daysAgo: 124 },
      { username: "nadia.roche", display_name: "Nadia Roche", email: "nadia.roche@atelier.test", auth_provider: "MEAKEA_SSO", daysAgo: 155 },
    ];

    const extraRows = historicalClients.map((entry) => ({
      id: randomUUID(),
      username: entry.username,
      email: entry.email,
      display_name: entry.display_name,
      password_hash: null,
      role: "CLIENT",
      auth_provider: entry.auth_provider,
      meakea_user_id: `demo_${entry.username}`,
      created_at: daysAgoIso(entry.daysAgo),
      updated_at: now,
    }));

    const { error: extraErr } = await client.from("users").insert(extraRows);
    if (extraErr) {
      throw wrapSupabaseError(extraErr, "seeding directory client rows");
    }
  }

  const adminId = seededIds.seavlang;
  const clientId = seededIds["seavlang.client"];

  const { data: existingChannels, error: chCheckErr } = await client
    .from("channels")
    .select("id")
    .limit(1);

  if (chCheckErr) {
    throw wrapSupabaseError(chCheckErr, "checking existing channels");
  }

  const channelIdsByCode: Record<string, string> = {};

  if (!existingChannels || existingChannels.length === 0) {
    const seedChannels = [
      {
        code: "CH-01",
        name: "Geneva Atelier Ops",
        description: "Private watchmaking fulfillment, provenance, and VIP allocation threads.",
        status: "Open",
        owner_user_id: clientId,
        member_count: 48,
      },
      {
        code: "CH-02",
        name: "APAC Treasury & FX",
        description: "Cross-border settlement windows and liquidity reconciliation topics.",
        status: "Open",
        owner_user_id: clientId,
        member_count: 31,
      },
      {
        code: "CH-03",
        name: "Client Concierge Lounge",
        description: "Bespoke viewing appointments and private salon logistics.",
        status: "Open",
        owner_user_id: clientId,
        member_count: 63,
      },
      {
        code: "CH-04",
        name: "MEAKEA Gateway Spec",
        description: "SSO callback contracts, tenant keys, and OpenAPI schema reviews.",
        status: "Open",
        owner_user_id: clientId,
        member_count: 19,
      },
    ];

    const channelRows = seedChannels.map((ch, index) => {
      const id = randomUUID();
      channelIdsByCode[ch.code] = id;
      const stamp = new Date(Date.now() - (seedChannels.length - index) * 3_600_000).toISOString();
      return {
        id,
        ...ch,
        created_at: stamp,
        updated_at: stamp,
      };
    });

    const { error: insertChErr } = await client.from("channels").insert(channelRows);
    if (insertChErr) {
      throw wrapSupabaseError(insertChErr, "seeding initial channels");
    }
  } else {
    const { data: loadedChannels } = await client
      .from("channels")
      .select("id, code")
      .eq("owner_user_id", clientId);
    for (const row of loadedChannels ?? []) {
      channelIdsByCode[String(row.code)] = String(row.id);
    }
  }

  const { data: existingItems, error: countErr } = await client
    .from("items")
    .select("id")
    .limit(1);

  if (countErr) {
    throw wrapSupabaseError(countErr, "checking existing items");
  }

  if (!existingItems || existingItems.length === 0) {
    const ch1 = channelIdsByCode["CH-01"] ?? null;
    const ch2 = channelIdsByCode["CH-02"] ?? null;
    const ch3 = channelIdsByCode["CH-03"] ?? null;
    const ch4 = channelIdsByCode["CH-04"] ?? null;

    const seedItems = [
      {
        code: "TOP-101",
        title: "Q1 Tourbillon Allocation",
        category: "Operations",
        status: "ACTIVE",
        priority: "HIGH",
        channel_id: ch1,
        owner_user_id: clientId,
        owner: "seavlang.client",
        description:
          "Prioritizing flagship salon allocations for Zurich, Tokyo, and Singapore private clients.",
        budget_usd: 118500,
        reply_count: 2,
        created_by: "seavlang.client",
        updated_by: "seavlang.client",
      },
      {
        code: "TOP-102",
        title: "Vault Provenance NFC Tags",
        category: "Infrastructure",
        status: "IN_REVIEW",
        priority: "MEDIUM",
        channel_id: ch1,
        owner_user_id: clientId,
        owner: "seavlang.client",
        description:
          "Rolling out encrypted NFC provenance certificates inside every presentation box.",
        budget_usd: 46200,
        reply_count: 1,
        created_by: "seavlang.client",
        updated_by: "seavlang.client",
      },
      {
        code: "TOP-103",
        title: "Geneva Salon Private Preview",
        category: "Customer",
        status: "ACTIVE",
        priority: "HIGH",
        channel_id: ch1,
        owner_user_id: clientId,
        owner: "seavlang.client",
        description:
          "Guest list curation and armored courier scheduling for the spring collection.",
        budget_usd: 94000,
        reply_count: 1,
        created_by: "seavlang.client",
        updated_by: "seavlang.client",
      },
      {
        code: "TOP-104",
        title: "APAC Settlement Batch Reconciliation",
        category: "Finance",
        status: "ACTIVE",
        priority: "HIGH",
        channel_id: ch2,
        owner_user_id: clientId,
        owner: "seavlang.client",
        description:
          "Daily FX settlement hedging and treasury payout audit across regional boutiques.",
        budget_usd: 64000,
        reply_count: 0,
        created_by: "seavlang.client",
        updated_by: "seavlang.client",
      },
      {
        code: "TOP-105",
        title: "Flagship Client Concierge Portal",
        category: "Customer",
        status: "ACTIVE",
        priority: "HIGH",
        channel_id: ch3,
        owner_user_id: clientId,
        owner: "seavlang.client",
        description:
          "Dedicated private-client allocation tracking and bespoke fulfillment SLA telemetry.",
        budget_usd: 118500,
        reply_count: 0,
        created_by: "seavlang.client",
        updated_by: "seavlang.client",
      },
      {
        code: "TOP-106",
        title: "MEAKEA OpenAPI & SSO Rotation",
        category: "Compliance",
        status: "COMPLETED",
        priority: "CRITICAL",
        channel_id: ch4,
        owner_user_id: clientId,
        owner: "seavlang.client",
        description:
          "Quarterly X-Tenant-App-Key audit and JWKS RS256 signature validation checklist.",
        budget_usd: 12400,
        reply_count: 0,
        created_by: "seavlang.client",
        updated_by: "seavlang.client",
      },
      {
        code: "MSD-001",
        title: "Tenant Platform SLA Governance",
        category: "Compliance",
        status: "ACTIVE",
        priority: "CRITICAL",
        channel_id: null,
        owner_user_id: adminId,
        owner: "seavlang",
        description:
          "Executive multi-tenant isolation checks across Supabase and MEAKEA Gateway.",
        budget_usd: 42000,
        reply_count: 0,
        created_by: "seavlang",
        updated_by: "seavlang",
      },
    ];

    const insertedItemIds: Record<string, string> = {};
    const itemRows = seedItems.map((item, index) => {
      const id = randomUUID();
      insertedItemIds[item.code] = id;
      const stamp = new Date(Date.now() - (seedItems.length - index) * 3_600_000).toISOString();
      return {
        id,
        ...item,
        created_at: stamp,
        updated_at: stamp,
      };
    });

    const { error: insertItemsErr } = await client.from("items").insert(itemRows);
    if (insertItemsErr) {
      throw wrapSupabaseError(insertItemsErr, "seeding starter topics/items");
    }

    const seedReplies = [
      {
        id: randomUUID(),
        item_id: insertedItemIds["TOP-101"],
        author_user_id: clientId,
        author_name: "Seavlang Client",
        body: "Zurich salon confirmed 4 reserve slots for Q1; awaiting Tokyo courier slot.",
        created_at: new Date(Date.now() - 7_200_000).toISOString(),
      },
      {
        id: randomUUID(),
        item_id: insertedItemIds["TOP-101"],
        author_user_id: clientId,
        author_name: "Seavlang Client",
        body: "Singapore allocation signed off and insured under policy #CH-884.",
        created_at: new Date(Date.now() - 3_600_000).toISOString(),
      },
      {
        id: randomUUID(),
        item_id: insertedItemIds["TOP-102"],
        author_user_id: clientId,
        author_name: "Seavlang Client",
        body: "Hardware batch 02 passed cryptographic verification in test bench.",
        created_at: new Date(Date.now() - 5_400_000).toISOString(),
      },
      {
        id: randomUUID(),
        item_id: insertedItemIds["TOP-103"],
        author_user_id: clientId,
        author_name: "Seavlang Client",
        body: "VIP invitation deck finalized for 18 private collectors.",
        created_at: new Date(Date.now() - 1_800_000).toISOString(),
      },
    ];

    const { error: replyErr } = await client.from("item_replies").insert(seedReplies);
    if (replyErr) {
      throw wrapSupabaseError(replyErr, "seeding starter replies");
    }
  }
}

export async function ensureDbReady(): Promise<SupabaseClient> {
  const client = getSupabaseClient();
  const seedKey = globalState.__msdSupabaseUrl ?? "";

  if (!globalState.__msdSupabaseSeedPromise || globalState.__msdSupabaseSeedKey !== seedKey) {
    globalState.__msdSupabaseSeedKey = seedKey;
    globalState.__msdSupabaseSeedPromise = seedInitialData(client).catch((err) => {
      globalState.__msdSupabaseSeedPromise = undefined;
      throw err;
    });
  }

  await globalState.__msdSupabaseSeedPromise;
  return client;
}

export async function findUserByUsername(username: string): Promise<UserRecord | null> {
  const client = await ensureDbReady();
  const normalized = username.trim().toLowerCase();
  const { data, error } = await client
    .from("users")
    .select("*")
    .ilike("username", normalized)
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "finding user by username");
  }
  return data ? mapUserRow(data as Record<string, unknown>) : null;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("users")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "finding user by id");
  }
  return data ? mapUserRow(data as Record<string, unknown>) : null;
}

export async function findUserByMeakeaUserId(
  meakeaUserId: string,
): Promise<UserRecord | null> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("users")
    .select("*")
    .eq("meakea_user_id", meakeaUserId)
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "finding user by meakea_user_id");
  }
  return data ? mapUserRow(data as Record<string, unknown>) : null;
}

/**
 * MEAKEA Collaboration Step 2:
 * Maps a verified MEAKEA CLIENT identity to a Supabase user via meakea_user_id.
 * Blocks unverified identities or non-CLIENT roles.
 */
export async function upsertMeakeaClientUser(
  identity: MeakeaIdentityInput,
): Promise<UserRecord> {
  if (!identity.verified || !identity.userId?.trim() || identity.clientRole !== "CLIENT") {
    throw new Error("BLOCKED_MEAKEA_USER");
  }

  const client = await ensureDbReady();
  const now = new Date().toISOString();
  const meakeaUserId = identity.userId.trim();
  const normalizedEmail = identity.email?.trim().toLowerCase() || null;
  const authProvider = identity.authProvider ?? "MEAKEA_SSO";

  const existingByMeakeaId = await findUserByMeakeaUserId(meakeaUserId);
  if (existingByMeakeaId) {
    const { data, error } = await client
      .from("users")
      .update({
        email: normalizedEmail ?? existingByMeakeaId.email,
        display_name: identity.username?.trim() || existingByMeakeaId.displayName,
        updated_at: now,
      })
      .eq("id", existingByMeakeaId.id)
      .select("*")
      .single();

    if (error) {
      throw wrapSupabaseError(error, "updating MEAKEA client user");
    }
    return mapUserRow(data as Record<string, unknown>);
  }

  if (normalizedEmail) {
    const { data: existingByEmail, error: emailErr } = await client
      .from("users")
      .select("*")
      .ilike("email", normalizedEmail)
      .maybeSingle();

    if (emailErr) {
      throw wrapSupabaseError(emailErr, "lookup user by email");
    }

    if (existingByEmail && existingByEmail.role === "CLIENT") {
      const { data: updated, error: updateErr } = await client
        .from("users")
        .update({
          meakea_user_id: meakeaUserId,
          auth_provider: authProvider,
          updated_at: now,
        })
        .eq("id", existingByEmail.id)
        .select("*")
        .single();

      if (updateErr) {
        throw wrapSupabaseError(updateErr, "linking MEAKEA user by email");
      }
      return mapUserRow(updated as Record<string, unknown>);
    }
  }

  const baseUsername = (
    identity.username?.trim() ||
    normalizedEmail?.split("@")[0] ||
    `meakea_${meakeaUserId.slice(0, 8)}`
  )
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "_");

  let candidateUsername = baseUsername || `meakea_${meakeaUserId.slice(0, 8)}`;
  const collision = await findUserByUsername(candidateUsername);
  if (collision) {
    candidateUsername = `${candidateUsername}_mk_${meakeaUserId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6)}`;
  }

  const newId = randomUUID();
  const displayName =
    identity.username?.trim() || normalizedEmail || `MEAKEA Client (${meakeaUserId.slice(0, 8)})`;

  const { data: inserted, error: insertErr } = await client
    .from("users")
    .insert({
      id: newId,
      username: candidateUsername,
      email: normalizedEmail,
      display_name: displayName,
      password_hash: null,
      role: "CLIENT",
      auth_provider: authProvider,
      meakea_user_id: meakeaUserId,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (insertErr) {
    throw wrapSupabaseError(insertErr, "inserting MEAKEA client user");
  }
  return mapUserRow(inserted as Record<string, unknown>);
}

async function generateNextCode(
  client: SupabaseClient,
  table: "channels" | "items",
  prefix: "CH-" | "TOP-" | "MSD-",
): Promise<string> {
  const { data, error } = await client
    .from(table)
    .select("code")
    .like("code", `${prefix}%`);

  if (error) {
    throw wrapSupabaseError(error, `generating next ${table} code`);
  }

  let maxNum = prefix === "TOP-" ? 100 : 0;
  const regex = new RegExp(`^${prefix}(\\d+)$`);
  for (const row of data ?? []) {
    const code = String((row as { code?: string }).code ?? "");
    const match = regex.exec(code);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const padLen = prefix === "CH-" ? 2 : 3;
  return `${prefix}${String(maxNum + 1).padStart(padLen, "0")}`;
}

export async function listChannels(filters?: {
  ownerUserId?: string;
}): Promise<ChannelRecord[]> {
  const client = await ensureDbReady();
  let query = client.from("channels").select("*").order("code", { ascending: true });

  if (filters?.ownerUserId) {
    query = query.eq("owner_user_id", filters.ownerUserId);
  }

  const { data: channels, error } = await query;
  if (error) {
    throw wrapSupabaseError(error, "listing channels");
  }

  let itemQuery = client.from("items").select("channel_id");
  if (filters?.ownerUserId) {
    itemQuery = itemQuery.eq("owner_user_id", filters.ownerUserId);
  }
  const { data: itemRefs } = await itemQuery;
  const counts = new Map<string, number>();
  for (const row of itemRefs ?? []) {
    const chId = (row as { channel_id?: string | null }).channel_id;
    if (chId) {
      counts.set(chId, (counts.get(chId) ?? 0) + 1);
    }
  }

  return (channels ?? []).map((row) => {
    const id = String((row as { id: string }).id);
    return mapChannelRow(row as Record<string, unknown>, counts.get(id) ?? 0);
  });
}

export async function getChannelById(id: string): Promise<ChannelRecord | null> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("channels")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "fetching channel by id");
  }
  if (!data) {
    return null;
  }

  const { data: items } = await client.from("items").select("id").eq("channel_id", id);
  return mapChannelRow(data as Record<string, unknown>, (items ?? []).length);
}

export async function createChannel(
  input: CreateChannelInput,
  actor: { id: string },
): Promise<ChannelRecord> {
  const client = await ensureDbReady();
  const id = randomUUID();
  const code = await generateNextCode(client, "channels", "CH-");
  const now = new Date().toISOString();

  const { data, error } = await client
    .from("channels")
    .insert({
      id,
      code,
      name: input.name.trim(),
      description: input.description.trim(),
      status: input.status,
      owner_user_id: actor.id,
      member_count:
        input.memberCount !== undefined && Number.isFinite(input.memberCount)
          ? Math.max(1, Math.round(input.memberCount))
          : 1,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (error) {
    throw wrapSupabaseError(error, "creating channel");
  }
  return mapChannelRow(data as Record<string, unknown>, 0);
}

export async function updateChannel(
  id: string,
  input: UpdateChannelInput,
): Promise<ChannelRecord | null> {
  const existing = await getChannelById(id);
  if (!existing) {
    return null;
  }

  const client = await ensureDbReady();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from("channels")
    .update({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description:
        input.description !== undefined ? input.description.trim() : existing.description,
      status: input.status ?? existing.status,
      member_count:
        input.memberCount !== undefined && Number.isFinite(input.memberCount)
          ? Math.max(1, Math.round(input.memberCount))
          : existing.memberCount,
      updated_at: now,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "updating channel");
  }
  return data ? mapChannelRow(data as Record<string, unknown>, existing.topicCount) : null;
}

export async function deleteChannel(id: string): Promise<boolean> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("channels")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) {
    throw wrapSupabaseError(error, "deleting channel");
  }
  return Array.isArray(data) && data.length > 0;
}

export async function listItems(filters?: {
  q?: string;
  category?: string;
  status?: string;
  channelId?: string;
  ownerUserId?: string;
}): Promise<ManagementItem[]> {
  const client = await ensureDbReady();
  let query = client.from("items").select("*").order("updated_at", { ascending: false });

  if (filters?.ownerUserId) {
    query = query.eq("owner_user_id", filters.ownerUserId);
  }
  if (filters?.channelId && filters.channelId !== "ALL") {
    query = query.eq("channel_id", filters.channelId);
  }
  if (filters?.category && filters.category !== "ALL") {
    query = query.eq("category", filters.category);
  }
  if (filters?.status && filters.status !== "ALL") {
    query = query.eq("status", filters.status);
  }

  const { data, error } = await query;
  if (error) {
    throw wrapSupabaseError(error, "listing items");
  }

  const mapped = (data ?? []).map((row) => mapItemRow(row as Record<string, unknown>));
  const term = filters?.q?.trim().toLowerCase();
  if (!term) {
    return mapped;
  }

  return mapped.filter(
    (item) =>
      item.title.toLowerCase().includes(term) ||
      item.code.toLowerCase().includes(term) ||
      item.owner.toLowerCase().includes(term) ||
      item.description.toLowerCase().includes(term),
  );
}

export async function getItemById(id: string): Promise<ManagementItem | null> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("items")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "fetching item by id");
  }
  return data ? mapItemRow(data as Record<string, unknown>) : null;
}

export async function createItem(
  input: CreateItemInput,
  actor: { id: string; username: string; role: AppRole },
): Promise<ManagementItem> {
  const client = await ensureDbReady();
  const id = randomUUID();
  const code = await generateNextCode(client, "items", "TOP-");
  const now = new Date().toISOString();
  const resolvedOwner =
    actor.role === "ADMIN" ? input.owner.trim() || actor.username : actor.username;

  let resolvedChannelId: string | null = input.channelId?.trim() || null;
  if (resolvedChannelId) {
    const channel = await getChannelById(resolvedChannelId);
    if (!channel || (actor.role !== "ADMIN" && channel.ownerUserId !== actor.id)) {
      resolvedChannelId = null;
    }
  }

  const { data, error } = await client
    .from("items")
    .insert({
      id,
      code,
      title: input.title.trim(),
      category: input.category,
      status: input.status,
      priority: input.priority,
      channel_id: resolvedChannelId,
      owner_user_id: actor.id,
      owner: resolvedOwner,
      description: input.description.trim(),
      budget_usd: Number.isFinite(input.budgetUsd) ? input.budgetUsd : 0,
      reply_count: 0,
      created_by: actor.username,
      updated_by: actor.username,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (error) {
    throw wrapSupabaseError(error, "creating item");
  }
  return mapItemRow(data as Record<string, unknown>);
}

export async function updateItem(
  id: string,
  input: UpdateItemInput,
  actor: { username: string; role: AppRole },
): Promise<ManagementItem | null> {
  const existing = await getItemById(id);
  if (!existing) {
    return null;
  }

  const client = await ensureDbReady();
  const now = new Date().toISOString();
  const nextOwner =
    actor.role === "ADMIN" && input.owner !== undefined
      ? input.owner.trim()
      : existing.owner;

  const { data, error } = await client
    .from("items")
    .update({
      title: input.title !== undefined ? input.title.trim() : existing.title,
      category: input.category ?? existing.category,
      status: input.status ?? existing.status,
      priority: input.priority ?? existing.priority,
      channel_id: input.channelId !== undefined ? input.channelId : existing.channelId,
      owner: nextOwner,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      budget_usd:
        input.budgetUsd !== undefined && Number.isFinite(input.budgetUsd)
          ? input.budgetUsd
          : existing.budgetUsd,
      updated_by: actor.username,
      updated_at: now,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    throw wrapSupabaseError(error, "updating item");
  }
  return data ? mapItemRow(data as Record<string, unknown>) : null;
}

export async function deleteItem(id: string): Promise<boolean> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("items")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) {
    throw wrapSupabaseError(error, "deleting item");
  }
  return Array.isArray(data) && data.length > 0;
}

export async function listItemReplies(itemId: string): Promise<ItemReply[]> {
  const client = await ensureDbReady();
  const { data, error } = await client
    .from("item_replies")
    .select("*")
    .eq("item_id", itemId)
    .order("created_at", { ascending: true });

  if (error) {
    throw wrapSupabaseError(error, "listing topic replies");
  }
  return (data ?? []).map((row) => mapReplyRow(row as Record<string, unknown>));
}

export async function createItemReply(
  itemId: string,
  body: string,
  actor: { id: string; displayName: string },
): Promise<{ reply: ItemReply; replyCount: number }> {
  const client = await ensureDbReady();
  const replyId = randomUUID();
  const now = new Date().toISOString();

  const { data: inserted, error: insertErr } = await client
    .from("item_replies")
    .insert({
      id: replyId,
      item_id: itemId,
      author_user_id: actor.id,
      author_name: actor.displayName,
      body: body.trim(),
      created_at: now,
    })
    .select("*")
    .single();

  if (insertErr) {
    throw wrapSupabaseError(insertErr, "creating topic reply");
  }

  const allReplies = await listItemReplies(itemId);
  const replyCount = allReplies.length;

  const { error: countUpdateErr } = await client
    .from("items")
    .update({ reply_count: replyCount, updated_at: now })
    .eq("id", itemId);

  if (countUpdateErr) {
    throw wrapSupabaseError(countUpdateErr, "updating reply_count");
  }

  return {
    reply: mapReplyRow(inserted as Record<string, unknown>),
    replyCount,
  };
}

/**
 * Privacy-safe Admin Telemetry (Privacy Mode: client topic notes/budgets/replies are never exposed).
 */
export async function getAdminTelemetry(): Promise<AdminTelemetry> {
  const client = await ensureDbReady();

  const [usersRes, channelsRes, itemsRes] = await Promise.all([
    client
      .from("users")
      .select("id, username, email, display_name, role, auth_provider, meakea_user_id, created_at")
      .order("created_at", { ascending: false }),
    client
      .from("channels")
      .select("id, code, name, status, owner_user_id, member_count")
      .order("member_count", { ascending: false }),
    client.from("items").select("id, owner_user_id, channel_id"),
  ]);

  if (usersRes.error) throw wrapSupabaseError(usersRes.error, "fetching users telemetry");
  if (channelsRes.error) throw wrapSupabaseError(channelsRes.error, "fetching channels telemetry");
  if (itemsRes.error) throw wrapSupabaseError(itemsRes.error, "fetching items telemetry");

  const users = (usersRes.data ?? []) as Array<Record<string, unknown>>;
  const channels = (channelsRes.data ?? []) as Array<Record<string, unknown>>;
  const itemRefs = (itemsRes.data ?? []) as Array<Record<string, unknown>>;

  const nowMs = Date.now();
  const weekCutoffMs = nowMs - 7 * 86_400_000;

  const clientUsers = users.filter((u) => u.role === "CLIENT");
  const joinedThisWeek = users.filter(
    (u) => Date.parse(String(u.created_at)) >= weekCutoffMs,
  ).length;
  const activeChannels = channels.filter((c) => c.status === "Open").length;

  const meakeaClients = clientUsers.filter(
    (u) => u.auth_provider === "MEAKEA_SSO" || u.auth_provider === "MEAKEA_GATEWAY",
  ).length;
  const meakeaSsoLoginPercent =
    clientUsers.length > 0 ? Math.round((meakeaClients / clientUsers.length) * 100) : 0;

  // Build 7-month cumulative join velocity ending with the current month
  const nowDate = new Date();
  const monthBuckets: Array<{ year: number; month: number; key: string; label: string }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    monthBuckets.push({ year: d.getUTCFullYear(), month: d.getUTCMonth(), key, label });
  }

  const joinVelocity = monthBuckets.map((bucket) => {
    const endOfMonthMs = Date.UTC(bucket.year, bucket.month + 1, 0, 23, 59, 59, 999);
    const startOfMonthMs = Date.UTC(bucket.year, bucket.month, 1, 0, 0, 0, 0);

    const cumulativeUsers = users.filter(
      (u) => Date.parse(String(u.created_at)) <= endOfMonthMs,
    ).length;
    const joinsInMonth = users.filter((u) => {
      const ts = Date.parse(String(u.created_at));
      return ts >= startOfMonthMs && ts <= endOfMonthMs;
    }).length;

    return {
      monthKey: bucket.key,
      label: bucket.label,
      cumulativeUsers,
      joinsInMonth,
    };
  });

  const prevMonthCount =
    joinVelocity.length >= 2 ? joinVelocity[joinVelocity.length - 2].cumulativeUsers : 0;
  const latestMonthCount =
    joinVelocity.length >= 1 ? joinVelocity[joinVelocity.length - 1].cumulativeUsers : 0;
  const momGrowthPercent =
    prevMonthCount > 0
      ? Number((((latestMonthCount - prevMonthCount) / prevMonthCount) * 100).toFixed(1))
      : latestMonthCount > 0
        ? 100
        : 0;

  const topicsByChannel = new Map<string, number>();
  const topicsByUser = new Map<string, number>();
  for (const row of itemRefs) {
    const chId = row.channel_id ? String(row.channel_id) : "";
    const ownerId = String(row.owner_user_id ?? "");
    if (chId) topicsByChannel.set(chId, (topicsByChannel.get(chId) ?? 0) + 1);
    if (ownerId) topicsByUser.set(ownerId, (topicsByUser.get(ownerId) ?? 0) + 1);
  }

  const channelsByUser = new Map<string, number>();
  for (const ch of channels) {
    const ownerId = String(ch.owner_user_id ?? "");
    if (ownerId) channelsByUser.set(ownerId, (channelsByUser.get(ownerId) ?? 0) + 1);
  }

  const usersByChannel = channels.slice(0, 6).map((ch) => {
    const id = String(ch.id);
    return {
      id,
      code: String(ch.code),
      name: String(ch.name),
      memberCount: Number(ch.member_count ?? 1),
      topicCount: topicsByChannel.get(id) ?? 0,
    };
  });

  const recentUsers = users.slice(0, 10).map((u) => {
    const id = String(u.id);
    return {
      id,
      username: String(u.username),
      displayName: String(u.display_name),
      email: u.email ? String(u.email) : null,
      role: String(u.role) as AppRole,
      authProvider: String(u.auth_provider) as AuthProvider,
      meakeaUserId: u.meakea_user_id ? String(u.meakea_user_id) : null,
      joinedAt: String(u.created_at).slice(0, 10),
      channelCount: channelsByUser.get(id) ?? 0,
      topicCount: topicsByUser.get(id) ?? 0,
    };
  });

  return {
    kpis: {
      totalJoinedUsers: users.length,
      joinedThisWeek,
      activeChannels,
      meakeaSsoLoginPercent,
    },
    momGrowthPercent,
    joinVelocity,
    usersByChannel,
    recentUsers,
  };
}
