const DEFAULT_APP_BASE_URL = "https://demo-indol-psi-21.vercel.app";

export function buildOpenApiSpec(baseUrl?: string) {
  const vercelUrl =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  const vercelOrigin = vercelUrl
    ? vercelUrl.startsWith("http")
      ? vercelUrl
      : `https://${vercelUrl}`
    : undefined;

  const serverUrl = (
    baseUrl?.trim() ||
    process.env.APP_BASE_URL?.trim() ||
    vercelOrigin ||
    DEFAULT_APP_BASE_URL
  ).replace(/\/+$/, "");

  return {
    openapi: "3.0.3",
    info: {
      title: "Management System Demo",
      version: "2.0.0",
      description:
        "Full-stack Next.js Multi-Tenant Operations & Client Workspace (ADMIN: telemetry & user governance with Privacy Mode; CLIENT: MEAKEA users managing their own Channels, Topics/Records, and Replies) integrated with Supabase & MEAKEA SSO/Gateway. Dynamic item/channel subroutes (/api/channels/{id}, /api/items/{id}, /api/items/{id}/replies) are forwarded via the Gateway /{appId}/** wildcard.",
    },
    servers: [
      {
        url: serverUrl,
        description: "Management System Demo Upstream Server",
      },
    ],
    components: {
      securitySchemes: {
        MeakeaGatewayHeaders: {
          type: "apiKey",
          in: "header",
          name: "X-Meakea-User-Id",
          description:
            "Injected by MEAKEA API Gateway along with X-Meakea-Verified=true and X-Meakea-Client-Role=CLIENT",
        },
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      schemas: {
        ChannelInput: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string" },
            description: { type: "string" },
            status: { type: "string", enum: ["Open", "Archived"] },
            memberCount: { type: "integer", minimum: 1 },
          },
        },
        ManagementItemInput: {
          type: "object",
          required: ["title"],
          properties: {
            title: { type: "string" },
            category: {
              type: "string",
              enum: ["Operations", "Finance", "Compliance", "Customer", "Infrastructure"],
            },
            status: {
              type: "string",
              enum: ["ACTIVE", "IN_REVIEW", "COMPLETED", "ARCHIVED"],
            },
            priority: {
              type: "string",
              enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
            },
            channelId: { type: "string", nullable: true },
            owner: { type: "string" },
            description: { type: "string" },
            budgetUsd: { type: "number" },
          },
        },
      },
    },
    paths: {
      "/api/health": {
        get: {
          summary: "Service health & Supabase readiness check",
          responses: {
            "200": { description: "Service is healthy" },
          },
        },
      },
      "/api/auth/me": {
        get: {
          summary: "Current authenticated user & permissions",
          security: [{ MeakeaGatewayHeaders: [] }, { BearerAuth: [] }],
          responses: {
            "200": { description: "Authenticated profile and scope" },
            "401": { description: "Authentication required" },
            "403": { description: "Blocked: Valid MEAKEA CLIENT identity required" },
          },
        },
      },
      "/api/admin/telemetry": {
        get: {
          summary: "Admin telemetry KPIs, 7-month join velocity & user directory (ADMIN only)",
          security: [{ MeakeaGatewayHeaders: [] }, { BearerAuth: [] }],
          responses: {
            "200": { description: "Privacy-safe tenant telemetry" },
            "403": { description: "Forbidden for CLIENT role" },
          },
        },
      },
      "/api/channels": {
        get: {
          summary: "List channels (CLIENT sees own channels, ADMIN sees all)",
          security: [{ MeakeaGatewayHeaders: [] }, { BearerAuth: [] }],
          responses: {
            "200": { description: "List of channels" },
            "401": { description: "Authentication required" },
          },
        },
        post: {
          summary: "Create channel in caller's workspace",
          security: [{ MeakeaGatewayHeaders: [] }, { BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ChannelInput" },
              },
            },
          },
          responses: {
            "201": { description: "Channel created" },
          },
        },
      },
      "/api/items": {
        get: {
          summary: "List topics/records (ADMIN sees all, CLIENT sees own workspace)",
          security: [{ MeakeaGatewayHeaders: [] }, { BearerAuth: [] }],
          parameters: [
            { name: "channelId", in: "query", schema: { type: "string" } },
            { name: "q", in: "query", schema: { type: "string" } },
            { name: "category", in: "query", schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "List of topics/records" },
            "401": { description: "Authentication required" },
          },
        },
        post: {
          summary: "Create topic/record in caller's workspace",
          security: [{ MeakeaGatewayHeaders: [] }, { BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ManagementItemInput" },
              },
            },
          },
          responses: {
            "201": { description: "Topic/record created" },
          },
        },
      },
    },
  };
}
