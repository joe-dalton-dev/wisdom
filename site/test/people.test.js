// Sign-up, the mailing list and who may read what, against real local D1 databases. The emails are caught, not sent.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";

registerHooks({
  load: (url, ctx, next) => (url.endsWith(".css") ? { format: "module", shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))}` } : next(url, ctx)),
});
const { default: worker } = await import("../src/index.js");
const file = (name) => readFileSync(new URL(name, import.meta.url), "utf8").replace(/--.*$/gm, "");
const book = (id, n) => `INSERT INTO books VALUES ('${id}',${n},'Book ${id}','${id}','grc','ltr','Ed','PD','',0,'verse','religious');
INSERT INTO passages VALUES ('${id}.001.001','${id}',0,1,1,'1:1','WORDS-${id}','final','','none','','',0);
INSERT INTO findings VALUES (${n + 1},'${id}.001.001','theme','T0301','Reality','Spirit',3,'high',0,'',NULL,NULL);
INSERT INTO sources VALUES ('src-${id}',${n},'${id}','commentary','Writer ${id}','x','Work','','Ed','PD','','','About','by hand',0);
INSERT INTO notes VALUES ('src-${id}.1','src-${id}',0,'Title','','','COMMENT-${id}','','');
INSERT INTO note_passages VALUES ('src-${id}.1','${id}.001.001');
INSERT INTO ties VALUES ('${id}','Writer ${id}','',0,1);\n`;
const DATA = `INSERT INTO labels VALUES ('T0301','theme','Reality','Spirit','Def');\n${["john", "matthew", "newbook"].map(book).join("")}`;
const text = (n, slug, withheld, rights) => `INSERT INTO texts VALUES (${n},'${slug}','c/${slug}','Text ${slug}','','English','en','ltr',0,9,1,1,'Credit','','','${withheld}','${rights}');
INSERT INTO chapters VALUES (${n},1,'','',1);
INSERT INTO passages VALUES (${n}0000100001,'','1','WORDS-${slug}');\n`;
const TEXT_DATA = `${text(1, "free", "", "free")}${text(2, "nc", "", "noncommercial")}${text(3, "unchecked", "", "check")}${text(4, "closed", "Not allowed.", "no")}${text(5, "odd", "Not allowed.", "free")}INSERT INTO links VALUES (3,1,0),(1,2,0);\n`;

const COLLECTION = `INSERT INTO goals VALUES (1,'Part','religious');
INSERT INTO traditions VALUES ('all',0,'All of it','religious');
INSERT INTO subgenres VALUES ('all','mixed',0,'Mixed');
${[["john", "john"], ["matthew", "matthew"], ["newbook", "newbook"], ["free"], ["unchecked"], ["closed"]].map(([id, book]) => `INSERT INTO corpus VALUES ('all','${id}','Works','Title ${id}','','English',9,0,'',NULL,${book ? `'${book}'` : "NULL"},'','','','','mixed');`).join("\n")}\n`;
const PLACES = "INSERT INTO places VALUES ('all','free',1,1,1),('all','unchecked',3,1,1),('all','closed',4,1,1);\n";

const ORIGIN = "https://example.com", OWNER = "owner@example.com";
let proxy, DB, TEXTS, PEOPLE, mails, fail;
const EMAIL = { send: async (m) => { if (fail) throw new Error("E_TEST"); mails.push(m); } };
const access = (email) => ({ access: { getIdentity: async () => ({ email }) } });
/** One browser: it keeps its cookies and follows no redirects. */
const US = { country: "US", continent: "NA", regionCode: "OH" };
const asked = (url, init, cf = US) => Object.defineProperty(new Request(url, init), "cf", { value: cf });
function browser(mode = "public", ctx = {}, ip = "192.0.2.1", cf = US, env = {}) {
  const jar = new Map();
  const ask = async (method, path, body, headers = {}) => {
    const waits = [];
    const r = await worker.fetch(asked(`${ORIGIN}/wisdom${path}`, { method, body: body && new URLSearchParams(body), headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "cf-connecting-ip": ip, ...(method === "POST" && { origin: ORIGIN }), ...headers } }, cf),
      { DB, TEXTS, PEOPLE, EMAIL, SITE_MODE: mode, MAIL_FROM: "hello@example.org", OWNER, ...env }, { waitUntil: (p) => waits.push(p), ...ctx });
    await Promise.all(waits);
    for (const c of r.headers.getSetCookie()) {
      const [, k, v] = c.match(/^([^=]+)=([^;]*)/);
      if (/Max-Age=0/.test(c)) jar.delete(k); else jar.set(k, v);
    }
    return { status: r.status, to: r.headers.get("location"), headers: r.headers, text: await r.text() };
  };
  return { jar, get: (p, h) => ask("GET", p, null, h), post: (p, body = { x: "" }, h) => ask("POST", p, body, h) };
}
const keyIn = (mail) => mail.text.match(/key=([0-9a-f]{64})/)[1];
async function signUp(b, email, list = false) {
  assert.equal((await b.post("/join", { email, ...(list && { list: "yes" }) })).to, "/wisdom/join/code");
  const r = await b.post("/enter", { key: keyIn(mails.at(-1)) });
  assert.equal(r.status, 303);
  return r;
}
const person = (email) => PEOPLE.prepare("SELECT * FROM people WHERE email = ?").bind(email).first();

const load = (db, sql) => db.batch(sql.split(/;\s*\n|;\s*$/).filter((x) => x.trim()).map((x) => db.prepare(x)));

before(async () => {
  proxy = await getPlatformProxy({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, persist: false });
  ({ DB, TEXTS, PEOPLE } = proxy.env);
  await load(DB, file("../schema.sql") + DATA);
  await load(TEXTS, file("../texts.sql") + TEXT_DATA + PLACES);
  await load(PEOPLE, file("../people.sql"));
  await load(PEOPLE, file("../people.sql")); // safe to run again
});
beforeEach(async () => {
  mails = [];
  fail = false;
  await PEOPLE.batch(["links", "tries", "people"].map((t) => PEOPLE.prepare(`DELETE FROM ${t}`)));
});
after(() => proxy.dispose());

test("a name on the wheel opens the books that this reader may read, and says why the others are closed", async (t) => {
  await load(DB, COLLECTION);
  t.after(() => load(DB, ["corpus", "subgenres", "traditions", "goals"].map((x) => `DELETE FROM ${x};\n`).join("")));
  const at = "/collection/all/mixed", links = (page) => [...page.matchAll(/<li><a href="\/wisdom([^"]*)">Title/g)].map((m) => m[1]);
  const b = browser(), before = (await b.get(at)).text;
  assert.deepEqual(links(before), ["/john/1"]);
  assert.match(before, /Free when you sign up[^]*Title free[^]*Title matthew[^]*Not open to read[^]*Title closed[^]*Title newbook[^]*Title unchecked/);
  await signUp(b, "wheel@example.org");
  const after = (await b.get(at)).text;
  assert.deepEqual(links(after), ["/john/1", "/matthew/1", "/texts/free"]);
  assert.doesNotMatch(after, /Free when you sign up/);
  for (const to of links(after)) assert.equal((await b.get(to)).status, 200, to);
  const tester = (await browser("private", access("t@example.com")).get(at)).text;
  assert.deepEqual(links(tester), ["/john/1", "/matthew/1", "/newbook/1", "/texts/free", "/texts/unchecked"]);
  const europe = browser("public", {}, "192.0.2.9", { country: "DE", continent: "EU" });
  await signUp(europe, "wheel@example.org");
  assert.match((await europe.get(at)).text, /href="\/wisdom\/texts\/free">Title free<\/a> <span class="src">English <span class="blocked"/);
  assert.equal((await b.get("/collection/all")).text.includes("Title john"), true, "a tradition with one subgenre shows its books at once");
});

test("a visitor reads John, and is told that the rest opens with the free sign-up", async () => {
  const b = browser();
  assert.match((await b.get("/john/1/1")).text, /WORDS-john/);
  for (const p of ["/matthew/1", "/matthew/1/1"]) {
    const r = await b.get(p);
    assert.equal(r.status, 403);
    assert.match(r.text, /Book matthew opens to you once you sign up/);
    assert.doesNotMatch(r.text, /WORDS|COMMENT/);
  }
  assert.equal((await b.get("/newbook/1")).status, 404); // no level set: only testers know of it
  assert.equal((await b.get("/texts/free/1")).status, 403);
  for (const p of ["", "/read", "/ideas", "/ideas/T0301", "/progress", "/progress/tags", "/sources", "/writers?name=Writer%20matthew", "/notes/src-matthew.1", "/sources/src-matthew", "/credits", "/get-involved", "/ideas/T0301?book=matthew"]) {
    assert.doesNotMatch((await b.get(p)).text, /WORDS-(?!john)|COMMENT-(?!john)|Writer (?!john)|newbook/, p);
  }
  assert.match((await b.get("/read")).text, /1 more book open when you sign up.*Book matthew/s);
});

test("signing up opens what is cleared, and nothing else", async () => {
  const b = browser();
  await signUp(b, "Reader@Example.com ");
  assert.match((await b.get("/matthew/1/1")).text, /WORDS-matthew/);
  assert.match((await b.get("/notes/src-matthew.1")).text, /COMMENT-matthew/);
  assert.match((await b.get("/texts/free/1")).text, /WORDS-free/);
  assert.match((await b.get("/texts/nc/1")).text, /WORDS-nc/);
  for (const p of ["/newbook/1", "/newbook/1/1", "/texts/unchecked", "/texts/unchecked/1", "/texts/closed", "/texts/closed/1", "/texts/odd/1"]) assert.equal((await b.get(p)).status, 404, p);
  for (const p of ["/texts", "/texts?name=unchecked", "/texts/free", "/texts/free/1", "/texts/free/1?book=unchecked", "/read"]) assert.doesNotMatch((await b.get(p)).text, /(Text |WORDS-)(unchecked|closed|odd)|newbook/, p);
  assert.match((await b.get("/texts")).text, /2 texts in 2 passages/);
});

test("the link works once, only after the button, and only while it is fresh", async () => {
  const b = browser();
  await b.post("/join", { email: "a@example.com" });
  const [m] = mails, key = keyIn(m);
  assert.equal(m.to, "a@example.com");
  assert.ok(m.text.includes(`${ORIGIN}/wisdom/enter?key=${key}`));
  for (let i = 0; i < 2; i++) assert.match((await b.get(`/enter?key=${key}`)).text, /Sign in as a@example\.com\?/); // a mail scanner may open it
  assert.equal(await person("a@example.com"), null);
  assert.equal((await b.post("/list", { key })).status, 410); // the wrong kind of link
  const twice = await Promise.all([b.post("/enter", { key }), b.post("/enter", { key })]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [303, 410]);
  assert.equal((await b.get(`/enter?key=${key}`)).status, 410);
  await b.post("/join", { email: "b@example.com" });
  await PEOPLE.prepare("UPDATE links SET expires = 1 WHERE email = 'b@example.com'").run();
  assert.equal((await b.post("/enter", { key: keyIn(mails[1]) })).status, 410);
  for (const bad of ["", "x", "'; DROP TABLE people", "0".repeat(64)]) assert.equal((await b.post("/enter", { key: bad })).status, 410);
});

test("keys are stored only as hashes, and the cookie is out of reach of scripts and other sites", async () => {
  const b = browser();
  const r = await signUp(b, "a@example.com");
  assert.match(r.headers.getSetCookie()[0], /^__Secure-wisdom=[0-9a-f]{64}; Path=\/wisdom; Max-Age=7776000; HttpOnly; Secure; SameSite=Lax$/);
  const rows = JSON.stringify([(await PEOPLE.prepare("SELECT * FROM links").all()).results, (await PEOPLE.prepare("SELECT * FROM sessions").all()).results, (await PEOPLE.prepare("SELECT * FROM tries").all()).results]);
  assert.ok(!rows.includes(keyIn(mails[0])) && !rows.includes(b.jar.get("__Secure-wisdom")) && !rows.includes("192.0.2.1"));
  await PEOPLE.prepare("UPDATE sessions SET expires = 1").run();
  assert.equal((await b.get("/me")).to, "/wisdom/join");
});

test("forms from other sites, bad addresses and robots are turned away", async () => {
  const b = browser();
  for (const origin of ["https://evil.example", "null"]) assert.equal((await b.post("/join", { email: "a@example.com" }, { origin })).status, 403);
  for (const email of ["", "x", "a@b", "a@example.com,b@example.com", "a b@example.com", "a@example.com\nBcc: b@example.com", `${"a".repeat(65)}@example.com`]) assert.equal((await b.post("/join", { email })).status, 400, email);
  assert.match((await b.post("/join", { email: '"><script>x@' })).text, /value="&quot;&gt;&lt;script&gt;x@"/);
  assert.equal((await b.post("/join", { email: "a@example.com", website: "spam" })).status, 200);
  assert.equal(mails.length, 0);
  assert.equal((await b.post("/john/1")).status, 405);
  assert.equal((await b.post("/nothing")).status, 405);
});

test("nobody can flood an address, and one place cannot ask without end", async () => {
  const from = (i) => browser("public", {}, `198.51.100.${i}`);
  const same = await Promise.all(Array.from({ length: 13 }, (_, i) => from(i).post("/join", { email: "victim@example.com" })));
  assert.equal(same.filter((r) => r.status === 303).length, 10);
  assert.match(same.find((r) => r.status === 429).text, /You can try again in 6[01] minutes/);
  assert.equal(mails.length, 10);
  const b = from(99), other = [];
  for (let i = 0; i < 22; i++) other.push((await b.post("/join", { email: `p${i}@example.com` })).status);
  assert.deepEqual(other, [...Array(20).fill(303), 429, 429]);
});

test("changing the end of an IPv6 address does not give more tries, and readers can sign in when new addresses have used up their share", async () => {
  const from = (ip) => browser("public", {}, ip);
  const tries = [];
  for (let i = 0; i < 21; i++) tries.push((await from(`2001:db8:5:${i}::1`).post("/join", { email: `v${i}@example.com` })).status);
  assert.deepEqual(tries, [...Array(20).fill(303), 429]);
  await signUp(from("203.0.113.1"), "old@example.com");
  const t = Math.floor(Date.now() / 1000);
  await PEOPLE.batch(Array.from({ length: 140 }, (_, i) => PEOPLE.prepare("INSERT INTO links VALUES (?, 'enter', ?, 0, ?, ?, NULL)").bind(`h${i}`, `n${i}@example.com`, t, t + 60)));
  assert.equal((await from("203.0.113.2").post("/join", { email: "new@example.com" })).status, 429);
  assert.match((await from("203.0.113.2").post("/join", { email: "new@example.com" })).text, /try again tomorrow/);
  assert.equal((await from("203.0.113.2").post("/join", { email: "old@example.com" })).status, 303);
});

test("the check against robots stands before every email, and only the form may load it", async () => {
  const real = globalThis.fetch, b = browser("public", {}, "192.0.2.1", US, { TURNSTILE_KEY: "site-key", TURNSTILE_SECRET: "hush" });
  const sent = [];
  let says = async () => Response.json({ success: true });
  globalThis.fetch = async (url, init) => { sent.push([String(url), Object.fromEntries(init.body)]); return says(); };
  try {
    const page = await b.get("/join"), csp = (r) => r.headers.get("content-security-policy");
    assert.match(page.text, /data-sitekey="site-key"/);
    assert.ok(!page.text.includes("hush"));
    assert.match(csp(page), /script-src https:\/\/challenges\.cloudflare\.com; frame-src https:\/\/challenges\.cloudflare\.com$/);
    for (const p of ["/john/1", "/read", "/enter?key=x"]) assert.doesNotMatch(csp(await b.get(p)), /challenges/, p);
    assert.doesNotMatch((await browser().get("/join")).text, /turnstile/); // without a key there is no check
    assert.equal((await b.post("/join", { email: "a@example.com" })).status, 403);
    assert.equal(sent.length, 0); // no pass, nothing to ask
    const again = { email: "a@example.com", "cf-turnstile-response": "pass" };
    for (const bad of [async () => Response.json({ success: false, "error-codes": ["invalid-input-response"] }), async () => new Response("oops", { status: 500 }), async () => { throw new Error("down"); }]) {
      says = bad;
      const r = await b.post("/join", again);
      assert.equal(r.status, 403);
      assert.match(r.text, /value="a@example\.com"/); // nothing to type again
    }
    assert.equal(mails.length, 0);
    says = async () => Response.json({ success: true });
    assert.equal((await b.post("/join", again)).status, 303);
    assert.equal(mails.length, 1);
    assert.deepEqual(sent.at(-1), ["https://challenges.cloudflare.com/turnstile/v0/siteverify", { secret: "hush", response: "pass" }]);
    const half = browser("public", {}, "192.0.2.1", US, { TURNSTILE_KEY: "site-key" });
    assert.equal((await half.post("/join", again)).status, 403); // the secret is missing: closed, not open
  } finally { globalThis.fetch = real; }
});

test("one visitor can't open pages without end, and a form can't be larger than it says", async () => {
  const keys = [], READS = { limit: async ({ key }) => { keys.push(key); return { success: keys.length < 3 }; } };
  const b = browser("public", {}, "2001:db8:1:2:3::4", US, { READS });
  assert.deepEqual([(await b.get("/john/1")).status, (await b.get("/john/1")).status], [200, 200]);
  const r = await b.get("/john/1");
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "60");
  assert.deepEqual(new Set(keys), new Set(["2001:db8:1:2"]));
  const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(`email=a@example.com&x=${"y".repeat(30000)}`)); c.close(); } });
  const big = asked(`${ORIGIN}/wisdom/join`, { method: "POST", body, duplex: "half", headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "192.0.2.9" } });
  assert.equal((await worker.fetch(big, { DB, TEXTS, PEOPLE, EMAIL, SITE_MODE: "public", OWNER }, { waitUntil() {} })).status, 400);
  assert.equal(mails.length, 0);
});

test("the mailing list is off unless ticked, and counts only after a second email is confirmed", async () => {
  const b = browser();
  assert.match((await b.get("/join")).text, /<input type="checkbox" name="list" value="yes">/); // not checked
  await signUp(b, "no@example.com");
  assert.equal(mails.length, 1);
  assert.equal((await person("no@example.com")).list, "");
  const c = browser();
  assert.match((await signUp(c, "yes@example.com", true)).to, /note=list/);
  assert.equal(mails.length, 3);
  assert.equal((await person("yes@example.com")).list, "asked");
  const key = keyIn(mails[2]);
  assert.match((await c.get(`/list?key=${key}`)).text, /yes@example\.com/);
  assert.equal((await person("yes@example.com")).list, "asked");
  await browser().post("/list", { key }); // on another device
  const p = await person("yes@example.com");
  assert.equal(p.list, "yes");
  assert.ok(p.list_asked && p.list_confirmed && p.list_wording.startsWith("Yes, send me the newsletter"));
  // Leaving by the link in an email, as a mail program does it: no cookie and no origin.
  await browser().get(`/list/leave?key=${p.leave_key}`);
  assert.equal((await person("yes@example.com")).list, "yes");
  const r = await browser().post(`/list/leave?key=${p.leave_key}`, { "List-Unsubscribe": "One-Click" }, { origin: "" });
  assert.equal(r.status, 200);
  assert.equal((await person("yes@example.com")).list, "left");
  assert.equal((await c.post("/me/list", {})).to, "/wisdom/me"); // the box must be ticked
  assert.equal((await c.post("/me/list", { list: "yes" })).to, "/wisdom/me?note=asked");
});

test("a failed email says so and leaves nothing behind, and a sign-in survives a failed second email", async () => {
  const b = browser();
  await b.post("/join", { email: "a@example.com", list: "yes" });
  fail = true;
  assert.equal((await b.post("/join", { email: "b@example.com" })).status, 500);
  assert.match((await b.post("/enter", { key: keyIn(mails[0]) })).to, /note=later/);
  assert.equal((await person("a@example.com")).list, "");
  assert.equal((await PEOPLE.prepare("SELECT COUNT(*) n FROM links WHERE email = 'b@example.com'").first()).n, 0);
});

test("the owner sees who signed up, what they opened and who is on the list; nobody else does", async () => {
  const b = browser();
  await signUp(b, "reader@example.com");
  for (const p of ["/matthew/1", "/matthew/1/1", "/texts/free/1", "/ideas", "/newbook/1"]) await b.get(p);
  const boss = browser("private", access("Owner@example.com"));
  const { status, text } = await boss.get("/people");
  assert.equal(status, 200);
  assert.match(text, /1 person signed up\. 1 visited in the last 7 days\. 0 on the mailing list/);
  assert.match(text, /reader@example\.com.*2 books/s);
  assert.match(text, /Book matthew <span class="src">2 pages/);
  assert.match(text, /Text free <span class="src">1 page,/);
  assert.doesNotMatch(text, /newbook <span class="src">/);
  for (const who of [browser("private", access("tester@example.com")), browser("private", { access: { getIdentity: async () => undefined } }), browser("public", access(OWNER)), b]) {
    assert.equal((await who.get("/people")).status, 404);
    assert.equal((await who.post("/people/levels", { "book:newbook": "visitor" })).status, 404);
    assert.equal((await who.post("/people/remove", { person: "1" })).status, 404);
  }
  assert.ok(await person("reader@example.com"));
  assert.match((await b.get("/me")).text, /Book matthew/);
  await boss.post("/people/remove", { person: String((await person("reader@example.com")).id) });
  for (const t of ["people", "visits", "sessions", "links"]) assert.equal((await PEOPLE.prepare(`SELECT COUNT(*) n FROM ${t}`).first()).n, 0, t);
  assert.equal((await b.get("/matthew/1")).status, 403);
});

test("the owner can change who reads a book, and unchecked texts can never be opened", async () => {
  const boss = browser("private", access(OWNER));
  const before = (await PEOPLE.prepare("SELECT * FROM levels").all()).results;
  try {
    await boss.post("/people/levels", { "book:newbook": "visitor", "book:john": "tester", "book:matthew": "everyone", "texts:check": "visitor", "texts:free": "visitor", "book:' OR 1": "visitor" });
    const b = browser();
    assert.equal((await b.get("/newbook/1")).status, 200);
    assert.equal((await b.get("/john/1")).status, 404);
    assert.equal((await b.get("/matthew/1")).status, 403);
    assert.equal((await b.get("/texts/free/1")).status, 200);
    await PEOPLE.prepare("INSERT INTO levels VALUES ('texts:check', 'visitor')").run(); // even if someone writes it in by hand
    assert.notEqual((await b.get("/texts/unchecked/1")).status, 200);
  } finally {
    await PEOPLE.batch([PEOPLE.prepare("DELETE FROM levels"), ...before.map((x) => PEOPLE.prepare("INSERT INTO levels VALUES (?, ?)").bind(x.what, x.level))]);
  }
});

test("people can delete themselves and sign out", async () => {
  const b = browser();
  await signUp(b, "a@example.com");
  assert.equal((await b.post("/me/out")).to, "/wisdom");
  assert.equal((await b.get("/me")).status, 303);
  assert.equal((await b.post("/me/delete")).to, "/wisdom/join");
  await signUp(b, "a@example.com");
  assert.match((await b.get("/me")).text, /href="\/wisdom\/me\/delete">Delete my account</);
  assert.match((await b.get("/me/delete")).text, /a@example\.com[\s\S]*Delete everything/);
  assert.ok(await person("a@example.com")); // opening the page deletes nothing
  const gone = await b.post("/me/delete");
  assert.equal(gone.to, "/wisdom/me/deleted");
  assert.match((await b.get("/me/deleted")).text, /Your account is deleted/);
  assert.equal(await person("a@example.com"), null);
  assert.equal((await b.get("/me/delete")).to, "/wisdom/join");
  const tester = browser("private", access("a@example.com"));
  await signUp(tester, "a@example.com");
  assert.match((await tester.get("/john/1")).text, /<a href="\/wisdom\/me">Your account/); // also in the full view of the private site
});

test("a reader connects an AI app once, sees it, and can end it", async () => {
  const { reads, redeem } = await import("../src/connect.js");
  const AGENTS = "https://agents.example/callback", request = "a".repeat(64), env = { AGENTS };
  const site = { PEOPLE, SITE_MODE: "public", WHO_KEY: "k".repeat(64) };
  const DE = { country: "DE", continent: "EU" };
  const b = browser("public", {}, "192.0.2.1", DE, env);
  assert.equal((await browser("public").get(`/connect?request=${request}`)).status, 404); // no agent server, no page
  assert.equal((await b.get("/connect?request=short")).status, 404);
  assert.equal((await b.get(`/connect?request=${request}`)).to, "/wisdom/join");
  assert.equal((await b.post("/join", { email: "a@example.com" })).status, 303);
  const back = (await b.post("/enter", { key: keyIn(mails.at(-1)) })).to;
  assert.equal(back, `/wisdom/connect?request=${request}`); // signed up on the way
  const page = await b.get(back.slice("/wisdom".length));
  assert.match(page.text, /a@example\.com/);
  assert.match(page.headers.get("content-security-policy"), /form-action 'self' https:\/\/agents\.example;/);
  assert.doesNotMatch((await b.get("/me")).headers.get("content-security-policy"), /agents/);
  assert.equal((await b.post("/connect", { request }, { origin: "https://evil.example" })).status, 403);
  const codeFrom = async (who = b) => { const to = new URL((await who.post("/connect", { request })).to); assert.equal(to.origin + to.pathname, AGENTS); assert.equal(to.searchParams.get("request"), request); return to.searchParams.get("code"); };
  const code = await codeFrom();
  assert.equal(await redeem(site, { code, request: "b".repeat(64), app: "X" }), null);
  const got = await Promise.all([1, 2].map(() => redeem(site, { code, request, app: "My <b>\n app" })));
  assert.equal(got.filter(Boolean).length, 1); // once, also when asked twice at the same moment
  const { connection, country } = got.find(Boolean);
  assert.equal(country, "DE");
  const may = await reads(site, connection);
  assert.ok(may.books.includes("john") && may.books.includes("matthew") && !may.books.includes("newbook"));
  assert.deepEqual([...may.rights].sort(), ["free", "noncommercial"]);
  assert.equal(may.country, "DE");
  assert.ok(!JSON.stringify([got, may]).includes("example.com"));
  const second = await redeem(site, { code: await codeFrom(), request, app: "Two" });
  assert.equal((await reads(site, second.connection)).who, may.who); // one limit for one person
  assert.match((await b.get("/me")).text, /My &lt;b&gt; app/);
  // A closed site answers no app, and neither does one without its key.
  for (const shut of [{ SITE_MODE: "soon" }, { SITE_MODE: "private" }, { WHO_KEY: undefined }]) assert.deepEqual(await reads({ ...site, ...shut }, connection), { closed: true });
  assert.equal(await redeem({ ...site, SITE_MODE: "soon" }, { code: await codeFrom(), request }), null);
  assert.ok(await reads({ ...site, SITE_MODE: "private", AGENTS_TEST: "on" }, connection));
  // Nobody else can end it. The reader can.
  const other = browser("public", {}, "192.0.2.2", US, env);
  await signUp(other, "b@example.com");
  await other.post("/me/disconnect", { connection });
  assert.ok(await reads(site, connection));
  await b.post("/me/disconnect", { connection });
  assert.equal(await reads(site, connection), null);
  // An unused code is no connection, runs out, and a deleted account ends everything.
  const late = await codeFrom(other);
  assert.equal(await reads(site, (await PEOPLE.prepare("SELECT id FROM connections WHERE code IS NOT NULL").first()).id), null);
  await PEOPLE.prepare("UPDATE connections SET expires = 1").run();
  assert.equal(await redeem(site, { code: late, request }), null);
  const last = await redeem(site, { code: await codeFrom(other), request, app: "" });
  assert.equal(last.country, null); // outside Europe
  assert.notEqual((await reads(site, last.connection)).who, may.who);
  assert.ok(await reads(site, last.connection));
  await PEOPLE.prepare("UPDATE connections SET expires = 1").run();
  assert.equal(await reads(site, last.connection), null);
  const ends = await redeem(site, { code: await codeFrom(other), request, app: "" });
  await other.post("/me/delete");
  assert.equal(await reads(site, ends.connection), null);
  // Signing up again with the same address doesn't start a new day of calls.
  await b.post("/me/delete");
  const again = browser("public", {}, "192.0.2.3", US, env);
  await signUp(again, "A@example.com");
  assert.equal((await reads(site, (await redeem(site, { code: await codeFrom(again), request, app: "" })).connection)).who, may.who);
  for (const bad of [undefined, {}, { code: 1, request: {} }]) assert.equal(await redeem(site, bad), null);
  assert.equal(await reads(site, null), null);
});

test("the page to connect an app names it, also after signing up on the way", async () => {
  const request = "a".repeat(64), b = browser("public", {}, "192.0.2.1", US, { AGENTS: "https://agents.example/callback" });
  const about = `&app=${encodeURIComponent("Claude\u202e <i>|; 書\n")}&to=claude.ai`;
  assert.equal((await b.get(`/connect?request=${request}${about}`)).to, "/wisdom/join");
  await b.post("/join", { email: "a@example.com" });
  const back = (await b.post("/enter", { key: keyIn(mails.at(-1)) })).to;
  const { text } = await b.get(back.slice("/wisdom".length));
  assert.match(text, /The app calls itself <b>Claude &lt;i&gt;\|; 書<\/b>\. This app gave its own name.*Access goes to <b>claude\.ai<\/b>/);
  assert.doesNotMatch((await b.get(`/connect?request=${request}`)).text, /calls itself|Access goes to/);
  assert.doesNotMatch((await b.get(`/connect?request=${request}&to=${encodeURIComponent("a b<c")}`)).text, /Access goes to/);
  assert.equal((await b.get(`/connect?request=${request}&app=${encodeURIComponent("😀".repeat(90))}`)).status, 200);
});

const codeIn = (mail) => mail.text.match(/asked for it: (\d{4} \d{4})/)[1];
test("the code in the email signs in only the browser that asked, once, with few tries", async () => {
  const b = browser(), other = browser("public", {}, "192.0.2.2");
  assert.equal((await b.get("/join/code")).to, "/wisdom/join");
  await b.post("/join", { email: "a@example.com" });
  const code = codeIn(mails[0]), cookies = new Map(b.jar);
  assert.match((await b.get("/join/code")).text, /We sent an email to a@example\.com/);
  assert.equal(mails[0].html.includes(code), true);
  assert.equal((await other.post("/join/code", { code })).status, 410);
  await other.post("/join", { email: "a@example.com" });
  assert.equal((await other.post("/join/code", { code })).status, 403); // each browser has its own code
  assert.equal((await b.post("/join/code", { code: "" })).status, 403);
  assert.equal((await b.post("/join/code", { code: "x" })).status, 403);
  assert.equal(await person("a@example.com"), null);
  const r = await b.post("/join/code", { code: ` ${code} ` });
  assert.equal(r.to, "/wisdom/me?note=in");
  assert.match((await b.get("/me")).text, /a@example\.com/);
  for (const [k, v] of cookies) b.jar.set(k, v);
  assert.equal((await b.post("/join/code", { code })).status, 410); // once
  assert.equal((await other.post("/enter", { key: keyIn(mails[0]) })).status, 410); // its link is used up too

  const c = browser("public", {}, "192.0.2.3");
  await c.post("/join", { email: "c@example.com" });
  const right = codeIn(mails.at(-1)), wrong = right === "0000 0000" ? "1111 1111" : "0000 0000";
  const tries = await Promise.all(Array.from({ length: 9 }, () => c.post("/join/code", { code: wrong })));
  assert.equal(tries.filter((x) => x.status === 403).length, 5);
  assert.equal((await c.post("/join/code", { code: right })).status, 410);
  assert.equal(await person("c@example.com"), null);

  const late = browser("public", {}, "192.0.2.4");
  await late.post("/join", { email: "d@example.com" });
  await PEOPLE.prepare("UPDATE links SET expires = 1 WHERE email = 'd@example.com'").run();
  assert.equal((await late.post("/join/code", { code: codeIn(mails.at(-1)) })).status, 410);
});

test("someone who connects an app is told so, and gets back to it even if the email is opened in another browser", async () => {
  const env = { AGENTS: "https://agents.example/callback" }, request = "b".repeat(64);
  const b = browser("public", {}, "192.0.2.1", US, env), phone = browser("public", {}, "192.0.2.2", US, env);
  const start = `/connect?${new URLSearchParams({ request, app: "Cla<ude" })}`;
  assert.equal((await b.get(start)).to, "/wisdom/join");
  const page = (await b.get("/join")).text;
  assert.match(page, /Sign in to connect your AI app/);
  assert.match(page, /calls itself <b>Cla(&lt;)?ude<\/b> is waiting/);
  assert.doesNotMatch((await phone.get("/join")).text, /is waiting/);
  await b.post("/join", { email: "a@example.com" });
  assert.match((await b.get("/join/code")).text, /bring you back to your app/);
  const mail = mails.at(-1), elsewhere = await phone.post("/enter", { key: keyIn(mail) });
  assert.equal(elsewhere.to, "/wisdom/me?note=app");
  assert.match((await phone.get("/me?note=app")).text, /go back to the page where you asked/);
  const r = await b.post("/join/code", { code: codeIn(mail) });
  assert.ok(r.to.startsWith(`/wisdom/connect?request=${request}`), r.to);
  assert.equal((await b.get(r.to.slice("/wisdom".length))).status, 200);
  await b.get(start);
  assert.equal((await b.get("/join")).to, "/wisdom/me"); // nothing waits any more: they are signed in and were asked there
});

test("on the private site testers see everything, can look as a visitor does, and get links only for themselves", async () => {
  assert.equal((await browser("private").get("/john/1")).status, 403); // no Access, no site
  const b = browser("private", access("tester@example.com"));
  assert.match((await b.get("/newbook/1")).text, /WORDS-newbook/);
  assert.match((await b.get("/texts/unchecked/1")).text, /WORDS-unchecked/);
  const refused = await b.post("/join", { email: "someone@example.com" });
  assert.equal(refused.status, 403);
  assert.match(refused.text, /<h1>We did not send a link<\/h1>.*?role="alert">The site is still closed/s);
  assert.equal(mails.length, 0);
  // The owner may try the sign-up with any address.
  assert.equal((await browser("private", access("owner@example.com")).post("/join", { email: "someone@example.com" })).status, 303);
  assert.equal(mails.length, 1);
  mails.length = 0;
  await b.post("/view", { as: "visitor" });
  assert.equal((await b.get("/newbook/1")).status, 404);
  const r = await b.get("/matthew/1");
  assert.equal(r.status, 403);
  assert.match(r.text, /You are seeing the site as a visitor would/);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  await signUp(b, "tester@example.com");
  assert.equal((await b.get("/matthew/1")).status, 200);
  assert.equal((await b.get("/newbook/1")).status, 404);
  await b.post("/view", { as: "tester" });
  assert.equal((await b.get("/newbook/1")).status, 200);
  assert.equal((await browser().post("/view", { as: "tester" })).status, 404); // not on the open site
});

test("a signed-up reader's pages never reach the shared cache or another reader", async () => {
  const kept = new Map();
  globalThis.caches = { default: { match: async (k) => kept.get(k.url)?.clone(), put: async (k, v) => void kept.set(k.url, v) } };
  try {
    const b = browser(), v = browser();
    await signUp(b, "a@example.com");
    for (const p of ["/matthew/1", "/read", "/me"]) assert.equal((await b.get(p)).headers.get("cache-control"), "private, no-store");
    assert.equal(kept.size, 0);
    assert.equal((await v.get("/read")).headers.get("cache-control"), "private, no-cache");
    assert.equal(kept.size, 1);
    assert.match((await v.get("/read")).text, /Sign up free/);
    assert.doesNotMatch((await b.get("/read")).text, /Sign up free/);
    await v.get("/join");
    await v.get("/matthew/1");
    assert.equal(kept.size, 1);
  } finally {
    delete globalThis.caches;
  }
});

test("on its own domain the site starts at the root, with sign-up, fonts and links to match", async () => {
  const waits = [], env = { DB, TEXTS, PEOPLE, EMAIL, SITE_MODE: "public", MAIL_FROM: "hello@example.org", OWNER, ROOT_HOST: "scrolls.example" };
  const ask = (path, init) => worker.fetch(asked(`https://scrolls.example${path}`, init), env, { waitUntil: (p) => waits.push(p) });
  for (const p of ["/", "/read", "/john/1", "/john/1/1", "/ideas", "/sources", "/writers?name=Writer%20john", "/progress", "/credits", "/get-involved", "/join", "/matthew/1", "/nothing"]) {
    const text = await (await ask(p)).text();
    assert.doesNotMatch(text, /\/wisdom/, p);
    assert.match(text, /<a class="brand" href="\/"><img src="\/logo-3\.svg" alt="First Scrolls"/);
  }
  assert.match(await (await ask("/read")).text(), /href="\/john\/1"/);
  const font = await ask("/fonts/jost-latin-400-normal.woff2");
  assert.equal(font.headers.get("content-type"), "font/woff2");
  assert.equal(new TextDecoder().decode((await font.arrayBuffer()).slice(0, 4)), "wOF2");
  assert.equal((await ask("/fonts/constructor.woff2")).status, 404);
  assert.match(await (await ask("/read")).text(), /font-family:Transcription;[^}]*url\(\/fonts\/transcription-400-normal\.woff2\)/);
  assert.equal((await worker.fetch(asked("https://elsewhere.example/wisdom/fonts/transcription-400-normal.woff2"), { ...env, MOVED: "on" }, { waitUntil() {} })).headers.get("content-type"), "font/woff2");
  const form = (path, body, cookie = "") => ask(path, { method: "POST", body: new URLSearchParams(body), headers: { origin: "https://scrolls.example", cookie } });
  await form("/join", { email: "a@example.com" });
  assert.match(mails[0].text, /https:\/\/scrolls\.example\/enter\?key=/);
  const r = await form("/enter", { key: keyIn(mails[0]) });
  assert.equal(r.headers.get("location"), "/me?note=in");
  assert.match(r.headers.get("set-cookie"), /; Path=\/;/);
  assert.match(await (await ask("/me", { headers: { cookie: r.headers.get("set-cookie").split(";")[0] } })).text(), /a@example\.com/);
  assert.equal((await ask("/me")).headers.get("location"), "/join");
});

test("once open, the old address leads to the site's own", async () => {
  const env = { DB, TEXTS, PEOPLE, EMAIL, ROOT_HOST: "scrolls.example", MOVED: "on" };
  const to = async (url, mode, extra) => { const r = await worker.fetch(asked(url), { ...env, SITE_MODE: mode, ...extra }, { waitUntil() {}, ...access("tester@example.com") }); return [r.status, r.headers.get("location")]; };
  assert.deepEqual(await to("https://example.com/wisdom/john/1?finding=2", "public"), [301, "https://scrolls.example/john/1?finding=2"]);
  assert.deepEqual(await to("https://example.com/wisdom", "public"), [301, "https://scrolls.example/"]);
  assert.deepEqual(await to("https://scrolls.example/john/1", "public"), [200, null]);
  assert.deepEqual(await to("https://example.com/wisdom/john/1", "private"), [200, null]);
  assert.deepEqual(await to("https://example.com/wisdom/john/1", "public", { MOVED: undefined }), [200, null]);
  const robots = async (mode) => (await worker.fetch(asked("https://scrolls.example/robots.txt"), { ...env, SITE_MODE: mode }, { waitUntil() {}, ...access("tester@example.com") })).text();
  assert.match(await robots("public"), /^User-agent: \*\nDisallow: \/\*\?\n/);
  assert.equal(await robots("private"), "User-agent: *\nDisallow: /\n");
});

test("everyone who is signed in can sign out from every page", async () => {
  const b = browser();
  assert.doesNotMatch((await b.get("/john/1/1")).text, /Sign out/);
  await signUp(b, "a@example.com");
  assert.match((await b.get("/john/1/1")).text, /action="\/wisdom\/me\/out"><button>Sign out/);
  assert.equal((await b.post("/out")).status, 404); // only the private site has this one

  const t = browser("private", access("a@example.com"));
  assert.match((await t.get("/john/1/1")).text, /action="\/wisdom\/out"><button>Sign out/);
  await signUp(t, "a@example.com");
  const stolen = new Map(t.jar), r = await t.post("/out");
  assert.equal(r.status, 200);
  assert.match(r.text, /url=\/cdn-cgi\/access\/logout/);
  assert.equal(t.jar.size, 0);
  for (const [k, v] of stolen) t.jar.set(k, v); // an old copy of the cookie no longer works
  assert.equal((await t.get("/me")).to, "/wisdom/join");
  assert.equal((await t.post("/out", { x: "" }, { origin: "https://evil.example" })).status, 403);
});

test("the reader follows who may read what: a visitor, someone signed up, a tester", async () => {
  const visitor = browser();
  const john = await visitor.get("/read/john");
  assert.equal(john.status, 200);
  assert.match(john.text, /WORDS-john/);
  assert.match((await browser("private", access(OWNER)).get("/read/john/1")).text, /People.*Sign out/s); // the way out is on this page too
  const gated = await visitor.get("/read/matthew/1");
  assert.equal(gated.status, 403);
  assert.match(gated.text, /opens to you once you sign up/);
  for (const p of ["/read/matthew/1", "/read/newbook/1", "/texts/free/1/read", "/texts/nc/1/read", "/texts/unchecked/1/read", "/texts/closed/1/read", "/texts/odd/1/read"]) {
    const r = await visitor.get(p);
    assert.notEqual(r.status, 200, p);
    assert.doesNotMatch(r.text, /WORDS-/, p);
  }
  await signUp(visitor, "reader@example.com");
  assert.match((await visitor.get("/read/matthew/1")).text, /WORDS-matthew/);
  assert.match((await visitor.get("/texts/free/1/read")).text, /WORDS-free/);
  assert.doesNotMatch((await visitor.get("/texts/free/1/read")).text, /WORDS-unchecked/); // not as its original either
  for (const p of ["/read/newbook/1", "/texts/unchecked/1/read", "/texts/closed/1/read", "/texts/odd/1/read"]) {
    const r = await visitor.get(p);
    assert.equal(r.status, 404, p);
    assert.doesNotMatch(r.text, /WORDS-/, p);
  }
  const { results } = await PEOPLE.prepare("SELECT book FROM visits ORDER BY book").all();
  assert.deepEqual(results.map((x) => x.book), ["matthew", "text:free"]); // counted like the other pages of a book
  const tester = browser("private", access("reader@example.com"));
  assert.match((await tester.get("/read/newbook/1")).text, /WORDS-newbook/);
  assert.match((await tester.get("/texts/unchecked/1/read")).text, /WORDS-unchecked/);
  for (const p of ["/texts/closed/1/read", "/texts/odd/1/read"]) {
    const r = await tester.get(p);
    assert.equal(r.status, 404, p); // withheld words are shown to nobody
    assert.doesNotMatch(r.text, /WORDS-/, p);
  }
});

test("the account menu holds what each reader needs, and only the owner sees People", async () => {
  const anyone = (await browser().get("/john/1/1")).text;
  assert.doesNotMatch(anyone, /class="account"|Private preview/);
  const owner = (await browser("private", access(OWNER)).get("/read")).text;
  assert.match(owner, /<details class="account"><summary>Account<\/summary>.*href="\/wisdom\/people".*See it as a visitor.*Sign out/s);
  const t = browser("private", access("tester@example.com"));
  assert.doesNotMatch((await t.get("/read")).text, /href="\/wisdom\/people"/);
  await t.post("/view", { as: "visitor" });
  assert.match((await t.get("/john/1")).text, /<summary>Visitor view<\/summary>.*Back to the full site/s);
});

test("a reader can turn off the record of what they read, and it is deleted", async () => {
  const b = browser();
  await signUp(b, "quiet@example.com");
  await b.get("/matthew/1");
  const { id } = await person("quiet@example.com"), noted = async () => (await PEOPLE.prepare("SELECT COUNT(*) n FROM visits WHERE person = ?").bind(id).first()).n;
  assert.equal(await noted(), 1);
  assert.equal((await b.post("/me/track", { track: "off" }, { origin: "https://evil.example" })).status, 403);
  await b.post("/me/track", { track: "off" });
  assert.equal(await noted(), 0);
  const { seen } = await person("quiet@example.com");
  assert.equal((await b.get("/matthew/1")).status, 200); // still reads everything
  assert.equal(await noted(), 0);
  assert.equal((await person("quiet@example.com")).seen, seen);
  assert.match((await b.get("/me")).text, /We don’t note what you read/);
  await b.post("/me/track", { track: "on" });
  await b.get("/matthew/1");
  assert.equal(await noted(), 1);
});

const DE = { country: "DE", continent: "EU", isEUCountry: "1" }, ES = { country: "ES", continent: "EU", isEUCountry: "1" };
test("visitors in Europe find every text, but read only the words that are cleared there", async () => {
  const run = async (db, ...sql) => { for (const x of sql) await db.prepare(x).run(); };
  await run(DB, "INSERT INTO translators VALUES ('john.x', 90, 'Someone, 1950', 'PD', 'published', '', '')", "INSERT INTO translations VALUES ('john.001.001', 'john.x', 'WORDS-translation', '')",
    "INSERT INTO chapter_texts VALUES ('john', 1, 'john.x', 'WORDS-whole')", "INSERT INTO translation_notes VALUES ('john.001.001', 'john.x', 'WORDS-remark')",
    "INSERT INTO readings VALUES ('john.001.001', 'agrees', 'Agrees')", "INSERT INTO reading_notes VALUES ('john.001.001', 0, 'What changes', 'WORDS-compared')", "INSERT INTO recordings VALUES ('john', 1, 'john.x', 'R', 'PD', '', 'https://example.com/r', 'https://ebible.org/SOUND.mp3', 9, 1, '')",
    "INSERT INTO findings VALUES (900, 'john.001.001', 'theme', 'T0301', 'Reality', 'Spirit', 3, 'high', 0, 'WORDS-john', 0, 10)",
    "INSERT INTO sources VALUES ('gl-john', 91, 'john', 'glosses', 'Lists', 'x', 'Work', '', 'Ed', 'PD', '', '', 'About', 'by hand', 1)", `INSERT INTO apparatus VALUES ('gl-john', 'john.001.001', 1, '[["WORDS-gloss","WORDS-english"]]')`,
    "UPDATE notes SET original = 'COMMENT-original' WHERE id = 'src-john.1'");
  /** Every page that can be reached, up to a limit, by following the links of the site. */
  const crawl = async (b) => {
    const seen = new Map(), queue = ["", "/read/john", "/texts/free/1/read", "/ideas/T0301", "/writers?name=Writer%20john", "/notes/src-john.1"];
    for (const p of queue) {
      if (seen.has(p) || seen.size > 150) continue;
      const r = await b.get(p);
      assert.ok(r.status < 500, p);
      seen.set(p, r.text);
      for (const [, to] of r.text.matchAll(/href="\/wisdom([^"#]*)/g)) queue.push(to.replaceAll("&amp;", "&"));
    }
    return seen;
  };
  const NOTE = /<span class="blocked"[^>]*>Blocked in Europe<span role="tooltip">Blocked in Europe until we get clarity on this text\.<\/span><\/span>/;
  const us = await browser("public").get("/john/1/1");
  for (const x of ["WORDS-john", "WORDS-translation", "COMMENT-john", "WORDS-gloss"]) assert.match(us.text, new RegExp(x));
  assert.doesNotMatch(us.text, /class="blocked"/);
  // Nothing is cleared yet, or the place is not known: no words anywhere, in no form.
  for (const cf of [DE, null, { country: "T1" }, { country: "XX" }, { country: "RE", continent: "AF", isEUCountry: "1" }]) {
    const b = browser("public", {}, "192.0.2.77", cf);
    const pages = cf === DE ? await crawl(b) : new Map([["/john/1", (await b.get("/john/1")).text]]);
    for (const [p, t] of pages) assert.doesNotMatch(t, /WORDS-|COMMENT-|SOUND|\uE000/, p);
    assert.match(pages.get("/john/1"), NOTE);
  }
  // Signed up, in Europe: the texts are listed, and say why their words are missing.
  const member = browser("public", {}, "192.0.2.78", DE);
  await signUp(member, "berlin@example.com");
  for (const [p, t] of await crawl(member)) assert.doesNotMatch(t, /WORDS-|COMMENT-|SOUND|\uE000/, p);
  assert.match((await member.get("/texts")).text, new RegExp(`Text free</a>.*?${NOTE.source}`, "s"));
  assert.match((await member.get("/texts/free/1")).text, /Blocked in Europe until we get clarity/);
  assert.match((await member.get("/me")).text, /from Germany/);
  // Each part opens on its own, and a country can stay blocked.
  await run(DB, "INSERT INTO europe VALUES ('book', 'john', ''), ('translation', 'john.x', 'ES PT')");
  await run(TEXTS, "INSERT INTO europe VALUES ('text', 'c/free', 'ES')");
  const verse = (await member.get("/john/1/1")).text;
  assert.match(verse, /WORDS-john/);
  assert.match(verse, /WORDS-translation/);
  assert.doesNotMatch(verse, /COMMENT-|WORDS-gloss/);
  assert.match((await member.get("/texts/free/1")).text, /WORDS-free/);
  assert.doesNotMatch((await member.get("/texts/nc/1")).text, /WORDS-/);
  const spain = browser("public", {}, "192.0.2.79", ES);
  const inSpain = (await spain.get("/john/1/1")).text;
  assert.match(inSpain, /WORDS-john/);
  assert.doesNotMatch(inSpain, /WORDS-(translation|remark|compared)/);
  assert.match(verse, /WORDS-compared/);
  // Somewhere unknown it could be Spain, so only what is cleared everywhere opens.
  const nowhere = (await browser("public", {}, "192.0.2.81", null).get("/john/1/1")).text;
  assert.match(nowhere, /WORDS-john/);
  assert.doesNotMatch(nowhere, /WORDS-translation/);
  // Testers see everything wherever they are, and can look as someone in Europe would.
  const tester = browser("private", access("tester@example.com"), "192.0.2.80", DE);
  assert.match((await tester.get("/matthew/1")).text, /WORDS-matthew/);
  await tester.post("/view", { as: "visitor" });
  assert.match((await tester.get("/john/1/1")).text, /COMMENT-john/);
  await tester.post("/view", { as: "europe" });
  const seen = (await tester.get("/john/1/1")).text;
  assert.doesNotMatch(seen, /COMMENT-/);
  assert.match(seen, /as a visitor in Europe would/);
  await run(DB, "DELETE FROM europe", "DELETE FROM apparatus WHERE source = 'gl-john'", "DELETE FROM sources WHERE id = 'gl-john'", "DELETE FROM findings WHERE id = 900", "DELETE FROM recordings WHERE translator = 'john.x'",
    "DELETE FROM reading_notes", "DELETE FROM readings", "DELETE FROM translation_notes", "DELETE FROM chapter_texts WHERE translator = 'john.x'", "DELETE FROM translations WHERE translator = 'john.x'", "DELETE FROM translators WHERE id = 'john.x'", "UPDATE notes SET original = '' WHERE id = 'src-john.1'");
  await run(TEXTS, "DELETE FROM europe");
});

test("every query names the tables with words where the filter for Europe finds them", () => {
  for (const f of ["pages", "read", "texts", "map", "funding", "collection", "people"]) {
    const code = readFileSync(new URL(`../src/${f}.js`, import.meta.url), "utf8");
    for (const [sql] of code.matchAll(/(["`])(?:SELECT|WITH) .*?\1/gs)) assert.doesNotMatch(sql, /,\s*(passages|findings|translations|chapter_texts|notes|apparatus|reading_words|recordings|texts) [a-z]\b|\b(FROM|JOIN)\s{2,}|\b(from|join) (passages|notes|texts)/, `${f}: ${sql}`);
  }
});

test("a sign-up keeps the country it came from, and the state in the US", async () => {
  await signUp(browser("public", {}, "192.0.2.91"), "ohio@example.com");
  assert.deepEqual([(await person("ohio@example.com")).country, (await person("ohio@example.com")).region], ["US", "OH"]);
  await signUp(browser("public", {}, "192.0.2.92", { ...DE, regionCode: "BE" }), "de@example.com");
  assert.deepEqual([(await person("de@example.com")).country, (await person("de@example.com")).region], ["DE", ""]);
  const list = (await browser("private", access(OWNER)).get("/people")).text;
  assert.match(list, /United States, OH/);
  assert.match(list, /Germany: \d/);
});

test("the map of ideas shows visitors only the texts and books that a sign-up opens", async () => {
  const load = (sql) => DB.batch(sql.split(/;\s*\n|;\s*$/).filter((x) => x.trim()).map((x) => DB.prepare(x)));
  const map = { themes: [], texts: ["free", "nc", "unchecked", "closed", "odd"].map((slug) => [`Text ${slug}`, "", 0, 9, "English", slug, ""]), books: ["john", "matthew", "newbook"].map((id) => ({ id })), richest: [[[0, 2], [2, 1]]] };
  await load(`${file("../echoes.sql")}
INSERT INTO echo_ties VALUES ('john','Writer john','T0301',0,1),('matthew','Writer matthew','T0301',0,1),('newbook','Writer newbook','T0301',0,1);
${file("../atlas.sql")}
INSERT INTO atlas VALUES (0,'${JSON.stringify(map)}');`);
  const levels = Object.fromEntries((await PEOPLE.prepare("SELECT what, level FROM levels").all()).results.map((x) => [x.what, x.level]));
  await PEOPLE.batch([["book:john", "visitor"], ["book:matthew", "member"], ["texts:free", "member"], ["texts:noncommercial", "member"]].map((x) => PEOPLE.prepare("INSERT OR REPLACE INTO levels (what, level) VALUES (?, ?)").bind(...x)));
  const seen = async (b) => {
    const page = await b.get(""), r = await b.get("/atlas.json"), { map, live } = JSON.parse(r.text);
    assert.match(page.text, /<section id="atlas"/);
    assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
    return { r, live, texts: map.texts.map((t) => t && t[5]), books: map.books.map((x) => x.id), counted: Object.keys(live.books), writers: live.writers.map((w) => w[0]) };
  };
  const out = browser(), a = await seen(out);
  assert.deepEqual(a.texts, ["free", "nc", null, null, null]);
  assert.deepEqual([a.books, a.counted], [["john", "matthew"], ["john", "matthew"]]);
  assert.deepEqual(a.writers, ["Writer john"]); // comments on a book that is still closed to them are not counted
  assert.deepEqual([a.live.sign.texts, a.live.sign.books.includes("matthew"), a.live.sign.books.includes("john")], [true, true, false]);
  assert.doesNotMatch(a.r.text, /newbook|unchecked|closed|odd/);
  assert.match(a.r.headers.get("cache-control"), /private/);
  const member = browser();
  await signUp(member, "map@example.com");
  const m = await seen(member);
  assert.deepEqual([m.texts, m.writers, m.live.sign], [a.texts, ["Writer john", "Writer matthew"], { texts: false, books: [] }]);
  const europe = await seen(browser("public", {}, "192.0.2.9", { country: "DE", continent: "EU" })); // titles stay listed there, the words don't
  assert.deepEqual([europe.texts, europe.books], [a.texts, a.books]);
  const tester = browser("private", access("tester@example.com")), t = await seen(tester);
  assert.deepEqual([t.texts.length, t.texts.includes(null), t.books.length], [5, false, 3]);
  await tester.post("/view", { as: "visitor" });
  assert.deepEqual((await seen(tester)).texts, a.texts);
  await load("DROP TABLE atlas;\nDROP TABLE echoes;\nDROP TABLE echo_ties;");
  await PEOPLE.prepare("DELETE FROM levels").run();
  await PEOPLE.batch(Object.entries(levels).map((x) => PEOPLE.prepare("INSERT INTO levels (what, level) VALUES (?, ?)").bind(...x)));
});
