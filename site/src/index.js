import { home, soon, read, chapter, passage, ideas, idea, progress, tags, sources, source, note, writer, credits, funding, fund, library, libraryText, libraryPart, notFound } from "./pages.js";

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self' https://ebible.org https://archive.org https://*.archive.org; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};
const ROUTES = [
  [/^\/$/, home],
  [/^\/soon$/, soon],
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
  [/^\/texts$/, library],
  [/^\/texts\/([a-z0-9][a-z0-9-]*)$/, libraryText],
  [/^\/texts\/([a-z0-9][a-z0-9-]*)\/(\d{1,5})$/, libraryPart],
  [/^\/([a-z0-9][a-z0-9_]*)\/(\d{1,3})$/, chapter],
  [/^\/([a-z0-9][a-z0-9_]*)\/(\d{1,3})\/(\d{1,3})$/, passage],
];

const PARAMS = ["texts", "finding", "writer", "book", "page", "name", "theme", "open", "genre"]; // what the pages read from an address

/** The address without anything the pages ignore, so that ?from=somewhere finds the same copy in the cache. */
function plain(url, path, mode) {
  const u = new URL(`/wisdom${path === "/" ? "" : path}`, url);
  for (const k of PARAMS) if (url.searchParams.has(k)) u.searchParams.set(k, url.searchParams.get(k));
  u.searchParams.set("mode", mode); // so that the page before the opening is not kept after it
  return new Request(u);
}

export default {
  async fetch(request, env, ctx) {
    const closed = env.SITE_MODE === "soon"; // anyone may see the page that says what is coming, and nothing else
    const open = env.SITE_MODE === "public" || closed;
    if (!open && !(env.SITE_MODE === "private" && ctx.access)) return new Response("Sign in needed.", { status: 403, headers: { "cache-control": "no-store" } });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/wisdom(?=\/|$)/, "").replace(/\/+$/, "") || "/";
    const headers = { ...HEADERS, "cache-control": open ? "public, max-age=300, s-maxage=3600" : "private, no-store" };
    if (!open) headers["x-robots-tag"] = "noindex, nofollow";
    if (closed && path !== "/") return Response.redirect(new URL("/wisdom", url).toString(), 302);
    if (open && path === "/soon") return Response.redirect(new URL("/wisdom", url).toString(), 302);
    const site = { db: env.DB, texts: open ? undefined : env.TEXTS, open, query: url.searchParams };
    // Open pages are the same for everyone, so one copy an hour in each place saves the database. Private pages are never kept.
    const cache = open ? globalThis.caches?.default : undefined;
    const key = cache && plain(url, path, env.SITE_MODE);
    const keep = (response) => {
      if (cache) ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    };
    try {
      const kept = await cache?.match(key);
      if (kept) return kept;
      if (closed) return keep(new Response((await soon(site)).toString(), { headers }));
      for (const [pattern, page] of ROUTES) {
        const m = path.match(pattern);
        if (!m) continue;
        const body = await page(site, ...m.slice(1));
        if (body) return keep(new Response(body.toString(), { headers }));
        break;
      }
      return new Response((await notFound(site)).toString(), { status: 404, headers });
    } catch (e) {
      console.error(JSON.stringify({ message: "page failed", path, error: String(e), stack: e?.stack }));
      return new Response("Something went wrong. Please try again in a minute.", { status: 500, headers: { "cache-control": "no-store" } });
    }
  },
};
