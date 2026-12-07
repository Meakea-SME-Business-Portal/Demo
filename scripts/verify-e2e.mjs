import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Failed to acquire port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return "";
  return setCookieHeader.split(";")[0];
}

async function waitForHealth(baseUrl, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry until server boots
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

function matchesFilter(row, col, expr) {
  const value = row[col];
  if (expr.startsWith("eq.")) {
    return String(value ?? "") === expr.slice(3);
  }
  if (expr.startsWith("ilike.")) {
    const pattern = expr.slice(6).replace(/%/g, ".*").toLowerCase();
    return new RegExp(`^${pattern}$`).test(String(value ?? "").toLowerCase());
  }
  if (expr.startsWith("like.")) {
    const pattern = expr.slice(5).replace(/%/g, ".*");
    return new RegExp(`^${pattern}$`).test(String(value ?? ""));
  }
  return true;
}

async function startMockSupabaseServer(port) {
  const store = {
    users: [],
    channels: [],
    items: [],
    item_replies: [],
  };

  const server = http.createServer(async (req, res) => {
    const auth = req.headers.authorization || "";
    const apiKey = req.headers.apikey || "";
    if (
      apiKey !== "test-supabase-service-role-key" ||
      !auth.includes("test-supabase-service-role-key")
    ) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Unauthorized service role key" }));
      return;
    }

    const reqUrl = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    const match = /^\/rest\/v1\/(users|channels|items|item_replies)$/.exec(reqUrl.pathname);
    if (!match) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Unknown PostgREST path" }));
      return;
    }

    const tableName = match[1];
    const table = store[tableName];

    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const parsedBody = rawBody ? JSON.parse(rawBody) : null;

    const filterPairs = [];
    for (const [key, val] of reqUrl.searchParams.entries()) {
      if (["select", "order", "limit", "offset"].includes(key)) continue;
      filterPairs.push([key, val]);
    }

    const applyFilters = (rows) =>
      rows.filter((row) => filterPairs.every(([col, expr]) => matchesFilter(row, col, expr)));

    const accept = req.headers.accept || "";
    const wantsSingleObject = accept.includes("application/vnd.pgrst.object+json");

    if (req.method === "GET") {
      let rows = applyFilters(table);
      const orderParam = reqUrl.searchParams.get("order");
      if (orderParam) {
        const [col, dir] = orderParam.split(".");
        rows = [...rows].sort((a, b) => {
          const av = a[col];
          const bv = b[col];
          if (typeof av === "number" && typeof bv === "number") {
            return dir === "desc" ? bv - av : av - bv;
          }
          return dir === "desc"
            ? String(bv ?? "").localeCompare(String(av ?? ""))
            : String(av ?? "").localeCompare(String(bv ?? ""));
        });
      }
      const limitParam = reqUrl.searchParams.get("limit");
      if (limitParam) {
        rows = rows.slice(0, Number.parseInt(limitParam, 10));
      }

      if (wantsSingleObject) {
        if (rows.length !== 1) {
          res.writeHead(406, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ code: "PGRST116", message: "0 or multiple rows" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(rows[0]));
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(rows));
      return;
    }

    if (req.method === "POST") {
      const incoming = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
      const inserted = incoming.map((row) => {
        const copy = { ...row };
        table.push(copy);
        return copy;
      });

      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify(wantsSingleObject ? inserted[0] : inserted));
      return;
    }

    if (req.method === "PATCH") {
      const targets = applyFilters(table);
      for (const row of targets) {
        Object.assign(row, parsedBody);
      }

      if (wantsSingleObject) {
        if (targets.length === 0) {
          res.writeHead(406, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ code: "PGRST116", message: "No rows updated" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(targets[0]));
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(targets));
      return;
    }

    if (req.method === "DELETE") {
      const deleted = [];
      for (let i = table.length - 1; i >= 0; i -= 1) {
        if (filterPairs.every(([col, expr]) => matchesFilter(table[i], col, expr))) {
          deleted.unshift(table[i]);
          table.splice(i, 1);
        }
      }
      if (tableName === "channels") {
        const deletedIds = new Set(deleted.map((c) => c.id));
        for (let i = store.items.length - 1; i >= 0; i -= 1) {
          if (deletedIds.has(store.items[i].channel_id)) {
            store.items.splice(i, 1);
          }
        }
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(deleted));
      return;
    }

    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ message: "Method not allowed" }));
  });

  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return server;
}

async function startMockMeakeaServer(port) {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = "meakea-test-key-1";
  publicJwk.use = "sig";
  publicJwk.alg = "RS256";

  const server = http.createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/.well-known/jwks.json") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }

    if (req.method === "POST" && req.url === "/api/v1/auth/sso/exchange") {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      const tenantKey = req.headers["x-tenant-app-key"];

      if (tenantKey && tenantKey !== "test-tenant-key") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ valid: false, error: "Invalid X-Tenant-App-Key" }));
        return;
      }

      if (body.code === "mk_sso_valid_client") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            valid: true,
            userId: "meakea-client-uuid-001",
            email: "sokha.client@meakea.test",
            username: "sokha_client",
            clientRole: "CLIENT",
            roles: ["CLIENT"],
          }),
        );
        return;
      }

      if (body.code === "mk_sso_non_client") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            valid: true,
            userId: "meakea-corp-uuid-999",
            email: "corp@meakea.test",
            username: "corp_user",
            clientRole: "CORPORATE",
            roles: ["CORPORATE"],
          }),
        );
        return;
      }

      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ valid: false, error: "Invalid SSO code" }));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });

  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { server, privateKey };
}

async function run() {
  const supabasePort = await getFreePort();
  const meakeaPort = await getFreePort();
  const appPort = await getFreePort();

  const supabaseServer = await startMockSupabaseServer(supabasePort);
  const { server: meakeaServer, privateKey } = await startMockMeakeaServer(meakeaPort);

  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const nextProc = spawn(
    process.execPath,
    [nextBin, "start", "-H", "127.0.0.1", "-p", String(appPort)],
    {
      cwd: process.cwd(),
      detached: true,
      env: {
        ...process.env,
        APP_BASE_URL: `http://127.0.0.1:${appPort}`,
        SESSION_SECRET: "e2e-verification-session-secret-key-32-chars",
        SUPABASE_URL: `http://127.0.0.1:${supabasePort}`,
        SUPABASE_SERVICE_ROLE_KEY: "test-supabase-service-role-key",
        MEAKEA_GATEWAY_URL: `http://127.0.0.1:${meakeaPort}`,
        MEAKEA_TENANT_APP_KEY: "",
        MEAKEA_APP_ID: "management-system-demo",
        MEAKEA_TRUST_GATEWAY_HEADERS: "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  let procOutput = "";
  nextProc.stdout.on("data", (d) => {
    procOutput += d.toString();
  });
  nextProc.stderr.on("data", (d) => {
    procOutput += d.toString();
  });

  const baseUrl = `http://127.0.0.1:${appPort}`;

  try {
    await waitForHealth(baseUrl);

    // 1. Health & OpenAPI
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.database.provider, "supabase");
    assert.equal(healthJson.database.ready, true);

    const openApiRes = await fetch(`${baseUrl}/api/openapi.json`);
    assert.equal(openApiRes.status, 200);
    const openApiJson = await openApiRes.json();
    assert.equal(openApiJson.openapi, "3.0.3");
    assert.ok(openApiJson.paths["/api/health"]);
    assert.ok(openApiJson.paths["/api/auth/me"]);
    assert.ok(openApiJson.paths["/api/admin/telemetry"]);
    assert.ok(openApiJson.paths["/api/channels"]);
    assert.ok(openApiJson.paths["/api/items"]);
    assert.equal(openApiJson.paths["/api/items/{id}"], undefined);

    const v3ApiDocsRes = await fetch(`${baseUrl}/v3/api-docs`);
    assert.equal(v3ApiDocsRes.status, 200);
    assert.equal((await v3ApiDocsRes.json()).openapi, "3.0.3");

    const swaggerUiRes = await fetch(`${baseUrl}/swagger-ui/index.html`);
    assert.equal(swaggerUiRes.status, 200);
    assert.ok((await swaggerUiRes.text()).includes("SwaggerUIBundle"));

    // 2. Unauthenticated rejection & no STAFF user
    assert.equal((await fetch(`${baseUrl}/api/items`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/telemetry`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "seavlang.staff", password: "@STRONGPASSWORd1" }),
        })
      ).status,
      401,
    );

    // 3. Tenant ADMIN (seavlang) telemetry + Privacy Mode + directory
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "seavlang", password: "@STRONGPASSWORd1" }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminCookie = extractCookie(adminLoginRes.headers.get("set-cookie"));
    assert.equal((await adminLoginRes.json()).user.role, "ADMIN");

    const telRes = await fetch(`${baseUrl}/api/admin/telemetry`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(telRes.status, 200);
    const telJson = await telRes.json();
    assert.equal(telJson.kpis.totalJoinedUsers, 10);
    assert.equal(telJson.kpis.activeChannels, 1);
    assert.equal(telJson.joinVelocity.length, 7);
    assert.equal(telJson.usersByChannel.length, 1);
    assert.ok(telJson.recentUsers.some((u) => u.username === "seavlang.client"));

    // Privacy Mode: Admin /api/items only returns Admin's own items (never client cards)
    const adminItemsRes = await fetch(`${baseUrl}/api/items`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminItemsRes.status, 200);
    const adminItemsJson = await adminItemsRes.json();
    const adminOwnedItem = adminItemsJson.items.find((i) => i.owner === "seavlang");
    assert.ok(adminOwnedItem);
    assert.equal(
      adminItemsJson.items.some((i) => i.owner === "seavlang.client"),
      false,
    );

    // 4. Seeded CLIENT (seavlang.client) 1-Channel-Per-Client + Topics + Replies + 403 isolation
    const clientLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "seavlang.client", password: "@STRONGPASSWORd1" }),
    });
    assert.equal(clientLoginRes.status, 200);
    const clientCookie = extractCookie(clientLoginRes.headers.get("set-cookie"));

    // Client cannot access Admin telemetry
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/telemetry`, { headers: { Cookie: clientCookie } })).status,
      403,
    );

    // Client starts with 1 private channel (memberCount = 1)
    const chListRes = await fetch(`${baseUrl}/api/channels`, {
      headers: { Cookie: clientCookie },
    });
    assert.equal(chListRes.status, 200);
    const chListJson = await chListRes.json();
    assert.equal(chListJson.channels.length, 1);
    const seededClientChannel = chListJson.channels[0];
    assert.equal(seededClientChannel.memberCount, 1);

    // Client cannot create a 2nd channel (strict 1 client = 1 channel)
    const chSecondRes = await fetch(`${baseUrl}/api/channels`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: clientCookie },
      body: JSON.stringify({
        name: "Extra Channel Should Block",
        description: "Blocked by 1-channel-per-client policy",
        status: "Open",
      }),
    });
    assert.equal(chSecondRes.status, 409);

    const clientItemsRes = await fetch(`${baseUrl}/api/items`, {
      headers: { Cookie: clientCookie },
    });
    assert.equal(clientItemsRes.status, 200);
    const clientItemsJson = await clientItemsRes.json();
    const clientTopicItem = clientItemsJson.items[0];
    assert.ok(clientTopicItem);

    // Admin Privacy Mode blocks reading client topic replies & client topic directly
    assert.equal(
      (
        await fetch(`${baseUrl}/api/items/${clientTopicItem.id}/replies`, {
          headers: { Cookie: adminCookie },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/items/${clientTopicItem.id}`, {
          headers: { Cookie: adminCookie },
        })
      ).status,
      403,
    );

    const chUpdateRes = await fetch(`${baseUrl}/api/channels/${seededClientChannel.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: clientCookie },
      body: JSON.stringify({ name: "Seavlang Private Channel" }),
    });
    assert.equal(chUpdateRes.status, 200);
    assert.equal((await chUpdateRes.json()).channel.memberCount, 1);

    // Client topic + reply CRUD inside own private channel
    const topCreateRes = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: clientCookie },
      body: JSON.stringify({
        title: "Vault Temperature Telemetry",
        category: "Infrastructure",
        status: "ACTIVE",
        priority: "HIGH",
        channelId: seededClientChannel.id,
        description: "Verify HVAC sensor thresholds",
        budgetUsd: 15000,
      }),
    });
    assert.equal(topCreateRes.status, 201);
    const createdTopic = (await topCreateRes.json()).item;
    assert.equal(createdTopic.channelId, seededClientChannel.id);

    const replyPostRes = await fetch(`${baseUrl}/api/items/${createdTopic.id}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: clientCookie },
      body: JSON.stringify({ body: "Sensor array calibrated." }),
    });
    assert.equal(replyPostRes.status, 201);
    assert.equal((await replyPostRes.json()).replyCount, 1);

    const replyPostRes2 = await fetch(`${baseUrl}/api/items/${createdTopic.id}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: clientCookie },
      body: JSON.stringify({ body: "Second private note on the same topic." }),
    });
    assert.equal(replyPostRes2.status, 201);
    assert.equal((await replyPostRes2.json()).replyCount, 2);

    const replyListRes = await fetch(`${baseUrl}/api/items/${createdTopic.id}/replies`, {
      headers: { Cookie: clientCookie },
    });
    assert.equal(replyListRes.status, 200);
    assert.equal((await replyListRes.json()).replies.length, 2);

    // Client cannot access Admin's record
    assert.equal(
      (
        await fetch(`${baseUrl}/api/items/${adminOwnedItem.id}`, {
          headers: { Cookie: clientCookie },
        })
      ).status,
      403,
    );

    // 5. MEAKEA Gateway Headers CLIENT isolated workspace + Admin telemetry reflection
    const gwHeaders = {
      "X-Meakea-Verified": "true",
      "X-Meakea-User-Id": "mk-gateway-user-77",
      "X-Meakea-Email": "gateway.client@meakea.test",
      "X-Meakea-Username": "gateway_client",
      "X-Meakea-Client-Role": "CLIENT",
    };

    const gwChannels = await fetch(`${baseUrl}/api/channels`, { headers: gwHeaders });
    assert.equal(gwChannels.status, 200);
    assert.equal((await gwChannels.json()).channels.length, 0);

    const gwCreateCh = await fetch(`${baseUrl}/api/channels`, {
      method: "POST",
      headers: { ...gwHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Gateway Partner Channel", status: "Open" }),
    });
    assert.equal(gwCreateCh.status, 201);
    const gwChannel = (await gwCreateCh.json()).channel;

    const gwCreateTopic = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { ...gwHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Gateway Order Dispatch",
        channelId: gwChannel.id,
        budgetUsd: 900,
      }),
    });
    assert.equal(gwCreateTopic.status, 201);

    // Cross-tenant isolation check: cannot view another client's channel or topic, or attach topic to another client's channel
    assert.equal(
      (await fetch(`${baseUrl}/api/items/${clientTopicItem.id}`, { headers: gwHeaders })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/channels/${seededClientChannel.id}`, { headers: gwHeaders })).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/items`, {
          method: "POST",
          headers: { ...gwHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Cross-Client Hijack Attempt",
            channelId: seededClientChannel.id,
            budgetUsd: 100,
          }),
        })
      ).status,
      403,
    );

    // Unverified & non-CLIENT gateway headers blocked
    assert.equal(
      (
        await fetch(`${baseUrl}/api/items`, {
          headers: { ...gwHeaders, "X-Meakea-Verified": "false" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/items`, {
          headers: { ...gwHeaders, "X-Meakea-Client-Role": "CORPORATE" },
        })
      ).status,
      403,
    );

    // 6. MEAKEA SSO Launch (?code=...&appId=...) callback exchange
    const rootLaunchRes = await fetch(
      `${baseUrl}/?code=mk_sso_valid_client&appId=management-system-demo`,
      { redirect: "manual" },
    );
    assert.equal(rootLaunchRes.status, 307);

    const ssoCallbackRes = await fetch(
      `${baseUrl}/api/auth/meakea/callback?code=mk_sso_valid_client&appId=management-system-demo`,
      { redirect: "manual" },
    );
    assert.equal(ssoCallbackRes.status, 307);
    const ssoCookie = extractCookie(ssoCallbackRes.headers.get("set-cookie"));
    assert.ok(ssoCookie.startsWith("msd_session="));

    const ssoCreateRes = await fetch(`${baseUrl}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ssoCookie },
      body: JSON.stringify({ title: "Sokha SSO Topic", budgetUsd: 500 }),
    });
    assert.equal(ssoCreateRes.status, 201);

    assert.equal(
      (
        await fetch(
          `${baseUrl}/api/auth/meakea/callback?code=mk_sso_non_client&appId=management-system-demo&format=json`,
        )
      ).status,
      403,
    );

    // 7. Direct JWKS RS256 Bearer Verification
    const validClientJwt = await new SignJWT({
      email: "jwt.client@meakea.test",
      username: "jwt_client",
      roles: ["CLIENT"],
    })
      .setProtectedHeader({ alg: "RS256", kid: "meakea-test-key-1" })
      .setSubject("meakea-jwt-sub-42")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

    assert.equal(
      (
        await fetch(`${baseUrl}/api/items`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${validClientJwt}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ title: "JWT Client Item", budgetUsd: 100 }),
        })
      ).status,
      201,
    );

    // 8. Admin telemetry updates dynamically with newly joined MEAKEA users & channels
    const telAfterRes = await fetch(`${baseUrl}/api/admin/telemetry`, {
      headers: { Cookie: adminCookie },
    });
    const telAfterJson = await telAfterRes.json();
    assert.equal(telAfterJson.kpis.totalJoinedUsers, 13);
    assert.equal(telAfterJson.kpis.activeChannels, 2);

    console.log(
      "ALL E2E ASSERTIONS PASSED (Admin Telemetry + Privacy Mode, Client Channels/Topics/Replies CRUD, Cross-tenant 403 isolation, MEAKEA Gateway Headers, MEAKEA SSO Exchange, JWKS Bearer JWT)",
    );
  } catch (err) {
    console.error("E2E TEST FAILURE:", err);
    if (procOutput) {
      console.error("Next.js server output:\n", procOutput);
    }
    process.exitCode = 1;
  } finally {
    if (nextProc.pid) {
      try {
        process.kill(-nextProc.pid, "SIGTERM");
      } catch {
        nextProc.kill("SIGTERM");
      }
    }
    meakeaServer.closeAllConnections?.();
    supabaseServer.closeAllConnections?.();
    await new Promise((resolve) => meakeaServer.close(resolve));
    await new Promise((resolve) => supabaseServer.close(resolve));
  }
}

run();
