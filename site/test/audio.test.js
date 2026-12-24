// Our own copies of the recordings: who gets them, how players jump about in them, and how the store is filled.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { getPlatformProxy } from "wrangler";

registerHooks({
  load: (url, ctx, next) => (url.endsWith(".css") ? { format: "module", shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))}` } : next(url, ctx)),
});
const { default: worker } = await import("../src/index.js");
const { copy, rows } = await import("../copy-audio/worker.js");
const file = (name) => readFileSync(new URL(name, import.meta.url), "utf8").replace(/--.*$/gm, "");

const BYTES = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const book = (id, n) => `INSERT INTO books VALUES ('${id}',${n},'Book ${id}','${id}','grc','ltr','Ed','PD','',0,'verse','religious');
INSERT INTO passages VALUES ('${id}.001.001','${id}',0,1,1,'1:1','WORDS','final','','none','','',0);
INSERT INTO recordings VALUES ('${id}',1,'web','Reader','PD','','https://example.com/r','https://ebible.org/${id}%201.mp3',60,1,'');\n`;
const text = (n, slug, withheld, rights) => `INSERT INTO texts VALUES (${n},'${slug}','c/${slug}','Text ${slug}','','English','en','ltr',0,9,1,1,'Credit','','','${withheld}','${rights}');
INSERT INTO chapters VALUES (${n},1,'','',1);
INSERT INTO passages VALUES (${n}0000100001,'','1','WORDS');
INSERT INTO recordings VALUES (${n},1,'Reader','PD','','https://example.com/r','https://archive.org/${slug}.mp3',60,1,'');\n`;
const SOUNDS = ["ebible.org/john%201.mp3", "ebible.org/matthew%201.mp3", "archive.org/free.mp3", "archive.org/unchecked.mp3", "archive.org/closed.mp3", "archive.org/unlisted.mp3"];
const US = { country: "US", continent: "NA" }, DE = { country: "DE", continent: "EU", isEUCountry: "1" }, ES = { ...DE, country: "ES" };
const TOKEN = "a".repeat(64);
let proxy, DB, TEXTS, PEOPLE, AUDIO;

before(async () => {
  proxy = await getPlatformProxy({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, persist: false });
  ({ DB, TEXTS, PEOPLE, AUDIO } = proxy.env);
  const load = (db, sql) => db.batch(sql.split(/;\s*\n|;\s*$/).filter((x) => x.trim()).map((x) => db.prepare(x)));
  await load(DB, `${file("../schema.sql")}INSERT INTO translators VALUES ('web',0,'English','PD','published','','');\n${["john", "matthew"].map(book).join("")}`);
  await load(TEXTS, file("../texts.sql") + text(1, "free", "", "free") + text(2, "unchecked", "", "check") + text(3, "closed", "Not allowed.", "free"));
  await load(PEOPLE, `${file("../people.sql")};\nDELETE FROM levels;\nINSERT INTO levels (what, level) VALUES ('book:john','visitor'),('book:matthew','member'),('texts:free','member')`);
  await PEOPLE.prepare("INSERT INTO people (id, email, joined, seen, leave_key) VALUES (1, 'reader@example.com', 1, 1, 'k')").run();
  await PEOPLE.prepare("INSERT INTO sessions (hash, person, expires) VALUES (?, 1, 9999999999)").bind(createHash("sha256").update(TOKEN).digest("hex")).run();
  for (const s of SOUNDS) await AUDIO.put(s, BYTES);
  await AUDIO.put("_report.json", "{}");
});
after(() => proxy.dispose());

const ask = (path, { mode = "public", member = false, view, cf = US, method = "GET", range, ifRange, env = {}, host = "example.com/wisdom" } = {}) => {
  const cookies = [member && `__Secure-wisdom=${TOKEN}`, view && `__Secure-wisdom-view=${view}`].filter(Boolean).join("; ");
  const request = Object.defineProperty(new Request(`https://${host}${path}`, { method, headers: { cookie: cookies, ...(range && { range }), ...(ifRange && { "if-range": ifRange }) } }), "cf", { value: cf });
  return worker.fetch(request, { DB, TEXTS, PEOPLE, AUDIO, SITE_MODE: mode, ROOT_HOST: "scrolls.example", IMPRINT_NAME: "Someone", ...env }, { waitUntil() {}, access: mode === "private" ? { getIdentity: async () => ({ email: "t@example.com" }) } : undefined });
};
const heard = async (options) => (await Promise.all(SOUNDS.map(async (s) => ((await ask(`/audio/${s}`, options)).status === 200 ? s.match(/\/(\w+)/)[1] : "")))).filter(Boolean);

test("someone hears only what they may read", async () => {
  assert.deepEqual(await heard(), ["john"]);
  assert.deepEqual(await heard({ member: true }), ["john", "matthew", "free"]);
  assert.deepEqual(await heard({ mode: "private" }), ["john", "matthew", "free", "unchecked"]); // withheld from everyone, and never a file no text names
  assert.deepEqual(await heard({ mode: "private", view: "visitor" }), ["john"]);
  assert.deepEqual(await heard({ mode: "soon" }), []);
  assert.equal((await worker.fetch(new Request(`https://example.com/wisdom/audio/${SOUNDS[0]}`), { DB, TEXTS, PEOPLE, AUDIO, SITE_MODE: "private" }, {})).status, 403);
  for (const p of ["/audio/_report.json", "/audio/", "/audio/x.mp3", "/audio/ebible.org/john%25201.mp3"]) assert.equal((await ask(p, { mode: "private" })).status, 404, p);
});

test("in Europe a recording needs both itself and its text to be cleared", async () => {
  assert.deepEqual(await heard({ member: true, cf: DE }), []);
  await DB.prepare("INSERT INTO europe VALUES ('recording','https://example.com/r','')").run();
  await TEXTS.prepare("INSERT INTO europe VALUES ('recording','https://example.com/r','')").run();
  assert.deepEqual(await heard({ member: true, cf: DE }), []);
  await DB.prepare("INSERT INTO europe VALUES ('translation','web','ES')").run();
  await TEXTS.prepare("INSERT INTO europe VALUES ('text','c/free','')").run();
  assert.deepEqual(await heard({ member: true, cf: DE }), ["john", "matthew", "free"]);
  assert.deepEqual(await heard({ member: true, cf: ES }), ["free"]);
  assert.deepEqual(await heard({ member: true, cf: null }), ["free"]); // somewhere unknown, so it could be Spain
});

test("a player can jump to any place in a file", async () => {
  const at = `/audio/${SOUNDS[0]}`;
  const get = async (range, method) => { const r = await ask(at, { range, method }); return [r.status, r.headers.get("content-range"), r.headers.get("content-length"), new Uint8Array(await r.arrayBuffer())]; };
  const same = async (range, status, says, from, to) => {
    const [s, c, l, b] = await get(range);
    assert.deepEqual([s, c, l], [status, says, String(to - from)], range);
    assert.deepEqual(b, BYTES.slice(from, to));
  };
  await same(undefined, 200, null, 0, 1000);
  await same("bytes=0-", 206, "bytes 0-999/1000", 0, 1000);
  await same("bytes=0-1", 206, "bytes 0-1/1000", 0, 2);
  await same("bytes=400-5000", 206, "bytes 400-999/1000", 400, 1000);
  await same("bytes=-10", 206, "bytes 990-999/1000", 990, 1000);
  await same("bytes=-5000", 206, "bytes 0-999/1000", 0, 1000);
  for (const odd of ["bytes=9-3", "bytes=-", "bytes=0-1,5-6", "lines=1-2"]) await same(odd, 200, null, 0, 1000);
  assert.deepEqual((await get("bytes=1000-")).slice(0, 2), [416, "bytes */1000"]);
  const [status, , length, body] = await get(undefined, "HEAD");
  assert.deepEqual([status, length, body.length], [200, "1000", 0]);
  const r = await ask(at), etag = r.headers.get("etag");
  assert.equal((await ask(at, { range: "bytes=5-", ifRange: etag })).status, 206);
  assert.equal((await ask(at, { range: "bytes=5-", ifRange: '"old"' })).status, 200);
  assert.equal(r.headers.get("content-type"), "audio/mpeg");
  assert.match(r.headers.get("cache-control"), /^private/);
});

test("the recordings stop for the day at the limit, and open again the next day", async (t) => {
  const at = `/audio/${SOUNDS[0]}`, day = Math.floor(Date.now() / 86_400_000), today = () => PEOPLE.prepare("SELECT n FROM sounds WHERE day = ?").bind(day).first("n");
  const chance = t.mock.method(Math, "random", () => 0.5);
  const before = await today();
  assert.equal((await ask(at)).status, 200);
  assert.equal(await today(), before);
  chance.mock.mockImplementation(() => 0);
  await ask(at);
  await ask("/audio/ebible.org/matthew%201.mp3"); // not allowed to hear it, so nothing is fetched or counted
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(await today(), (before ?? 0) + 100);
  await PEOPLE.prepare("INSERT OR REPLACE INTO sounds VALUES (?, 300000)").bind(day).run();
  const r = await ask(at);
  assert.equal(r.status, 503);
  assert.equal((await ask("/john/1")).status, 200);
  await PEOPLE.prepare("UPDATE sounds SET day = day - 1").run();
  assert.equal((await ask(at)).status, 200);
});

test("the players use our copies only when there is a store", async () => {
  const own = await ask("/john/1"), page = await own.text();
  assert.match(page, /<audio[^>]* src="\/wisdom\/audio\/ebible\.org\/john%201\.mp3"/);
  assert.match(own.headers.get("content-security-policy"), /media-src 'self';/);
  assert.match(await (await ask("/john/1", { host: "scrolls.example" })).text(), /<audio[^>]* src="\/audio\/ebible\.org\/john%201\.mp3"/);
  assert.match(await (await ask("/read/john/1")).text(), /src="\/wisdom\/audio\//);
  assert.match(await (await ask("/texts/free/1", { member: true })).text(), /src="\/wisdom\/audio\/archive\.org\/free\.mp3"/);
  assert.doesNotMatch(await (await ask("/privacy")).text(), /archive\.org/);
  const theirs = await ask("/john/1", { env: { AUDIO: undefined } });
  assert.match(await theirs.text(), /src="https:\/\/ebible\.org\/john%201\.mp3"/);
  assert.match(theirs.headers.get("content-security-policy"), /media-src 'self' https:\/\/ebible\.org/);
  assert.match(await (await ask("/privacy", { env: { AUDIO: undefined } })).text(), /archive\.org/);
  assert.equal((await ask(`/audio/${SOUNDS[0]}`, { env: { AUDIO: undefined } })).status, 404);
});

test("the store is filled from the lists, and takes no file that differs from its checksum", async () => {
  for (const { key } of (await AUDIO.list()).objects) await AUDIO.delete(key);
  const store = { list: (o) => AUDIO.list(o), put: async (k, body, o) => AUDIO.put(k, await new Response(body).arrayBuffer(), o) }, sum = (how, b) => createHash(how).update(b).digest("hex");
  const good = Buffer.from("good"), lists = [{ list: "https://l/a", folder: "https://ebible.org/x/" }, { list: "https://l/b", folder: "https://archive.org/" }];
  const web = {
    "https://l/a": `book,file,bytes,sha256\r\ngen,01 G/1.mp3,4,${sum("sha256", good)}\r\ngen,bad.mp3,4,${sum("sha256", "other")}\r\n`,
    "https://l/b": `file,covers,bytes,md5\nb.mp3,"One, ""two""\nthree",4,${sum("md5", good)}\nb.mp3,again,4,${sum("md5", good)}\nshort.mp3,,9,${sum("md5", good)}\n`,
  };
  assert.equal(rows(web["https://l/b"])[0].covers, 'One, "two"\nthree');
  let asked = [];
  const get = async (url) => { asked.push(url); const body = web[url] ?? good; return new Response(body, { headers: { "content-length": String(body.length) } }); };
  const first = await copy(lists, store, get);
  assert.equal(first.missing, 4);
  assert.equal(first.copied, 2);
  assert.match(first.problems.join(), /bad\.mp3/);
  assert.match(first.problems.join(), /short\.mp3: 200, 4 bytes instead of 9/);
  assert.deepEqual((await store.list()).objects.map((o) => o.key), ["archive.org/b.mp3", "ebible.org/x/01%20G/1.mp3"]);
  asked = [];
  assert.equal((await copy(lists, store, get)).missing, 2);
  assert.ok(!asked.includes("https://archive.org/b.mp3"));
});
