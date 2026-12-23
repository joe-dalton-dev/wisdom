import { home, read, chapter, passage, ideas, idea, progress, tags, sources, source, note, writer, credits, funding, fund, notFound } from "./pages.js";

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};
const ROUTES = [
  [/^\/$/, home],
  [/^\/read$/, read],
  [/^\/ideas$/, ideas],
  [/^\/ideas\/([TP]\d+)$/, idea],
  [/^\/progress$/, progress],
  [/^\/progress\/tags$/, tags],
  [/^\/sources$/, sources],
  [/^\/sources\/([a-z][a-z0-9-]*)$/, source],
  [/^\/notes\/([a-z][a-z0-9.-]*)$/, note],
  [/^\/writers$/, writer],
  [/^\/credits$/, credits],
  [/^\/funding$/, funding],
  [/^\/funding\/([a-z][a-z-]*)\/([a-z0-9-]+)$/, fund],
  [/^\/([a-z0-9][a-z0-9_]*)\/(\d{1,3})$/, chapter],
  [/^\/([a-z0-9][a-z0-9_]*)\/(\d{1,3})\/(\d{1,3})$/, passage],
];

export default {
  async fetch(request, env, ctx) {
    const open = env.SITE_MODE === "public";
    if (!open && !(env.SITE_MODE === "private" && ctx.access)) return new Response("Sign in needed.", { status: 403, headers: { "cache-control": "no-store" } });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/wisdom(?=\/|$)/, "").replace(/\/+$/, "") || "/";
    const headers = { ...HEADERS, "cache-control": open ? "public, max-age=300" : "private, no-store" };
    if (!open) headers["x-robots-tag"] = "noindex, nofollow";
    const site = { db: env.DB, open, query: url.searchParams };
    try {
      for (const [pattern, page] of ROUTES) {
        const m = path.match(pattern);
        if (!m) continue;
        const body = await page(site, ...m.slice(1));
        if (body) return new Response(body.toString(), { headers });
        break;
      }
      return new Response((await notFound(site)).toString(), { status: 404, headers });
    } catch (e) {
      console.error(JSON.stringify({ message: "page failed", path, error: String(e), stack: e?.stack }));
      return new Response("Something went wrong. Please try again in a minute.", { status: 500, headers: { "cache-control": "no-store" } });
    }
  },
};
