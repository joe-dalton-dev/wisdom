// The address for readers. They sign in with their First Scrolls account; no seat in Cloudflare Access is needed.
//   AI service -> /authorize here (which app, where its access goes, Allow) -> firstscrolls.com/connect (which account, Yes) -> /callback here -> back to the AI service.
// The site alone knows who signed up and who may read what. It answers two questions through the service binding READERS (class Readers in
// site/src): redeem, once, for a connection, and reads, at every request. This Worker never sees an email address.
import { AuthorizationError, authorizationErrorRedirect, CimdFetchError, OAuthError, OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { inEurope } from "../../site/src/europe.js";
import { html } from "../../site/src/html.js";
import { ICON } from "./icon.js";
import { EVERYONE, hashed, placeOf, READER, refused, RENEWAL, RENEWALS, SIGN_INS, spent } from "./limit.js";
import { answer } from "./server.js";

const HERE = "https://agents.firstscrolls.com";
const SITE = "https://firstscrolls.com";
const WAIT = 4500; // seconds for signing in to the site: a new reader first has to find our email. The site waits an hour
const DAYS = 30; // how long a connection lasts; the site ends it after the same time
const HEADERS = {
  "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
  "strict-transport-security": "max-age=31536000", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
};
const STYLE = "body{font:18px/1.6 system-ui,sans-serif;color:#1c2733;background:#e6edf3;margin:0}main{max-width:34rem;margin:8vh auto;padding:0 20px}h1{font-size:28px;line-height:1.25}b{overflow-wrap:anywhere}.warn{background:#fff;border:1px solid #1c2733;padding:12px 16px}button{font:inherit;font-weight:500;min-height:48px;padding:8px 22px;border:1px solid #1c2733;border-radius:2px;background:none;color:inherit;cursor:pointer;margin:0 8px 8px 0}.main{background:#1c2733;color:#fff}";
const page = (title, body, status = 200, more = new Headers()) => {
  const headers = new Headers(more);
  for (const [k, v] of Object.entries(HEADERS)) headers.set(k, v);
  return new Response(`<!doctype html>${html`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | First Scrolls</title><style>${STYLE}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`}`, { status, headers });
};
const failed = (why, status = 400) => page("We could not connect your app", html`<p>${why}</p><p>Go back to your app and start again. <a href="${SITE}/agents">How to connect</a></p>`, status);
const go = (to, headers) => { headers.set("location", to); headers.set("cache-control", "no-store"); return new Response(null, { status: 302, headers }); };
const cookieFor = (request) => `__Host-fs-${request.slice(0, 16)}`;

/** Which app is asking, and where its access would go. Both come from the app, so nothing here vouches for it. */
async function ask(request, oauth) {
  const wanted = await oauth.parseAuthRequest(request);
  const app = await oauth.describeConsent(wanted);
  const { handle, headers } = await oauth.beginConsent(wanted);
  return page(`Connect ${app.clientName} to First Scrolls?`, html`<p>${app.clientDomain ? html`This app is published by <b>${app.clientDomain}</b>.` : "This app gave its own name. We have not checked it."} Access will be sent to <b>${app.redirectHost}</b>.</p>
${app.redirectIsLoopback && html`<p class="warn">That is a program on your own computer. Continue only if you have just started connecting it.</p>`}
<p>It will be able to search and read what you can read on First Scrolls, for ${DAYS} days. It cannot change anything and does not get your email address.</p>
<p>Continue only if you started this yourself. Next, you sign in to First Scrolls.</p>
<form method="post"><input type="hidden" name="handle" value="${handle}"><button class="main" name="decision" value="allow">Continue</button><button name="decision" value="deny">Cancel</button></form>`, 200, headers);
}

/** After Continue: on to the site. It gets the hash of a key that stays in this browser's cookie, and the approved request waits under that hash. */
async function allow(request, env, oauth) {
  const form = await request.formData(), handle = String(form.get("handle") ?? "");
  if (form.get("decision") !== "allow") { const no = await oauth.denyConsent(request, handle); return go(no.redirectTo, no.headers); }
  const yes = await oauth.approveConsent(request, handle);
  const { clientName, redirectHost } = await oauth.describeConsent(yes.request), app = clientName.slice(0, 80);
  const key = crypto.randomUUID() + crypto.randomUUID(), id = await hashed(key);
  await env.OAUTH_KV.put(`waiting:${id}`, JSON.stringify({ wanted: yes.request, app }), { expirationTtl: WAIT });
  yes.headers.append("set-cookie", `${cookieFor(id)}=${key}; Path=/; Max-Age=${WAIT}; HttpOnly; Secure; SameSite=Lax`);
  return go(`${SITE}/connect?${new URLSearchParams({ request: id, app, to: redirectHost })}`, yes.headers); // the name and host are only for the reader to see
}

/** The last step back to the app is a page, not a redirect: browsers apply the site's rule on where its form may lead (form-action) to every redirect that follows. */
function toApp(to, headers, words) {
  headers.set("refresh", `0;url=${to}`);
  return page(words, html`<p>Taking you back to your app. <a href="${to}">Go there now</a></p>`, 200, headers);
}

/** Back from the site, in the same browser: the one-time code becomes a connection. */
async function finish(request, env, oauth) {
  const url = new URL(request.url), id = url.searchParams.get("request") ?? "", code = url.searchParams.get("code") ?? "";
  const key = /^[0-9a-f]{64}$/.test(id) ? request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${cookieFor(id)}=`))?.slice(cookieFor(id).length + 1) : "";
  const waiting = key && (await hashed(key)) === id && (await env.OAUTH_KV.get(`waiting:${id}`, "json"));
  if (!waiting) return failed("This page was opened in another browser, it was used already, or it is too old.");
  await env.OAUTH_KV.delete(`waiting:${id}`);
  const { wanted, app } = waiting, headers = new Headers({ "set-cookie": `${cookieFor(id)}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  const made = code && (await env.READERS.redeem({ code, request: id, app }));
  if (!made) return toApp(authorizationErrorRedirect(wanted, "access_denied"), headers, "Not connected");
  const { redirectTo } = await oauth.completeAuthorization({ request: wanted, userId: made.connection, metadata: {}, scope: ["read"], props: { connection: made.connection } });
  return toApp(redirectTo, headers, "Connected");
}

async function pages(request, env) {
  const { pathname } = new URL(request.url), oauth = env.OAUTH_PROVIDER, step = `${request.method} ${pathname}`;
  try {
    if (step === "GET /authorize") return await ask(request, oauth);
    if (step === "POST /authorize") return await allow(request, env, oauth);
    if (step === "GET /callback") return await finish(request, env, oauth);
  } catch (e) {
    if (e instanceof AuthorizationError && e.redirectTo) return Response.redirect(e.redirectTo, 302);
    if (e instanceof AuthorizationError) return failed(e.description);
    if (e instanceof CimdFetchError) return failed("We could not check which app this is.");
    throw e;
  }
  if (["GET /favicon.ico", "GET /icon.svg"].includes(step)) return new Response(ICON, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
  if (step === "GET /") return Response.redirect(`${SITE}/agents`, 302);
  return new Response("Not found. The address to connect to ends in /mcp.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}

/** The databases and rules for one reader. A country that is missing or odd counts as Europe, where only cleared words are shown. */
function readerEnv(env, { books, rights, country }) {
  const place = country === null ? null : /^[A-Z]{2}$/.test(country ?? "") ? country : "EU";
  const { db, texts } = place ? inEurope({ db: env.DB, texts: env.TEXTS }, place) : { db: env.DB, texts: env.TEXTS };
  return { DB: db, TEXTS: texts, SEARCH: env.SEARCH, AUDIENCE: "reader", BOOKS: books, RIGHTS: rights, COUNTRY: place };
}

const tooMany = () => new Response("Too many requests. Please wait a minute.", { status: 429, headers: { "retry-after": "60" } });

async function mcp(request, env, ctx) {
  if (!(await env.REQUESTS.limit({ key: ctx.props.connection })).success) return tooMany(); // also what is no use of a tool, such as asking which tools there are
  const reader = await env.READERS.reads(ctx.props.connection);
  if (reader?.closed) return new Response("First Scrolls is closed for now. Please try again later.", { status: 503, headers: { "retry-after": "600" } });
  if (!reader) return new Response("This connection has ended. Please connect again.", { status: 401, headers: { "www-authenticate": `Bearer error="invalid_token", resource_metadata="${HERE}/.well-known/oauth-protected-resource/mcp"` } });
  const who = await hashed(`reader:${reader.who}`), everyone = await hashed("everyone");
  return answer(readerEnv(env, reader), async () => (await refused(env.SEARCH, who, READER)) ?? refused(env.SEARCH, everyone, EVERYONE), (rows) => spent(env.SEARCH, [who, everyone], rows), (work) => ctx.waitUntil(work))(request, env, ctx);
}

const provider = new OAuthProvider({
  apiRoute: "/mcp", apiHandler: { fetch: mcp }, defaultHandler: { fetch: pages },
  authorizeEndpoint: "/authorize", tokenEndpoint: "/token", clientRegistrationEndpoint: "/register", clientIdMetadataDocumentEnabled: true,
  scopesSupported: ["read", "offline_access"], requiredScopes: ["read"],
  resourceMetadata: { resource: `${HERE}/mcp`, authorization_servers: [HERE], resource_name: "First Scrolls" },
  accessTokenTTL: 3600, refreshTokenTTL: DAYS * 86_400,
  async tokenExchangeCallback({ props, env }) { // also when an app asks for a new token: no account, no token
    const reader = await env.READERS.reads(props.connection);
    if (reader?.closed) throw new OAuthError("temporarily_unavailable", { description: "First Scrolls is closed for now. Please try again later.", statusCode: 503, headers: { "Retry-After": "600" } }); // the app keeps its connection
    if (!reader) throw new OAuthError("invalid_grant", { description: "This connection has ended. Please connect again." });
    if ((await refused(env.SEARCH, await hashed(`renew:${props.connection}`), RENEWAL)) ?? (await refused(env.SEARCH, await hashed("renewals"), RENEWALS))) throw new OAuthError("temporarily_unavailable", { description: "Too many renewals. Please try again later.", statusCode: 429, headers: { "Retry-After": "3600" } });
  },
});

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const place = placeOf(request);
    if (!(await env.PLACE.limit({ key: place })).success) return tooMany();
    if (["/authorize", "/register", "/callback"].includes(pathname)) { // each of these writes something, so nobody may do it without end
      const limit = pathname === "/register" ? env.REGISTER : env.TRIES; // an AI service registers for all its users from a few addresses
      if (!(await limit.limit({ key: place })).success) return tooMany();
      if ((request.method === "POST" || pathname === "/callback") && (await refused(env.SEARCH, await hashed("sign-ins"), SIGN_INS))) return new Response("Too many apps are being connected today. Please try again tomorrow.", { status: 503, headers: { "retry-after": "3600" } });
    }
    return provider.fetch(request, env, ctx);
  },
};
