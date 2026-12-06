# Management System Demo

Full-stack Next.js (App Router + TypeScript + Tailwind CSS + Supabase) multi-tenant operations & client workspace aligned with the Figma Obsidian & Brushed Silver Glass design and integrated with **MEAKEA** (`https://sit-meakea.site/collab`).

## Roles & Architecture

| Role | Who | View | Permissions |
| --- | --- | --- | --- |
| `ADMIN` | Tenant / App Owner (`seavlang`) | Command Center Telemetry | KPIs, 7-month User Join Velocity, Channel headcount distribution, User Directory (`Privacy Mode · Notes Hidden`) |
| `CLIENT` | MEAKEA User (`seavlang.client` or MEAKEA SSO) | Channels & Topics / Mobile Snap Scrollers | Full CRUD on their own **Channels**, **Topics/Records**, and **Replies** (`403` on cross-tenant access & Admin telemetry) |

## Seeded Local Accounts

Seeded automatically into Supabase on first request once tables exist:
- **Admin (Tenant):** username `seavlang`, password `@STRONGPASSWORd1`
- **Client (Workspace):** username `seavlang.client`, password `@STRONGPASSWORd1`

## Setup (Supabase)

1. Run [supabase/schema.sql](./supabase/schema.sql) in your Supabase project's **SQL Editor**.
2. Configure `.env`:
   ```bash
   cp .env.example .env
   ```
   Fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Install and run:
   ```bash
   npm install
   npm run dev -- -p 3100
   ```

Open `https://demo-indol-psi-21.vercel.app` (hosted) or run locally on `http://localhost:3100`.

## Collaborating with MEAKEA

1. Upload `swagger.json` (or point to `GET /api/openapi.json`) in **MEAKEA Corporate Portal** (`/corporate/apps`).
2. Copy the issued app verification key into `.env`:
   ```env
   MEAKEA_GATEWAY_URL=https://sit-meakea.site
   MEAKEA_TENANT_APP_KEY=your_tenant_app_key
   MEAKEA_APP_ID=management-system-demo
   ```
3. **Client SSO Launch:** MEAKEA opens `?code=mk_sso_...&appId=...` on `/` (or `/api/auth/meakea/callback`). The server exchanges the code at `POST ${MEAKEA_GATEWAY_URL}/api/v1/auth/sso/exchange` using `X-Tenant-App-Key`, verifies `clientRole === "CLIENT"`, links/creates the user via `meakea_user_id` as `CLIENT`, and opens their isolated Channels & Topics workspace.
4. **Gateway Header & JWKS Verification:** Proxied requests carrying `X-Meakea-Verified: true`, `X-Meakea-User-Id`, and `X-Meakea-Client-Role: CLIENT` (or RS256 Bearer JWT verified via `${MEAKEA_GATEWAY_URL}/.well-known/jwks.json`) resolve automatically to that client's isolated workspace. Unverified or non-`CLIENT` identities are rejected with HTTP `403`.
