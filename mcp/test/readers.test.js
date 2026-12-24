// The reader's sign-in from end to end, with the website's two answers played by a stand-in, and what a reader then gets.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { refresh } from "../src/indexer.js";
import { databases } from "./data.js";

registerHooks({ resolve: (name, ctx, next) => (name === "cloudflare:workers" ? { url: "data:text/javascript,export class WorkerEntrypoint{};export class DurableObject{};export class RpcTarget{};export const env={};export const exports={}", shortCircuit: true } : next(name, ctx)) });
const HERE = "https://agents.firstscrolls.com";
const { default: worker } = await import("../src/readers.js");

const kv = () => {
  const m = new Map();
  return {
    m,
    async get(k, o) { const v = m.get(k)?.v; return v === undefined ? null : (o?.type ?? o) === "json" ? JSON.parse(v) : v; },
    async getWithMetadata(k, o) { return { value: await this.get(k, o), metadata: m.get(k)?.meta ?? null }; },
    async put(k, v, o) { m.set(k, { v: String(v), meta: o?.metadata }); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { keys: [...m].filter(([k]) => k.startsWith(prefix)).map(([name, x]) => ({ name, metadata: x.meta })), list_complete: true }; },
  };
};
let proxy, env, site, full, counted;
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };
const BACK = "https://claude.ai/api/mcp/auth_callback", VERIFIER = "v".repeat(50);
const READER = { who: "ada", books: ["ench"], rights: ["free"], country: null };

before(async () => {
  ({ proxy, env } = await databases());
  await refresh(env);
  await env.DB.batch(["('book','ench','')", "('source','origen','DE')"].map((v) => env.DB.prepare(`INSERT INTO europe VALUES ${v}`)));
  await env.TEXTS.prepare("INSERT INTO europe VALUES ('text','c/dao','')").run();
});
after(() => proxy.dispose());
beforeEach(async () => {
  await env.SEARCH.prepare("DELETE FROM calls").run();
  full = new Set();
  counted = [];
  site = { live: new Map(), codes: new Map(), asked: [] };
  Object.assign(env, {
    OAUTH_KV: kv(), ...Object.fromEntries(["TRIES", "REGISTER", "REQUESTS", "PLACE"].map((name) => [name, { limit: async ({ key }) => { counted.push([name, key]); return { success: !full.has(name) }; } }])),
    READERS: {
      async redeem({ code, request, app }) { const c = site.codes.get(code); site.asked.push(app); if (!c || c.request !== request) return null; site.codes.delete(code); const connection = `c${site.live.size + 1}`; site.live.set(connection, c.reader); return { connection, country: c.reader.country }; },
      async reads(connection) { return site.live.get(connection) ?? null; },
    },
  });
});

const ask = (path, init = {}) => worker.fetch(new Request(new URL(path, HERE), { redirect: "manual", ...init }), env, ctx);
const post = (path, fields, headers = {}) => ask(path, { method: "POST", body: new URLSearchParams(fields), headers });
const cookies = (r) => r.headers.getSetCookie().filter((c) => !/Max-Age=0/.test(c)).map((c) => c.split(";")[0]);
const register = async (name = "Claude") => (await (await ask("/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: name, redirect_uris: [BACK], token_endpoint_auth_method: "none" }) })).json()).client_id;
const authorize = (client) => `/authorize?${new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: BACK, state: "xyz", scope: "read", resource: `${HERE}/mcp`, code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"), code_challenge_method: "S256" })}`;

/** The app's request, Continue on our page, and what the browser holds when it is sent to the site. */
async function toSite(name) {
  const client = await register(name), shown = await ask(authorize(client)), words = await shown.text();
  const jar = cookies(shown), sent = await post(authorize(client), { handle: words.match(/name="handle" value="([^"]+)"/)[1], decision: "allow" }, { cookie: jar.join("; ") });
  const to = new URL(sent.headers.get("location"));
  return { client, words, jar: [...jar, ...cookies(sent)], to, id: to.searchParams.get("request") };
}
const back = (x, reader = READER) => { site.codes.set("code1", { request: x.id, reader }); return ask(`/callback?code=code1&request=${x.id}`, { headers: { cookie: x.jar.join("; ") } }); };
const leads = (r) => r.headers.get("refresh").replace("0;url=", "");
const token = async (client, fields) => { const r = await post("/token", { client_id: client, ...fields }); return { status: r.status, ...(await r.json()) }; };
async function connected(reader) {
  const x = await toSite(), done = await back(x, reader), to = new URL(leads(done));
  assert.equal(to.origin + to.pathname, BACK);
  assert.equal(to.searchParams.get("state"), "xyz");
  return { client: x.client, ...(await token(x.client, { grant_type: "authorization_code", code: to.searchParams.get("code"), redirect_uri: BACK, code_verifier: VERIFIER, resource: `${HERE}/mcp` })) };
}
async function agent(reader) {
  const t = await connected(reader), c = new Client({ name: "test", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${HERE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${t.access_token}` } }, fetch: (url, init) => worker.fetch(new Request(url, init), env, ctx) }));
  const use = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text); };
  return { ...t, use };
}
const raw = (access) => ask("/mcp", { method: "POST", headers: { authorization: `Bearer ${access}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });

test("without a token nothing is answered, and an app finds out where to sign in", async () => {
  const r = await ask("/mcp", { method: "POST", body: "{}" });
  assert.equal(r.status, 401);
  assert.match(r.headers.get("www-authenticate"), /oauth-protected-resource/);
  const m = await (await ask("/.well-known/oauth-authorization-server")).json();
  assert.deepEqual([m.code_challenge_methods_supported, m.registration_endpoint, m.authorization_endpoint], [["S256"], `${HERE}/register`, `${HERE}/authorize`]);
  assert.equal((await raw("a:b:c")).status, 401);
});

test("a reader connects an app, uses it, and it ends with the account or a disconnect", async () => {
  const a = await agent();
  assert.equal(a.status, 200);
  assert.equal(site.asked[0], "Claude");
  assert.deepEqual((await a.use("about_the_collection")).labelled_books.map((b) => b.id), ["ench"]);
  const next = await token(a.client, { grant_type: "refresh_token", refresh_token: a.refresh_token });
  assert.equal(next.status, 200);
  site.live.clear();
  assert.equal((await raw(next.access_token)).status, 401);
  assert.deepEqual((await token(a.client, { grant_type: "refresh_token", refresh_token: next.refresh_token })).error, "invalid_grant");
});

test("while the site is closed nothing is answered, and the connection is still there afterwards", async () => {
  const a = await agent(), fresh = () => token(a.client, { grant_type: "refresh_token", refresh_token: a.refresh_token });
  site.live.set("c1", { closed: true });
  assert.equal((await raw(a.access_token)).status, 503);
  assert.deepEqual([(await fresh()).status, (await fresh()).error], [503, "temporarily_unavailable"]);
  site.live.set("c1", READER);
  assert.equal((await raw(a.access_token)).status, 200);
  assert.equal((await fresh()).status, 200);
});

test("our page names the app and where access goes, and an app can't write on it", async () => {
  const x = await toSite("<script>alert(1)</script>");
  assert.ok(!x.words.includes("<script>"));
  assert.match(x.words, /<b>claude\.ai<\/b>/);
  assert.equal(x.to.origin + x.to.pathname, "https://firstscrolls.com/connect");
  assert.match(x.id, /^[0-9a-f]{64}$/);
  assert.deepEqual([x.to.searchParams.get("app"), x.to.searchParams.get("to")], ["<script>alert(1)</script>", "claude.ai"]);
  assert.ok(!x.jar.some((c) => c.includes(x.id)));
});

test("nobody can finish a sign-in that another browser started, use it twice, or make up a code", async () => {
  const x = await toSite();
  site.codes.set("code1", { request: x.id, reader: READER });
  assert.equal((await ask(`/callback?code=code1&request=${x.id}`)).status, 400);
  const other = await toSite();
  assert.equal((await ask(`/callback?code=code1&request=${x.id}`, { headers: { cookie: other.jar.join("; ") } })).status, 400);
  assert.match(leads(await ask(`/callback?code=code1&request=${other.id}`, { headers: { cookie: other.jar.join("; ") } })), /error=access_denied/); // the code belongs to the first request
  assert.match(leads(await back(x)), /[?&]code=/);
  assert.equal((await back(x)).status, 400);
  assert.equal(site.live.size, 1);
});

test("Cancel and an unknown address lead nowhere", async () => {
  const client = await register(), shown = await ask(authorize(client)), handle = (await shown.text()).match(/name="handle" value="([^"]+)"/)[1];
  assert.equal((await post(authorize(client), { handle, decision: "allow" })).status, 400); // sent from another site, without the cookie
  assert.match((await post(authorize(client), { handle, decision: "deny" }, { cookie: cookies(shown).join("; ") })).headers.get("location"), /error=access_denied/);
  const wrong = await ask(authorize(client).replace(encodeURIComponent(BACK), encodeURIComponent("https://evil.example/x")));
  assert.deepEqual([wrong.status, wrong.headers.get("location")], [400, null]);
});

test("signing in, registering and asking each have a limit of their own", async () => {
  const a = await agent(), from = (ip) => ask("/authorize", { headers: { "cf-connecting-ip": ip } });
  full.add("TRIES");
  assert.equal((await ask(authorize(a.client))).status, 429);
  assert.ok(await register());
  assert.equal((await raw(a.access_token)).status, 200);
  assert.deepEqual(counted.at(-1), ["REQUESTS", "c1"]);
  full.add("REQUESTS");
  assert.equal((await raw(a.access_token)).status, 429);
  full.add("REGISTER");
  assert.equal((await ask("/register", { method: "POST" })).status, 429);
  counted = [];
  for (const ip of ["2001:db8::1", "2001:db8:0:0:9:8:7:6", "2001:db8:0:1::1", "::1", "192.0.2.7"]) await from(ip);
  assert.deepEqual(counted.filter(([name]) => name === "TRIES").map(([, key]) => key), ["2001:db8:0:0", "2001:db8:0:0", "2001:db8:0:1", "0:0:0:0", "192.0.2.7"]);
});

test("a reader gets the books and rights the site names, and nothing when it names none", async () => {
  const a = await agent({ ...READER, books: ["john"], rights: ["free", "check", "no"] });
  assert.equal((await a.use("search_labelled_books", { query: "wisdom", in: "commentary" })).results.length, 1);
  assert.ok((await a.use("read_labelled_passage", { book: "ench", chapter: 1, verse: 1 })).error);
  assert.deepEqual((await a.use("search_texts", { query: "enduring" })).results.map((r) => r.text), ["dao-english"]);
  assert.match((await a.use("read_text", { text: "closed", part: 1 })).error, /rights do not allow/);
  const none = await agent({ who: "x", country: null });
  assert.deepEqual((await none.use("about_the_collection")).labelled_books, []);
  assert.equal((await none.use("find_texts")).total, 0);
});

test("for a reader in Europe the blocked words stay out, also of the search", async () => {
  for (const country of ["DE", "", undefined]) {
    const a = await agent({ ...READER, books: ["john", "ench"], country });
    const p = await a.use("read_labelled_passage", { book: "john", chapter: 1, verse: 1 });
    assert.match(p.original, /^\[Blocked in Europe/);
    assert.ok(!(country ? /ἀρχῇ|λόγος|wisdom itself/ : /ἀρχῇ|λόγος/).test(JSON.stringify(p)), JSON.stringify(p));
    assert.equal((await a.use("search_labelled_books", { query: "λογος" })).results.length, 0);
    assert.deepEqual((await a.use("search_texts", { query: "enduring" })).results, []);
    assert.equal((await a.use("search_texts", { query: "道可道" })).results.length, 1);
    assert.match((await a.use("read_text", { text: "dao-english", part: 1 })).error, /blocked in Europe/);
  }
  const fr = await agent({ ...READER, books: ["john"], country: "FR" }); // cleared there, not in Germany
  assert.equal((await fr.use("search_labelled_books", { query: "wisdom", in: "commentary" })).results.length, 1);
  const de = await agent({ ...READER, books: ["john"], country: "DE" });
  assert.equal((await de.use("search_labelled_books", { query: "wisdom", in: "commentary" })).results.length, 0);
});

test("two connections of one person share one limit", async () => {
  const a = await agent(), b = await agent();
  await a.use("list_themes"); await b.use("list_themes");
  const { results } = await env.SEARCH.prepare("SELECT of_day FROM calls ORDER BY of_day").all();
  assert.deepEqual(results.map((r) => r.of_day), [1, 1, 2, 2, 2, 6]); // renewals: each connection and all; the person and all readers; the steps of two sign-ins
});

test("the rows read are counted, and end the day for one reader or for all", async () => {
  const a = await agent(), b = await agent({ ...READER, who: "bob" });
  await a.use("search_texts", { query: "enduring" });
  const { results } = await env.SEARCH.prepare("SELECT rows FROM calls WHERE rows > 0").all();
  assert.equal(results.length, 2);
  assert.equal(results[0].rows, results[1].rows);
  await env.SEARCH.prepare("UPDATE calls SET rows = 25000000 WHERE rows > 0").run();
  assert.match((await a.use("list_themes")).error, /Today's limit on searching and reading is reached/);
  assert.ok((await b.use("list_themes")).themes);
  await env.SEARCH.prepare("UPDATE calls SET rows = 1000000000 WHERE rows > 25000000").run();
  assert.match((await b.use("list_themes")).error, /for all readers together is reached/);
  await env.SEARCH.prepare("UPDATE calls SET day = day - 1").run();
  assert.ok((await b.use("list_themes")).themes);
});

test("connecting and renewing have a limit for the day too", async () => {
  const a = await agent(), renew = () => token(a.client, { grant_type: "refresh_token", refresh_token: a.refresh_token });
  await env.SEARCH.prepare("UPDATE calls SET of_day = 100 WHERE of_day = 1").run();
  assert.deepEqual([(await renew()).status, (await renew()).error], [429, "temporarily_unavailable"]);
  await env.SEARCH.prepare("UPDATE calls SET of_day = 40000").run();
  assert.equal((await ask("/register", { method: "POST" })).status, 503);
  assert.equal((await raw(a.access_token)).status, 200);
});
