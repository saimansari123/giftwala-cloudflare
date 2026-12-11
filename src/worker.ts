// GiftWALA Local Business Software — Cloudflare Worker (free tier).
// Same actions + same React client as the online/desktop versions, but the
// database is Cloudflare D1 (drizzle-orm/d1) instead of better-sqlite3.
// Client POSTs {action, args} to /actions — same shape as the desktop app.
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { Actions } from "./server/actions";
import * as schema from "./server/schema";

type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_PASSWORD?: string;
  APP_EMAIL?: string;
};

const SESSION_COOKIE = "gw_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function secureHeaders(extra: HeadersInit = {}): Headers {
  const headers = new Headers(extra);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://giftwalapk.store https://api.postex.pk; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  return headers;
}

async function digest(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeSession(password: string, expires: number): Promise<string> {
  return digest(`${password}:${expires}`);
}

async function appPassword(env: Env): Promise<string> {
  const db = drizzle(env.DB, { schema });
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, "appPasswordHash"));
  return rows[0]?.value || env.APP_PASSWORD || "";
}

async function passwordMatches(input: string, stored: string): Promise<boolean> {
  return stored.startsWith("sha256:") ? `sha256:${await digest(input)}` === stored : input === stored;
}

async function hasSession(request: Request, env: Env): Promise<boolean> {
  const password = await appPassword(env);
  if (!password) return false;
  const cookie = request.headers.get("Cookie")?.match(/(?:^|;\s*)gw_session=([^;]+)/)?.[1];
  if (!cookie) return false;
  let decoded: string;
  try { decoded = atob(cookie); } catch { return false; }
  const [expiresText, signature] = decoded.split(":");
  const expires = Number(expiresText);
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000) || !signature) return false;
  return (await makeSession(password, expires)) === signature;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: secureHeaders({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }),
  });
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    const db = drizzle(env.DB, { schema });
    const action = (Actions as Record<string, { handler: (ctx: unknown, args: unknown) => Promise<unknown> }>).syncCourierPayments;
    if (action) await action.handler({ db: () => db, invalidateQueries: () => {} }, { limit: 300 });
    // Daily safety snapshot at 02:00 UTC. Keep the latest seven snapshots.
    if (new Date().getUTCHours() === 2) {
      const backup = (Actions as Record<string, { handler: (ctx: unknown, args: unknown) => Promise<unknown> }>).exportBackup;
      if (backup) {
        const result = await backup({ db: () => db, invalidateQueries: () => {} }, {}) as { json?: string };
        if (result.json) {
          await db.insert(schema.backupSnapshots).values({ label: "Automatic daily backup", json: result.json, sizeKb: Math.ceil(result.json.length / 1024) });
          const snapshots = await db.select({ id: schema.backupSnapshots.id }).from(schema.backupSnapshots).orderBy(schema.backupSnapshots.id);
          if (snapshots.length > 7) for (const row of snapshots.slice(0, snapshots.length - 7)) await db.delete(schema.backupSnapshots).where(eq(schema.backupSnapshots.id, row.id));
        }
      }
    }
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/api/health") {
      let products = -1;
      try {
        const db = drizzle(env.DB, { schema });
        products = (await db.select().from(schema.products)).length;
      } catch {
        products = -1;
      }
      return json({ ok: true, version: "1.0.1-cloudflare", products });
    }

    if (request.method === "GET" && url.pathname === "/api/session") {
      return json({ authenticated: await hasSession(request, env), configured: Boolean(env.APP_PASSWORD), emailRequired: Boolean(env.APP_EMAIL) });
    }

    if (request.method === "POST" && url.pathname === "/api/login") {
      let body: { email?: string; password?: string } = {};
      try { body = await request.json() as { email?: string; password?: string }; } catch { /* handled below */ }
      const password = await appPassword(env);
      if (!password) return json({ error: "APP_PASSWORD secret set nahi hai." }, 503);
      if (env.APP_EMAIL && (body.email ?? "").trim().toLowerCase() !== env.APP_EMAIL.trim().toLowerCase()) return json({ error: "Gmail/email ghalat hai." }, 401);
      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const now = Date.now();
      const attempt = loginAttempts.get(ip);
      if (attempt && attempt.resetAt > now && attempt.count >= 10) return json({ error: "Bohat zyada attempts. 15 minute baad dobara try karein." }, 429);
      if (!attempt || attempt.resetAt <= now) loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      else attempt.count++;
      if (!(await passwordMatches(body.password ?? "", password))) return json({ error: "Password ghalat hai." }, 401);
      loginAttempts.delete(ip);
      const expires = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
      const value = btoa(`${expires}:${await makeSession(password, expires)}`);
      return new Response(JSON.stringify({ ok: true }), { headers: secureHeaders({ "Content-Type": "application/json", "Cache-Control": "no-store", "Set-Cookie": `${SESSION_COOKIE}=${value}; Max-Age=${SESSION_TTL_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Strict` }) });
    }

    if (request.method === "POST" && url.pathname === "/api/logout") {
      return new Response(JSON.stringify({ ok: true }), { headers: secureHeaders({ "Content-Type": "application/json", "Cache-Control": "no-store", "Set-Cookie": `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict` }) });
    }

    if (request.method === "POST" && url.pathname === "/api/change-password") {
      if (!(await hasSession(request, env))) return json({ error: "Pehle login karein." }, 401);
      let body: { currentPassword?: string; newPassword?: string } = {};
      try { body = await request.json() as { currentPassword?: string; newPassword?: string }; } catch { return json({ error: "Request ghalat hai." }, 400); }
      const current = await appPassword(env);
      if (!(await passwordMatches(body.currentPassword ?? "", current))) return json({ error: "Current password ghalat hai." }, 401);
      if (!body.newPassword || body.newPassword.length < 8) return json({ error: "Naya password kam az kam 8 characters ka ho." }, 400);
      const db = drizzle(env.DB, { schema });
      await db.insert(schema.settings).values({ key: "appPasswordHash", value: `sha256:${await digest(body.newPassword)}` }).onConflictDoUpdate({ target: schema.settings.key, set: { value: `sha256:${await digest(body.newPassword)}` } });
      return json({ ok: true, message: "Password change ho gaya. Dobara login karein." });
    }

    if (request.method === "POST" && url.pathname === "/actions") {
      if (!(await hasSession(request, env))) return json({ error: "Login zaroori hai." }, 401);
      let body: { action?: string; args?: unknown };
      try {
        body = (await request.json()) as { action?: string; args?: unknown };
      } catch {
        return json({ error: "Request JSON ghalat hai." }, 400);
      }
      const def = (Actions as Record<
        string,
        {
          request: { parse: (a: unknown) => unknown };
          handler: (ctx: unknown, args: never) => Promise<unknown>;
        }
      >)[body.action ?? ""];
      if (!def) return json({ error: `Action nahi mila: ${body.action ?? ""}` }, 404);
      let args: unknown;
      try {
        args = def.request.parse(body.args ?? {});
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : "Request ghalat hai." }, 400);
      }
      const db = drizzle(env.DB, { schema });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ctx: any = { db: () => db, invalidateQueries: () => {} };
      try {
        const result = await def.handler(ctx, args as never);
        return json({ result });
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : "Server error." }, 400);
      }
    }

    // Everything else: static client (public/index.html, bundle.js, ...).
    // run_worker_first in wrangler.jsonc makes /actions and /api/* reach
    // this worker first; all other paths fall through to the asset binding.
    const asset = await env.ASSETS.fetch(request);
    const headers = secureHeaders(asset.headers);
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  },
};
