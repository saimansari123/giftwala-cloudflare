// GiftWALA Local Business Software — Cloudflare Worker (free tier).
// Same actions + same React client as the online/desktop versions, but the
// database is Cloudflare D1 (drizzle-orm/d1) instead of better-sqlite3.
// Client POSTs {action, args} to /actions — same shape as the desktop app.
import { drizzle } from "drizzle-orm/d1";
import { Actions } from "./server/actions";
import * as schema from "./server/schema";

type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export default {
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
      return json({ ok: true, version: "1.0.2-cloudflare", products });
    }

    if (request.method === "POST" && url.pathname === "/actions") {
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
    return env.ASSETS.fetch(request);
  },
};
