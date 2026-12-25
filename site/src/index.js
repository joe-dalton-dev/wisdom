import { about } from "./about.js";
import { atlasData, hasAtlas } from "./atlas.js";
import { SCRIPT as ATLAS } from "./atlas-client.js";
import { agents } from "./agents.js";
import { isSound, sound } from "./audio.js";
import { FONTS } from "./fonts.js";
import { explained, inEurope, placed } from "./europe.js";
import { answer, gate, placeOf, reader, remember, takes } from "./people.js";
import { IMAGES } from "./logo.js";
import { PHOTOS } from "./photos.js";
import { privacy } from "./privacy.js";
import { BOT_CHECK } from "./robots.js";
import { readBook, readText } from "./read.js";
import { SCRIPT } from "./reader-client.js";
import { home, visible, soon, impressum, read, chapter, passage, ideas, idea, progress, tags, sources, source, note, writer, credits, collection, funding, fund, library, libraryText, libraryPart, notFound } from "./pages.js";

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
  [/^\/read\/([a-z0-9][a-z0-9_]*)(?:\/(\d{1,3}))?$/, readBook],
  [/^\/ideas$/, ideas],
  [/^\/ideas\/([TP]\d+)$/, idea],
  [/^\/progress$/, progress],
  [/^\/progress\/tags$/, tags],
  [/^\/sources$/, sources],
  [/^\/sources\/([a-z][a-z0-9-]*)$/, source],
  [/^\/notes\/([a-z][a-z0-9.-]*)$/, note],
  [/^\/writers$/, writer],
  [/^\/about$/, about],
  [/^\/agents$/, agents],
  [/^\/credits$/, credits],
  [/^\/impressum$/, impressum],
  [/^\/privacy$/, privacy],
  [/^\/collection\/([a-z][a-z-]*)(?:\/([a-z][a-z0-9-]*))?$/, collection],
  [/^\/get-involved$/, funding],
  [/^\/funding\/([a-z][a-z-]*)\/([a-z0-9-]+)$/, fund],
  [/^\/texts$/, library],
  [/^\/texts\/([a-z0-9][a-z0-9-]*)$/, libraryText],
  [/^\/texts\/([a-z0-9][a-z0-9-]*)\/(\d{1,5})$/, libraryPart],
  [/^\/texts\/([a-z0-9][a-z0-9-]*)\/(\d{1,5})\/read$/, readText],
  [/^\/([a-z0-9][a-z0-9_]*)\/(\d{1,3})$/, chapter],
  [/^\/([a-z0-9][a-z0-9_]*)\/(\d{1,3})\/(\d{1,3})$/, passage],
];

// The first page (with the map of ideas), the reader and the list of books have a script. It is our own, and it may fetch from this site alone: the map, the next chapter.
// The sign-up form is the only page with a script from elsewhere: the check against robots (robots.js).
const withScript = (page, headers, map) => ([read, readBook, readText].includes(page) || (page === home && map) ? { ...headers, "content-security-policy": `${headers["content-security-policy"]}; script-src 'self'; connect-src 'self'` } : headers);

const PARAMS = ["finding", "writer", "book", "page", "name", "theme", "open", "genre"]; // what the pages read from an address

/** The address without anything the pages ignore, so that ?from=somewhere finds the same copy in the cache. */
function plain(url, path, mode, country) {
  const u = new URL(`/wisdom${path === "/" ? "" : path}`, url);
  for (const k of PARAMS) if (url.searchParams.has(k)) u.searchParams.set(k, url.searchParams.get(k));
  u.searchParams.set("mode", mode); // so that the page before the opening is not kept after it
  if (country) u.searchParams.set("country", country); // in Europe some words are blocked
  return new Request(u);
}

/** The pages write every address as /wisdom/... On a domain of its own (ROOT_HOST) the site starts at /, so that part is taken off.
    Text on a page can't be hit: html`...` never leaves a bare quotation mark in it. */
const rooted = (markup, base) => (base ? markup.toString() : markup.toString().replace(/((?:href|action|src)="|url\()\/wisdom(?:\/|(?=["?#]))/g, "$1/"));
function moved(response, base) {
  if (base) return response;
  const headers = new Headers(response.headers), cookies = response.headers.getSetCookie();
  if (headers.has("location")) headers.set("location", headers.get("location").replace(/^\/wisdom\/?/, "/"));
  headers.delete("set-cookie");
  for (const c of cookies) headers.append("set-cookie", c.replace("; Path=/wisdom;", "; Path=/;"));
  return new Response(response.body, { status: response.status, headers });
}

/** The book a page belongs to, as visits are noted: its id, or text:<slug>. */
const opened = (page, m) => (page === chapter || page === passage || page === readBook ? m[1] : page === libraryText || page === libraryPart || page === readText ? `text:${m[1]}` : null);

const FILES = { ...IMAGES, ...PHOTOS }; // a new picture gets a new name, because browsers keep these for a week

export default {
  async fetch(request, env, ctx) {
    const closed = env.SITE_MODE === "soon"; // anyone may see the page that says what is coming, and nothing else
    const open = env.SITE_MODE === "public" || closed;
    if (!open && !(env.SITE_MODE === "private" && ctx.access)) return new Response("Sign in needed.", { status: 403, headers: { "cache-control": "no-store" } });
    const signup = Boolean(env.PEOPLE) && !closed; // visitors can sign up, and what they may read depends on it
    const reads = request.method === "GET" || request.method === "HEAD";
    if (!reads && !(signup && request.method === "POST")) return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/wisdom(?=\/|$)/, "").replace(/\/+$/, "") || "/";
    const base = env.ROOT_HOST && url.hostname === env.ROOT_HOST ? "" : "/wisdom";
    const font = path.match(/^\/fonts\/([a-z0-9-]+)\.woff2$/);
    if (font && Object.hasOwn(FONTS, font[1])) return new Response(Uint8Array.from(atob(FONTS[font[1]]), (c) => c.charCodeAt(0)), { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" } });
    // Once open, the site has one address. The form of an old page is not worth carrying over, so only reading is sent on.
    if (open && base && env.MOVED === "on" && env.ROOT_HOST && reads) return Response.redirect(`https://${env.ROOT_HOST}${path}${url.search}`, 301);
    // Search engines read the plain pages. The addresses with a "?" are other views of the same ones, thousands of them, and each costs a look into the database.
    if (reads && !base && path === "/robots.txt") return new Response(open ? "User-agent: *\nDisallow: /*?\nDisallow: /me\nDisallow: /join\nDisallow: /connect\nDisallow: /atlas.json\n" : "User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    const image = path.slice(1);
    if (reads && Object.hasOwn(FILES, image)) return new Response(Uint8Array.from(atob(FILES[image][1]), (c) => c.charCodeAt(0)), { headers: { "content-type": FILES[image][0], "cache-control": "public, max-age=604800", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "x-content-type-options": "nosniff" } });
    const headers = { ...HEADERS, ...(env.AUDIO && { "content-security-policy": HEADERS["content-security-policy"].replace(/media-src [^;]*/, "media-src 'self'") }), "cache-control": open ? "public, max-age=300, s-maxage=3600" : "private, no-store" };
    if (!base) headers["strict-transport-security"] = "max-age=31536000"; // on our own domain only, the other one also holds another site
    if (!open) headers["x-robots-tag"] = "noindex, nofollow";
    // Keeps one visitor from running up the bill for the database or slowing the site down. Far above what a person reads.
    if (env.READS && !(await env.READS.limit({ key: placeOf(request) })).success) return new Response("That was a lot of pages in a short time. Please wait a minute and try again.", { status: 429, headers: { "retry-after": "60", "cache-control": "no-store" } });
    if (closed && path !== "/" && !(["/impressum", "/privacy"].includes(path) && env.IMPRINT_NAME)) return Response.redirect(new URL(base || "/", url).toString(), 302);
    if (open && path === "/soon") return Response.redirect(new URL(base || "/", url).toString(), 302);
    if (reads && path === "/funding") return Response.redirect(new URL(`${base}/get-involved${url.search}`, url).toString(), 301); // its name until 24 December 2026
    let site = { db: env.DB, texts: open ? undefined : env.TEXTS, open, query: url.searchParams, alone: closed, audio: Boolean(env.AUDIO), contact: env.MAIL_FROM, imprint: { name: env.IMPRINT_NAME, email: env.IMPRINT_EMAIL, address: env.IMPRINT_ADDRESS } };
    const script = reads && { "/reader.js": SCRIPT, "/atlas.js": ATLAS }[path];
    if (script) return new Response(script, { headers: { "content-type": "text/javascript; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": `${open ? "public" : "private"}, max-age=31536000, immutable` } });
    // Testers on the private site see everything. The visitor's view there shows Europe only when asked to.
    let country = null;
    const confine = () => {
      const here = placed(request.cf);
      country = !site.open ? null : open ? here : site.preview === "europe" ? here ?? "DE" : null;
      if (country) site = inEurope(site, country);
    };
    if (!signup) confine();
    const local = (markup, base) => (country ? explained(rooted(markup, base)) : rooted(markup, base));
    let cache = open ? globalThis.caches?.default : undefined;
    try {
      if (signup) {
        const who = await reader(request, env.PEOPLE, !open);
        const identity = async () => (await ctx.access?.getIdentity())?.email?.toLowerCase();
        Object.assign(site, who, {
          people: env.PEOPLE, library: env.TEXTS, texts: env.TEXTS, closed: !open, open: who.books !== null,
          origin: url.origin, root: `${url.origin}${base}`, mail: env.EMAIL, from: env.MAIL_FROM,
          onlyTo: open ? undefined : identity, // until the opening, links go only to the person who asks; the owner may try any address
          cf: request.cf, agents: env.AGENTS, robots: { key: env.TURNSTILE_KEY, secret: env.TURNSTILE_SECRET },
          isOwner: async () => !open && Boolean(env.OWNER) && (await identity()) === env.OWNER.toLowerCase(),
        });
        confine();
        // The reader's own browser must ask again after signing in. Only what everyone sees goes into the shared cache.
        headers["cache-control"] = open && !who.person ? "private, no-cache" : "private, no-store";
        if (who.person || takes(path)) cache = undefined;
        if (takes(path)) {
          const a = await answer(site, request, path);
          if (a instanceof Response) return moved(a, base);
          const [status, body] = Array.isArray(a) ? a : a ? [200, a] : [404, await notFound(site)];
          // Browsers apply the rule for forms also to where the answer leads: from /connect to the agent server.
          if (path === "/connect") headers["content-security-policy"] = headers["content-security-policy"].replace("form-action 'self'", `form-action 'self' ${new URL(env.AGENTS ?? url).origin}`);
          return new Response(local(await body, base), { status, headers: { ...headers, ...(path === "/join" && site.robots.key && { "content-security-policy": `${headers["content-security-policy"]}; ${BOT_CHECK}` }), "cache-control": "private, no-store", "referrer-policy": "same-origin", "x-robots-tag": "noindex" } });
        }
        if (!reads) return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
      }
      if (env.AUDIO && isSound(path)) return await sound(site, env, (p) => ctx.waitUntil(p), request, path);
      // Open pages are the same for everyone, so one copy an hour in each place saves the database. Private pages are never kept.
      const key = cache && plain(url, path, env.SITE_MODE, country);
      const keep = (response, page) => {
        if (cache) {
          const copy = response.clone();
          ctx.waitUntil(cache.put(key, signup ? new Response(copy.body, { headers: { ...withScript(page, headers, !site.open || site.opens), "cache-control": "public, s-maxage=3600" } }) : copy));
        }
        return response;
      };
      const kept = await cache?.match(key);
      if (kept) return signup ? new Response(kept.body, { headers: { ...headers, ...(path === "/atlas.json" && { "content-type": kept.headers.get("content-type"), "cache-control": "private, max-age=600" }), "content-security-policy": kept.headers.get("content-security-policy") } }) : kept;
      if (path === "/atlas.json" && (await hasAtlas(site))) {
        const body = await atlasData(site, visible), type = { "content-type": "application/json; charset=utf-8", ...(open && { "cache-control": "private, max-age=600" }) };
        if (cache) ctx.waitUntil(cache.put(key, new Response(body, { headers: { ...headers, ...type, "cache-control": "public, s-maxage=3600" } })));
        return new Response(body, { headers: { ...headers, ...type } });
      }
      if (closed && path === "/") return keep(new Response(local(await soon(site), base), { headers }));
      for (const [pattern, page] of ROUTES) {
        const m = path.match(pattern);
        if (!m) continue;
        const body = await page(site, ...m.slice(1));
        const book = signup && opened(page, m);
        if (body) {
          if (book && site.person && request.method === "GET") ctx.waitUntil(remember(env.PEOPLE, site.person, book));
          return keep(new Response(local(body, base), { headers: withScript(page, headers, !site.open || site.opens) }), page);
        }
        if (book && site.locked.includes(book)) {
          const { title } = (await env.DB.prepare("SELECT title FROM books WHERE id = ?").bind(book).first()) ?? {};
          if (title) return new Response(local(await gate(site, title), base), { status: 403, headers });
        }
        if (signup && site.lockedTexts && /^\/texts(\/|$)/.test(path)) return new Response(local(await gate(site, "This collection"), base), { status: 403, headers });
        break;
      }
      return new Response(local(await notFound(site), base), { status: 404, headers });
    } catch (e) {
      console.error(JSON.stringify({ message: "page failed", path, error: String(e), stack: e?.stack }));
      return new Response("Something went wrong. Please try again in a minute.", { status: 500, headers: { "cache-control": "no-store" } });
    }
  },
};
